// ---------------------------------------------------------------
// Prueba de extremo a extremo de CIBORA.
//
//   npm run test:e2e
//
// Arranca el main.js real con una carpeta de datos y una carpeta de
// trabajo temporales (no toca tus datos), sin mostrar la ventana, y
// recorre la aplicación con clics simulados (pasos.js). Todo lo que
// saldría de la aplicación se intercepta: impresión, diálogos de
// archivos, WhatsApp/correo. Termina con código 1 si algo falla.
//
// Nota: si la terminal tiene ELECTRON_RUN_AS_NODE=1 (por ejemplo, la de
// algunos editores), quítala antes:  set ELECTRON_RUN_AS_NODE=
// ---------------------------------------------------------------
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PROJECT = path.join(__dirname, '..', '..');
const TMP = path.join(os.tmpdir(), 'renthouse-e2e');
const userData = path.join(TMP, 'userdata');
const workDir = path.join(TMP, 'trabajo');
const fixtures = path.join(TMP, 'fixtures');

fs.rmSync(TMP, { recursive: true, force: true });
[userData, workDir, fixtures].forEach(d => fs.mkdirSync(d, { recursive: true }));
app.setPath('userData', userData);
// La carpeta de trabajo ya "elegida" (el diálogo no se puede usar aquí).
fs.writeFileSync(path.join(userData, 'renthouse-config.json'), JSON.stringify({ workFolder: workDir }));
fs.writeFileSync(path.join(fixtures, 'cedula-escaneada.txt'), 'archivo de prueba');
// Índice del listado DGII que dejaron versiones anteriores: se borra al iniciar.
fs.mkdirSync(path.join(userData, 'dgii'), { recursive: true });
fs.writeFileSync(path.join(userData, 'dgii', 'info.json'), '{}');

BrowserWindow.prototype.show = function () {};
BrowserWindow.prototype.maximize = function () {};

const results = [];
const check = (label, ok) => results.push((ok ? 'OK   ' : 'FALLA') + ' ' + label);
const errors = [];

let ventanaPrincipal = null;
app.on('browser-window-created', (_e, win) => {
  if (ventanaPrincipal) return; // p. ej. la ventana oculta que genera los PDF
  ventanaPrincipal = win;
  win.webContents.on('console-message', (_ev, level, message, line, source) => {
    if (level >= 2 && !/Security Warning/.test(message)) errors.push(`[consola] ${message} (${source}:${line})`);
  });
  win.webContents.once('did-finish-load', async () => {
    try {
      const steps = fs.readFileSync(path.join(__dirname, 'pasos.js'), 'utf8');
      const result = await win.webContents.executeJavaScript(steps);
      results.push(...result.log);
    } catch (err) {
      check('los pasos terminan sin excepción (' + (err && err.message ? err.message : err) + ')', false);
    }
    // Si los pasos se cortaron, faltarán archivos: que eso no oculte los resultados.
    try { verificarArchivos(); } catch (err) { check('comprobación de archivos (' + err.message + ')', false); }
    finalizar();
  });
});

// Servidor de correo simulado: nodemailer no sale a internet; la contraseña
// "malamala" se rechaza como en Gmail y lo enviado se guarda para comprobarlo.
// Licencias: clave de firma de prueba (la app la usa en vez de licencia-publica.pem
// porque no está empaquetada).
const claveLicencia = require('crypto').generateKeyPairSync('ed25519');
process.env.RC_LICENCIA_CLAVE_PUBLICA = claveLicencia.publicKey.export({ type: 'spki', format: 'pem' });
const firmarLicencia = (datos) => {
  const bytes = Buffer.from(JSON.stringify(datos));
  return bytes.toString('base64url') + '.' + require('crypto').sign(null, bytes, claveLicencia.privateKey).toString('base64url');
};

