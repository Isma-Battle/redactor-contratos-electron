// ---------------------------------------------------------------
// Servidor de licencias para un VPS (InterServer u otro), con Node.js 20
// o más nuevo. Ejecuta el MISMO servidor-licencias/worker.js que usaba
// Cloudflare: aquí solo se cambia el almacén (un archivo JSON en lugar
// de KV) y se sirve por HTTP detrás de un proxy con HTTPS (Caddy en Docker
// o Nginx). Ver INSTALAR.md.
//
// Configuración (variables de entorno; con systemd, en config.env):
//   PUERTO          8787 por defecto
//   HOST            127.0.0.1 por defecto (solo Nginx lo ve)
//   DATOS           archivo de licencias (./datos/licencias.json)
//   CLAVE_PRIVADA   ruta de clave-privada.json (la de generar-claves.js)
//   DECRYPTION_KEY  opcional: el programa actual ya no la usa
//   LIMITE_MINUTO   peticiones por minuto y por IP (120)
// ---------------------------------------------------------------
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirAlmacen } from './almacen.mjs';

// Un config.env guardado en Windows deja un "\r" al final de cada valor.
for (const k of ['PUERTO', 'HOST', 'DATOS', 'CLAVE_PRIVADA', 'DECRYPTION_KEY', 'LIMITE_MINUTO']) if (process.env[k]) process.env[k] = process.env[k].trim();

const aqui = path.dirname(fileURLToPath(import.meta.url));
const PUERTO = Number(process.env.PUERTO) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const DATOS = path.resolve(aqui, process.env.DATOS || 'datos/licencias.json');
const LIMITE_MINUTO = Number(process.env.LIMITE_MINUTO) || 120;
const MAX_CUERPO = 64 * 1024;

function falta(nombre) {
  console.error('Falta ' + nombre + '. Revisa config.env (ver INSTALAR.md).');
  process.exit(1);
}
if (!process.env.CLAVE_PRIVADA) falta('CLAVE_PRIVADA');
const clavePrivada = fs.readFileSync(path.resolve(aqui, process.env.CLAVE_PRIVADA), 'utf8').trim();
try { if (JSON.parse(clavePrivada).crv !== 'Ed25519') throw new Error(); }
catch (err) { falta('una CLAVE_PRIVADA válida (debe empezar por {"crv":"Ed25519"...)'); }

// worker.js está escrito como módulo de Cloudflare (export default): se
// carga tal cual, sin copiarlo, para que haya una sola versión.
const fuente = fs.readFileSync(path.join(aqui, '..', 'worker.js'));
const worker = (await import('data:text/javascript;base64,' + fuente.toString('base64'))).default;

const env = {
  LICENSES: abrirAlmacen(DATOS),
  DECRYPTION_KEY: process.env.DECRYPTION_KEY || '',
  LICENSE_SIGNING_KEY: clavePrivada
};

// Límite sencillo por IP, para que no se puedan probar claves a ciegas.
const visitas = new Map();
function demasiadas(ip) {
  const ahora = Date.now();
  let v = visitas.get(ip);
  if (!v || ahora - v.desde > 60000) { v = { desde: ahora, n: 0 }; visitas.set(ip, v); }
  v.n += 1;
  return v.n > LIMITE_MINUTO;
}
setInterval(() => {
  const limite = Date.now() - 60000;
  for (const [ip, v] of visitas) if (v.desde < limite) visitas.delete(ip);
}, 60000).unref();

function desdeRedInterna(ip) {
  const v4 = ip.replace(/^::ffff:/, '');
  return ip === '::1' || /^127\./.test(v4) || /^10\./.test(v4) || /^192\.168\./.test(v4) || /^172\.(1[6-9]|2\d|3[01])\./.test(v4);
}

function responder(res, status, cuerpo, headers) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, headers || {}));
  res.end(cuerpo);
}

const servidor = http.createServer(async (req, res) => {
  // Detrás del proxy (Caddy o Nginx) la IP real llega en X-Real-IP; solo se
  // cree si quien conecta es el propio equipo o la red interna de Docker.
  const origen = req.socket.remoteAddress || '';
  const ip = (desdeRedInterna(origen) && req.headers['x-real-ip']) || origen;
  if (req.method === 'GET' && req.url === '/salud') return responder(res, 200, '{"ok":true}');
  if (demasiadas(ip)) return responder(res, 429, JSON.stringify({ ok: false, reason: 'rate_limited' }), { 'Retry-After': '60' });

  const trozos = [];
  let tam = 0;
  for await (const t of req) {
    tam += t.length;
    if (tam > MAX_CUERPO) return responder(res, 413, JSON.stringify({ ok: false, reason: 'bad_request' }));
    trozos.push(t);
  }
  try {
    const peticion = new Request('http://localhost' + req.url, {
      method: req.method,
      headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'),
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(trozos)
    });
    const r = await worker.fetch(peticion, env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (err) {
    console.error(new Date().toISOString(), 'Error:', err && err.stack || err);
    responder(res, 500, JSON.stringify({ ok: false, reason: 'server_error' }));
  }
});

servidor.listen(PUERTO, HOST, () => {
  console.log('Servidor de licencias en http://' + HOST + ':' + PUERTO + ' · datos: ' + DATOS);
});
