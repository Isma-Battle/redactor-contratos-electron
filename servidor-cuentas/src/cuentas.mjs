// ---------------------------------------------------------------
// Cuentas: entrar, sesión, cambiar la contraseña, convertir una clave de
// licencia antigua en cuenta, y la administración (el vendedor administra
// empresas; el dueño de una empresa, sus usuarios).
// ---------------------------------------------------------------
import fs from 'node:fs';
import { PERMISOS, ROLES, limpiarApps, appsDe, permisosDeApps, limpiarPermisos, modulosEfectivos, planDe } from './modulos.mjs';
import { hashClave, verificarClave, gastarTiempo, nuevoToken, hashToken, nuevoId, claveTemporal, correoValido, normalizarCorreo, texto } from './seguridad.mjs';

const DIAS_SESION = 60;
const MAX_FALLOS = 8;
const MINUTOS_BLOQUEO = 15;
const MIN_CLAVE = 8;

export function crearCuentas({ base, firmar, licenciasArchivo }) {
  const q = (sql, p) => base.consulta(sql, p);
  const uno = async (sql, p) => (await q(sql, p)).rows[0] || null;

  function publicoUsuario(u, empresa) {
    return { id: u.id, email: u.email, nombre: u.nombre, rol: ROLES.includes(u.rol) ? u.rol : '', modulos: limpiarPermisos(u.modulos),
      efectivos: modulosEfectivos(u, empresa), suspendido: u.suspendido, debeCambiar: u.debe_cambiar,
      creado: u.creado, ultimoIngreso: u.ultimo_ingreso };
  }
  function publicoEmpresa(e) {
    return { id: e.id, nombre: e.nombre, modulos: appsDe(e), maxUsuarios: e.max_usuarios, maxEquipos: e.max_equipos,
      suspendida: e.suspendida, creada: e.creada, notas: e.notas };
  }
  // Lo que recibe el programa al entrar o al renovar la sesión.
  function respuestaSesion(u, e, equipo, token) {
    const m = modulosEfectivos(u, e);
    const datos = { k: u.email, u: u.id, e: e.id, d: equipo, p: planDe(m), t: Date.now() };
    datos.m = m;
    if (ROLES.includes(u.rol)) datos.r = u.rol;
    const r = { ok: true, usuario: publicoUsuario(u, e), empresa: { id: e.id, nombre: e.nombre }, licencia: firmar(datos), plan: datos.p };
    if (token) r.sesion = token;
    return r;
  }

  async function cargarSesion(token) {
    if (!token) return null;
    const s = await uno(`SELECT s.token_hash, s.equipo, s.expira, s.ultima, u.*, e.id AS e_id, e.nombre AS e_nombre, e.modulos AS e_modulos,
        e.suspendida AS e_suspendida, e.max_usuarios AS e_max_usuarios, e.max_equipos AS e_max_equipos
      FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id JOIN empresas e ON e.id = u.empresa_id
      WHERE s.token_hash = $1`, [hashToken(token)]);
    if (!s || new Date(s.expira) < new Date()) return null;
    // Renueva la fecha de uso (como mucho una vez por hora).
    if (Date.now() - new Date(s.ultima).getTime() > 3600e3) {
      await q(`UPDATE sesiones SET ultima = now(), expira = now() + interval '${DIAS_SESION} days' WHERE token_hash = $1`, [s.token_hash]);
    }
    const empresa = { id: s.e_id, nombre: s.e_nombre, modulos: s.e_modulos, suspendida: s.e_suspendida, max_usuarios: s.e_max_usuarios, max_equipos: s.e_max_equipos };
    return { tokenHash: s.token_hash, equipo: s.equipo, usuario: s, empresa, modulos: modulosEfectivos(s, empresa) };
  }
  const bloqueada = (s) => s.usuario.suspendido || (s.empresa.suspendida && s.usuario.rol !== 'vendedor');

  async function abrirSesion(u, equipo, equipoNombre) {
    const token = nuevoToken();
    await q(`INSERT INTO sesiones (token_hash, usuario_id, equipo, equipo_nombre, expira) VALUES ($1, $2, $3, $4, now() + interval '${DIAS_SESION} days')`,
      [hashToken(token), u.id, equipo, texto(equipoNombre, 80)]);
    await q('UPDATE usuarios SET fallos = 0, bloqueado_hasta = NULL, ultimo_ingreso = now() WHERE id = $1', [u.id]);
    return token;
  }
  // ¿Puede la empresa usar otro equipo más? (max_equipos, si lo tiene)
  async function equipoPermitido(e, equipo) {
    if (!e.max_equipos) return true;
    const r = await q(`SELECT DISTINCT s.equipo FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
      WHERE u.empresa_id = $1 AND s.expira > now()`, [e.id]);
    const equipos = r.rows.map(x => x.equipo);
    return equipos.includes(equipo) || equipos.length < e.max_equipos;
  }

  // Comprueba la contraseña de un usuario contando los fallos: al llegar al
  // máximo, bloqueo de unos minutos y el contador vuelve a cero.
  // Devuelve null si es correcta, o la respuesta de error.
  async function comprobarClave(u, clave) {
    if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) return { ok: false, reason: 'locked', hasta: u.bloqueado_hasta };
    if (!(await verificarClave(clave, u.clave))) {
      const fallos = u.fallos + 1;
      const bloquear = fallos >= MAX_FALLOS;
      await q(`UPDATE usuarios SET fallos = $2, bloqueado_hasta = CASE WHEN $3 THEN now() + interval '${MINUTOS_BLOQUEO} minutes' ELSE NULL END WHERE id = $1`,
        [u.id, bloquear ? 0 : fallos, bloquear]);
      return { ok: false, reason: bloquear ? 'locked' : 'bad_credentials' };
    }
    if (u.fallos || u.bloqueado_hasta) await q('UPDATE usuarios SET fallos = 0, bloqueado_hasta = NULL WHERE id = $1', [u.id]);
    return null;
  }

  // ---------- Entrar ----------
  async function entrar(cuerpo) {
    const email = normalizarCorreo(cuerpo.email);
    const clave = String(cuerpo.clave || '');
    const equipo = texto(cuerpo.equipo, 120);
    if (!email || !clave || !equipo) return { ok: false, reason: 'missing_fields' };
    const u = await uno('SELECT * FROM usuarios WHERE email = $1', [email]);
    if (!u) { await gastarTiempo(clave); return { ok: false, reason: 'bad_credentials' }; }
    const fallo = await comprobarClave(u, clave);
    if (fallo) return fallo;
    const e = await uno('SELECT * FROM empresas WHERE id = $1', [u.empresa_id]);
    if (u.suspendido || (e.suspendida && u.rol !== 'vendedor')) return { ok: false, reason: 'disabled' };
    const m = modulosEfectivos(u, e);
    if (!m.length) return { ok: false, reason: 'disabled' };
    if (u.rol !== 'vendedor' && !(await equipoPermitido(e, equipo))) return { ok: false, reason: 'device_limit', max: e.max_equipos };
    const token = await abrirSesion(u, equipo, cuerpo.equipoNombre);
    return respuestaSesion(u, e, equipo, token);
  }

  // Renovar: el programa la pide al abrir (si hay internet) para tener las
  // secciones al día.
  async function sesion(s) {
    if (bloqueada(s)) return { ok: false, reason: 'disabled' };
    return respuestaSesion(s.usuario, s.empresa, s.equipo);
  }
  async function salir(s) {
    await q('DELETE FROM sesiones WHERE token_hash = $1', [s.tokenHash]);
    return { ok: true };
  }
  async function cambiarClave(s, cuerpo) {
    const nueva = String(cuerpo.nueva || '');
    if (nueva.length < MIN_CLAVE) return { ok: false, reason: 'weak_password', min: MIN_CLAVE };
    const fallo = await comprobarClave(s.usuario, String(cuerpo.actual || ''));
    if (fallo) return fallo;
    await q('UPDATE usuarios SET clave = $2, debe_cambiar = false WHERE id = $1', [s.usuario.id, await hashClave(nueva)]);
    // Cierra las otras sesiones de ese usuario.
    await q('DELETE FROM sesiones WHERE usuario_id = $1 AND token_hash <> $2', [s.usuario.id, s.tokenHash]);
    return { ok: true };
  }

  // Para quitar el PIN olvidado del programa: la contraseña de la sesión.
  async function verificarClaveSesion(s, cuerpo) {
    return (await comprobarClave(s.usuario, String(cuerpo.clave || ''))) || { ok: true };
  }

  // ---------- Convertir una clave de licencia antigua en cuenta ----------
  // Pide la clave, el correo y una contraseña. Desde el equipo donde se
  // activó la clave (o si nunca se activó). El dueño (o una clave suelta)
  // crea su empresa; un empleado entra en la empresa de su dueño, que debe
  // haber creado su cuenta antes.
  function leerLicencia(clave) {
    if (!licenciasArchivo || !fs.existsSync(licenciasArchivo)) return null;
    const todo = JSON.parse(fs.readFileSync(licenciasArchivo, 'utf8') || '{}');
    if (!Object.prototype.hasOwnProperty.call(todo, clave)) return null;
    try { return JSON.parse(todo[clave]) || {}; } catch (err) { return {}; }
  }
  function permisosLicencia(r) {
    if (Array.isArray(r.modulos)) return limpiarPermisos(r.modulos);
    return r.plan === 'redactor' ? ['redactor', 'configuracion'] : null;
  }
  const appsLicencia = (r) => Array.isArray(r.modulos) ? limpiarApps(r.modulos) : r.plan === 'redactor' ? ['redactor'] : null;
  async function vincularLicencia(cuerpo) {
    const clave = texto(cuerpo.licencia, 80);
    const email = normalizarCorreo(cuerpo.email);
    const pass = String(cuerpo.clave || '');
    const equipo = texto(cuerpo.equipo, 120);
    if (!clave || !email || !equipo) return { ok: false, reason: 'missing_fields' };
    if (!correoValido(email)) return { ok: false, reason: 'bad_email' };
    if (pass.length < MIN_CLAVE) return { ok: false, reason: 'weak_password', min: MIN_CLAVE };
    const lic = leerLicencia(clave);
    if (!lic) return { ok: false, reason: 'invalid_key' };
    if (lic.suspendida) return { ok: false, reason: 'disabled' };
    if (lic.deviceId && lic.deviceId !== equipo) return { ok: false, reason: 'in_use_elsewhere' };
    if (await uno('SELECT 1 FROM licencias_vinculadas WHERE clave = $1', [clave])) return { ok: false, reason: 'already_linked' };
    if (await uno('SELECT 1 FROM usuarios WHERE email = $1', [email])) return { ok: false, reason: 'email_taken' };
    const rol = lic.rol === 'vendedor' ? 'vendedor' : 'admin';
    let empresaId;
    let usuarioRol = rol;
    let usuarioModulos = null;
    if (lic.owner) {
      const v = await uno('SELECT empresa_id FROM licencias_vinculadas WHERE clave = $1', [lic.owner]);
      if (!v) return { ok: false, reason: 'owner_not_linked' };
      empresaId = v.empresa_id;
      usuarioRol = '';
      usuarioModulos = permisosLicencia(lic);
    }
    const hash = await hashClave(pass);
    const u = await base.transaccion(async (db) => {
      if (!empresaId) {
        empresaId = nuevoId();
        await db.query('INSERT INTO empresas (id, nombre, modulos, max_usuarios) VALUES ($1, $2, $3, $4)',
          [empresaId, texto(cuerpo.empresa || lic.nombre || email, 80), JSON.stringify(appsLicencia(lic)),
            lic.rol === 'admin' ? Math.max(0, Number(lic.maxUsuarios) || 0) : 0]);
      }
      const id = nuevoId();
      await db.query(`INSERT INTO usuarios (id, empresa_id, email, nombre, clave, rol, modulos) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, empresaId, email, texto(cuerpo.nombre || lic.nombre, 80), hash, usuarioRol, JSON.stringify(usuarioModulos)]);
      await db.query('INSERT INTO licencias_vinculadas (clave, usuario_id, empresa_id) VALUES ($1, $2, $3)', [clave, id, empresaId]);
      return (await db.query('SELECT * FROM usuarios WHERE id = $1', [id])).rows[0];
    });
    const e = await uno('SELECT * FROM empresas WHERE id = $1', [empresaId]);
    const token = await abrirSesion(u, equipo, cuerpo.equipoNombre);
    return respuestaSesion(u, e, equipo, token);
  }

  // ---------- Administración ----------
  // El vendedor: todas las empresas y sus usuarios. El dueño (admin): los
  // usuarios de su empresa, con secciones dentro de las suyas.
  async function admin(s, cuerpo) {
    if (bloqueada(s)) return { ok: false, reason: 'forbidden' };
    const yo = s.usuario;
    const vendedor = yo.rol === 'vendedor';
    if (!vendedor && yo.rol !== 'admin') return { ok: false, reason: 'forbidden' };
    const accion = cuerpo.accion;

    if (accion === 'empresas-listar' && vendedor) {
      const r = await q(`SELECT e.*, (SELECT count(*) FROM usuarios u WHERE u.empresa_id = e.id) AS usuarios,
          (SELECT max(u.ultimo_ingreso) FROM usuarios u WHERE u.empresa_id = e.id) AS ultimo_ingreso,
          (SELECT count(*) FROM registros r WHERE r.empresa_id = e.id AND NOT r.borrado) AS registros
        FROM empresas e ORDER BY e.nombre`);
      return { ok: true, empresas: r.rows.map(e => Object.assign(publicoEmpresa(e), { usuarios: Number(e.usuarios), registros: Number(e.registros), ultimoIngreso: e.ultimo_ingreso })) };
    }
    if (accion === 'empresa-crear' && vendedor) {
      const email = normalizarCorreo(cuerpo.email);
      if (!correoValido(email)) return { ok: false, reason: 'bad_email' };
      if (await uno('SELECT 1 FROM usuarios WHERE email = $1', [email])) return { ok: false, reason: 'email_taken' };
      const temporal = claveTemporal();
      const hash = await hashClave(temporal);
      const ids = await base.transaccion(async (db) => {
        const e = nuevoId(), u = nuevoId();
        await db.query('INSERT INTO empresas (id, nombre, modulos, max_usuarios, max_equipos, notas) VALUES ($1, $2, $3, $4, $5, $6)',
          [e, texto(cuerpo.nombre, 80) || email, JSON.stringify(limpiarApps(cuerpo.modulos)), entero(cuerpo.maxUsuarios, 0, 500),
            cuerpo.maxEquipos ? entero(cuerpo.maxEquipos, 1, 500) : null, texto(cuerpo.notas, 500)]);
        await db.query('INSERT INTO usuarios (id, empresa_id, email, nombre, clave, debe_cambiar, rol) VALUES ($1, $2, $3, $4, $5, true, $6)',
          [u, e, email, texto(cuerpo.nombreUsuario, 80), hash, 'admin']);
        return { e, u };
      });
      const e = await uno('SELECT * FROM empresas WHERE id = $1', [ids.e]);
      return { ok: true, empresa: publicoEmpresa(e), email, claveTemporal: temporal };
    }
    if (accion === 'empresa-guardar' && vendedor) {
      const e = await uno('SELECT * FROM empresas WHERE id = $1', [cuerpo.id]);
      if (!e) return { ok: false, reason: 'not_found' };
      const n = {
        nombre: 'nombre' in cuerpo ? texto(cuerpo.nombre, 80) || e.nombre : e.nombre,
        modulos: 'modulos' in cuerpo ? limpiarApps(cuerpo.modulos) : e.modulos,
        max_usuarios: 'maxUsuarios' in cuerpo ? entero(cuerpo.maxUsuarios, 0, 500) : e.max_usuarios,
        max_equipos: 'maxEquipos' in cuerpo ? (cuerpo.maxEquipos ? entero(cuerpo.maxEquipos, 1, 500) : null) : e.max_equipos,
        suspendida: 'suspendida' in cuerpo ? !!cuerpo.suspendida : e.suspendida,
        notas: 'notas' in cuerpo ? texto(cuerpo.notas, 500) : e.notas
      };
      await q('UPDATE empresas SET nombre=$2, modulos=$3, max_usuarios=$4, max_equipos=$5, suspendida=$6, notas=$7 WHERE id=$1',
        [e.id, n.nombre, JSON.stringify(n.modulos), n.max_usuarios, n.max_equipos, n.suspendida, n.notas]);
      return { ok: true, empresa: publicoEmpresa(await uno('SELECT * FROM empresas WHERE id = $1', [e.id])) };
    }
    if (accion === 'empresa-borrar' && vendedor) {
      const r = await q(`DELETE FROM empresas e
        WHERE e.id = $1
          AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.empresa_id = e.id AND u.rol = 'vendedor')
        RETURNING e.id`, [cuerpo.id]);
      if (r.rowCount) return { ok: true };
      const existe = await uno('SELECT 1 FROM empresas WHERE id = $1', [cuerpo.id]);
      return { ok: false, reason: existe ? 'forbidden' : 'not_found' };
    }

    // Usuarios: de su empresa (dueño) o de la indicada (vendedor).
    const empresaId = vendedor && cuerpo.empresaId ? cuerpo.empresaId : yo.empresa_id;
    const emp = await uno('SELECT * FROM empresas WHERE id = $1', [empresaId]);
    if (!emp) return { ok: false, reason: 'not_found' };
    // Permisos que se pueden dar: los de los módulos de la empresa.
    const tope = permisosDeApps(appsDe(emp));
    // Sin lista = todo lo de los módulos de la empresa.
    const limitar = (lista) => { const m = limpiarPermisos(lista); return m ? m.filter(p => tope.includes(p)) : null; };
    const delaEmpresa = async (id) => {
      const u = await uno('SELECT * FROM usuarios WHERE id = $1 AND empresa_id = $2', [id, empresaId]);
      // Un dueño no se administra a sí mismo ni al vendedor.
      if (!u || (!vendedor && (u.id === yo.id || u.rol === 'vendedor'))) return null;
      return u;
    };

    if (accion === 'usuarios-listar') {
      const r = await q(`SELECT u.*, (SELECT count(*) FROM sesiones s WHERE s.usuario_id = u.id AND s.expira > now()) AS sesiones
        FROM usuarios u WHERE u.empresa_id = $1 ORDER BY u.rol = 'admin' DESC, u.nombre, u.email`, [empresaId]);
      return { ok: true, empresa: publicoEmpresa(emp), tope, maxUsuarios: emp.max_usuarios, yo: yo.id,
        usuarios: r.rows.map(u => Object.assign(publicoUsuario(u, emp), { sesiones: Number(u.sesiones) })) };
    }
    if (accion === 'usuario-crear') {
      const email = normalizarCorreo(cuerpo.email);
      if (!correoValido(email)) return { ok: false, reason: 'bad_email' };
      if (await uno('SELECT 1 FROM usuarios WHERE email = $1', [email])) return { ok: false, reason: 'email_taken' };
      const n = Number((await uno("SELECT count(*) AS n FROM usuarios WHERE empresa_id = $1 AND rol <> 'admin' AND rol <> 'vendedor'", [empresaId])).n);
      if (!vendedor && n >= emp.max_usuarios) return { ok: false, reason: 'limit_reached', max: emp.max_usuarios };
      const temporal = claveTemporal();
      const id = nuevoId();
      const rol = vendedor && cuerpo.rol === 'admin' ? 'admin' : '';
      await q('INSERT INTO usuarios (id, empresa_id, email, nombre, clave, debe_cambiar, rol, modulos) VALUES ($1, $2, $3, $4, $5, true, $6, $7)',
        [id, empresaId, email, texto(cuerpo.nombre, 80), await hashClave(temporal), rol, JSON.stringify(rol ? null : limitar(cuerpo.modulos))]);
      return { ok: true, usuario: publicoUsuario(await uno('SELECT * FROM usuarios WHERE id = $1', [id]), emp), claveTemporal: temporal };
    }
    if (accion === 'usuario-guardar') {
      const u = await delaEmpresa(cuerpo.id);
      if (!u) return { ok: false, reason: 'forbidden' };
      const nombre = 'nombre' in cuerpo ? texto(cuerpo.nombre, 80) : u.nombre;
      const modulos = 'modulos' in cuerpo ? limitar(cuerpo.modulos) : u.modulos;
      const suspendido = 'suspendido' in cuerpo ? !!cuerpo.suspendido : u.suspendido;
      const rol = vendedor && 'rol' in cuerpo && u.rol !== 'vendedor' ? (cuerpo.rol === 'admin' ? 'admin' : '') : u.rol;
      await q('UPDATE usuarios SET nombre=$2, modulos=$3, suspendido=$4, rol=$5 WHERE id=$1', [u.id, nombre, JSON.stringify(modulos), suspendido, rol]);
      if (suspendido) await q('DELETE FROM sesiones WHERE usuario_id = $1', [u.id]);
      return { ok: true, usuario: publicoUsuario(await uno('SELECT * FROM usuarios WHERE id = $1', [u.id]), emp) };
    }
    if (accion === 'usuario-clave') {
      const u = await delaEmpresa(cuerpo.id);
      if (!u) return { ok: false, reason: 'forbidden' };
      const temporal = claveTemporal();
      await q('UPDATE usuarios SET clave = $2, debe_cambiar = true, fallos = 0, bloqueado_hasta = NULL WHERE id = $1', [u.id, await hashClave(temporal)]);
      await q('DELETE FROM sesiones WHERE usuario_id = $1', [u.id]);
      return { ok: true, claveTemporal: temporal };
    }
    if (accion === 'usuario-cerrar-sesiones') {
      const u = await delaEmpresa(cuerpo.id);
      if (!u) return { ok: false, reason: 'forbidden' };
      await q('DELETE FROM sesiones WHERE usuario_id = $1', [u.id]);
      return { ok: true };
    }
    if (accion === 'usuario-borrar') {
      const u = await delaEmpresa(cuerpo.id);
      if (!u || u.rol === 'admin') return { ok: false, reason: 'forbidden' };
      await q('DELETE FROM usuarios WHERE id = $1', [u.id]);
      return { ok: true };
    }
    return { ok: false, reason: 'bad_request' };
  }

  return { cargarSesion, bloqueada, entrar, sesion, salir, cambiarClave, verificarClaveSesion, vincularLicencia, admin, PERMISOS };
}

function entero(v, min, max) { return Math.max(min, Math.min(max, Math.floor(Number(v) || 0))); }