// Servidor de cuentas simulado (servidor-cuentas/ tiene sus propias
// pruebas): usuarios de una empresa, sesiones, administración y una
// sincronización que guarda lo que recibe. Los pasos lo controlan con la
// clave de licencia "__prueba" (ruta pública): caído, ver las llamadas...
process.env.RC_CUENTAS_URL = 'http://cuentas.prueba';
const APPS_SIM = {
  alquileres: ['resumen', 'propietarios', 'edificios', 'unidades', 'inquilinos', 'contratos', 'mantenimiento'],
  finanzas: ['cobros', 'gastos', 'liquidaciones', 'balance', 'reportes'],
  legal: ['clientes', 'casos', 'agenda'],
  autopartes: ['tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores',
    'ap-descuentos', 'ap-precios', 'ap-credito', 'ap-anular', 'ap-devoluciones', 'ap-costos', 'ap-ajustes', 'ap-cuadre', 'ap-tienda'],
  redactor: ['redactor']
};
const cuentasSim = {
  // Módulos de la empresa (como en servidor-cuentas/src/modulos.mjs).
  empresa: { id: 'emp-prueba', nombre: 'Bufete de prueba', modulos: ['legal', 'redactor'], maxUsuarios: 2, maxEquipos: 0, notas: '', deleted: false },
  usuarios: [
    { id: 'u-red', email: 'redactor@prueba.do', nombre: 'Solo redactor', clave: 'clave-redactor', rol: '', modulos: ['redactor', 'configuracion'] },
    { id: 'u-comp', email: 'completo@prueba.do', nombre: 'Gestión completa', clave: 'clave-completo', rol: '', modulos: null },
    { id: 'u-lim', email: 'limitado@prueba.do', nombre: 'Legal', clave: 'clave-limitado', rol: '', modulos: ['casos', 'agenda', 'redactor', 'configuracion'] },
    { id: 'u-tienda', email: 'tienda@prueba.do', nombre: 'Caja', clave: 'clave-tienda', rol: '', modulos: ['tablero', 'caja', 'ventas', 'inventario', 'configuracion', 'ap-descuentos'] },
    { id: 'u-vend', email: 'vendedor@prueba.do', nombre: 'Yo', clave: 'clave-vendedor', rol: 'vendedor', modulos: null },
    { id: 'u-adm', email: 'admin@prueba.do', nombre: 'Dueña', clave: 'clave-admin', rol: 'admin', modulos: ['clientes', 'casos', 'agenda', 'redactor', 'configuracion'] },
    { id: 'u-temp', email: 'nueva@prueba.do', nombre: 'Recepción', clave: 'temp-1234-abcd', rol: '', modulos: ['agenda', 'redactor'], debeCambiar: true },
    // Tokens que la app debe rechazar.
    { id: 'u-falso', email: 'manipulado@prueba.do', nombre: 'X', clave: 'clave-falsa', rol: '', modulos: ['redactor'], token: 'manipulado' },
    { id: 'u-ajeno', email: 'ajeno@prueba.do', nombre: 'X', clave: 'clave-ajena', rol: '', modulos: null, token: 'ajeno' }
  ],
  sesiones: {}, registros: {}, rev: 0, caido: null, llamadas: [], n: 0
};
function respuestaCuenta(u, equipo, sesion) {
  const m = u.modulos ? u.modulos.slice() : null;
  const datos = { k: u.email, u: u.id, e: cuentasSim.empresa.id, d: u.token === 'ajeno' ? 'otro-equipo' : equipo,
    p: m && m.every(v => v === 'redactor' || v === 'configuracion') ? 'redactor' : 'completo', t: Date.now() };
  if (m) datos.m = m;
  if (u.rol) datos.r = u.rol;
  let licencia = firmarLicencia(datos);
  if (u.token === 'manipulado') {
    const [, firma] = licencia.split('.');
    licencia = Buffer.from(JSON.stringify(Object.assign({}, datos, { p: 'completo', m: undefined }))).toString('base64url') + '.' + firma;
  }
  const r = { ok: true, usuario: publicoUsuarioSim(u), empresa: { id: cuentasSim.empresa.id, nombre: cuentasSim.empresa.nombre }, licencia, plan: datos.p };
  if (sesion) r.sesion = sesion;
  return r;
}
const publicoUsuarioSim = (u) => ({ id: u.id, email: u.email, nombre: u.nombre, rol: u.rol, modulos: u.modulos, efectivos: u.modulos,
  suspendido: !!u.suspendido, debeCambiar: !!u.debeCambiar, ultimoIngreso: u.ultimoIngreso || null, sesiones: 0 });
