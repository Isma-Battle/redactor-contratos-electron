// ---------------------------------------------------------------
// Servidor de licencias (Cloudflare Worker) para RentHouse
//
// Qué hace:
//  - Recibe { licenseKey, deviceId, appVersion } desde el programa.
//  - Si la clave no existe en el almacén (KV) -> la rechaza.
//  - Si la clave existe y todavía no está ligada a ningún equipo
//    -> la liga a ese "deviceId" (primer uso = activación) y la acepta.
//  - Si la clave ya está ligada a un deviceId igual al que llega
//    -> la acepta (es el mismo equipo).
//  - Si la clave ya está ligada a OTRO deviceId -> la rechaza
//    ("en uso en otro equipo").
//  - Cuando la acepta, devuelve un TOKEN firmado con las secciones que
//    puede ver esa clave (y su rol), para que nadie pueda cambiárselas en
//    su equipo. También entrega la clave de descifrado del editor
//    (DECRYPTION_KEY).
//
// Permisos por secciones y roles (se administran desde el programa, en
// Configuración -> Usuarios y permisos):
//  - "vendedor": tú. Ve y administra todas las claves: crea claves, elige
//    sus secciones, las hace "administrador" y fija cuántos usuarios puede
//    tener cada administrador.
//  - "admin": un cliente con acceso total (p. ej. el dueño de un despacho).
//    Crea las claves de sus empleados (hasta su "maxUsuarios") y elige qué
//    secciones ve cada una, solo entre las que él mismo tiene.
//  - Sin rol: un usuario normal; ve las secciones de su "modulos".
//  Lo que se le quita a un administrador se les quita también a sus
//  empleados. Los cambios se aplican la próxima vez que se abre el programa
//  (y KV puede tardar hasta un minuto en propagarlos).
//
// Variables del Worker (Configuración / Settings -> Variables):
//  - LICENSES (KV namespace): las licencias.
//  - DECRYPTION_KEY (secreto).
//  - LICENSE_SIGNING_KEY (secreto): todo el contenido del archivo
//    servidor-licencias/clave-privada.json (empieza por {"crv":"Ed25519"...),
//    marcado "Cifrar" (Encrypt). Después borra ese archivo de tu equipo.
//
// Alta manual de una licencia (Workers KV -> namespace -> Add entry):
//  - Clave (Key): la clave que le das al cliente, p. ej. ACME-2026.
//  - Valor (Value):
//      {}                         -> todas las secciones menos Autopartes
//      {"plan":"redactor"}        -> solo el redactor (forma antigua)
//      {"modulos":["tablero","caja","ventas","apclientes","inventario","compras","proveedores","configuracion"]}
//                                 -> solo Autopartes (una tienda de repuestos), sin
//                                    permisos especiales: añade los "ap-..." que quieras
//                                    (ap-descuentos, ap-anular, ap-costos...)
//      {"rol":"vendedor"}         -> tu clave: administra todas las demás
//  La primera vez, crea a mano tu propia clave con {"rol":"vendedor"} y
//  actívala en tu programa; las demás ya se crean desde Configuración.
//
// Si un cliente cambia de equipo legítimamente: "Liberar equipo" en
// Configuración (o borra "deviceId" de su entrada) y se activa en el nuevo.
//
// Versiones antiguas del programa no saben limitarse a unas secciones: a
// una licencia con secciones limitadas se le pide actualizar.
// ---------------------------------------------------------------

// Secciones del programa (las vistas del menú).
const MODULOS = ['resumen', 'propietarios', 'edificios', 'unidades', 'inquilinos', 'contratos', 'mantenimiento',
  'cobros', 'gastos', 'liquidaciones', 'balance', 'reportes', 'clientes', 'casos', 'agenda',
  'tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores',
  // Permisos dentro de Autopartes (no son vistas).
  'ap-descuentos', 'ap-precios', 'ap-credito', 'ap-anular', 'ap-devoluciones', 'ap-costos', 'ap-ajustes', 'ap-cuadre', 'ap-tienda',
  'redactor', 'configuracion'];
