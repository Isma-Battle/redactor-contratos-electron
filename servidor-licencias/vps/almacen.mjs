// ---------------------------------------------------------------
// Almacén de licencias en un archivo JSON: reemplaza a Cloudflare KV
// con la misma interfaz que usa worker.js (get, put, list).
//
// El archivo es { "CLAVE": "<valor JSON como texto>", ... }, igual que
// las entradas de KV. Se lee en cada consulta y se escribe completo en
// cada cambio (primero a un temporal y luego se renombra, para que un
// corte de luz no lo deje a medias); la versión anterior queda en .bak.
// Todo es síncrono: dentro del proceso dos peticiones no se pisan, y
// claves.mjs puede editarlo con el servidor encendido.
// ---------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';

export function abrirAlmacen(archivo) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  if (!fs.existsSync(archivo)) fs.writeFileSync(archivo, '{}', { mode: 0o600 });

  const leerTodo = () => {
    const texto = fs.readFileSync(archivo, 'utf8');
    try { return JSON.parse(texto) || {}; }
    catch (err) { throw new Error('El archivo de licencias está dañado (' + archivo + '): ' + err.message); }
  };
  const escribirTodo = (datos) => {
    const tmp = archivo + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(datos, null, 1), { mode: 0o600 });
    if (fs.existsSync(archivo)) fs.copyFileSync(archivo, archivo + '.bak');
    fs.renameSync(tmp, archivo);
  };

  return {
    leerTodo,
    escribirTodo,
    async get(clave) {
      const datos = leerTodo();
      return Object.prototype.hasOwnProperty.call(datos, clave) ? datos[clave] : null;
    },
    async put(clave, valor) {
      const datos = leerTodo();
      datos[clave] = String(valor);
      escribirTodo(datos);
    },
    async delete(clave) {
      const datos = leerTodo();
      delete datos[clave];
      escribirTodo(datos);
    },
    // Todas de una vez: no hacen falta páginas para unos cientos de claves.
    async list() {
      return { keys: Object.keys(leerTodo()).map(name => ({ name })), list_complete: true };
    }
  };
}