function atenderCuentas(ruta, cuerpo, auth) {
  const s = cuentasSim;
  if (ruta === '/cuenta/vincular-licencia' && cuerpo.licencia === '__prueba') {
    cuerpo = JSON.parse(cuerpo.empresa || '{}');
    if ('caido' in cuerpo) s.caido = cuerpo.caido;
    if (cuerpo.suspender) s.usuarios.find(u => u.email === cuerpo.suspender).suspendido = true;
    // Un registro que llega de otro equipo de la misma cuenta.
    if (cuerpo.inyectar) { s.rev++; s.registros[cuerpo.inyectar.c + '/' + cuerpo.inyectar.id] = Object.assign({ rev: s.rev }, cuerpo.inyectar); }
    return [200, { ok: false, reason: '__prueba', llamadas: s.llamadas, registros: Object.keys(s.registros).length, colecciones: [...new Set(Object.values(s.registros).map(r => r.c))], rev: s.rev }];
  }
  s.llamadas.push(Object.assign({ ruta, conSesion: !!auth }, ruta === '/sync' ? { cambios: (cuerpo.cambios || []).length } : cuerpo,
    cuerpo.clave ? { clave: '***' } : {}, cuerpo.actual ? { actual: '***', nueva: '***' } : {}));
  if (s.caido === 'red') throw new TypeError('fetch failed');
  if (s.caido === 'incompleto') return [200, { ok: false }];
  if (s.caido) return [s.caido, null];
  if (ruta === '/cuenta/entrar') {
    const u = s.usuarios.find(x => x.email === String(cuerpo.email || '').toLowerCase());
    if (!u || u.clave !== cuerpo.clave) return [200, { ok: false, reason: 'bad_credentials' }];
    if (u.suspendido) return [200, { ok: false, reason: 'disabled' }];
    const token = 'ses-' + (++s.n);
    s.sesiones[token] = { email: u.email, equipo: cuerpo.equipo };
    u.ultimoIngreso = new Date().toISOString();
    return [200, respuestaCuenta(u, cuerpo.equipo, token)];
  }
  if (ruta === '/cuenta/vincular-licencia') return [200, { ok: false, reason: 'invalid_key' }];
  const ses = s.sesiones[String(auth || '').replace(/^Bearer /, '')];
  const yo = ses && s.usuarios.find(x => x.email === ses.email);
  if (!yo) return [401, { ok: false, reason: 'session_expired' }];
  if (yo.suspendido) return [200, { ok: false, reason: 'disabled' }];
  if (ruta === '/cuenta/sesion') return [200, respuestaCuenta(yo, ses.equipo)];
  if (ruta === '/cuenta/salir') { delete s.sesiones[String(auth).replace(/^Bearer /, '')]; return [200, { ok: true }]; }
  if (ruta === '/cuenta/cambiar-clave') {
    if (cuerpo.actual !== yo.clave) return [200, { ok: false, reason: 'bad_credentials' }];
    yo.clave = cuerpo.nueva; yo.debeCambiar = false;
    return [200, { ok: true }];
  }
  if (ruta === '/cuenta/verificar-clave') return [200, cuerpo.clave === yo.clave ? { ok: true } : { ok: false, reason: 'bad_credentials' }];
  if (ruta === '/sync') {
    const cambios = [];
    for (const c of cuerpo.cambios || []) {
      s.rev++;
      s.registros[c.c + '/' + c.id] = { c: c.c, id: c.id, datos: c.datos, rev: s.rev };
      cambios.push({ c: c.c, id: c.id, datos: c.datos });
    }
    for (const r of Object.values(s.registros)) {
      if (r.rev > (cuerpo.rev || 0) && !cambios.some(x => x.c === r.c && x.id === r.id)) cambios.push({ c: r.c, id: r.id, datos: r.datos });
    }
    return [200, { ok: true, rev: s.rev, mas: false, cambios }];
  }
  if (ruta === '/admin') {
    if (yo.rol !== 'admin' && yo.rol !== 'vendedor') return [200, { ok: false, reason: 'forbidden' }];
    const empleados = () => s.usuarios.filter(u => !u.rol && !u.token);
    const tope = s.empresa.modulos.flatMap(a => APPS_SIM[a]).concat('configuracion');
    const empresaPublica = () => ({ id: s.empresa.id, nombre: s.empresa.nombre, modulos: s.empresa.modulos.slice(), maxUsuarios: s.empresa.maxUsuarios,
      maxEquipos: s.empresa.maxEquipos, notas: s.empresa.notas, suspendida: false });
    if (yo.rol === 'vendedor' && cuerpo.accion === 'empresas-listar') {
      return [200, { ok: true, empresas: s.empresa.deleted ? [] : [Object.assign(empresaPublica(), { usuarios: 3, registros: Object.keys(s.registros).length, ultimoIngreso: null })] }];
    }
    if (yo.rol === 'vendedor' && cuerpo.accion === 'empresa-borrar') {
      if (cuerpo.id !== s.empresa.id || s.empresa.deleted) return [200, { ok: false, reason: 'not_found' }];
      s.empresa.deleted = true;
      return [200, { ok: true }];
    }
    if (yo.rol === 'vendedor' && cuerpo.accion === 'empresa-guardar') {
      if ('modulos' in cuerpo) s.empresa.modulos = cuerpo.modulos;
      ['nombre', 'maxUsuarios', 'maxEquipos', 'notas'].forEach(k => { if (k in cuerpo) s.empresa[k] = cuerpo[k]; });
      return [200, { ok: true, empresa: empresaPublica() }];
    }
    if (cuerpo.accion === 'usuarios-listar') {
      return [200, { ok: true, empresa: empresaPublica(), tope, maxUsuarios: s.empresa.maxUsuarios, yo: yo.id,
        usuarios: [yo].concat(empleados().filter(u => u.email === 'nueva@prueba.do' || u.creadoPorAdmin)).map(publicoUsuarioSim) }];
    }
    if (cuerpo.accion === 'usuario-crear') {
      if (s.usuarios.some(u => u.email === cuerpo.email)) return [200, { ok: false, reason: 'email_taken' }];
      const u = { id: 'u-' + (++s.n), email: cuerpo.email, nombre: cuerpo.nombre, clave: 'tmp-aaaa-bbbb-cccc', rol: '', modulos: cuerpo.modulos, debeCambiar: true, creadoPorAdmin: true };
      s.usuarios.push(u);
      return [200, { ok: true, usuario: publicoUsuarioSim(u), claveTemporal: u.clave }];
    }
    const u = s.usuarios.find(x => x.id === cuerpo.id);
    if (!u || u.rol) return [200, { ok: false, reason: 'forbidden' }];
    if (cuerpo.accion === 'usuario-guardar') {
      if ('modulos' in cuerpo) u.modulos = cuerpo.modulos;
      if ('nombre' in cuerpo) u.nombre = cuerpo.nombre;
      if ('suspendido' in cuerpo) u.suspendido = cuerpo.suspendido;
      return [200, { ok: true, usuario: publicoUsuarioSim(u) }];
    }
    if (cuerpo.accion === 'usuario-clave') { u.clave = 'tmp-cccc-dddd-eeee'; u.debeCambiar = true; return [200, { ok: true, claveTemporal: u.clave }]; }
    return [200, { ok: false, reason: 'bad_request' }];
  }
  return [404, { ok: false, reason: 'not_found' }];
}

