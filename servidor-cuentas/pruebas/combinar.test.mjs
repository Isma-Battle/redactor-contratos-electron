// Pruebas de la combinación de cambios (sin base de datos): node --test pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import { combinar, igual } from '../src/sync.mjs';
import { coleccionesPermitidas, modulosEfectivos } from '../src/modulos.mjs';

test('igual compara objetos sin importar el orden de las claves', () => {
  assert.ok(igual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  assert.ok(!igual({ a: 1 }, { a: 2 }));
  assert.ok(igual({ a: 1, b: undefined }, { a: 1 }));
});

test('cada equipo gana en los campos que él cambió', () => {
  const base = { id: 'x', nombre: 'Ana', telefono: '1', email: 'a@a' };
  const mio = { id: 'x', nombre: 'Ana María', telefono: '1', email: 'a@a' };
  const suyo = { id: 'x', nombre: 'Ana', telefono: '2', email: 'a@a' };
  assert.deepEqual(combinar('inquilinos', base, mio, suyo), { id: 'x', nombre: 'Ana María', telefono: '2', email: 'a@a' });
});

test('un campo que el equipo quitó se quita', () => {
  assert.deepEqual(combinar('pagos', { id: 'p', nota: 'x', monto: 1 }, { id: 'p', monto: 1 }, { id: 'p', nota: 'x', monto: 5 }), { id: 'p', monto: 5 });
});

test('la existencia se suma como diferencia (dos cajas venden la misma pieza)', () => {
  const base = { id: 'p', stock: 10, precio: 100 };
  const cajaA = { id: 'p', stock: 8, precio: 100 };   // vendió 2
  const servidorTrasCajaB = { id: 'p', stock: 7, precio: 100 }; // la caja B vendió 3
  assert.equal(combinar('productos', base, cajaA, servidorTrasCajaB).stock, 5);
});

test('las secuencias de NCF nunca retroceden', () => {
  const base = { apNcf: { B02: { siguiente: 10, hasta: 500 } } };
  const mio = { apNcf: { B02: { siguiente: 12, hasta: 500 } } };
  const suyo = { apNcf: { B02: { siguiente: 15, hasta: 500 } } };
  assert.equal(combinar('_ajustes', base, mio, suyo).apNcf.B02.siguiente, 15);
  const mio2 = { apNcf: { B02: { siguiente: 20, hasta: 500 } } };
  assert.equal(combinar('_ajustes', base, mio2, suyo).apNcf.B02.siguiente, 20);
});

test('permisos por grupo de datos', () => {
  assert.ok(!coleccionesPermitidas(null).includes('productos'), 'todas las secciones no incluye Autopartes');
  assert.ok(coleccionesPermitidas(null).includes('contratos'));
  const tienda = coleccionesPermitidas(['caja', 'configuracion']);
  assert.ok(tienda.includes('productos') && tienda.includes('_ajustes') && !tienda.includes('inquilinos'));
  assert.deepEqual(coleccionesPermitidas(['casos']).sort(), ['_ajustes', 'casos', 'clientes', 'eventos']);
});

test('secciones efectivas: lo del usuario dentro de lo de su empresa', () => {
  const empresa = { modulos: ['caja', 'inventario', 'configuracion'] };
  assert.deepEqual(modulosEfectivos({ rol: '', modulos: ['caja', 'contratos'] }, empresa), ['caja']);
  assert.deepEqual(modulosEfectivos({ rol: 'admin', modulos: null }, empresa), ['caja', 'inventario', 'configuracion']);
  assert.equal(modulosEfectivos({ rol: '', modulos: null }, { modulos: null }), null, 'null = todas menos Autopartes');
});
