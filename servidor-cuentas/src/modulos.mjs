// ---------------------------------------------------------------
// Módulos y permisos (como las aplicaciones de Odoo).
//
// MÓDULO: un apartado del panel (Alquileres, Finanzas, Legal, Autopartes,
// Redactor). El vendedor elige qué módulos tiene cada empresa
// (empresas.modulos, lista de módulos; null = APPS_POR_DEFECTO).
//
// PERMISO: lo que puede usar cada usuario dentro de los módulos de su
// empresa: las pantallas de cada módulo y sus acciones (ap-*), más
// Configuración. Se guarda en usuarios.modulos (lista de permisos;
// null = todo lo de los módulos de su empresa). El dueño de la empresa
// (rol "admin") tiene siempre todo lo de sus módulos; el vendedor, todo.
//
// Igual que en renderer/gestion.js (MODULOS_APP): si se agrega una
// pantalla o un módulo, hay que agregarlo en los dos.
// ---------------------------------------------------------------
export const APPS = {
  alquileres: { nombre: 'Alquileres', vistas: ['resumen', 'propietarios', 'edificios', 'unidades', 'inquilinos', 'contratos', 'mantenimiento'] },
  finanzas: { nombre: 'Finanzas', vistas: ['cobros', 'gastos', 'liquidaciones', 'balance', 'reportes'], requiere: ['alquileres'] },
  legal: { nombre: 'Legal', vistas: ['clientes', 'casos', 'agenda'] },
  autopartes: { nombre: 'Autopartes', vistas: ['tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores'],
    acciones: ['ap-descuentos', 'ap-precios', 'ap-credito', 'ap-anular', 'ap-devoluciones', 'ap-costos', 'ap-ajustes', 'ap-cuadre', 'ap-tienda'] },
  redactor: { nombre: 'Redactor de contratos', vistas: ['redactor'] }
};
export const LISTA_APPS = Object.keys(APPS);
// Empresas sin lista (las de antes): todo menos Autopartes.
export const APPS_POR_DEFECTO = ['alquileres', 'finanzas', 'legal', 'redactor'];
export const elementosApp = (a) => APPS[a].vistas.concat(APPS[a].acciones || []);
// Todos los permisos que existen (pantallas, acciones y Configuración).
export const PERMISOS = LISTA_APPS.flatMap(elementosApp).concat('configuracion');
export const VISTAS_TIENDA = APPS.autopartes.vistas;
// Roles: "vendedor" (quien vende el programa: administra todas las
// empresas) y "admin" (el dueño de una empresa: administra sus usuarios).
export const ROLES = ['vendedor', 'admin'];

// Lista de módulos válida (con lo que cada uno requiere) o null. Acepta
// también listas de pantallas (como se guardaban antes): cada pantalla
// trae su módulo.
export function limpiarApps(lista) {
  if (!Array.isArray(lista)) return null;
  const s = new Set();
  for (const x of lista) {
    if (APPS[x]) s.add(x);
    else { const a = LISTA_APPS.find(k => elementosApp(k).includes(x)); if (a) s.add(a); }
  }
  for (const a of [...s]) (APPS[a].requiere || []).forEach(r => s.add(r));
  return LISTA_APPS.filter(a => s.has(a));
}
// Módulos de una empresa (siempre una lista).
export const appsDe = (empresa) => limpiarApps(empresa && empresa.modulos) || APPS_POR_DEFECTO.slice();
// Todos los permisos de unos módulos (y Configuración).
export const permisosDeApps = (apps) => PERMISOS.filter(p => p === 'configuracion' || apps.some(a => elementosApp(a).includes(p)));
// Lista de permisos válida o null (= todos los de sus módulos).
export const limpiarPermisos = (lista) => Array.isArray(lista) ? PERMISOS.filter(x => lista.includes(x)) : null;

// Lo que puede usar un usuario: sus permisos dentro de los módulos de su
// empresa (siempre una lista).
export function modulosEfectivos(usuario, empresa) {
  if (usuario.rol === 'vendedor') return PERMISOS.slice();
  const tope = permisosDeApps(appsDe(empresa));
  if (usuario.rol === 'admin') return tope;
  const propios = limpiarPermisos(usuario.modulos);
  return propios ? tope.filter(p => propios.includes(p)) : tope;
}
export function planDe(modulos) {
  return modulos && modulos.every(m => m === 'redactor' || m === 'configuracion') ? 'redactor' : 'completo';
}

// ---------- Datos que se sincronizan ----------
// Cada colección del archivo de datos pertenece a un grupo; un usuario
// solo descarga y modifica los grupos de las pantallas que tiene. La
// configuración (_ajustes) la tienen todos.
export const COLECCIONES = {
  propietarios: 'alquiler', edificios: 'alquiler', unidades: 'alquiler', inquilinos: 'alquiler', contratos: 'alquiler',
  pagos: 'alquiler', gastos: 'alquiler', liquidaciones: 'alquiler', reparaciones: 'alquiler', actas: 'alquiler',
  clientes: 'legal', casos: 'legal', eventos: 'legal',
  productos: 'tienda', ventas: 'tienda', compras: 'tienda', proveedores: 'tienda', apclientes: 'tienda', apdevoluciones: 'tienda', apturnos: 'tienda',
  _ajustes: 'todos'
};
// El redactor y la agenda usan los datos de alquileres y de legal.
const VISTAS_GRUPO = {
  alquiler: APPS.alquileres.vistas.concat(APPS.finanzas.vistas, 'redactor', 'agenda'),
  legal: ['clientes', 'casos', 'agenda', 'redactor'],
  tienda: VISTAS_TIENDA
};
export function gruposPermitidos(modulos) {
  const m = modulos || permisosDeApps(APPS_POR_DEFECTO);
  const g = new Set(['todos']);
  for (const [grupo, vistas] of Object.entries(VISTAS_GRUPO)) if (vistas.some(v => m.includes(v))) g.add(grupo);
  return g;
}
export function coleccionesPermitidas(modulos) {
  const g = gruposPermitidos(modulos);
  return Object.keys(COLECCIONES).filter(c => g.has(COLECCIONES[c]));
}
