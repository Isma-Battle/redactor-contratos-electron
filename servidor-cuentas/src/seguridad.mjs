// ---------------------------------------------------------------
// Contraseñas, sesiones y el token de licencia.
//  - Contraseñas: scrypt con sal propia (nunca se guarda la contraseña).
//  - Sesión: un texto aleatorio que el programa guarda cifrado en el
//    equipo; aquí solo se guarda su SHA-256.
//  - Token de licencia: el mismo formato que daba el servidor de licencias
//    (JSON en base64url + firma Ed25519), así el programa sigue abriendo
//    sin internet con las secciones de la última vez.
// ---------------------------------------------------------------
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const N = 16384, R = 8, P = 1, LARGO = 32;

export async function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  const h = await scrypt(String(clave), sal, LARGO, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return ['scrypt', N, R, P, sal.toString('base64'), h.toString('base64')].join('$');
}
export async function verificarClave(clave, guardada) {
  const [tipo, n, r, p, sal, h] = String(guardada || '').split('$');
  if (tipo !== 'scrypt') return false;
  const esperado = Buffer.from(h, 'base64');
  const calc = await scrypt(String(clave), Buffer.from(sal, 'base64'), esperado.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(calc, esperado);
}
// Para comparar en el mismo tiempo cuando el correo no existe.
let hashFicticio = null;
export async function gastarTiempo(clave) {
  hashFicticio = hashFicticio || await hashClave('x-' + Math.random());
  await verificarClave(clave, hashFicticio).catch(() => false);
}

export const nuevoToken = () => crypto.randomBytes(32).toString('base64url');
export const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
export const nuevoId = () => crypto.randomUUID();
// Contraseña temporal legible (sin 0/O, 1/l/I): la cambia al entrar.
export function claveTemporal() {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(12);
  const s = Array.from(b, x => letras[x % letras.length]).join('');
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12);
}

export function cargarFirma(jwkTexto) {
  const jwk = JSON.parse(jwkTexto);
  if (jwk.crv !== 'Ed25519') throw new Error('La clave de firma no es Ed25519');
  const clave = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
  return (datos) => {
    const bytes = Buffer.from(JSON.stringify(datos));
    return bytes.toString('base64url') + '.' + crypto.sign(null, bytes, clave).toString('base64url');
  };
}

export function correoValido(e) {
  return typeof e === 'string' && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}
export const normalizarCorreo = (e) => String(e || '').trim().toLowerCase();
export const texto = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 80);
