// ---------------------------------------------------------------
// Sincronización de los datos de una empresa entre sus equipos.
//
// Cada equipo trabaja con su copia local (funciona sin internet) y, cuando
// hay conexión, envía lo que cambió desde la última vez:
//   { rev, cambios: [{ c: colección, id, base, datos }] }
//   - base:  cómo estaba el registro la última vez que se sincronizó
//            (null si es nuevo).
//   - datos: cómo está ahora (null si se borró).
// y recibe lo que cambiaron los demás desde su "rev".
//
// Si otro equipo cambió el mismo registro mientras tanto, se combinan
// campo por campo: gana el último en sincronizar solo en los campos que él
// cambió. La existencia de los productos no se reemplaza: se suma la
// diferencia (dos cajas que venden la misma pieza restan las dos). Las
// secuencias de NCF nunca retroceden.
// ---------------------------------------------------------------
import { COLECCIONES, coleccionesPermitidas } from './modulos.mjs';

export const MAX_CAMBIOS = 500;
export const MAX_REGISTRO = 512 * 1024;
const MAX_RESPUESTA = 1000;
// Campos numéricos que se suman como diferencia.
const CONTADORES = { productos: ['stock'] };

export function igual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
  return ka.length === kb.length && ka.every(k => igual(a[k], b[k]));
}
const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };

// Combina "mio" (lo del equipo) con "suyo" (lo que hay en el servidor),
// sabiendo que el equipo partió de "base".
export function combinar(coleccion, base, mio, suyo) {
  if (!suyo) return mio;
  if (!base) base = {};
  const r = Object.assign({}, suyo);
  const claves = new Set(Object.keys(base).concat(Object.keys(mio)));
  const contadores = CONTADORES[coleccion] || [];
  for (const k of claves) {
    if (igual(mio[k], base[k])) continue;
    if (contadores.includes(k)) r[k] = Math.round((num(suyo[k]) + num(mio[k]) - num(base[k])) * 1000) / 1000;
    else if (coleccion === '_ajustes' && k === 'apNcf') r[k] = combinarNcf(base[k], mio[k], suyo[k]);
    else if (mio[k] === undefined) delete r[k];
    else r[k] = mio[k];
  }
  return r;
}
function combinarNcf(base, mio, suyo) {
  const r = Object.assign({}, suyo || {});
  for (const [tipo, sec] of Object.entries(mio || {})) {
    if (igual(sec, (base || {})[tipo])) continue;
    const s = (suyo || {})[tipo];
    r[tipo] = Object.assign({}, s || {}, sec, { siguiente: Math.max(num(sec && sec.siguiente), num(s && s.siguiente)) });
  }
  for (const tipo of Object.keys(base || {})) if (!(mio || {})[tipo] && !igual(base[tipo], undefined)) delete r[tipo];
  return r;
}

function validar(cambio, permitidas) {
  if (!cambio || typeof cambio !== 'object') return 'formato';
  const { c, id, datos, base } = cambio;
  if (!Object.prototype.hasOwnProperty.call(COLECCIONES, c)) return 'coleccion';
  if (!permitidas.includes(c)) return 'permiso';
  if (typeof id !== 'string' || !id || id.length > 120) return 'id';
  if (datos !== null && (typeof datos !== 'object' || Array.isArray(datos))) return 'datos';
  if (base !== null && base !== undefined && (typeof base !== 'object' || Array.isArray(base))) return 'base';
  if (datos && datos.id !== undefined && datos.id !== id) return 'id';
  if (datos && JSON.stringify(datos).length > MAX_REGISTRO) return 'tamano';
  return null;
}

// sesion: { usuario, empresa, modulos }. cuerpo: { rev, cambios }.
export async function sincronizar(base, sesion, cuerpo) {
  const permitidas = coleccionesPermitidas(sesion.modulos);
  const cambios = Array.isArray(cuerpo.cambios) ? cuerpo.cambios : [];
  if (cambios.length > MAX_CAMBIOS) return { ok: false, reason: 'too_many' };
  for (const ch of cambios) {
    const e = validar(ch, permitidas);
    if (e) return { ok: false, reason: 'bad_change', detalle: e, c: ch && ch.c, id: ch && ch.id };
  }
  const desde = Math.max(0, Math.floor(Number(cuerpo.rev) || 0));
  const empresaId = sesion.empresa.id;

  return base.transaccion(async (db) => {
    // Bloquea la empresa: las sincronizaciones de una misma empresa van
    // de una en una (los "rev" quedan en orden).
    const emp = (await db.query('SELECT rev FROM empresas WHERE id = $1 FOR UPDATE', [empresaId])).rows[0];
    if (!emp) return { ok: false, reason: 'no_company' };
    let rev = Number(emp.rev);
    if (desde > rev) return { ok: false, reason: 'rev_ahead', rev };
    const finales = [];
    for (const ch of cambios) {
      const fila = (await db.query('SELECT datos, borrado FROM registros WHERE empresa_id = $1 AND coleccion = $2 AND id = $3 FOR UPDATE',
        [empresaId, ch.c, ch.id])).rows[0];
      const actual = fila && !fila.borrado ? fila.datos : null;
      let final;
      if (ch.datos === null) final = null;
      // Nuevo, o nadie lo tocó desde que este equipo lo leyó.
      else if (!actual || igual(actual, ch.base || null)) final = ch.datos;
      else final = combinar(ch.c, ch.base || null, ch.datos, actual);
      if (final === null && !actual) { finales.push({ c: ch.c, id: ch.id, datos: null }); continue; }
      if (final !== null && igual(final, actual)) { finales.push({ c: ch.c, id: ch.id, datos: actual }); continue; }
      rev += 1;
      await db.query(
        `INSERT INTO registros (empresa_id, coleccion, id, datos, borrado, rev, actualizado, actualizado_por)
         VALUES ($1, $2, $3, $4, $5, $6, now(), $7)
         ON CONFLICT (empresa_id, coleccion, id) DO UPDATE SET datos = EXCLUDED.datos, borrado = EXCLUDED.borrado,
           rev = EXCLUDED.rev, actualizado = now(), actualizado_por = EXCLUDED.actualizado_por`,
        [empresaId, ch.c, ch.id, final === null ? null : JSON.stringify(final), final === null, rev, sesion.usuario.id]);
      finales.push({ c: ch.c, id: ch.id, datos: final });
    }
    if (rev !== Number(emp.rev)) await db.query('UPDATE empresas SET rev = $2 WHERE id = $1', [empresaId, rev]);

    // Lo que cambió desde "desde" (de cualquier equipo), en orden.
    const filas = (await db.query(
      `SELECT coleccion AS c, id, datos, borrado, rev FROM registros
       WHERE empresa_id = $1 AND rev > $2 AND coleccion = ANY($3) ORDER BY rev LIMIT $4`,
      [empresaId, desde, permitidas, MAX_RESPUESTA + 1])).rows;
    const mas = filas.length > MAX_RESPUESTA;
    if (mas) filas.length = MAX_RESPUESTA;
    const salida = new Map();
    for (const f of filas) salida.set(f.c + '\u0000' + f.id, { c: f.c, id: f.id, datos: f.borrado ? null : f.datos });
    // Lo que envió este equipo, tal como quedó (aunque no haya cambiado).
    for (const f of finales) salida.set(f.c + '\u0000' + f.id, f);
    return { ok: true, rev: mas ? Number(filas[filas.length - 1].rev) : rev, mas, cambios: [...salida.values()] };
  });
}
