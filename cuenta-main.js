// ---------------------------------------------------------------
// Cuenta y sincronización (proceso principal).
//
// El programa entra con correo y contraseña en el servidor de cuentas
// (servidor-cuentas/). La sesión se guarda cifrada con safeStorage (DPAPI
// en Windows) y nunca llega a la ventana: aquí se hacen las llamadas al
// servidor con ella.
//
// Datos por cuenta: el archivo de datos (renthouse-datos.json) es siempre
// el de la empresa con la que se entró. Si en el mismo equipo entra otra
// empresa, el archivo de la anterior se aparta en cuentas/<empresa>/ y se
// trae el de la nueva (o empieza vacío y se descarga del servidor).
//
// Estado de sincronización (renthouse-sync.json):
//   { empresaId, rev, base: { colección: { id: registro } }, migrar }
//   base es cómo quedó cada registro la última vez que se sincronizó.
// ---------------------------------------------------------------
const fs = require('fs');
const path = require('path');

const URL_CUENTAS = 'https://cuentas.162-35-18-189.sslip.io';
const TIEMPO_LIMITE = 30000;

module.exports = function iniciarCuenta({ app, ipcMain, safeStorage, writeLog, dataFilePath, dataBackupPath }) {
  // Las pruebas usan su propio servidor; la app instalada, siempre el real.
  const URL = (!app.isPackaged && process.env.RC_CUENTAS_URL) || URL_CUENTAS;
  const dir = app.getPath('userData');
  const archivoCuenta = path.join(dir, 'renthouse-cuenta.json');
  const archivoSync = path.join(dir, 'renthouse-sync.json');
  const carpetaCuentas = path.join(dir, 'cuentas');

  const leerJson = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (err) { return def; } };
  function escribirJson(f, datos) {
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(datos), 'utf8');
    fs.renameSync(tmp, f);
  }

  // ---------- Sesión guardada ----------
  function cifrar(texto) {
    if (safeStorage.isEncryptionAvailable()) return { c: safeStorage.encryptString(texto).toString('base64') };
    return { p: texto }; // equipos sin cifrado del sistema (raro en Windows)
  }
  function descifrar(v) {
    try {
      if (v && v.c) return safeStorage.decryptString(Buffer.from(v.c, 'base64'));
      if (v && v.p) return v.p;
    } catch (err) { writeLog('Cuenta: no se pudo descifrar la sesión:', err.message); }
    return '';
  }
  const leerCuenta = () => leerJson(archivoCuenta, null);
  const sesion = () => { const c = leerCuenta(); return c ? descifrar(c.sesion) : ''; };

  async function llamar(ruta, cuerpo, conSesion) {
    const headers = { 'Content-Type': 'application/json' };
    if (conSesion) {
      const s = sesion();
      if (!s) return { ok: false, reason: 'session_expired' };
      headers.Authorization = 'Bearer ' + s;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIEMPO_LIMITE);
    try {
      const r = await fetch(URL + ruta, { method: 'POST', headers, body: JSON.stringify(cuerpo || {}), signal: ctrl.signal });
      if ([502, 503, 504].includes(r.status)) return { ok: false, reason: 'offline', status: r.status };
      const j = await r.json().catch(() => ({ ok: false, reason: 'bad_response' }));
      if (!j || typeof j !== 'object' || Array.isArray(j) || typeof j.ok !== 'boolean' ||
          (!j.ok && typeof j.reason !== 'string')) {
        return { ok: false, reason: 'bad_response', status: r.status };
      }
      if (r.status === 401) {
        // La sesión ya no vale (cerrada, suspendida o vencida): se olvida.
        const c = leerCuenta();
        if (c) { delete c.sesion; escribirJson(archivoCuenta, c); }
      }
      return j;
    } catch (err) {
      return { ok: false, reason: 'offline', detalle: err.message };
    } finally {
      clearTimeout(t);
    }
  }

  // ---------- Datos de cada empresa en este equipo ----------
  // Antes de entrar con otra empresa, aparta los datos de la anterior.
  function cambiarDeEmpresa(empresaId) {
    const estado = leerJson(archivoSync, null);
    if (estado && estado.empresaId === empresaId) return { cambio: false };
    if (!estado) {
      // Primera cuenta en este equipo: los datos que ya había se suben
      // (con una copia de respaldo por si acaso).
      if (fs.existsSync(dataFilePath)) {
        fs.mkdirSync(carpetaCuentas, { recursive: true });
        fs.copyFileSync(dataFilePath, path.join(carpetaCuentas, 'antes-de-la-cuenta-' + new Date().toISOString().slice(0, 10) + '.json'));
      }
      escribirJson(archivoSync, { empresaId, rev: 0, base: {}, migrar: fs.existsSync(dataFilePath) });
      return { cambio: false, migrar: fs.existsSync(dataFilePath) };
    }
    // Otra empresa: guarda la anterior y trae (o empieza) la nueva.
    const anterior = path.join(carpetaCuentas, String(estado.empresaId));
    fs.mkdirSync(anterior, { recursive: true });
    if (fs.existsSync(dataFilePath)) fs.renameSync(dataFilePath, path.join(anterior, 'datos.json'));
    if (fs.existsSync(dataBackupPath)) fs.rmSync(dataBackupPath, { force: true });
    escribirJson(path.join(anterior, 'sync.json'), estado);
    const nueva = path.join(carpetaCuentas, String(empresaId));
    if (fs.existsSync(path.join(nueva, 'datos.json'))) fs.renameSync(path.join(nueva, 'datos.json'), dataFilePath);
    const estadoNuevo = leerJson(path.join(nueva, 'sync.json'), null);
    escribirJson(archivoSync, estadoNuevo && estadoNuevo.empresaId === empresaId ? estadoNuevo : { empresaId, rev: 0, base: {} });
    writeLog('Cuenta: cambio de empresa en este equipo (' + estado.empresaId + ' -> ' + empresaId + ')');
    return { cambio: true };
  }

  // Guarda la sesión y lo que hace falta para abrir sin internet.
  function guardarSesion(r, extra) {
    const c = Object.assign({}, leerCuenta() || {}, extra || {}, {
      email: r.usuario.email, usuario: r.usuario, empresa: r.empresa, licencia: r.licencia, renovada: new Date().toISOString()
    });
    if (r.sesion) c.sesion = cifrar(r.sesion);
    escribirJson(archivoCuenta, c);
  }
  function sinSecretos(r) {
    const copia = Object.assign({}, r);
    delete copia.sesion;
    return copia;
  }

  ipcMain.handle('rc-cuenta-estado', () => {
    const c = leerCuenta();
    if (!c || !c.email) return { conectada: false, servidor: URL };
    return { conectada: !!sesion(), email: c.email, usuario: c.usuario, empresa: c.empresa, licencia: c.licencia, renovada: c.renovada, servidor: URL };
  });

  async function despuesDeEntrar(r, equipo) {
    if (!r || !r.ok) return r;
    const emp = cambiarDeEmpresa(r.empresa.id);
    guardarSesion(r, { equipo });
    writeLog('Cuenta: sesión iniciada (' + r.usuario.email + ')');
    return Object.assign(sinSecretos(r), { cambioDeEmpresa: emp.cambio, migrar: !!emp.migrar });
  }
  ipcMain.handle('rc-cuenta-entrar', async (e, d) => despuesDeEntrar(await llamar('/cuenta/entrar', {
    email: d.email, clave: d.clave, equipo: d.equipo, equipoNombre: require('os').hostname()
  }), d.equipo));
  ipcMain.handle('rc-cuenta-vincular', async (e, d) => despuesDeEntrar(await llamar('/cuenta/vincular-licencia', {
    licencia: d.licencia, email: d.email, clave: d.clave, nombre: d.nombre, empresa: d.empresa, equipo: d.equipo, equipoNombre: require('os').hostname()
  }), d.equipo));
  // Renueva secciones y token (al abrir, si hay internet).
  ipcMain.handle('rc-cuenta-sesion', async () => {
    const r = await llamar('/cuenta/sesion', {}, true);
    if (r && r.ok) guardarSesion(r);
    return sinSecretos(r || {});
  });
  ipcMain.handle('rc-cuenta-salir', async () => {
    await llamar('/cuenta/salir', {}, true);
    const c = leerCuenta();
    if (c) { delete c.sesion; delete c.licencia; escribirJson(archivoCuenta, c); }
    writeLog('Cuenta: sesión cerrada');
    return { ok: true };
  });
  ipcMain.handle('rc-cuenta-cambiar-clave', async (e, d) => {
    const r = await llamar('/cuenta/cambiar-clave', { actual: d.actual, nueva: d.nueva }, true);
    if (r && r.ok) {
      const c = leerCuenta();
      if (c && c.usuario) { c.usuario.debeCambiar = false; escribirJson(archivoCuenta, c); }
    }
    return r;
  });
  ipcMain.handle('rc-cuenta-verificar-clave', async (e, d) => llamar('/cuenta/verificar-clave', { clave: d && d.clave }, true));
  ipcMain.handle('rc-cuenta-admin', async (e, d) => llamar('/admin', d || {}, true));

  // ---------- Sincronización ----------
  ipcMain.handle('rc-sync', async (e, d) => llamar('/sync', { rev: d.rev, cambios: d.cambios }, true));
  ipcMain.handle('rc-sync-estado', () => leerJson(archivoSync, null));
  ipcMain.handle('rc-sync-estado-guardar', (e, estado) => {
    try {
      const actual = leerJson(archivoSync, null);
      // Nunca se guarda el estado de otra empresa encima.
      if (actual && estado && actual.empresaId !== estado.empresaId) return { ok: false, error: 'otra-empresa' };
      escribirJson(archivoSync, estado);
      return { ok: true };
    } catch (err) {
      writeLog('rc-sync-estado-guardar ERROR:', err);
      return { ok: false, error: err.message };
    }
  });
};
