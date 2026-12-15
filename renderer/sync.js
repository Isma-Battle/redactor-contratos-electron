(function(){
  // ---------------------------------------------------------------
  // Sincronización con la cuenta (servidor-cuentas/sync.mjs).
  //
  // El programa sigue trabajando con su archivo local (funciona sin
  // internet). Cada vez que se guarda algo, y cada 20 segundos, se envía
  // al servidor lo que cambió desde la última sincronización y se recibe
  // lo que cambiaron los otros equipos de la misma cuenta.
  //
  // "base" es cómo quedó cada registro la última vez: un registro distinto
  // de su base se envía; uno que está en la base pero ya no en los datos,
  // se borra. Lo que llega del servidor se aplica sobre el mismo objeto
  // (así una ventana de edición abierta no queda apuntando a una copia).
  // Si un registro cambió aquí mientras viajaba la petición, gana lo de
  // aquí y se envía en la siguiente vuelta.
  //
  // Seguridad: nunca se sincroniza si los datos locales no cargaron bien, y
  // si de golpe se van a borrar muchos registros se pregunta antes.
  // ---------------------------------------------------------------
  const G = window.rcGestion;
  if (!G || !window.rcCuenta) return;
  const ui = window.rcUI;

  const COLECCIONES = ['propietarios', 'edificios', 'unidades', 'inquilinos', 'contratos', 'pagos', 'gastos', 'liquidaciones', 'reparaciones', 'actas',
    'clientes', 'casos', 'eventos', 'productos', 'ventas', 'compras', 'proveedores', 'apclientes', 'apdevoluciones', 'apturnos'];
  const GRUPO = { clientes: 'legal', casos: 'legal', eventos: 'legal', productos: 'tienda', ventas: 'tienda', compras: 'tienda', proveedores: 'tienda',
    apclientes: 'tienda', apdevoluciones: 'tienda', apturnos: 'tienda' };
  const VISTAS_GRUPO = {
    alquiler: ['resumen', 'propietarios', 'edificios', 'unidades', 'inquilinos', 'contratos', 'mantenimiento', 'cobros', 'gastos', 'liquidaciones', 'balance', 'reportes', 'redactor', 'agenda'],
    legal: ['clientes', 'casos', 'agenda', 'redactor'],
    tienda: ['tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores']
  };
  const TIENDA = VISTAS_GRUPO.tienda;
  // Ajustes que son de cada computadora y no se comparten.
  const AJUSTES_LOCALES = ['tiendaImpresora'];
  const LOTE = 400;
  const CADA_MS = 20000;
  const BORRADO_MASIVO = 25;

  let estado = null;          // { empresaId, rev, base, migrar }
  let empresaId = null;
  let activo = false, corriendo = false, otraVez = false, pausada = false;
  let ultimo = { cuando: null, error: null, pendientes: 0 };
  let timer = null, reintento = 0;

  // ¿Qué colecciones puede sincronizar? (igual que el servidor)
  function permitidas(){
    const p = window.rcPermisos || {};
    if (p.rol === 'vendedor') return COLECCIONES.slice();
    const m = p.modulos || Object.values(VISTAS_GRUPO).flat().filter(v => !TIENDA.includes(v));
    const grupos = new Set(Object.keys(VISTAS_GRUPO).filter(g => VISTAS_GRUPO[g].some(v => m.includes(v))));
    return COLECCIONES.filter(c => grupos.has(GRUPO[c] || 'alquiler'));
  }
  // JSON con las claves ordenadas: el servidor (PostgreSQL) no conserva el
  // orden, y dos registros iguales deben verse iguales.
  function canon(v){
    if (Array.isArray(v)) return '[' + v.map(x => x === undefined ? 'null' : canon(x)).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  const ajustesCompartidos = (a) => { const r = Object.assign({}, a || {}); AJUSTES_LOCALES.forEach(k => delete r[k]); return r; };

  // Foto de los datos: { colección: { id: JSON } }
  function foto(){
    const db = G.db;
    const f = {};
    permitidas().forEach(c => {
      f[c] = {};
      (db[c] || []).forEach(r => { if (r && r.id) f[c][r.id] = canon(r); });
    });
    f._ajustes = { ajustes: canon(ajustesCompartidos(db.ajustes)) };
    return f;
  }
  function diferencias(f){
    const cambios = [];
    const base = estado.base;
    Object.keys(f).forEach(c => {
      const b = base[c] || {};
      Object.entries(f[c]).forEach(([id, txt]) => {
        if (b[id] === undefined || canon(b[id]) !== txt) cambios.push({ c, id, base: b[id] === undefined ? null : b[id], datos: JSON.parse(txt) });
      });
      Object.keys(b).forEach(id => { if (f[c][id] === undefined) cambios.push({ c, id, base: b[id], datos: null }); });
    });
    return cambios;
  }

  // Aplica un registro que llegó del servidor sobre los datos locales.
  function aplicar(c, id, datos){
    const db = G.db;
    if (c === '_ajustes') {
      const locales = {};
      AJUSTES_LOCALES.forEach(k => { if (db.ajustes && k in db.ajustes) locales[k] = db.ajustes[k]; });
      const nuevo = Object.assign({}, datos || {}, locales);
      Object.keys(db.ajustes).forEach(k => { if (!(k in nuevo)) delete db.ajustes[k]; });
      Object.assign(db.ajustes, nuevo);
      return;
    }
    if (!Array.isArray(db[c])) db[c] = [];
    const i = db[c].findIndex(r => r && r.id === id);
    if (datos === null) { if (i >= 0) db[c].splice(i, 1); return; }
    const copia = JSON.parse(JSON.stringify(datos));
    if (i < 0) { db[c].push(copia); return; }
    const obj = db[c][i];
    Object.keys(obj).forEach(k => { if (!(k in copia)) delete obj[k]; });
    Object.assign(obj, copia);
  }

  const hayVentanaAbierta = () => !!document.querySelector('.overlay.show, .ap-overlay');
  let redibujar = false;
  function redibujarCuandoSePueda(){
    if (!redibujar) return;
    if (hayVentanaAbierta()) { setTimeout(redibujarCuandoSePueda, 1500); return; }
    redibujar = false;
    G.renderActive();
  }

  async function guardarEstado(){
    const r = await window.rcCuenta.syncGuardar(estado);
    if (!r || !r.ok) throw new Error('no se pudo guardar el estado (' + ((r && r.error) || '?') + ')');
  }

  async function ciclo(){
    if (!activo || pausada) return;
    if (corriendo) { otraVez = true; return; }
    corriendo = true;
    let aplicados = false;
    try {
      for (let vuelta = 0; vuelta < 50; vuelta++) {
        otraVez = false;
        const f = foto();
        let cambios = diferencias(f);
        // Protección: muchos borrados de golpe (p. ej. datos que no cargaron).
        const borrados = cambios.filter(x => x.datos === null && x.c !== '_ajustes').length;
        if (borrados >= BORRADO_MASIVO && !estado.borradoConfirmado) {
          pausada = true;
          mostrarEstado();
          const ok = await ui.showConfirmDialog('Se van a borrar ' + borrados + ' registros de tu cuenta en el servidor (también en tus otros equipos). ' +
            '¿Es correcto? Si no lo esperabas, pulsa Cancelar y revisa tus datos: la sincronización queda en pausa.', 'Sincronización');
          if (!ok) { ultimo.error = 'En pausa: se iban a borrar ' + borrados + ' registros.'; return; }
          pausada = false;
          estado.borradoConfirmado = true;
        }
        const total = cambios.length;
        if (cambios.length > LOTE) cambios = cambios.slice(0, LOTE);
        ultimo.pendientes = total;
        mostrarEstado(true);
        const r = await window.rcCuenta.sync({ rev: estado.rev, cambios });
        if (!r || !r.ok) {
          const reason = r && r.reason;
          if (reason === 'rev_ahead') { estado.rev = 0; continue; }
          if (reason === 'session_expired' || reason === 'disabled') { detener(); if (window.rcCuentaRenovar) window.rcCuentaRenovar(); return; }
          ultimo.error = reason === 'offline' ? 'Sin conexión' : 'Error al sincronizar (' + (reason || 'sin respuesta') + (r && r.detalle ? ': ' + r.detalle : '') + ')';
          if (reason === 'bad_change' && window.rcLicencia && window.rcLicencia.registrar) window.rcLicencia.registrar('Sync: cambio rechazado ' + JSON.stringify({ c: r.c, id: r.id, detalle: r.detalle }));
          reintento = Math.min(reintento + 1, 6);
          return;
        }
        reintento = 0;
        delete estado.borradoConfirmado;
        // Lo enviado ya es la nueva base (y si el servidor lo combinó, llega abajo).
        cambios.forEach(ch => {
          estado.base[ch.c] = estado.base[ch.c] || {};
          if (ch.datos === null) delete estado.base[ch.c][ch.id]; else estado.base[ch.c][ch.id] = ch.datos;
        });
        const ahora = foto();
        for (const x of r.cambios || []) {
          estado.base[x.c] = estado.base[x.c] || {};
          if (x.datos === null) delete estado.base[x.c][x.id]; else estado.base[x.c][x.id] = x.datos;
          // Si aquí cambió mientras tanto, gana lo de aquí (se envía después).
          const antes = (f[x.c] || {})[x.id], hoy = (ahora[x.c] || {})[x.id];
          if (antes !== hoy) continue;
          const nuevo = x.datos === null ? undefined : canon(x.c === '_ajustes' ? ajustesCompartidos(x.datos) : x.datos);
          if (nuevo === hoy) continue;
          aplicar(x.c, x.id, x.datos);
          aplicados = true;
        }
        estado.rev = r.rev;
        delete estado.migrar;
        if (aplicados) {
          aplicandoRemoto = true;
          try { await G.persist(); } finally { aplicandoRemoto = false; }
        }
        await guardarEstado();
        ultimo = { cuando: new Date(), error: null, pendientes: Math.max(0, total - cambios.length) };
        if (!r.mas && total <= LOTE && !otraVez) break;
      }
    } catch (err) {
      ultimo.error = 'Error al sincronizar (' + err.message + ')';
      if (window.rcLicencia && window.rcLicencia.registrar) window.rcLicencia.registrar('Sync: ' + err.message);
    } finally {
      corriendo = false;
      mostrarEstado();
      if (aplicados) { redibujar = true; redibujarCuandoSePueda(); }
      programar();
    }
  }

  function programar(ms){
    clearTimeout(timer);
    if (!activo) return;
    timer = setTimeout(ciclo, ms != null ? ms : reintento ? Math.min(CADA_MS * Math.pow(2, reintento - 1), 5 * 60000) : CADA_MS);
  }
  function detener(){ activo = false; clearTimeout(timer); mostrarEstado(); }

  // Guardado local -> sincronizar enseguida (agrupando ráfagas).
  let aplicandoRemoto = false, espera = null;
  document.addEventListener('rc-datos-guardados', () => {
    if (!activo || aplicandoRemoto) return;
    clearTimeout(espera);
    espera = setTimeout(ciclo, 1500);
  });
  window.addEventListener('online', () => { reintento = 0; programar(500); });
  document.addEventListener('rc-cuenta-cerrada', detener);

  async function empezar(cuenta){
    if (!cuenta || !cuenta.empresa) return;
    await G.datosListos;
    if (G.cargaFallida()) { ultimo.error = 'Los datos locales no se pudieron leer: no se sincroniza.'; mostrarEstado(); return; }
    if (activo && empresaId === cuenta.empresa.id) { programar(200); return; }
    estado = await window.rcCuenta.syncEstado();
    if (!estado || estado.empresaId !== cuenta.empresa.id) {
      // El proceso principal prepara el estado al entrar; si no está, empieza de cero.
      estado = { empresaId: cuenta.empresa.id, rev: 0, base: {} };
    }
    estado.base = estado.base || {};
    empresaId = cuenta.empresa.id;
    activo = true;
    if (estado.migrar) ultimo.error = null;
    programar(300);
  }
  document.addEventListener('rc-cuenta', (e) => empezar(e.detail));
  if (window.rcCuentaActual) empezar(window.rcCuentaActual);

  // ---------- Estado visible (menú lateral) ----------
  function mostrarEstado(enCurso){
    const el = document.getElementById('syncStatus');
    if (!el) return;
    el.hidden = !activo && !ultimo.error;
    const txt = document.getElementById('syncStatusText');
    let t, clase;
    if (pausada) { t = 'En pausa'; clase = 'warn'; }
    else if (enCurso || corriendo) { t = 'Sincronizando...'; clase = ''; }
    else if (ultimo.error) { t = ultimo.error + (ultimo.pendientes ? ' · ' + ultimo.pendientes + ' cambios por enviar' : ''); clase = ultimo.error === 'Sin conexión' ? 'warn' : 'err'; }
    else if (ultimo.cuando) { t = 'Al día · ' + ultimo.cuando.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); clase = 'ok'; }
    else { t = 'Conectando...'; clase = ''; }
    txt.textContent = t;
    el.dataset.estado = clase;
    el.title = (window.rcCuentaActual && window.rcCuentaActual.email ? window.rcCuentaActual.email + ' · ' : '') + 'Sincronizar ahora';
  }
  const btn = document.getElementById('syncStatus');
  if (btn) btn.addEventListener('click', () => { if (pausada) { pausada = false; estado.borradoConfirmado = false; } reintento = 0; ciclo(); });

  window.rcSync = {
    ahora: () => { reintento = 0; return ciclo(); },
    estado: () => ({ activo, corriendo, pausada, rev: estado && estado.rev, ...ultimo }),
    detener
  };
})();