const correosEnviados = [];
const rutaNodemailer = require.resolve('nodemailer', { paths: [PROJECT] });
require.cache[rutaNodemailer] = { id: rutaNodemailer, filename: rutaNodemailer, loaded: true, exports: {
  createTransport: (opts) => ({
    sendMail: async (m) => {
      if (opts.auth.pass === 'malamala') { const e = new Error('Invalid login'); e.code = 'EAUTH'; throw e; }
      correosEnviados.push(Object.assign({ servidor: opts.host + ':' + opts.port, seguro: opts.secure }, m));
      return { messageId: 'simulado' };
    },
    close() {}
  })
} };

require(path.join(PROJECT, 'main.js'));

// ---------- Lo que saldría de la aplicación ----------
const printed = [];
ipcMain.removeHandler('rc-print');
ipcMain.handle('rc-print', (_e, payload) => { printed.push(payload); return { success: true }; });
ipcMain.removeHandler('rc-impresoras');
ipcMain.handle('rc-impresoras', () => [{ nombre: 'TM-T20', descripcion: 'Epson TM-T20', predeterminada: true }]);
ipcMain.removeHandler('rc-print-directo');
ipcMain.handle('rc-print-directo', (_e, payload) => { printed.push(Object.assign({ directo: true }, payload)); return { ok: true }; });

const opened = [];
shell.openExternal = async (url) => { opened.push(url); };

// Didit simulado (no se llama al servicio real): responde según la clave
// y la cédula, y guarda cada llamada para comprobarla al final.
const llamadasDidit = [];
globalThis.fetch = async (url, opts) => {
  if (String(url).startsWith(process.env.RC_CUENTAS_URL)) {
    const [status, cuerpo] = atenderCuentas(String(url).slice(process.env.RC_CUENTAS_URL.length), JSON.parse(opts.body || '{}'), opts.headers.Authorization);
    return { status, ok: status === 200, json: async () => { if (!cuerpo) throw new SyntaxError('no es JSON'); return JSON.parse(JSON.stringify(cuerpo)); } };
  }
  const llamada = { url: String(url), clave: opts.headers['x-api-key'], cedula: opts.body.get('personal_number'), servicio: opts.body.get('services'), pais: opts.body.get('issuing_state') };
  llamadasDidit.push(llamada);
  const responder = (status, cuerpo) => ({ status, ok: status >= 200 && status < 300, json: async () => cuerpo });
  if (llamada.clave === 'clave-mala-123') return responder(401, { detail: 'Invalid API key' });
  // Respuesta real de Didit cuando la cuenta aún no ha recargado saldo.
  if (llamada.clave === 'clave-sin-saldo-123') return responder(403, { detail: "To protect against abuse, database validation is disabled until your organization's first top-up. You can still test it for free on a sandbox application." });
  if (llamada.clave === 'clave-sin-permiso-123') return responder(403, { detail: 'You do not have permission to perform this action.' });
  if (llamada.cedula === '123') return responder(400, { personal_number: ['Must be exactly 11 digits.'] });
  if (llamada.cedula === '00100000009') {
    return responder(200, { request_id: 'req_1', status: 'Approved', issuing_state: 'DOM', match_type: 'full_match',
      validations: [{ outcome_code: 'MATCH', service_id: 'dom_cedula', source_data: { identification_number: '00100000009', full_name: 'PEDRO PABLO GOMEZ' }, validation: { identification_number: 'full_match' } }] });
  }
  return responder(200, { request_id: 'req_2', status: 'Declined', issuing_state: 'DOM', match_type: 'no_match',
    validations: [{ outcome_code: 'NO_MATCH', service_id: 'dom_cedula', source_data: { identification_number: 'NO_MATCH' }, validation: { identification_number: 'no_match' } }] });
};