const ROLES = ['vendedor', 'admin'];
// Autopartes se da aparte: una licencia sin lista ("todas") no la incluye.
// Se da poniéndola en "modulos" (desde Usuarios y permisos).
const APARTE = MODULOS.filter(x => ['tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores'].includes(x) || x.startsWith('ap-'));
const POR_DEFECTO = MODULOS.filter(x => !APARTE.includes(x));

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders() });
    }
    if (request.method !== 'POST') {
      return json({ ok: false, reason: 'method_not_allowed' }, 405);
    }

    let body;
    try {
      body = await request.json();
    } catch (err) {
      return json({ ok: false, reason: 'bad_request' }, 400);
    }

    const licenseKey = (body.licenseKey || '').toString().trim();
    const deviceId = (body.deviceId || '').toString().trim();
    if (!licenseKey || !deviceId) {
      return json({ ok: false, reason: 'missing_fields' }, 400);
    }

    if (body.accion) return administrar(env, licenseKey, deviceId, body);

    const record = await leer(env, licenseKey);
    if (!record) {
      return json({ ok: false, reason: 'invalid_key' });
    }
    if (record.suspendida) {
      return json({ ok: false, reason: 'disabled' });
    }

    const modulos = await modulosEfectivos(env, record);
    // Sin ninguna sección (p. ej. su administrador está suspendido): no abre.
    if (modulos && !modulos.length) {
      return json({ ok: false, reason: 'disabled' });
    }
    const plan = modulos && modulos.every(m => m === 'redactor' || m === 'configuracion') ? 'redactor' : 'completo';

    // Un programa que no sabe de secciones abriría todo: que actualice.
    if ((plan !== 'completo' && !body.appVersion) || (modulos && plan === 'completo' && !body.modulos)) {
      return json({ ok: false, reason: 'update_required' });
    }

    let status;
    if (!record.deviceId) {
      // Primera activación: esta licencia queda ligada a este equipo.
      record.deviceId = deviceId;
      record.activatedAt = new Date().toISOString();
      await env.LICENSES.put(licenseKey, JSON.stringify(record));
      status = 'activated';
    } else if (record.deviceId === deviceId) {
      // Mismo equipo que ya estaba activado.
      status = 'verified';
    } else {
      // Ligada a otro equipo distinto: se rechaza.
      return json({ ok: false, reason: 'in_use_elsewhere' });
    }

    const datos = { k: licenseKey, d: deviceId, p: plan, t: Date.now() };
    if (modulos) datos.m = modulos;
    if (ROLES.includes(record.rol)) datos.r = record.rol;
    let token;
    try {
      token = await firmar(env, datos);
    } catch (err) {
      return json({ ok: false, reason: 'server_misconfigured' }, 500);
    }
    return json({ ok: true, status, plan, token, decryptionKey: env.DECRYPTION_KEY });
  }
};

async function leer(env, clave) {
  const raw = await env.LICENSES.get(clave);
  if (raw === null) return null;
  try { return JSON.parse(raw) || {}; } catch (err) { return {}; }
}

// Secciones propias de una licencia: null = todas.
function modulosPropios(record) {
  let m = null;
  if (Array.isArray(record.modulos)) m = record.modulos.filter(x => MODULOS.includes(x));
  else if (record.plan === 'redactor') m = ['redactor', 'configuracion'];
  // Quien administra siempre necesita Configuración.
  if (m && ROLES.includes(record.rol) && !m.includes('configuracion')) m.push('configuracion');
  return m;
}
// null = las de POR_DEFECTO.
function interseccion(a, b) {
  if (!a && !b) return null;
  const otra = b || POR_DEFECTO;
  return (a || POR_DEFECTO).filter(x => otra.includes(x));
}
// Las de la licencia limitadas por las de su administrador (si lo tiene).
async function modulosEfectivos(env, record) {
  let m = modulosPropios(record);
  if (record.owner) {
    const dueno = await leer(env, record.owner);
    if (!dueno || dueno.suspendida) return [];
    m = interseccion(m, modulosPropios(dueno));
  }
  return m;
}

