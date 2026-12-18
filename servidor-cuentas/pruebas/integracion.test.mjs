// Prueba de punta a punta contra una PostgreSQL de prueba (se BORRAN sus tablas):
//   PRUEBA_DATABASE_URL=postgres://renthouse:clave@localhost:55432/renthouse node --test pruebas/
// Sin PRUEBA_DATABASE_URL se omite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const URL_BASE = process.env.PRUEBA_DATABASE_URL;
const aqui = path.dirname(fileURLToPath(import.meta.url));
const PUERTO = 18790 + Math.floor(Math.random() * 1000);
const API = 'http://127.0.0.1:' + PUERTO;

test('servidor de cuentas de punta a punta', { skip: !URL_BASE && 'sin PRUEBA_DATABASE_URL' }, async (t) => {
  // Base limpia.
  const limpia = new pg.Client({ connectionString: URL_BASE });
  await limpia.connect();
  await limpia.query('DROP TABLE IF EXISTS licencias_vinculadas, registros, sesiones, usuarios, empresas CASCADE');
  await limpia.end();

  // Clave de firma y licencias antiguas de prueba.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rh-cuentas-'));
  const par = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(path.join(dir, 'clave.json'), JSON.stringify(par.privateKey.export({ format: 'jwk' })));
  fs.writeFileSync(path.join(dir, 'licencias.json'), JSON.stringify({
    'TIENDA-1': JSON.stringify({ rol: 'admin', maxUsuarios: 2, nombre: 'Repuestos El Pistón', modulos: ['tablero', 'caja', 'inventario', 'configuracion'], deviceId: 'pc-dueno' }),
    'CAJERO-1': JSON.stringify({ owner: 'TIENDA-1', nombre: 'Caja 2', modulos: ['caja', 'inventario'] }),
    'HUERFANO': JSON.stringify({ owner: 'NADIE' }),
    'VEND-1': JSON.stringify({ rol: 'vendedor' }),
    'SUSP': JSON.stringify({ suspendida: true })
  }));
  const srv = spawn(process.execPath, [path.join(aqui, '..', 'src', 'servidor.mjs')], {
    env: Object.assign({}, process.env, { DATABASE_URL: URL_BASE, PUERTO: String(PUERTO), HOST: '127.0.0.1', LIMITE_ENTRAR: '1000', CLAVE_PRIVADA: path.join(dir, 'clave.json'), LICENCIAS: path.join(dir, 'licencias.json') }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  srv.stdout.on('data', d => { log += d; });
  srv.stderr.on('data', d => { log += d; });
  t.after(() => srv.kill());
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(API + '/salud')).ok) break; } catch (err) { /* aún no */ }
    await new Promise(r => setTimeout(r, 200));
  }

  const post = async (ruta, cuerpo, sesion) => {
    const r = await fetch(API + ruta, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, sesion ? { Authorization: 'Bearer ' + sesion } : {}), body: JSON.stringify(cuerpo || {}) });
    const j = await r.json();
    j.status = r.status;
    return j;
  };
  const verificar = (token) => {
    const [d, f] = token.split('.');
    assert.ok(crypto.verify(null, Buffer.from(d, 'base64url'), par.publicKey, Buffer.from(f, 'base64url')), 'firma válida');
    return JSON.parse(Buffer.from(d, 'base64url').toString());
  };

  await t.test('salud', async () => assert.equal((await (await fetch(API + '/salud')).json()).ok, true));

  // ---------- Convertir claves antiguas ----------
  let dueno, cajero;
  await t.test('la clave del dueño crea su empresa (solo desde su equipo)', async () => {
    assert.equal((await post('/cuenta/vincular-licencia', { licencia: 'TIENDA-1', email: 'dueno@pistón.do', clave: 'clave-segura-1', equipo: 'otro-pc' })).reason, 'in_use_elsewhere');
    assert.equal((await post('/cuenta/vincular-licencia', { licencia: 'NO-EXISTE', email: 'x@y.do', clave: 'clave-segura-1', equipo: 'pc' })).reason, 'invalid_key');
    assert.equal((await post('/cuenta/vincular-licencia', { licencia: 'SUSP', email: 'x@y.do', clave: 'clave-segura-1', equipo: 'pc' })).reason, 'disabled');
    assert.equal((await post('/cuenta/vincular-licencia', { licencia: 'TIENDA-1', email: 'dueno@piston.do', clave: 'corta', equipo: 'pc-dueno' })).reason, 'weak_password');
    dueno = await post('/cuenta/vincular-licencia', { licencia: 'TIENDA-1', email: 'Dueno@Piston.do', clave: 'clave-segura-1', equipo: 'pc-dueno', nombre: 'Pedro' });
    assert.equal(dueno.ok, true, JSON.stringify(dueno));
    assert.equal(dueno.usuario.rol, 'admin');
    assert.equal(dueno.empresa.nombre, 'Repuestos El Pistón');
    const lic = verificar(dueno.licencia);
    assert.equal(lic.d, 'pc-dueno');
    assert.equal(lic.r, 'admin');
    // La licencia de la tienda da el módulo Autopartes; el dueño lo tiene completo.
    assert.deepEqual(lic.m.filter(x => !x.startsWith('ap-')), ['tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores', 'configuracion']);
    assert.ok(lic.m.includes('ap-costos'));
    assert.equal((await post('/cuenta/vincular-licencia', { licencia: 'TIENDA-1', email: 'otro@piston.do', clave: 'clave-segura-1', equipo: 'pc-dueno' })).reason, 'already_linked');
  });
  await t.test('un empleado entra en la empresa de su dueño', async () => {
    assert.equal((await post('/cuenta/vincular-licencia', { licencia: 'HUERFANO', email: 'h@h.do', clave: 'clave-segura-1', equipo: 'pc' })).reason, 'owner_not_linked');
    assert.equal((await post('/cuenta/vincular-licencia', { licencia: 'CAJERO-1', email: 'dueno@piston.do', clave: 'clave-segura-1', equipo: 'pc-caja2' })).reason, 'email_taken');
    cajero = await post('/cuenta/vincular-licencia', { licencia: 'CAJERO-1', email: 'caja2@piston.do', clave: 'clave-segura-2', equipo: 'pc-caja2' });
    assert.equal(cajero.ok, true);
    assert.equal(cajero.empresa.id, dueno.empresa.id);
    assert.deepEqual(verificar(cajero.licencia).m, ['caja', 'inventario']);
  });

  // ---------- Entrar ----------
  await t.test('entrar con correo y contraseña', async () => {
    assert.equal((await post('/cuenta/entrar', { email: 'dueno@piston.do', clave: 'mala-mala', equipo: 'pc-dueno' })).reason, 'bad_credentials');
    assert.equal((await post('/cuenta/entrar', { email: 'nadie@piston.do', clave: 'mala-mala', equipo: 'pc-dueno' })).reason, 'bad_credentials');
    const r = await post('/cuenta/entrar', { email: ' DUENO@piston.do ', clave: 'clave-segura-1', equipo: 'pc-dueno-2' });
    assert.equal(r.ok, true);
    assert.ok(r.sesion);
    const s = await post('/cuenta/sesion', {}, r.sesion);
    assert.equal(s.ok, true);
    assert.equal(verificar(s.licencia).d, 'pc-dueno-2');
    assert.equal((await post('/cuenta/salir', {}, r.sesion)).ok, true);
    assert.equal((await post('/cuenta/sesion', {}, r.sesion)).status, 401);
    assert.equal((await post('/cuenta/sesion', {}, 'inventada')).reason, 'session_expired');
  });

  // ---------- Administración del dueño ----------
  let temporal, nuevo;
  await t.test('el dueño crea usuarios hasta su límite y solo con sus secciones', async () => {
    const l = await post('/admin', { accion: 'usuarios-listar' }, dueno.sesion);
    assert.equal(l.ok, true);
    assert.equal(l.usuarios.length, 2);
    const c = await post('/admin', { accion: 'usuario-crear', email: 'ana@piston.do', nombre: 'Ana', modulos: ['caja', 'contratos', 'ap-descuentos'] }, dueno.sesion);
    assert.equal(c.ok, true, JSON.stringify(c));
    assert.deepEqual(c.usuario.modulos, ['caja', 'ap-descuentos'], 'no puede dar permisos fuera de los módulos de la empresa');
    assert.deepEqual(l.empresa.modulos, ['autopartes']);
    assert.ok(l.tope.includes('ap-anular') && !l.tope.includes('contratos'));
    temporal = c.claveTemporal;
    nuevo = c.usuario.id;
    assert.equal((await post('/admin', { accion: 'usuario-crear', email: 'tercero@piston.do' }, dueno.sesion)).reason, 'limit_reached');
    assert.equal((await post('/admin', { accion: 'empresas-listar' }, dueno.sesion)).reason, 'bad_request');
    assert.equal((await post('/admin', { accion: 'usuarios-listar' }, cajero.sesion)).reason, 'forbidden');
  });
  await t.test('la contraseña temporal obliga a cambiarla', async () => {
    const r = await post('/cuenta/entrar', { email: 'ana@piston.do', clave: temporal, equipo: 'pc-ana' });
    assert.equal(r.ok, true);
    assert.equal(r.usuario.debeCambiar, true);
    assert.equal((await post('/cuenta/cambiar-clave', { actual: temporal, nueva: '123' }, r.sesion)).reason, 'weak_password');
    assert.equal((await post('/cuenta/cambiar-clave', { actual: temporal, nueva: 'la-nueva-clave' }, r.sesion)).ok, true);
    assert.equal((await post('/cuenta/entrar', { email: 'ana@piston.do', clave: 'la-nueva-clave', equipo: 'pc-ana' })).usuario.debeCambiar, false);
    // Quitar el PIN olvidado: comprueba la contraseña de la sesión.
    assert.equal((await post('/cuenta/verificar-clave', { clave: 'otra' }, r.sesion)).reason, 'bad_credentials');
    assert.equal((await post('/cuenta/verificar-clave', { clave: 'la-nueva-clave' }, r.sesion)).ok, true);
    // Suspender cierra sus sesiones.
    assert.equal((await post('/admin', { accion: 'usuario-guardar', id: nuevo, suspendido: true }, dueno.sesion)).ok, true);
    assert.equal((await post('/cuenta/sesion', {}, r.sesion)).status, 401);
    assert.equal((await post('/cuenta/entrar', { email: 'ana@piston.do', clave: 'la-nueva-clave', equipo: 'pc-ana' })).reason, 'disabled');
  });

  // ---------- Sincronización ----------
  await t.test('dos cajas comparten datos y la existencia no se pisa', async () => {
    const p = { id: 'prd1', codigo: 'FIL-1', nombre: 'Filtro', stock: 10, precio: 295 };
    let a = await post('/sync', { rev: 0, cambios: [{ c: 'productos', id: 'prd1', base: null, datos: p }] }, dueno.sesion);
    assert.equal(a.ok, true, JSON.stringify(a));
    const revA = a.rev;
    let b = await post('/sync', { rev: 0, cambios: [] }, cajero.sesion);
    assert.deepEqual(b.cambios.find(x => x.id === 'prd1').datos, p);
    const revB = b.rev;
    // Las dos venden sin saber de la otra.
    a = await post('/sync', { rev: revA, cambios: [{ c: 'productos', id: 'prd1', base: p, datos: Object.assign({}, p, { stock: 8 }) }] }, dueno.sesion);
    b = await post('/sync', { rev: revB, cambios: [{ c: 'productos', id: 'prd1', base: p, datos: Object.assign({}, p, { stock: 7, precio: 300 }) }] }, cajero.sesion);
    const final = b.cambios.find(x => x.id === 'prd1').datos;
    assert.equal(final.stock, 5);
    assert.equal(final.precio, 300);
    a = await post('/sync', { rev: a.rev, cambios: [] }, dueno.sesion);
    assert.equal(a.cambios.find(x => x.id === 'prd1').datos.stock, 5);
    // Borrar llega a los demás.
    a = await post('/sync', { rev: a.rev, cambios: [{ c: 'productos', id: 'prd1', base: final, datos: null }] }, dueno.sesion);
    b = await post('/sync', { rev: b.rev, cambios: [] }, cajero.sesion);
    assert.equal(b.cambios.find(x => x.id === 'prd1').datos, null);
  });
  await t.test('nadie toca datos de secciones que no tiene', async () => {
    const r = await post('/sync', { rev: 0, cambios: [{ c: 'contratos', id: 'c1', base: null, datos: { id: 'c1' } }] }, cajero.sesion);
    assert.equal(r.reason, 'bad_change');
    assert.equal(r.detalle, 'permiso');
    assert.equal((await post('/sync', { rev: 0, cambios: [{ c: 'inventada', id: 'c1', datos: {} }] }, dueno.sesion)).detalle, 'coleccion');
    assert.equal((await post('/sync', { rev: 999999, cambios: [] }, dueno.sesion)).reason, 'rev_ahead');
  });

  // ---------- Vendedor y aislamiento entre empresas ----------
  await t.test('el vendedor crea empresas y cada una ve solo lo suyo', async () => {
    const v = await post('/cuenta/vincular-licencia', { licencia: 'VEND-1', email: 'yo@renthouse.do', clave: 'clave-vendedor', equipo: 'pc-vend' });
    assert.equal(v.usuario.rol, 'vendedor');
    const e = await post('/admin', { accion: 'empresa-crear', nombre: 'Inmobiliaria Sol', email: 'sol@sol.do', modulos: null, maxUsuarios: 3, maxEquipos: 1 }, v.sesion);
    assert.equal(e.ok, true, JSON.stringify(e));
    const sol = await post('/cuenta/entrar', { email: 'sol@sol.do', clave: e.claveTemporal, equipo: 'pc-sol' });
    assert.equal(sol.ok, true);
    assert.equal(sol.usuario.debeCambiar, true);
    assert.equal((await post('/cuenta/cambiar-clave', { actual: e.claveTemporal, nueva: 'clave-sol-segura' }, sol.sesion)).ok, true);
    assert.equal((await post('/cuenta/entrar', { email: 'sol@sol.do', clave: 'clave-sol-segura', equipo: 'pc-sol' })).ok, true);
    assert.equal((await post('/cuenta/entrar', { email: 'sol@sol.do', clave: e.claveTemporal, equipo: 'pc-sol-2' })).reason, 'bad_credentials');
    assert.equal((await post('/cuenta/entrar', { email: 'sol@sol.do', clave: 'clave-sol-segura', equipo: 'pc-sol-2' })).reason, 'device_limit');
    const s1 = await post('/sync', { rev: 0, cambios: [{ c: 'inquilinos', id: 'inq1', base: null, datos: { id: 'inq1', nombre: 'Juan' } }] }, sol.sesion);
    assert.equal(s1.ok, true);
    assert.ok(!s1.cambios.some(x => x.c === 'productos'), 'no ve datos de otra empresa');
    const t2 = await post('/sync', { rev: 0, cambios: [] }, dueno.sesion);
    assert.ok(!t2.cambios.some(x => x.id === 'inq1'), 'la tienda no ve los inquilinos de Sol');
    const l = await post('/admin', { accion: 'empresas-listar' }, v.sesion);
    assert.equal(l.empresas.length, 3);
    assert.deepEqual(l.empresas.find(x => x.id === e.empresa.id).modulos, ['alquileres', 'finanzas', 'legal', 'redactor']);
    // El vendedor activa módulos: Finanzas trae Alquileres.
    const m = await post('/admin', { accion: 'empresa-guardar', id: e.empresa.id, modulos: ['finanzas', 'autopartes'] }, v.sesion);
    assert.deepEqual(m.empresa.modulos, ['alquileres', 'finanzas', 'autopartes']);
    const s2 = await post('/cuenta/sesion', {}, sol.sesion);
    assert.ok(verificar(s2.licencia).m.includes('caja') && !verificar(s2.licencia).m.includes('casos'), 'los módulos nuevos llegan al renovar');
    const g = await post('/admin', { accion: 'empresa-guardar', id: e.empresa.id, suspendida: true }, v.sesion);
    assert.equal(g.empresa.suspendida, true);
    assert.equal((await post('/sync', { rev: 0, cambios: [] }, sol.sesion)).reason, 'disabled');

    assert.equal((await post('/admin', { accion: 'empresa-borrar', id: '00000000-0000-0000-0000-000000000000' }, v.sesion)).reason, 'not_found');
    assert.equal((await post('/admin', { accion: 'empresa-borrar', id: v.empresa.id }, v.sesion)).reason, 'forbidden',
      'el vendedor no puede borrar su propia cuenta');
    const borrada = await post('/admin', { accion: 'empresa-borrar', id: e.empresa.id }, v.sesion);
    assert.equal(borrada.ok, true);
    assert.equal((await post('/cuenta/sesion', {}, sol.sesion)).status, 401, 'el borrado cierra las sesiones del cliente');
    assert.equal((await post('/cuenta/entrar', { email: 'sol@sol.do', clave: 'clave-sol-segura', equipo: 'pc-sol' })).reason, 'bad_credentials');
    const despues = await post('/admin', { accion: 'empresas-listar' }, v.sesion);
    assert.ok(!despues.empresas.some(x => x.id === e.empresa.id));
    const db = new pg.Client({ connectionString: URL_BASE });
    await db.connect();
    assert.equal((await db.query('SELECT count(*) FROM registros WHERE empresa_id = $1', [e.empresa.id])).rows[0].count, '0',
      'el borrado elimina también los registros sincronizados');
    await db.end();
  });

  await t.test('demasiados intentos bloquean la cuenta un rato', async () => {
    let r;
    for (let i = 0; i < 8; i++) r = await post('/cuenta/entrar', { email: 'caja2@piston.do', clave: 'mala-' + i, equipo: 'pc' });
    assert.equal(r.reason, 'locked', JSON.stringify(r));
    assert.equal((await post('/cuenta/entrar', { email: 'caja2@piston.do', clave: 'clave-segura-2', equipo: 'pc' })).reason, 'locked');
  });

  assert.ok(!/Error:/.test(log), log);
});