// "Guardar PDF" guarda en la carpeta temporal sin preguntar.
const { dialog } = require('electron');
const guardarOriginal = dialog.showSaveDialog.bind(dialog);
const pdfsGuardados = [];
const wordsGuardados = [];
dialog.showSaveDialog = async (win, opts) => {
  if (opts && opts.title === 'Guardar como Word') {
    const destino = path.join(TMP, 'word', path.basename(opts.defaultPath));
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    wordsGuardados.push({ destino, defaultPath: opts.defaultPath });
    return { canceled: false, filePath: destino };
  }
  if (opts && opts.title === 'Guardar PDF') {
    const destino = path.join(TMP, 'pdf', path.basename(opts.defaultPath));
    pdfsGuardados.push({ destino, defaultPath: opts.defaultPath });
    return { canceled: false, filePath: destino };
  }
  return guardarOriginal(win, opts);
};

const { buildXlsx } = require(path.join(PROJECT, 'xlsx-writer'));
const xlsxPath = path.join(TMP, 'export.xlsx');
const inventoryImportXlsx = path.join(fixtures, 'inventario-import.xlsx');
const columnasInventario = ['Código', 'Descripción', 'Marca', 'No. de parte', 'Equivalencias', 'Categoría', 'Vehículos', 'Ubicación',
  'Proveedor', 'Existencia', 'Mínimo', 'Costo', 'Precio', 'Precio mayor', 'ITBIS'];
fs.writeFileSync(inventoryImportXlsx, buildXlsx([{ name:'Inventario',
  columns:columnasInventario.map(header => ({ header, type:['Existencia', 'Mínimo'].includes(header) ? 'number' : ['Costo', 'Precio', 'Precio mayor'].includes(header) ? 'money' : 'text' })),
  rows:[
    ['FIL-0231', 'Filtro de aceite', 'Denso', '', '', 'Filtros', 'Toyota Corolla 2009-2013', '', 'Repuestos del Caribe SRL', 99, 3, 150, 295, 250, 'Sí'],
    ['BUJ-123', 'Bujía importada', 'NGK', '', '', 'Filtros', '', '', '', 4, 0, 100, 350, 300, 'Sí']
  ]
}]));
ipcMain.removeHandler('rc-export-xlsx');
ipcMain.handle('rc-export-xlsx', (_e, payload) => {
  fs.writeFileSync(xlsxPath, buildXlsx(payload.sheets));
  return { ok: true, path: xlsxPath, name: path.basename(xlsxPath), sheets: payload.sheets.map(s => s.name) };
});

// "Subir contrato firmado": se elige un PDF escaneado de prueba.
fs.writeFileSync(path.join(fixtures, 'escaneo firmado.pdf'), '%PDF-1.4\n% contrato firmado de prueba\n');
// Un .docx "hecho en Word": ZIP comprimido (deflate), estilos con nombres en
// español, lista numerada, tabla con celdas combinadas y salto de página.
const zlib = require('zlib');
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipDeflate(archivos) {
  const locales = [], centrales = []; let offset = 0;
  for (const a of archivos) {
    const nombre = Buffer.from(a.name), datos = Buffer.from(a.data), comp = zlib.deflateRawSync(datos), crc = crc32(datos);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(datos.length, 22); l.writeUInt16LE(nombre.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(datos.length, 24); c.writeUInt16LE(nombre.length, 28); c.writeUInt32LE(offset, 42);
    locales.push(l, nombre, comp); centrales.push(c, nombre); offset += 30 + nombre.length + comp.length;
  }
  const tam = centrales.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10); fin.writeUInt32LE(tam, 12); fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, ...centrales, fin]);
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const r = (t, pr) => '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + t + '</w:t></w:r>';
const docxWord = path.join(fixtures, 'Contrato hecho en Word.docx');
fs.writeFileSync(docxWord, zipDeflate([
  { name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
  { name: 'word/styles.xml', data: '<?xml version="1.0"?><w:styles ' + W + '><w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style>' +
    '<w:style w:type="table" w:styleId="Tablaconcuadrcula"><w:name w:val="Table Grid"/></w:style></w:styles>' },
  { name: 'word/numbering.xml', data: '<?xml version="1.0"?><w:numbering ' + W + '><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="3"><w:abstractNumId w:val="0"/></w:num></w:numbering>' },
  { name: 'word/document.xml', data: '<?xml version="1.0"?><w:document ' + W + '><w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Ttulo1"/><w:jc w:val="center"/></w:pPr>' + r('CONTRATO DE PRUEBA') + '</w:p>' +
    '<w:p><w:pPr><w:jc w:val="both"/><w:ind w:firstLine="709"/></w:pPr>' + r('Texto en ') + r('negrita', '<w:b/>') + r(', en ') + r('cursiva', '<w:i/>') + r(' y ') + r('grande', '<w:sz w:val="32"/><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>') + r('.') + '</w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr>' + r('Primera condición') + '</w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr>' + r('Segunda condición') + '</w:p>' +
    '<w:tbl><w:tblPr><w:tblStyle w:val="Tablaconcuadrcula"/></w:tblPr><w:tblGrid><w:gridCol/><w:gridCol/></w:tblGrid>' +
      '<w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p>' + r('Celda combinada') + '</w:p></w:tc><w:tc><w:p>' + r('B1') + '</w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc><w:tc><w:p>' + r('B2') + '</w:p></w:tc></w:tr></w:tbl>' +
    '<w:p>' + r('Antes del salto') + '<w:r><w:br w:type="page"/></w:r>' + r('Después del salto') + '</w:p>' +
    '<w:sectPr/></w:body></w:document>' }
]));
const abiertosWord = [];
const abrirOriginal = dialog.showOpenDialog.bind(dialog);
dialog.showOpenDialog = async (win, opts) => {
  // "Abrir…" del redactor: primero el .docx que guardó la app, después el "hecho en Word".
  if (opts && opts.title === 'Importar productos de inventario') return { canceled: false, filePaths: [inventoryImportXlsx] };
  if (opts && opts.title === 'Abrir documento') {
    const archivo = abiertosWord.length === 0 && wordsGuardados.length ? wordsGuardados[wordsGuardados.length - 1].destino : docxWord;
    abiertosWord.push(archivo);
    return { canceled: false, filePaths: [archivo] };
  }
  if (opts && (opts.title === 'Contrato firmado escaneado' || opts.title === 'Contrato de servicios firmado')) return { canceled: false, filePaths: [path.join(fixtures, 'escaneo firmado.pdf')] };
  return abrirOriginal(win, opts);
};
// Abrir un archivo (PDF del contrato, firmado...) no abre nada: se anota.
const archivosAbiertos = [];
shell.openPath = async (p) => { archivosAbiertos.push(p); return ''; };

ipcMain.removeHandler('rc-exp-add');
ipcMain.handle('rc-exp-add', (_e, folder) => {
  const dir = path.join(workDir, 'Expedientes', folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(fixtures, 'cedula-escaneada.txt'), path.join(dir, 'cedula-escaneada.txt'));
  return { ok: true, added: ['cedula-escaneada.txt'] };
});

// ---------- Comprobaciones de los archivos generados ----------
function listar(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => fs.statSync(path.join(dir, n)).isFile()) : [];
}

