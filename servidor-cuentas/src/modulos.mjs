// ---------------------------------------------------------------
// Secciones y permisos del programa (igual que en
// servidor-licencias/worker.js y renderer/gestion.js: si se agrega una
// sección, hay que agregarla en los tres).
// ---------------------------------------------------------------
export const MODULOS = ['resumen', 'propietarios', 'edificios', 'unidades', 'inquilinos', 'contratos', 'mantenimiento',
  'cobros', 'gastos', 'liquidaciones', 'balance', 'reportes', 'clientes', 'casos', 'agenda',
  'tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores',
  'ap-descuentos', 'ap-precios', 'ap-credito', 'ap-anular', 'ap-devoluciones', 'ap-costos', 'ap-ajustes', 'ap-cuadre', 'ap-tienda',
  'redactor', 'configuracion'];
// Autopartes se da aparte: "todas las secciones" (null) no la incluye.
export const VISTAS_TIENDA = ['tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores'];
export const APARTE = MODULOS.filter(x => VISTAS_TIENDA.includes(x) || x.startsWith('ap-'));
export const POR_DEFECTO = MODULOS.filter(x => !APARTE.includes(x));
// Roles: "vendedor" (quien vende el programa: administra todas las
// empresas) y "admin" (el dueño de una empresa: administra sus usuarios).
export const ROLES = ['vendedor', 'admin'];

// Lista de secciones válida o null (= todas las de POR_DEFECTO).
export function limpiarModulos(lista) {
  return Array.isArray(lista) ? MODULOS.filter(x => lista.includes(x)) : null;
}
// null = POR_DEFECTO.
export function interseccion(a, b) {
  if (!a && !b) return null;
  const otra = b || POR_DEFECTO;
  return (a || POR_DEFECTO).filter(x => otra.includes(x));
}
// Lo que puede ver un usuario: lo suyo dentro de lo de su empresa. El
// vendedor lo ve todo (también Autopartes).
export function modulosEfectivos(usuario, empresa) {
  if (usuario.rol === 'vendedor') return MODULOS.slice();
  // Sin lista propia: las mismas de su empresa.
  const propias = limpiarModulos(usuario.modulos);
  let m = propias ? interseccion(propias, empresa.modulos || null) : (limpiarModulos(empresa.modulos) || null);
  if (m && usuario.rol === 'admin' && !m.includes('configuracion')) m = m.concat('configuracion');
  return m;
}
export function planDe(modulos) {
  return modulos && modulos.every(m => m === 'redactor' || m === 'configuracion') ? 'redactor' : 'completo';
}

// ---------- Datos que se sincronizan ----------
// Cada colección del archivo de datos pertenece a un grupo; un usuario
// solo descarga y modifica los grupos de las secciones que tiene. La
// configuración (_ajustes) la tienen todos.
export const COLECCIONES = {
  propietarios: 'alquiler', edificios: 'alquiler', unidades: 'alquiler', inquilinos: 'alquiler', contratos: 'alquiler',
  pagos: 'alquiler', gastos: 'alquiler', liquidaciones: 'alquiler', reparaciones: 'alquiler', actas: 'alquiler',
  clientes: 'legal', casos: 'legal', eventos: 'legal',
  productos: 'tienda', ventas: 'tienda', compras: 'tienda', proveedores: 'tienda', apclientes: 'tienda', apdevoluciones: 'tienda', apturnos: 'tienda',
  _ajustes: 'todos'
};
const VISTAS_GRUPO = {
  alquiler: ['resumen', 'propietarios', 'edificios', 'unidades', 'inquilinos', 'contratos', 'mantenimiento', 'cobros', 'gastos', 'liquidaciones', 'balance', 'reportes', 'redactor', 'agenda'],
  legal: ['clientes', 'casos', 'agenda', 'redactor'],
  tienda: VISTAS_TIENDA
};
export function gruposPermitidos(modulos) {
  const m = modulos || POR_DEFECTO;
  const g = new Set(['todos']);
  for (const [grupo, vistas] of Object.entries(VISTAS_GRUPO)) if (vistas.some(v => m.includes(v))) g.add(grupo);
  return g;
}
export function coleccionesPermitidas(modulos) {
  const g = gruposPermitidos(modulos);
  return Object.keys(COLECCIONES).filter(c => g.has(COLECCIONES[c]));
}
