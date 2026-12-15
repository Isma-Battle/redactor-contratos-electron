// ---------------------------------------------------------------
// Administración de emergencia desde la consola del VPS (lo normal es
// hacerlo desde el programa, en Configuración -> Usuarios y permisos):
//
//   docker exec -it renthouse-cuentas node consola.mjs empresas
//   docker exec -it renthouse-cuentas node consola.mjs usuarios
//   docker exec -it renthouse-cuentas node consola.mjs crear-vendedor correo@ejemplo.com "Tu nombre"
//   docker exec -it renthouse-cuentas node consola.mjs nueva-clave correo@ejemplo.com
//
// "crear-vendedor" y "nueva-clave" muestran una contraseña temporal que se
// cambia al entrar.
// ---------------------------------------------------------------
import { abrirBase, urlBase } from './base.mjs';
import { hashClave, claveTemporal, nuevoId, normalizarCorreo, correoValido } from './seguridad.mjs';

const base = await abrirBase(urlBase());
const [accion, a, b] = process.argv.slice(2);
const salir = (msg, codigo) => { console.log(msg); base.pool.end().finally(() => process.exit(codigo || 0)); };

if (accion === 'empresas') {
  const r = await base.consulta(`SELECT e.nombre, e.suspendida, e.modulos, (SELECT count(*) FROM usuarios u WHERE u.empresa_id = e.id) AS usuarios,
    (SELECT count(*) FROM registros r WHERE r.empresa_id = e.id AND NOT r.borrado) AS registros FROM empresas e ORDER BY e.nombre`);
  r.rows.forEach(e => console.log([e.nombre, e.usuarios + ' usuarios', e.registros + ' registros', e.suspendida ? 'SUSPENDIDA' : '', Array.isArray(e.modulos) ? e.modulos.join(',') : 'todas'].filter(Boolean).join('  |  ')));
  salir(r.rows.length + ' empresas');
} else if (accion === 'usuarios') {
  const r = await base.consulta('SELECT u.email, u.nombre, u.rol, u.suspendido, e.nombre AS empresa FROM usuarios u JOIN empresas e ON e.id = u.empresa_id ORDER BY e.nombre, u.email');
  r.rows.forEach(u => console.log([u.empresa, u.email, u.nombre, u.rol || '-', u.suspendido ? 'SUSPENDIDO' : ''].filter(Boolean).join('  |  ')));
  salir(r.rows.length + ' usuarios');
} else if (accion === 'crear-vendedor') {
  const email = normalizarCorreo(a);
  if (!correoValido(email)) salir('Correo no válido.', 1);
  else if ((await base.consulta('SELECT 1 FROM usuarios WHERE email = $1', [email])).rows.length) salir('Ese correo ya tiene cuenta.', 1);
  else {
    const temporal = claveTemporal();
    const e = nuevoId();
    await base.consulta('INSERT INTO empresas (id, nombre) VALUES ($1, $2)', [e, b || 'Vendedor']);
    await base.consulta('INSERT INTO usuarios (id, empresa_id, email, nombre, clave, debe_cambiar, rol) VALUES ($1, $2, $3, $4, $5, true, $6)',
      [nuevoId(), e, email, b || '', await hashClave(temporal), 'vendedor']);
    salir('Cuenta de vendedor creada: ' + email + '\nContraseña temporal: ' + temporal + '\n(se cambia al entrar)');
  }
} else if (accion === 'nueva-clave') {
  const email = normalizarCorreo(a);
  const temporal = claveTemporal();
  const r = await base.consulta('UPDATE usuarios SET clave = $2, debe_cambiar = true, fallos = 0, bloqueado_hasta = NULL WHERE email = $1 RETURNING id', [email, await hashClave(temporal)]);
  if (!r.rows.length) salir('No existe ' + email, 1);
  else {
    await base.consulta('DELETE FROM sesiones WHERE usuario_id = $1', [r.rows[0].id]);
    salir('Contraseña temporal de ' + email + ': ' + temporal + '\n(se cambia al entrar)');
  }
} else {
  salir('Uso: node consola.mjs empresas | usuarios | crear-vendedor CORREO "NOMBRE" | nueva-clave CORREO', 1);
}
