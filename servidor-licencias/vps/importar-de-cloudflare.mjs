// ---------------------------------------------------------------
// Copia todas las licencias de Cloudflare Workers KV al archivo del VPS
// (con sus equipos ya activados, roles y secciones). Se ejecuta una vez,
// en el VPS, justo antes de cambiar de servidor:
//
//   CF_CUENTA=<Account ID> CF_NAMESPACE=<id del namespace LICENSES> \
//   CF_TOKEN=<API token con permiso "Workers KV Storage: Read"> \
//   node importar-de-cloudflare.mjs
//
// Account ID: panel de Cloudflare -> Workers & Pages (columna derecha).
// Namespace: Workers & Pages -> KV -> el de LICENSES (su "ID").
// Token: My Profile -> API Tokens -> Create Token -> Custom; bórralo al terminar.
//
// Si el archivo ya tiene claves, no se toca salvo con --reemplazar.
// ---------------------------------------------------------------
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirAlmacen } from './almacen.mjs';

const { CF_CUENTA, CF_NAMESPACE, CF_TOKEN } = process.env;
if (!CF_CUENTA || !CF_NAMESPACE || !CF_TOKEN) {
  console.error('Faltan CF_CUENTA, CF_NAMESPACE o CF_TOKEN (ver el comentario al inicio de este archivo).');
  process.exit(1);
}
const aqui = path.dirname(fileURLToPath(import.meta.url));
const kv = abrirAlmacen(path.resolve(aqui, process.env.DATOS || 'datos/licencias.json'));
if (Object.keys(kv.leerTodo()).length && !process.argv.includes('--reemplazar')) {
  console.error('El archivo de licencias ya tiene claves. Usa --reemplazar para sobrescribirlo.');
  process.exit(1);
}

const base = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(CF_CUENTA) + '/storage/kv/namespaces/' + encodeURIComponent(CF_NAMESPACE);
const headers = { Authorization: 'Bearer ' + CF_TOKEN };

const nombres = [];
let cursor = '';
do {
  const r = await fetch(base + '/keys?limit=1000' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), { headers });
  const j = await r.json();
  if (!j.success) { console.error('Cloudflare respondió:', JSON.stringify(j.errors)); process.exit(1); }
  nombres.push(...j.result.map(k => k.name));
  cursor = j.result_info && j.result_info.cursor;
} while (cursor);

const datos = {};
for (const nombre of nombres) {
  const r = await fetch(base + '/values/' + encodeURIComponent(nombre), { headers });
  if (!r.ok) { console.error('No se pudo leer ' + nombre + ' (' + r.status + ')'); process.exit(1); }
  datos[nombre] = await r.text();
}
kv.escribirTodo(datos);
console.log('Importadas ' + nombres.length + ' licencias.');
