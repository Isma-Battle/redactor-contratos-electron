// ---------------------------------------------------------------
// Servidor de cuentas y datos de RentHouse (ver ../INSTALAR.md).
//
// Rutas (todas POST con JSON, menos /salud):
//   /cuenta/entrar            { email, clave, equipo, equipoNombre }
//   /cuenta/vincular-licencia { licencia, email, clave, nombre, empresa, equipo, equipoNombre }
//   /cuenta/sesion            (con sesión) secciones y token al día
//   /cuenta/salir             (con sesión)
//   /cuenta/cambiar-clave     (con sesión) { actual, nueva }
//   /cuenta/verificar-clave   (con sesión) { clave } (quitar el PIN olvidado)
//   /admin                    (con sesión) { accion, ... }
//   /sync                     (con sesión) { rev, cambios }
// La sesión va en la cabecera "Authorization: Bearer <sesión>".
//
// Configuración (variables de entorno):
//   PUERTO, HOST              8790 y 0.0.0.0 por defecto
//   DATABASE_URL              postgres://usuario:clave@host:5432/base (o POSTGRES_PASSWORD:
//                             la base "db" del docker-compose)
//   CLAVE_PRIVADA             ruta de clave-privada.json (la misma del servidor de licencias)
//   LICENCIAS                 ruta de licencias.json (para convertir claves antiguas en cuentas)
//   LIMITE_MINUTO             peticiones por minuto y por IP (240)
// ---------------------------------------------------------------
import http from 'node:http';
import fs from 'node:fs';
import { abrirBase, urlBase } from './base.mjs';
import { cargarFirma } from './seguridad.mjs';
import { crearCuentas } from './cuentas.mjs';
import { sincronizar } from './sync.mjs';

const env = (k, d) => (process.env[k] || d || '').trim();
const PUERTO = Number(env('PUERTO')) || 8790;
const HOST = env('HOST', '0.0.0.0');
const LIMITE_MINUTO = Number(env('LIMITE_MINUTO')) || 240;
// Intentos de entrar por minuto y por IP (aparte del límite general).
const LIMITE_ENTRAR = Number(env('LIMITE_ENTRAR')) || 20;
const MAX_CUERPO = 64 * 1024;
const MAX_CUERPO_SYNC = 24 * 1024 * 1024;

if (!urlBase()) { console.error('Falta DATABASE_URL o POSTGRES_PASSWORD'); process.exit(1); }
if (!env('CLAVE_PRIVADA')) { console.error('Falta CLAVE_PRIVADA'); process.exit(1); }
const firmar = cargarFirma(fs.readFileSync(env('CLAVE_PRIVADA'), 'utf8').trim());
const base = await abrirBase(urlBase());
const cuentas = crearCuentas({ base, firmar, licenciasArchivo: env('LICENCIAS') });

// ---------- Límites por IP ----------
function contador(limite) {
  const visitas = new Map();
  setInterval(() => { const l = Date.now() - 60000; for (const [ip, v] of visitas) if (v.desde < l) visitas.delete(ip); }, 60000).unref();
  return (ip) => {
    const ahora = Date.now();
    let v = visitas.get(ip);
    if (!v || ahora - v.desde > 60000) { v = { desde: ahora, n: 0 }; visitas.set(ip, v); }
    v.n += 1;
    return v.n > limite;
  };
}
const demasiadas = contador(LIMITE_MINUTO);
const demasiadasEntradas = contador(LIMITE_ENTRAR);
function desdeRedInterna(ip) {
  const v4 = ip.replace(/^::ffff:/, '');
  return ip === '::1' || /^127\./.test(v4) || /^10\./.test(v4) || /^192\.168\./.test(v4) || /^172\.(1[6-9]|2\d|3[01])\./.test(v4);
}

function responder(res, status, obj, headers) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}));
  res.end(JSON.stringify(obj));
}
async function leerCuerpo(req, max) {
  const trozos = [];
  let tam = 0;
  for await (const t of req) {
    tam += t.length;
    if (tam > max) { const e = new Error('too_large'); e.status = 413; throw e; }
    trozos.push(t);
  }
  if (!tam) return {};
  try { const v = JSON.parse(Buffer.concat(trozos).toString('utf8')); return v && typeof v === 'object' ? v : {}; }
  catch (err) { const e = new Error('bad_request'); e.status = 400; throw e; }
}

const PUBLICAS = {
  '/cuenta/entrar': (c) => cuentas.entrar(c),
  '/cuenta/vincular-licencia': (c) => cuentas.vincularLicencia(c)
};
const CON_SESION = {
  '/cuenta/sesion': (s) => cuentas.sesion(s),
  '/cuenta/salir': (s) => cuentas.salir(s),
  '/cuenta/cambiar-clave': (s, c) => cuentas.cambiarClave(s, c),
  '/cuenta/verificar-clave': (s, c) => cuentas.verificarClaveSesion(s, c),
  '/admin': (s, c) => cuentas.admin(s, c),
  '/sync': (s, c) => cuentas.bloqueada(s) ? { ok: false, reason: 'disabled' } : sincronizar(base, s, c)
};

const servidor = http.createServer(async (req, res) => {
  const origen = req.socket.remoteAddress || '';
  const ip = (desdeRedInterna(origen) && req.headers['x-real-ip']) || origen;
  const ruta = (req.url || '').split('?')[0];
  try {
    if (req.method === 'GET' && ruta === '/salud') {
      await base.consulta('SELECT 1');
      return responder(res, 200, { ok: true });
    }
    if (req.method !== 'POST') return responder(res, 405, { ok: false, reason: 'method_not_allowed' });
    if (demasiadas(ip)) return responder(res, 429, { ok: false, reason: 'rate_limited' }, { 'Retry-After': '60' });
    if (PUBLICAS[ruta]) {
      if (demasiadasEntradas(ip)) return responder(res, 429, { ok: false, reason: 'rate_limited' }, { 'Retry-After': '60' });
      return responder(res, 200, await PUBLICAS[ruta](await leerCuerpo(req, MAX_CUERPO)));
    }
    if (CON_SESION[ruta]) {
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const s = await cuentas.cargarSesion(token);
      if (!s) { req.resume(); return responder(res, 401, { ok: false, reason: 'session_expired' }); }
      const cuerpo = await leerCuerpo(req, ruta === '/sync' ? MAX_CUERPO_SYNC : MAX_CUERPO);
      return responder(res, 200, await CON_SESION[ruta](s, cuerpo));
    }
    return responder(res, 404, { ok: false, reason: 'not_found' });
  } catch (err) {
    if (err.status) return responder(res, err.status, { ok: false, reason: err.message });
    console.error(new Date().toISOString(), ruta, 'Error:', err && err.stack || err);
    return responder(res, 500, { ok: false, reason: 'server_error' });
  }
});
servidor.requestTimeout = 120000;
servidor.listen(PUERTO, HOST, () => console.log('Servidor de cuentas en http://' + HOST + ':' + PUERTO));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { servidor.close(); base.pool.end().finally(() => process.exit(0)); });