function verificarArchivos() {
  const datos = JSON.parse(fs.readFileSync(path.join(userData, 'renthouse-datos.json'), 'utf8'));
  check('archivo de datos con su copia .bak', fs.existsSync(path.join(userData, 'renthouse-datos.json.bak')));
  // 2 propietarios creados en la prueba y 2 que llegan en la de sincronización con la nube.
  check('datos guardados (propietarios, pagos, liquidaciones)', datos.propietarios.length === 4 && datos.pagos.length > 3 && Array.isArray(datos.liquidaciones));
  check('documento del contrato guardado', datos.contratos.some(c => c.documentoHtml));
  check('respaldo automático del día en la carpeta de trabajo', listar(path.join(workDir, 'Respaldos')).some(n => /^renthouse-respaldo-\d{4}-\d{2}-\d{2}\.json$/.test(n)));
  check('.doc guardado en la carpeta de trabajo', listar(workDir).some(n => n.endsWith('.doc')));
  const pdfRecibo = pdfsGuardados.find(p => /Recibo_/.test(p.destino));
  check('recibo en PDF: archivo PDF válido, propuesto en <carpeta de trabajo>/PDF', !!pdfRecibo && fs.existsSync(pdfRecibo.destino) &&
    fs.readFileSync(pdfRecibo.destino).slice(0, 5).toString() === '%PDF-' && path.dirname(pdfRecibo.defaultPath) === path.join(workDir, 'PDF'));
  const factura = printed.find(p => p.bodyHtml.includes('FACTURA DE CONSUMO') && p.bodyHtml.includes('B0200000001'));
  check('ticket de la caja impreso con NCF, ITBIS y total', !!factura && factura.bodyHtml.includes('Repuestos El Pistón') && factura.bodyHtml.includes('Filtro de aceite') && factura.bodyHtml.includes('ITBIS 18%') && factura.bodyHtml.includes('TOTAL'));
  const acta = printed.find(p => p.bodyHtml.includes('ACTA DE DEVOLUCIÓN DEL INMUEBLE'));
  check('acta de devolución imprimible: compara con la entrega, lecturas, fotos y firmas', !!acta && ['Al entregar', 'Regular', 'Malo', 'Lámpara de techo', 'cedula-escaneada.txt', 'Inquilino'].every(x => acta.bodyHtml.includes(x)));
  const datosFinal = JSON.parse(fs.readFileSync(path.join(userData, 'renthouse-datos.json'), 'utf8'));
  check('actas y reparaciones guardadas en los datos', datosFinal.actas.length === 2 && datosFinal.reparaciones.length === 1 && datosFinal.reparaciones[0].gastoId);
  const configJson = JSON.parse(fs.readFileSync(path.join(userData, 'renthouse-config.json'), 'utf8'));
  check('la contraseña del correo se guarda cifrada', !!configJson.correo && configJson.correo.user === 'despacho@gmail.com' && !JSON.stringify(configJson).includes('abcdefghijklmnop'));
  const prueba = correosEnviados.find(m => m.subject === 'Prueba de CIBORA');
  check('correo de prueba a la propia cuenta, por Gmail (465, SSL)', !!prueba && prueba.to === 'despacho@gmail.com' && prueba.servidor === 'smtp.gmail.com:465' && prueba.seguro === true);
  const recordatorio = correosEnviados.find(m => m.to === 'inquilino@ejemplo.com');
  check('recordatorio por correo automático, personalizado', !!recordatorio && recordatorio.subject === 'Recordatorio de pago de alquiler' && /debe|pendiente|adeud/i.test(recordatorio.text) &&
    correosEnviados.filter(m => m.to === 'inquilino@ejemplo.com').length === new Set(correosEnviados.filter(m => m.to === 'inquilino@ejemplo.com').map(m => m.text)).size);
  const pdfPaginas = pdfsGuardados.find(p => /paginas_\d+\.pdf$/.test(p.destino));
  const paginasPdf = pdfPaginas && fs.existsSync(pdfPaginas.destino) ? (fs.readFileSync(pdfPaginas.destino, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length : 0;
  check('el PDF tiene las mismas páginas que las hojas del editor (' + paginasPdf + ')', !!pdfPaginas && paginasPdf === Number(pdfPaginas.destino.match(/paginas_(\d+)\.pdf$/)[1]));
  check('PDF del redactor guardado', pdfsGuardados.some(p => /\.pdf$/.test(p.destino) && !/Recibo_/.test(p.destino) && fs.existsSync(p.destino)));
  check('modelos en la subcarpeta Modelos (2 propios, 6 de motores y 4 de viajes)', listar(path.join(workDir, 'Modelos')).length === 12 && listar(path.join(workDir, 'Modelos')).includes('Motores - Contrato de venta a plazos.html') && listar(path.join(workDir, 'Modelos')).includes('Viajes - Autorización de viaje de menor.html'));
  const ficha = path.join(workDir, 'Fichas', 'Comprador - Pedro Martínez.json');
  check('ficha guardada en la carpeta Fichas', fs.existsSync(ficha) && JSON.parse(fs.readFileSync(ficha, 'utf8')).campos['Nombre del comprador'] === 'Pedro Martínez');
  check('cláusula guardada en la carpeta Cláusulas', listar(path.join(workDir, 'Cláusulas')).includes('Fiador solidario.html'));
  const word = wordsGuardados[0] && fs.existsSync(wordsGuardados[0].destino) ? fs.readFileSync(wordsGuardados[0].destino) : null;
  check('documento de Word (.docx) válido, propuesto en la carpeta de trabajo', !!word && word.slice(0, 2).toString() === 'PK' && word.includes(Buffer.from('word/document.xml')) &&
    word.includes(Buffer.from('Pedro Martínez')) && word.includes(Buffer.from('<w:b/>')) && path.dirname(wordsGuardados[0].defaultPath) === workDir);
  const { leerDocx } = require(path.join(PROJECT, 'docx-zip'));
  check('el .docx guardado se vuelve a leer', !!word && leerDocx(word).document.includes('DEBO Y PAGARÉ'));
  const exp = fs.existsSync(path.join(workDir, 'Expedientes')) ? fs.readdirSync(path.join(workDir, 'Expedientes')) : [];
  // Expediente de Juan (inquilino) y de Rosa (clienta)
  const expJuan = exp.find(d => listar(path.join(workDir, 'Expedientes', d)).includes('cedula-escaneada.txt'));
  check('carpeta de expediente con el archivo adjunto', exp.length === 2 && !!expJuan);
  if (expJuan) exp.splice(exp.indexOf(expJuan), 1), exp.unshift(expJuan);
  const archivosExp = exp.length ? listar(path.join(workDir, 'Expedientes', exp[0])) : [];
  const pdfContrato = archivosExp.find(n => /^Contrato - .+\.pdf$/.test(n) && !n.includes('(firmado)'));
  const firmado = archivosExp.find(n => /^Contrato - .+ \(firmado\)\.pdf$/.test(n));
  check('PDF del contrato en el expediente (' + pdfContrato + ')', !!pdfContrato && fs.readFileSync(path.join(workDir, 'Expedientes', exp[0], pdfContrato)).slice(0, 4).toString() === '%PDF');
  check('contrato firmado en el expediente con su nombre (' + firmado + ')', !!firmado && fs.readFileSync(path.join(workDir, 'Expedientes', exp[0], firmado), 'utf8').includes('contrato firmado de prueba'));
  check('"Firmado ✓" y "Contrato en PDF" abren sus archivos', archivosAbiertos.some(p => p.endsWith('(firmado).pdf')) && archivosAbiertos.some(p => p.endsWith(pdfContrato || '?')));
  check('el contrato guarda los nombres de sus archivos', datos.contratos.some(c => c.firmado && c.firmado.archivo === firmado && c.pdfArchivo === pdfContrato));

  const ultimoRecibo = printed.filter(p => p.bodyHtml.includes('RECIBO DE PAGO')).pop();
  check('recibo con el despacho y el papel de la configuración', !!ultimoRecibo && ultimoRecibo.bodyHtml.includes('Administrado por Bufete Prueba SRL · Tel. 809-555-0000') && ultimoRecibo.pageSize === 'A4');
  check('los ajustes se guardan con los datos', datos.ajustes && datos.ajustes.moneda === 'US$' && datos.ajustes.diaPago === 5 && datos.ajustes.despacho === 'Bufete Prueba SRL');
  const config = fs.readFileSync(path.join(userData, 'renthouse-config.json'), 'utf8');
  check('la clave de Didit se guarda cifrada (no en texto plano)', config.includes('diditKey') && !config.includes('clave-buena') && !config.includes('clave-mala'));
  const consultasCedula = llamadasDidit.filter(l => /^\d{11}$/.test(l.cedula));
  check('Didit: 3 consultas de cédula (clave mala, MATCH, NO_MATCH); la ya verificada no se repite', consultasCedula.length === 3 &&
    llamadasDidit.every(l => l.url === 'https://verification.didit.me/v3/database-validation/' && l.servicio === 'dom_cedula' && l.pais === 'DOM'));
  check('Didit: "Probar clave" usa un número inválido, que no se cobra', llamadasDidit.filter(l => l.cedula === '123').length >= 3);
  const cacheDidit = JSON.parse(fs.readFileSync(path.join(userData, 'didit-cache.json'), 'utf8'));
  check('Didit: guarda solo los resultados concluyentes', Object.keys(cacheDidit.consultas).length === 2 && cacheDidit.consultas['00100000009'].outcome === 'MATCH');
  check('borra el índice del listado DGII de versiones anteriores', !fs.existsSync(path.join(userData, 'dgii')));
  const recibo = printed.find(p => p.bodyHtml.includes('RECIBO DE PAGO'));
  check('recibo con sus datos', !!recibo && ['Juan Pérez', '001-1234567-3', 'RD$ 25,000.00', 'TRX-001', 'María Gómez'].every(s => recibo.bodyHtml.includes(s)) && recibo.pageSize === 'Letter');
  // Un pago de varios meses se registra como un pago (y un recibo) por mes.
  const reciboMes = printed.find(p => p.bodyHtml.includes('RECIBO DE PAGO') && p.bodyHtml.includes('TRX-3MESES'));
  check('recibo de un mes de un pago de varios meses', !!reciboMes && ['febrero 2026', 'RD$ 25,000.00'].every(s => reciboMes.bodyHtml.includes(s)));
  const ecProp = printed.find(p => p.bodyHtml.includes('LIQUIDACIÓN</div>'));
  check('liquidación del edificio', !!ecProp && ['Residencial Las Palmas', 'María Gómez', 'Comisión por apartamento', '10% de lo cobrado', 'Comisión del abogado', '123-456789-0', '28,000.00', 'Saldo a favor del propietario'].every(s => ecProp.bodyHtml.includes(s)) && !ecProp.bodyHtml.includes('llave'));
  const ecInq = printed.find(p => p.bodyHtml.includes('ESTADO DE CUENTA DEL INQUILINO'));
  check('estado de cuenta del inquilino', !!ecInq && ['Juan Pérez', 'Ana Rodríguez', 'Luis Fiador', '10% de la cuota', 'Deuda vencida'].every(s => ecInq.bodyHtml.includes(s)));

  check('envío rápido con la app de WhatsApp (whatsapp://) y la plantilla propia', opened.some(u => u.startsWith('whatsapp://send?phone=') && decodeURIComponent(u).includes('el agua se cortará')));
  const reciboHon = printed.find(p => p.bodyHtml.includes('RECIBO DE HONORARIOS'));
  check('recibo de honorarios', !!reciboHon && ['Rosa Herrera', 'VEINTE MIL PESOS DOMINICANOS', 'Anticipo', 'Determinación de herederos'].every(t => reciboHon.bodyHtml.includes(t)));
  check('WhatsApp con el número y el mensaje', opened.some(u => u.startsWith('https://wa.me/18095551234?text=') && decodeURIComponent(u).includes('Juan Pérez')));
  const xlsx = fs.existsSync(xlsxPath) ? fs.readFileSync(xlsxPath) : null;
  check('Excel exportado (.xlsx válido)', !!xlsx && xlsx.slice(0, 2).toString() === 'PK' && xlsx.includes(Buffer.from('Morosidad')) && xlsx.includes(Buffer.from('Liquidaciones')));
}

function finalizar() {
  if (errors.length) results.push(...errors.map(e => 'FALLA ' + e));
  console.log(results.join('\n'));
  const fallas = results.filter(r => r.startsWith('FALLA')).length;
  const oks = results.filter(r => r.startsWith('OK')).length;
  console.log('\n' + oks + ' correctas, ' + fallas + ' fallidas.');
  app.exit(fallas ? 1 : 0);
}