// ---------- Administración de claves (Configuración -> Usuarios y permisos) ----------
async function administrar(env, licenseKey, deviceId, body) {
  const yo = await leer(env, licenseKey);
  // Solo un vendedor o un administrador, desde el equipo donde activó su clave.
  if (!yo || yo.suspendida || !ROLES.includes(yo.rol) || yo.deviceId !== deviceId) {
    return json({ ok: false, reason: 'forbidden' }, 403);
  }
  const vendedor = yo.rol === 'vendedor';
  const misModulos = vendedor ? null : await modulosEfectivos(env, yo);
  const limitar = (lista) => {
    const m = Array.isArray(lista) ? MODULOS.filter(x => lista.includes(x)) : null;
    return vendedor ? m : interseccion(m, misModulos) || POR_DEFECTO.slice();
  };
  // ¿Puede administrar esa clave? El vendedor, todas menos la suya; un administrador, las de sus empleados.
  const puede = (clave, r) => r && clave !== licenseKey && (vendedor || r.owner === licenseKey);

  if (body.accion === 'admin-listar') {
    let claves = [];
    if (vendedor) {
      let cursor;
      do {
        const pagina = await env.LICENSES.list({ cursor });
        claves = claves.concat(pagina.keys.map(k => k.name));
        cursor = pagina.list_complete ? null : pagina.cursor;
      } while (cursor && claves.length < 2000);
      claves = claves.filter(k => k !== licenseKey);
    } else {
      claves = Array.isArray(yo.usuarios) ? yo.usuarios : [];
    }
    const usuarios = [];
    for (const clave of claves) {
      const r = await leer(env, clave);
      if (r) usuarios.push(resumen(clave, r));
    }
    return json({ ok: true, rol: yo.rol, modulos: vendedor ? null : misModulos || POR_DEFECTO, maxUsuarios: vendedor ? null : Number(yo.maxUsuarios) || 0, usuarios });
  }

  if (body.accion === 'admin-crear') {
    const propios = Array.isArray(yo.usuarios) ? yo.usuarios : [];
    if (!vendedor && propios.length >= (Number(yo.maxUsuarios) || 0)) return json({ ok: false, reason: 'limit_reached' });
    let clave;
    do { clave = nuevaClave(); } while (await env.LICENSES.get(clave) !== null);
    const r = { nombre: texto(body.nombre), creada: new Date().toISOString(), creadaPor: licenseKey };
    const m = limitar(body.modulos);
    if (m) r.modulos = m;
    if (vendedor) {
      if (ROLES.includes(body.rol) && body.rol !== 'vendedor') r.rol = body.rol;
      if (r.rol === 'admin') r.maxUsuarios = Math.max(0, Math.min(500, Math.floor(Number(body.maxUsuarios) || 0)));
    } else {
      r.owner = licenseKey;
      yo.usuarios = propios.concat(clave);
      await env.LICENSES.put(licenseKey, JSON.stringify(yo));
    }
    await env.LICENSES.put(clave, JSON.stringify(r));
    return json({ ok: true, usuario: resumen(clave, r) });
  }

  const clave = texto(body.clave);
  const r = await leer(env, clave);
  if (!puede(clave, r)) return json({ ok: false, reason: 'forbidden' }, 403);

  if (body.accion === 'admin-guardar') {
    if ('nombre' in body) r.nombre = texto(body.nombre);
    if ('modulos' in body) {
      const m = limitar(body.modulos);
      if (m) r.modulos = m; else delete r.modulos;
      delete r.plan;
    }
    if ('suspendida' in body) { if (body.suspendida) r.suspendida = true; else delete r.suspendida; }
    if (vendedor && 'rol' in body) {
      if (body.rol === 'admin') r.rol = 'admin'; else delete r.rol;
    }
    if (vendedor && r.rol === 'admin' && 'maxUsuarios' in body) r.maxUsuarios = Math.max(0, Math.min(500, Math.floor(Number(body.maxUsuarios) || 0)));
    if (r.rol !== 'admin') delete r.maxUsuarios;
    await env.LICENSES.put(clave, JSON.stringify(r));
    return json({ ok: true, usuario: resumen(clave, r) });
  }

  if (body.accion === 'admin-liberar') {
    delete r.deviceId;
    delete r.activatedAt;
    await env.LICENSES.put(clave, JSON.stringify(r));
    return json({ ok: true, usuario: resumen(clave, r) });
  }

  return json({ ok: false, reason: 'bad_request' }, 400);
}

// Lo que el programa necesita de una clave (nunca el deviceId).
function resumen(clave, r) {
  return {
    clave, nombre: r.nombre || '', modulos: modulosPropios(r), rol: ROLES.includes(r.rol) ? r.rol : '',
    owner: r.owner || '', maxUsuarios: r.rol === 'admin' ? Number(r.maxUsuarios) || 0 : null,
    usuarios: Array.isArray(r.usuarios) ? r.usuarios.length : 0,
    activada: !!r.deviceId, activadaEl: r.activatedAt || '', suspendida: !!r.suspendida
  };
}

function texto(v) { return String(v || '').trim().slice(0, 80); }

// RH-XXXX-XXXX-XXXX con letras y números que no se confunden (sin 0/O, 1/I).
function nuevaClave() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = Array.from(bytes, b => letras[b % letras.length]).join('');
  return 'RH-' + s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12);
}

// Token = base64url(JSON) + "." + base64url(firma Ed25519 del JSON).
// El programa lo comprueba con la clave pública (licencia-publica.pem).
async function firmar(env, datos) {
  const jwk = JSON.parse(env.LICENSE_SIGNING_KEY);
  let clave;
  try {
    clave = await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['sign']);
  } catch (err) {
    // Nombre antiguo del algoritmo en Workers.
    clave = await crypto.subtle.importKey('jwk', jwk, { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }, false, ['sign']);
  }
  const bytes = new TextEncoder().encode(JSON.stringify(datos));
  const firma = await crypto.subtle.sign(clave.algorithm.name === 'Ed25519' ? 'Ed25519' : { name: 'NODE-ED25519' }, clave, bytes);
  return base64url(bytes) + '.' + base64url(new Uint8Array(firma));
}

function base64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() }
  });
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}
