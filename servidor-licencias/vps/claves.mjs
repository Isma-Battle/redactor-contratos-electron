// ---------------------------------------------------------------
// Administrar las licencias desde la consola del VPS (lo que antes se
// hacía en Cloudflare -> Workers KV). Lo normal es hacerlo desde el
// programa (Configuración -> Usuarios y permisos); esto es para la
// primera clave de vendedor o para emergencias.
//
//   node claves.mjs listar
//   node claves.mjs ver CLAVE
//   node claves.mjs crear CLAVE '{"rol":"vendedor"}'
//   node claves.mjs crear CLAVE '{"modulos":["inventario","ventas","compras","proveedores","configuracion"]}'
//   node claves.mjs liberar CLAVE        (quita el equipo: se activa en otro)
//   node claves.mjs borrar CLAVE
//
// Usa el mismo archivo que el servidor (DATOS en config.env); se puede
// ejecutar con el servidor encendido.
// ---------------------------------------------------------------
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirAlmacen } from './almacen.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const kv = abrirAlmacen(path.resolve(aqui, process.env.DATOS || 'datos/licencias.json'));
const [accion, clave, valor] = process.argv.slice(2);
const leer = async (k) => { const v = await kv.get(k); return v === null ? null : JSON.parse(v || '{}'); };
const salir = (msg) => { console.error(msg); process.exit(1); };

if (accion === 'listar') {
  const todas = kv.leerTodo();
  for (const [k, v] of Object.entries(todas)) {
    let r = {};
    try { r = JSON.parse(v) || {}; } catch (err) { /* valor raro: se muestra igual */ }
    console.log([k, r.rol || '-', r.nombre || '', r.suspendida ? 'SUSPENDIDA' : '', r.deviceId ? 'activada ' + (r.activatedAt || '').slice(0, 10) : 'sin activar',
      Array.isArray(r.modulos) ? r.modulos.join(',') : 'todas'].filter(Boolean).join('  |  '));
  }
  console.log(Object.keys(todas).length + ' claves');
} else if (accion === 'ver') {
  if (!clave) salir('Falta la clave.');
  const r = await leer(clave);
  if (!r) salir('No existe ' + clave);
  console.log(JSON.stringify(r, null, 2));
} else if (accion === 'crear') {
  if (!clave) salir('Falta la clave.');
  if (await kv.get(clave) !== null) salir('Ya existe ' + clave + '.');
  let r;
  try { r = JSON.parse(valor || '{}'); } catch (err) { salir('El valor no es JSON válido: ' + err.message); }
  await kv.put(clave, JSON.stringify(r));
  console.log('Creada ' + clave);
} else if (accion === 'liberar') {
  const r = await leer(clave);
  if (!r) salir('No existe ' + clave);
  delete r.deviceId;
  delete r.activatedAt;
  await kv.put(clave, JSON.stringify(r));
  console.log('Liberada ' + clave + ': se puede activar en otro equipo.');
} else if (accion === 'borrar') {
  if (await kv.get(clave) === null) salir('No existe ' + clave);
  await kv.delete(clave);
  console.log('Borrada ' + clave);
} else {
  salir('Uso: node claves.mjs listar | ver CLAVE | crear CLAVE \'{...}\' | liberar CLAVE | borrar CLAVE');
}
