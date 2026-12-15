(function(){
  // ---------------------------------------------------------------
  // Autopartes: inventario de piezas, punto de venta con factura,
  // compras a proveedores (entrada de mercancía) y proveedores.
  //
  // Son cuatro secciones con permiso propio en el servidor de licencias
  // ('inventario', 'ventas', 'compras', 'proveedores'). Usa los datos, los
  // formularios y la impresión de gestion.js a través de window.rcGestion.
  //
  // db.productos: { id, codigo, nombre, marca, categoria, numeroParte,
  //   vehiculos, ubicacion, proveedorId, costo, precio, itbis (true si
  //   lleva ITBIS), stock, stockMinimo, notas, ajustes:[{ fecha, antes,
  //   despues, motivo }] }
  // db.proveedores: { id, nombre, rnc, contacto, telefono, email, direccion, notas }
  // db.compras: { id, numero, fecha, proveedorId, factura, notas, moneda,
  //   lineas:[{ productoId, codigo, nombre, cantidad, costo }], total, anulada }
  // db.ventas: { id, numero, fecha, hora, cliente, clienteDocumento,
  //   clienteTelefono, metodo, moneda, lineas:[{ productoId, codigo, nombre,
  //   cantidad, precio, costo, itbis }], descuento, subtotal, itbis, total,
  //   anulada, anuladaEl }
  // Las líneas guardan código, nombre y costo del momento: una venta o
  // compra no cambia si después se edita o elimina el producto.
  // ---------------------------------------------------------------
  const G = window.rcGestion;
  if (!G) return;
  const ui = window.rcUI;
  const $ = (id) => document.getElementById(id);
  const { esc, uid, normalize, byId, todayStr, fmtDate, fmtMoney, fmtNumber, plural, round2, monthOf, fmtPeriodo, addMonthsP, badge, rowMenu, emptyState, stat } = G;
  const db = () => G.db;

  const CATEGORIAS = ['Motor', 'Frenos', 'Suspensión', 'Dirección', 'Transmisión / embrague', 'Eléctrico', 'Encendido', 'Enfriamiento',
    'Filtros', 'Lubricantes y fluidos', 'Escape', 'Carrocería', 'Iluminación', 'Neumáticos y aros', 'Baterías', 'Accesorios', 'Otros'];
  const MONEDAS = ['RD$', 'US$', '€', '$'];
  const MOTIVOS_AJUSTE = ['Conteo físico', 'Pieza dañada', 'Devolución de un cliente', 'Devolución al proveedor', 'Uso interno', 'Otro'];

  // ---------- Ajustes de la tienda (db.ajustes) ----------
  function tienda(){
    const a = db().ajustes || {};
    const tasa = Number(a.tiendaItbis);
    return {
      nombre: a.tiendaNombre || G.ajuste('despacho') || '',
      rnc: a.tiendaRnc || '', telefono: a.tiendaTelefono || '', direccion: a.tiendaDireccion || '',
      moneda: a.tiendaMoneda || G.ajuste('moneda') || 'RD$',
      itbis: a.tiendaItbis === undefined || a.tiendaItbis === null || a.tiendaItbis === '' || isNaN(tasa) ? 18 : tasa,
      conItbis: a.tiendaPreciosConItbis !== false,
      pie: a.tiendaPie || 'Gracias por su compra.'
    };
  }
  const money = (n) => fmtMoney(n, tienda().moneda);

  function openTiendaForm(){
    const t = tienda();
    G.openForm({
      title: 'Datos de la tienda',
      subtitle: 'Salen en las facturas de venta.',
      fields: [
        { name:'tiendaNombre', label:'Nombre de la tienda', full:true },
        { name:'tiendaRnc', label:'RNC' },
        { name:'tiendaTelefono', label:'Teléfono', type:'tel' },
        { name:'tiendaDireccion', label:'Dirección', full:true },
        { name:'tiendaMoneda', label:'Moneda', type:'select', options: MONEDAS.map(m => ({ value:m, label:m })) },
        { name:'tiendaItbis', label:'ITBIS (%)', type:'number', step:'0.01', min:0 },
        { name:'tiendaPreciosConItbis', label:'Los precios de venta ya incluyen el ITBIS', type:'checkbox', full:true },
        { name:'tiendaPie', label:'Nota al pie de la factura', full:true, placeholder:'Gracias por su compra.' }
      ],
      values: { tiendaNombre: (db().ajustes || {}).tiendaNombre || '', tiendaRnc: t.rnc, tiendaTelefono: t.telefono, tiendaDireccion: t.direccion,
        tiendaMoneda: t.moneda, tiendaItbis: t.itbis, tiendaPreciosConItbis: t.conItbis, tiendaPie: (db().ajustes || {}).tiendaPie || '' },
      onSave(v){
        db().ajustes = Object.assign(db().ajustes || {}, v);
        return G.persist();
      }
    });
  }

  // ---------- Productos ----------
  const stockDe = (p) => Number(p.stock) || 0;
  const agotado = (p) => stockDe(p) <= 0;
  const stockBajo = (p) => agotado(p) || (Number(p.stockMinimo) > 0 && stockDe(p) <= Number(p.stockMinimo));
  const fmtCant = (n) => String(Number(n) || 0).replace(/\.0+$/, '');
  function productoTexto(p){ return [p.codigo, p.nombre, p.marca, p.numeroParte, p.vehiculos, p.categoria, p.ubicacion].join(' '); }
  function buscarProductos(texto, max){
    const palabras = normalize(texto).split(/\s+/).filter(Boolean);
    if (!palabras.length) return [];
    return db().productos.filter(p => { const h = normalize(productoTexto(p)); return palabras.every(w => h.includes(w)); })
      .sort((a, b) => (agotado(a) - agotado(b)) || a.nombre.localeCompare(b.nombre)).slice(0, max || 50);
  }
  // Código exacto (lo que manda un lector de código de barras).
  function productoPorCodigo(texto){
    const k = String(texto || '').trim().toLowerCase();
    if (!k) return null;
    return db().productos.find(p => String(p.codigo || '').toLowerCase() === k) ||
      db().productos.find(p => String(p.numeroParte || '').toLowerCase() === k) || null;
  }
  function proveedorNombre(id){ const x = byId(db().proveedores, id); return x ? x.nombre : ''; }
  function opcionesProveedores(vacio){
    return [{ value:'', label: vacio }].concat(db().proveedores.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(x => ({ value:x.id, label:x.nombre })));
  }

  const searchProductos = $('searchProductos');
  const filterCategoria = $('filterProductosCategoria');
  const filterStock = $('filterProductosStock');
  filterCategoria.innerHTML = '<option value="">Todas las categorías</option>' + CATEGORIAS.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
  [searchProductos, filterCategoria, filterStock].forEach(el => el.addEventListener('input', renderInventario));

  function renderInventario(){
    const t = tienda();
    const prods = db().productos;
    const valorCosto = prods.reduce((s, p) => s + Math.max(0, stockDe(p)) * (Number(p.costo) || 0), 0);
    const valorVenta = prods.reduce((s, p) => s + Math.max(0, stockDe(p)) * (Number(p.precio) || 0), 0);
    const bajos = prods.filter(stockBajo);
    $('invStats').innerHTML = [
      stat('Productos', prods.length, plural(prods.reduce((s, p) => s + Math.max(0, stockDe(p)), 0), 'unidad en existencia', 'unidades en existencia')),
      stat('Valor al costo', esc(fmtMoney(round2(valorCosto), t.moneda)), 'Lo que costó lo que hay', true),
      stat('Valor a precio de venta', esc(fmtMoney(round2(valorVenta), t.moneda)), 'Si se vendiera todo', true),
      stat('Existencia baja', bajos.length, bajos.length ? plural(prods.filter(agotado).length, 'agotado', 'agotados') : 'Todo con existencia')
    ].join('');

    const el = $('tableProductos');
    if (!prods.length) {
      el.innerHTML = emptyState('Todavía no hay productos', 'Registra las piezas que vendes, con su código, precio y existencia.',
        '<button type="button" class="btn-brass" data-act="ap-nuevo-producto">+ Nuevo producto</button>');
      return;
    }
    const q = searchProductos.value.trim();
    let list = q ? buscarProductos(q, 100000) : prods.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (filterCategoria.value) list = list.filter(p => p.categoria === filterCategoria.value);
    if (filterStock.value === 'bajo') list = list.filter(stockBajo);
    else if (filterStock.value === 'agotado') list = list.filter(agotado);
    if (!list.length) { el.innerHTML = emptyState('Sin resultados', 'Ningún producto coincide con la búsqueda.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Código</th><th>Pieza</th><th>Vehículos</th><th>Ubicación</th><th class="num">Existencia</th>' +
      '<th class="num">Costo</th><th class="num">Precio</th><th></th></tr></thead><tbody>' +
      list.map(p => '<tr>' +
        '<td class="nowrap">' + (p.codigo ? esc(p.codigo) : '<span class="muted">—</span>') + '</td>' +
        '<td><span class="cell-main">' + esc(p.nombre) + '</span><span class="cell-sub">' + esc([p.marca, p.numeroParte && 'No. parte ' + p.numeroParte, p.categoria].filter(Boolean).join(' · ')) + '</span></td>' +
        '<td>' + (p.vehiculos ? esc(p.vehiculos) : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (p.ubicacion ? esc(p.ubicacion) : '<span class="muted">—</span>') + '</td>' +
        '<td class="num">' + (agotado(p) ? badge('atrasado', 'Agotado' + (stockDe(p) < 0 ? ' (' + fmtCant(p.stock) + ')' : ''))
          : stockBajo(p) ? badge('por-vencer', fmtCant(p.stock) + ' · baja') : esc(fmtCant(p.stock))) +
          (Number(p.stockMinimo) > 0 ? '<span class="cell-sub">mín. ' + esc(fmtCant(p.stockMinimo)) + '</span>' : '') + '</td>' +
        '<td class="num">' + esc(money(p.costo)) + '</td>' +
        '<td class="num"><span class="cell-main">' + esc(money(p.precio)) + '</span>' + (p.itbis === false ? '<span class="cell-sub">Exento</span>' : '') + '</td>' +
        '<td><div class="row-actions">' +
          (G.vistaPermitida('ventas') ? '<button type="button" class="btn-brass" data-act="ap-vender" data-id="' + esc(p.id) + '"' + (agotado(p) ? ' disabled' : '') + '>Vender</button>' : '') +
          '<button type="button" class="btn-panel" data-act="ap-editar-producto" data-id="' + esc(p.id) + '">Editar</button>' +
          rowMenu([
            { act:'ap-ajustar', id:p.id, label:'Ajustar existencia…' },
            G.vistaPermitida('compras') && { act:'ap-comprar', id:p.id, label:'Registrar compra…' },
            { act:'ap-movimientos', id:p.id, label:'Ver movimientos' },
            { act:'ap-duplicar-producto', id:p.id, label:'Duplicar' },
            { act:'ap-borrar-producto', id:p.id, label:'Eliminar', danger:true }
          ]) +
        '</div></td></tr>').join('') + '</tbody></table>';
  }

  function productoFields(nuevo){
    return [
      { name:'codigo', label:'Código / código de barras', placeholder:'Ej. FIL-0231' },
      { name:'numeroParte', label:'Número de parte (OEM)' },
      { name:'nombre', label:'Descripción de la pieza', required:true, full:true, placeholder:'Ej. Filtro de aceite' },
      { name:'marca', label:'Marca', placeholder:'Ej. Bosch, Denso, original...' },
      { name:'categoria', label:'Categoría', type:'select', options:[{ value:'', label:'—' }].concat(CATEGORIAS.map(c => ({ value:c, label:c }))) },
      { name:'vehiculos', label:'Vehículos compatibles', full:true, placeholder:'Ej. Toyota Corolla 2009-2013, Honda Civic 2006-2011' },
      { name:'costo', label:'Costo (' + tienda().moneda + ')', type:'number', step:'0.01', min:0 },
      { name:'precio', label:'Precio de venta (' + tienda().moneda + ')', type:'number', step:'0.01', min:0, required:true },
      { name:'itbis', label:'Lleva ITBIS', type:'checkbox' },
      { name:'_e', type:'heading', label:'Existencia' },
      nuevo
        ? { name:'stock', label:'Existencia inicial', type:'number', step:'1', min:0 }
        : { name:'_stock', type:'html', html:'<label>Existencia</label><div class="field-help">Se cambia con compras, ventas o "Ajustar existencia".</div>' },
      { name:'stockMinimo', label:'Avisar cuando queden', type:'number', step:'1', min:0, help:'Existencia mínima; 0 = solo al agotarse.' },
      { name:'ubicacion', label:'Ubicación en el almacén', placeholder:'Ej. Estante B-3' },
      { name:'proveedorId', label:'Proveedor habitual', type:'select', options: opcionesProveedores('—') },
      { name:'notas', label:'Notas', type:'textarea', full:true }
    ];
  }

  function openProductoForm(id, preset, despues){
    const current = id ? byId(db().productos, id) : null;
    const values = current ? Object.assign({}, current) : Object.assign({ itbis:true, stock:0, stockMinimo:0 }, preset || {});
    G.openForm({
      title: current ? 'Editar producto' : 'Nuevo producto',
      fields: productoFields(!current),
      values,
      async onSave(v){
        if (v.codigo) {
          const rep = db().productos.find(x => x.id !== (current && current.id) && String(x.codigo || '').toLowerCase() === v.codigo.toLowerCase());
          if (rep) return 'El código "' + v.codigo + '" ya es de "' + rep.nombre + '".';
        }
        let p = current;
        if (current) Object.assign(current, v);
        else {
          p = Object.assign({ id: uid('prd'), creado: new Date().toISOString(), ajustes:[] }, v, { stock: Number(v.stock) || 0 });
          db().productos.push(p);
        }
        const ok = await G.persist();
        if (ok && despues) despues(p);
        return ok;
      }
    });
  }

  function openAjusteForm(id){
    const p = byId(db().productos, id);
    if (!p) return;
    G.openForm({
      title: 'Ajustar existencia',
      subtitle: p.nombre + (p.codigo ? ' · ' + p.codigo : '') + ' · ahora hay ' + fmtCant(p.stock),
      fields: [
        { name:'nueva', label:'Existencia real', type:'number', step:'1', min:0, required:true },
        { name:'motivo', label:'Motivo', type:'select', options: MOTIVOS_AJUSTE.map(m => ({ value:m, label:m })) },
        { name:'nota', label:'Detalle', full:true }
      ],
      values: { nueva: stockDe(p), motivo: MOTIVOS_AJUSTE[0] },
      onSave(v){
        const antes = stockDe(p);
        if (v.nueva === antes) return true;
        p.ajustes = (p.ajustes || []).concat({ fecha: todayStr(), antes, despues: v.nueva, motivo: v.motivo + (v.nota ? ': ' + v.nota : '') });
        p.stock = v.nueva;
        return G.persist();
      }
    });
  }

  // Historial de entradas y salidas de un producto (compras, ventas y ajustes).
  async function verMovimientos(id){
    const p = byId(db().productos, id);
    if (!p) return;
    const movs = [];
    db().compras.filter(c => !c.anulada).forEach(c => c.lineas.forEach(l => { if (l.productoId === id) movs.push({ fecha:c.fecha, txt:'Compra No. ' + c.numero + (c.proveedorId ? ' · ' + proveedorNombre(c.proveedorId) : ''), n: Number(l.cantidad) }); }));
    db().ventas.filter(v => !v.anulada).forEach(v => v.lineas.forEach(l => { if (l.productoId === id) movs.push({ fecha:v.fecha, txt:'Factura No. ' + v.numero + (v.cliente ? ' · ' + v.cliente : ''), n: -Number(l.cantidad) }); }));
    (p.ajustes || []).forEach(a => movs.push({ fecha:a.fecha, txt:'Ajuste: ' + a.motivo, n: a.despues - a.antes }));
    movs.sort((a, b) => b.fecha.localeCompare(a.fecha));
    G.openForm({
      title: 'Movimientos',
      subtitle: p.nombre + ' · existencia actual: ' + fmtCant(p.stock),
      fields: [{ name:'_m', type:'html', full:true, html: movs.length
        ? '<table class="data-table compact"><thead><tr><th>Fecha</th><th>Movimiento</th><th class="num">Cantidad</th></tr></thead><tbody>' +
          movs.slice(0, 200).map(m => '<tr><td class="nowrap">' + esc(fmtDate(m.fecha)) + '</td><td>' + esc(m.txt) + '</td><td class="num' + (m.n < 0 ? ' negative' : '') + '">' +
            (m.n > 0 ? '+' : '') + esc(fmtCant(m.n)) + '</td></tr>').join('') + '</tbody></table>'
        : '<div class="field-help">Este producto no tiene compras, ventas ni ajustes.</div>' }],
      values: {},
      onSave(){ return true; }
    });
  }

  async function borrarProducto(id){
    const p = byId(db().productos, id);
    if (!p) return;
    if (!(await ui.showConfirmDialog('¿Eliminar "' + p.nombre + '" del inventario? Las ventas y compras ya registradas no cambian.', 'Eliminar producto'))) return;
    db().productos = db().productos.filter(x => x.id !== id);
    carrito = carrito.filter(l => l.productoId !== id);
    await G.persist();
    G.renderActive();
  }

  // ---------- Punto de venta ----------
  // carrito: [{ productoId, codigo, nombre, cantidad, precio, costo, itbis }]
  let carrito = [];
  const posBuscar = $('posBuscar');
  const posResultados = $('posResultados');
  const posDescuento = $('posDescuento');
  $('posMetodo').innerHTML = ['Efectivo', 'Tarjeta', 'Transferencia', 'Cheque', 'Crédito', 'Otro'].map(m => '<option>' + esc(m) + '</option>').join('');

  function resultadosHtml(list, act, vacio){
    if (!list.length) return '<div class="pos-vacio">' + vacio + '</div>';
    return list.map(p => '<button type="button" class="pos-item" data-act="' + act + '" data-id="' + esc(p.id) + '">' +
      '<span class="pos-item-main"><strong>' + esc(p.nombre) + '</strong><span>' + esc([p.codigo, p.marca, p.vehiculos].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="pos-item-side"><strong>' + esc(money(p.precio)) + '</strong><span class="' + (agotado(p) ? 'negative' : stockBajo(p) ? 'warn-text' : '') + '">' +
      (agotado(p) ? 'Agotado' : 'Hay ' + esc(fmtCant(p.stock))) + '</span></span></button>').join('');
  }

  function renderPosResultados(){
    const q = posBuscar.value.trim();
    posResultados.innerHTML = q ? resultadosHtml(buscarProductos(q, 12), 'ap-agregar', 'Ningún producto coincide.')
      : '<div class="pos-vacio">Escribe para buscar en el inventario.</div>';
  }
  posBuscar.addEventListener('input', renderPosResultados);
  posBuscar.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const exacto = productoPorCodigo(posBuscar.value);
    const lista = exacto ? [exacto] : buscarProductos(posBuscar.value, 2);
    if (lista.length === 1) agregarAlCarrito(lista[0].id);
  });

  async function agregarAlCarrito(id){
    const p = byId(db().productos, id);
    if (!p) return;
    const linea = carrito.find(l => l.productoId === id);
    const cant = (linea ? linea.cantidad : 0) + 1;
    if (cant > stockDe(p) && !(await ui.showConfirmDialog('Solo hay ' + fmtCant(p.stock) + ' de "' + p.nombre + '" en el inventario. ¿Venderlo de todos modos?', 'Sin existencia suficiente'))) return;
    if (linea) linea.cantidad = cant;
    else carrito.push({ productoId:p.id, codigo:p.codigo || '', nombre:p.nombre, cantidad:1, precio:Number(p.precio) || 0, costo:Number(p.costo) || 0, itbis:p.itbis !== false });
    posBuscar.value = '';
    renderPosResultados();
    renderCarrito();
    posBuscar.focus();
  }

  // Totales de una venta: el descuento se reparte entre las líneas, y el
  // ITBIS se separa (precios con ITBIS) o se suma (precios sin ITBIS).
  function totalesDe(lineas, descuento){
    const t = tienda();
    const tasa = t.itbis / 100;
    const bruto = lineas.reduce((s, l) => s + l.cantidad * l.precio, 0);
    const desc = Math.min(Math.max(Number(descuento) || 0, 0), bruto);
    const factor = bruto ? (bruto - desc) / bruto : 1;
    let base = 0, itbis = 0;
    lineas.forEach(l => {
      const imp = l.cantidad * l.precio * factor;
      if (!l.itbis || !tasa) { base += imp; return; }
      if (t.conItbis) { const b = imp / (1 + tasa); base += b; itbis += imp - b; }
      else { base += imp; itbis += imp * tasa; }
    });
    return { bruto: round2(bruto), descuento: round2(desc), subtotal: round2(base), itbis: round2(itbis), total: round2(base + itbis) };
  }

  function renderCarrito(){
    const el = $('posCarrito');
    if (!carrito.length) {
      el.innerHTML = '<div class="pos-vacio">Agrega productos desde la búsqueda.</div>';
      $('posTotales').innerHTML = '';
      $('posCobrar').disabled = true;
      return;
    }
    el.innerHTML = '<table class="data-table compact pos-tabla"><thead><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Precio</th><th class="num">Importe</th><th></th></tr></thead><tbody>' +
      carrito.map((l, i) => '<tr><td><span class="cell-main">' + esc(l.nombre) + '</span>' + (l.codigo ? '<span class="cell-sub">' + esc(l.codigo) + '</span>' : '') + '</td>' +
        '<td class="num"><input type="number" class="pos-num" data-linea="' + i + '" data-campo="cantidad" min="1" step="1" value="' + esc(l.cantidad) + '"></td>' +
        '<td class="num"><input type="number" class="pos-num pos-precio" data-linea="' + i + '" data-campo="precio" min="0" step="0.01" value="' + esc(l.precio) + '"></td>' +
        '<td class="num">' + esc(fmtNumber(l.cantidad * l.precio)) + '</td>' +
        '<td><button type="button" class="btn-text pos-quitar" data-act="ap-quitar" data-id="' + i + '" title="Quitar" aria-label="Quitar">×</button></td></tr>').join('') +
      '</tbody></table>';
    renderPosTotales();
  }

  function renderPosTotales(){
    const t = tienda();
    const x = totalesDe(carrito, posDescuento.value);
    $('posTotales').innerHTML =
      (x.descuento ? '<div><span>Descuento</span><span>−' + esc(money(x.descuento)) + '</span></div>' : '') +
      '<div><span>Subtotal</span><span>' + esc(money(x.subtotal)) + '</span></div>' +
      '<div><span>ITBIS (' + esc(fmtCant(t.itbis)) + '%)</span><span>' + esc(money(x.itbis)) + '</span></div>' +
      '<div class="pos-total"><span>Total</span><span>' + esc(money(x.total)) + '</span></div>';
    $('posCobrar').disabled = !carrito.length;
  }

  $('posCarrito').addEventListener('input', (e) => {
    const inp = e.target.closest('[data-linea]');
    if (!inp) return;
    const l = carrito[Number(inp.dataset.linea)];
    const n = Number(inp.value);
    if (!l || inp.value === '' || isNaN(n) || n < 0) return;
    l[inp.dataset.campo] = inp.dataset.campo === 'cantidad' ? Math.max(1, Math.round(n)) : n;
    const celda = inp.closest('tr').children[3];
    celda.textContent = fmtNumber(l.cantidad * l.precio);
    renderPosTotales();
  });
  $('posCarrito').addEventListener('change', renderCarrito);
  posDescuento.addEventListener('input', renderPosTotales);

  $('posVaciar').addEventListener('click', async () => {
    if (carrito.length && !(await ui.showConfirmDialog('¿Quitar todos los productos de la venta actual?', 'Vaciar venta'))) return;
    limpiarPos();
  });
  function limpiarPos(){
    carrito = [];
    posDescuento.value = '';
    ['posCliente', 'posClienteDoc', 'posClienteTel'].forEach(k => { $(k).value = ''; });
    $('posMetodo').selectedIndex = 0;
    renderCarrito();
  }

  const siguienteNumero = (lista) => lista.reduce((m, x) => Math.max(m, Number(x.numero) || 0), 0) + 1;

  $('posCobrar').addEventListener('click', async () => {
    if (!carrito.length) return;
    const faltan = carrito.filter(l => { const p = byId(db().productos, l.productoId); return p && l.cantidad > stockDe(p); });
    if (faltan.length && !(await ui.showConfirmDialog('No hay existencia suficiente de: ' + faltan.map(l => l.nombre).join(', ') + '. La existencia quedará en negativo. ¿Registrar la venta?', 'Sin existencia suficiente'))) return;
    const t = tienda();
    const x = totalesDe(carrito, posDescuento.value);
    const ahora = new Date();
    const venta = {
      id: uid('vta'), numero: siguienteNumero(db().ventas), fecha: todayStr(),
      hora: String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0'),
      cliente: $('posCliente').value.trim(), clienteDocumento: $('posClienteDoc').value.trim(), clienteTelefono: $('posClienteTel').value.trim(),
      metodo: $('posMetodo').value, moneda: t.moneda, itbisTasa: t.itbis, preciosConItbis: t.conItbis,
      lineas: carrito.map(l => Object.assign({}, l)),
      descuento: x.descuento, subtotal: x.subtotal, itbis: x.itbis, total: x.total, creado: ahora.toISOString()
    };
    venta.lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) - l.cantidad; });
    db().ventas.push(venta);
    if (!(await G.persist())) {
      db().ventas.pop();
      venta.lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) + l.cantidad; });
      return;
    }
    limpiarPos();
    G.renderActive();
    await imprimirFactura(venta.id);
  });

  // ---------- Factura ----------
  async function imprimirFactura(id, comoPdf){
    const v = byId(db().ventas, id);
    if (!v) return;
    const t = tienda();
    const m = (n) => esc(fmtMoney(n, v.moneda));
    const th = (s, r) => '<th style="text-align:' + (r ? 'right' : 'left') + ';border-bottom:1px solid #999;padding:5px 4px;font-size:9.5pt;">' + s + '</th>';
    const td = (s, r) => '<td style="text-align:' + (r ? 'right' : 'left') + ';border-bottom:1px solid #e3e3e3;padding:5px 4px;font-size:10pt;">' + s + '</td>';
    const fila = (a, b, fuerte) => '<tr><td style="padding:3px 4px;' + (fuerte ? 'font-weight:bold;font-size:12pt;' : '') + '">' + a + '</td><td style="text-align:right;padding:3px 4px;' + (fuerte ? 'font-weight:bold;font-size:12pt;' : '') + '">' + b + '</td></tr>';
    const body = '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:720px;margin:0 auto;">' +
      (v.anulada ? '<div style="border:2px solid #b00;color:#b00;text-align:center;font-weight:bold;padding:6px;margin-bottom:10px;">ANULADA el ' + esc(fmtDate(v.anuladaEl)) + '</div>' : '') +
      '<table style="width:100%;"><tr><td style="vertical-align:top;">' +
        '<div style="font-size:16pt;font-weight:bold;">' + esc(t.nombre || 'Factura') + '</div>' +
        (t.rnc ? '<div style="font-size:10pt;">RNC ' + esc(t.rnc) + '</div>' : '') +
        (t.direccion ? '<div style="font-size:10pt;">' + esc(t.direccion) + '</div>' : '') +
        (t.telefono ? '<div style="font-size:10pt;">Tel. ' + esc(t.telefono) + '</div>' : '') +
      '</td><td style="vertical-align:top;text-align:right;">' +
        '<div style="font-size:13pt;font-weight:bold;">FACTURA No. ' + esc(String(v.numero).padStart(6, '0')) + '</div>' +
        '<div style="font-size:10pt;">' + esc(fmtDate(v.fecha)) + (v.hora ? ' ' + esc(v.hora) : '') + '</div>' +
        '<div style="font-size:10pt;">Pago: ' + esc(v.metodo || '') + '</div>' +
      '</td></tr></table>' +
      '<div style="margin:12px 0;padding:8px 0;border-top:1px solid #999;border-bottom:1px solid #999;font-size:10pt;">Cliente: <b>' + esc(v.cliente || 'Consumidor final') + '</b>' +
        (v.clienteDocumento ? ' · ' + esc(v.clienteDocumento) : '') + (v.clienteTelefono ? ' · Tel. ' + esc(v.clienteTelefono) : '') + '</div>' +
      '<table style="width:100%;border-collapse:collapse;"><tr>' + th('Código') + th('Descripción') + th('Cant.', true) + th('Precio', true) + th('Importe', true) + '</tr>' +
        v.lineas.map(l => '<tr>' + td(esc(l.codigo || '')) + td(esc(l.nombre) + (l.itbis ? '' : ' <span style="color:#666;">(E)</span>')) + td(esc(fmtCant(l.cantidad)), true) +
          td(esc(fmtNumber(l.precio)), true) + td(esc(fmtNumber(l.cantidad * l.precio)), true) + '</tr>').join('') + '</table>' +
      '<table style="margin:12px 0 0 auto;min-width:260px;font-size:10.5pt;">' +
        (v.descuento ? fila('Descuento', '−' + m(v.descuento)) : '') +
        fila('Subtotal', m(v.subtotal)) + fila('ITBIS (' + esc(fmtCant(v.itbisTasa == null ? t.itbis : v.itbisTasa)) + '%)', m(v.itbis)) + fila('TOTAL', m(v.total), true) + '</table>' +
      (v.lineas.some(l => !l.itbis) ? '<div style="font-size:8.5pt;color:#666;margin-top:6px;">(E) Exento de ITBIS.</div>' : '') +
      '<div style="text-align:center;margin-top:28px;font-size:10pt;">' + esc(t.pie) + '</div>' +
    '</div>';
    await G.printHtml(body, 'Factura_' + String(v.numero).padStart(6, '0'), comoPdf);
  }

  async function anularVenta(id){
    const v = byId(db().ventas, id);
    if (!v || v.anulada) return;
    if (!(await ui.showConfirmDialog('¿Anular la factura No. ' + v.numero + ' por ' + fmtMoney(v.total, v.moneda) + '? Los productos vuelven al inventario.', 'Anular factura'))) return;
    v.anulada = true;
    v.anuladaEl = todayStr();
    v.lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) + Number(l.cantidad); });
    await G.persist();
    G.renderActive();
  }

  // ---------- Historial de ventas ----------
  const ventasMes = $('ventasMes');
  const searchVentas = $('searchVentas');
  ventasMes.value = monthOf(todayStr());
  ventasMes.addEventListener('input', renderVentas);
  searchVentas.addEventListener('input', renderVentas);
  $('ventasPrev').addEventListener('click', () => { ventasMes.value = addMonthsP(ventasMes.value || monthOf(todayStr()), -1); renderVentas(); });
  $('ventasNext').addEventListener('click', () => { ventasMes.value = addMonthsP(ventasMes.value || monthOf(todayStr()), 1); renderVentas(); });
  $('btnDatosTienda').addEventListener('click', openTiendaForm);

  function costoDe(v){ return v.lineas.reduce((s, l) => s + (Number(l.costo) || 0) * l.cantidad, 0); }

  function renderVentasVista(){
    renderPosResultados();
    renderCarrito();
    renderVentas();
  }

  function renderVentas(){
    const mes = ventasMes.value || monthOf(todayStr());
    const delMes = db().ventas.filter(v => monthOf(v.fecha) === mes);
    const validas = delMes.filter(v => !v.anulada);
    const t = tienda();
    const sum = (fn) => round2(validas.reduce((s, v) => s + fn(v), 0));
    const hoy = db().ventas.filter(v => !v.anulada && v.fecha === todayStr());
    $('ventasStats').innerHTML = [
      stat('Vendido en ' + fmtPeriodo(mes), esc(fmtMoney(sum(v => v.total), t.moneda)), plural(validas.length, 'factura', 'facturas'), true),
      stat('Hoy', esc(fmtMoney(round2(hoy.reduce((s, v) => s + v.total, 0)), t.moneda)), plural(hoy.length, 'factura', 'facturas'), true),
      stat('ITBIS cobrado', esc(fmtMoney(sum(v => v.itbis), t.moneda)), 'En el mes', true),
      stat('Ganancia estimada', esc(fmtMoney(sum(v => v.subtotal - costoDe(v)), t.moneda)), 'Venta sin ITBIS menos el costo', true)
    ].join('');
    const el = $('tableVentas');
    const q = normalize(searchVentas.value);
    const list = delMes.filter(v => !q || normalize([v.numero, v.cliente, v.clienteDocumento, v.metodo].concat(v.lineas.map(l => l.nombre + ' ' + l.codigo)).join(' ')).includes(q))
      .sort((a, b) => b.numero - a.numero);
    if (!list.length) { el.innerHTML = emptyState(delMes.length ? 'Sin resultados' : 'Sin ventas este mes', delMes.length ? 'Ninguna factura coincide con la búsqueda.' : 'Las ventas que cobres aparecerán aquí.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Factura</th><th>Fecha</th><th>Cliente</th><th>Productos</th><th>Pago</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
      list.map(v => '<tr' + (v.anulada ? ' class="ap-anulada"' : '') + '><td class="nowrap"><span class="cell-main">No. ' + esc(String(v.numero).padStart(6, '0')) + '</span>' + (v.anulada ? badge('atrasado', 'Anulada') : '') + '</td>' +
        '<td class="nowrap">' + esc(fmtDate(v.fecha)) + (v.hora ? '<span class="cell-sub">' + esc(v.hora) + '</span>' : '') + '</td>' +
        '<td>' + (v.cliente ? esc(v.cliente) : '<span class="muted">Consumidor final</span>') + (v.clienteDocumento ? '<span class="cell-sub">' + esc(v.clienteDocumento) + '</span>' : '') + '</td>' +
        '<td>' + esc(plural(v.lineas.reduce((s, l) => s + Number(l.cantidad), 0), 'unidad', 'unidades')) + '<span class="cell-sub">' + esc(v.lineas.map(l => l.nombre).join(', ').slice(0, 90)) + '</span></td>' +
        '<td>' + esc(v.metodo || '') + '</td>' +
        '<td class="num"><span class="cell-main">' + esc(fmtMoney(v.total, v.moneda)) + '</span></td>' +
        '<td><div class="row-actions"><button type="button" class="btn-panel" data-act="ap-factura" data-id="' + esc(v.id) + '">Factura</button>' +
          rowMenu([{ act:'ap-factura-pdf', id:v.id, label:'Guardar PDF' }, !v.anulada && { act:'ap-anular-venta', id:v.id, label:'Anular…', danger:true }]) +
        '</div></td></tr>').join('') + '</tbody></table>';
  }

  // ---------- Compras ----------
  const compraOverlay = $('compraOverlay');
  const compraBuscar = $('compraBuscar');
  const compraResultados = $('compraResultados');
  let compraEdit = null; // { id|null, lineas:[{ productoId, codigo, nombre, cantidad, costo, precio }] }

  function openCompra(id, productoId){
    const c = id ? byId(db().compras, id) : null;
    compraEdit = { id: c ? c.id : null, lineas: c ? c.lineas.map(l => Object.assign({}, l)) : [] };
    $('compraTitulo').textContent = c ? 'Compra No. ' + c.numero : 'Nueva compra';
    $('compraProveedor').innerHTML = opcionesProveedores('— Sin proveedor —').map(o => '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>').join('');
    $('compraProveedor').value = c ? (c.proveedorId || '') : '';
    $('compraFecha').value = c ? c.fecha : todayStr();
    $('compraFactura').value = c ? (c.factura || '') : '';
    $('compraNotas').value = c ? (c.notas || '') : '';
    compraBuscar.value = '';
    compraResultados.innerHTML = '';
    if (productoId) agregarACompra(productoId);
    renderCompraLineas();
    compraOverlay.classList.add('show');
    compraBuscar.focus();
  }
  function cerrarCompra(){ compraOverlay.classList.remove('show'); compraEdit = null; }

  function agregarACompra(id){
    const p = byId(db().productos, id);
    if (!p || !compraEdit) return;
    if (!$('compraProveedor').value && p.proveedorId) $('compraProveedor').value = p.proveedorId;
    const l = compraEdit.lineas.find(x => x.productoId === id);
    if (l) l.cantidad += 1;
    else compraEdit.lineas.push({ productoId:p.id, codigo:p.codigo || '', nombre:p.nombre, cantidad:1, costo:Number(p.costo) || 0, precio:Number(p.precio) || 0 });
    compraBuscar.value = '';
    compraResultados.innerHTML = '';
    renderCompraLineas();
  }

  function renderCompraResultados(){
    const q = compraBuscar.value.trim();
    compraResultados.innerHTML = q ? resultadosHtml(buscarProductos(q, 8), 'ap-compra-agregar',
      'Ningún producto coincide. <button type="button" class="link-btn" data-act="ap-compra-nuevo" data-id="">Crear "' + esc(q) + '"</button>') : '';
  }
  compraBuscar.addEventListener('input', renderCompraResultados);
  compraBuscar.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const exacto = productoPorCodigo(compraBuscar.value);
    const lista = exacto ? [exacto] : buscarProductos(compraBuscar.value, 2);
    if (lista.length === 1) agregarACompra(lista[0].id);
  });

  function totalCompra(lineas){ return round2(lineas.reduce((s, l) => s + l.cantidad * l.costo, 0)); }

  function renderCompraLineas(){
    const el = $('compraLineas');
    if (!compraEdit || !compraEdit.lineas.length) { el.innerHTML = '<div class="pos-vacio">Busca y agrega los productos que llegaron.</div>'; return; }
    el.innerHTML = '<table class="data-table compact pos-tabla"><thead><tr><th>Producto</th><th class="num">Cantidad</th><th class="num">Costo unitario</th><th class="num">Precio de venta</th><th class="num">Importe</th><th></th></tr></thead><tbody>' +
      compraEdit.lineas.map((l, i) => '<tr><td><span class="cell-main">' + esc(l.nombre) + '</span>' + (l.codigo ? '<span class="cell-sub">' + esc(l.codigo) + '</span>' : '') + '</td>' +
        '<td class="num"><input type="number" class="pos-num" data-cl="' + i + '" data-campo="cantidad" min="1" step="1" value="' + esc(l.cantidad) + '"></td>' +
        '<td class="num"><input type="number" class="pos-num pos-precio" data-cl="' + i + '" data-campo="costo" min="0" step="0.01" value="' + esc(l.costo) + '"></td>' +
        '<td class="num"><input type="number" class="pos-num pos-precio" data-cl="' + i + '" data-campo="precio" min="0" step="0.01" value="' + esc(l.precio == null ? '' : l.precio) + '" title="Se guarda como el nuevo precio del producto"></td>' +
        '<td class="num">' + esc(fmtNumber(l.cantidad * l.costo)) + '</td>' +
        '<td><button type="button" class="btn-text pos-quitar" data-act="ap-compra-quitar" data-id="' + i + '" title="Quitar" aria-label="Quitar">×</button></td></tr>').join('') +
      '<tr class="total-row"><td colspan="4">Total</td><td class="num" id="compraTotal">' + esc(money(totalCompra(compraEdit.lineas))) + '</td><td></td></tr></tbody></table>';
  }
  $('compraLineas').addEventListener('input', (e) => {
    const inp = e.target.closest('[data-cl]');
    if (!inp || !compraEdit) return;
    const l = compraEdit.lineas[Number(inp.dataset.cl)];
    const n = Number(inp.value);
    if (!l || inp.value === '' || isNaN(n) || n < 0) return;
    l[inp.dataset.campo] = inp.dataset.campo === 'cantidad' ? Math.max(1, Math.round(n)) : n;
    inp.closest('tr').children[4].textContent = fmtNumber(l.cantidad * l.costo);
    $('compraTotal').textContent = money(totalCompra(compraEdit.lineas));
  });
  $('compraLineas').addEventListener('change', renderCompraLineas);
  $('compraCancelar').addEventListener('click', cerrarCompra);
  compraOverlay.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('#mgmtFormOverlay.show')) cerrarCompra(); });

  // Suma (signo 1) o resta (signo -1) las cantidades de una compra a la existencia.
  function aplicarCompra(lineas, signo){
    lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) + signo * Number(l.cantidad); });
  }

  $('compraGuardar').addEventListener('click', async () => {
    if (!compraEdit) return;
    if (!compraEdit.lineas.length) { await ui.showNotice('Agrega al menos un producto a la compra.', 'Compra vacía'); return; }
    const fecha = $('compraFecha').value || todayStr();
    const datos = { fecha, proveedorId: $('compraProveedor').value, factura: $('compraFactura').value.trim(), notas: $('compraNotas').value.trim(),
      moneda: tienda().moneda, lineas: compraEdit.lineas.map(l => Object.assign({}, l)), total: totalCompra(compraEdit.lineas) };
    const anterior = compraEdit.id ? byId(db().compras, compraEdit.id) : null;
    if (anterior) { aplicarCompra(anterior.lineas, -1); Object.assign(anterior, datos); }
    else db().compras.push(Object.assign({ id: uid('cmp'), numero: siguienteNumero(db().compras), creado: new Date().toISOString() }, datos));
    aplicarCompra(datos.lineas, 1);
    // El último costo y precio pasan al producto; el proveedor, si no tenía.
    datos.lineas.forEach(l => {
      const p = byId(db().productos, l.productoId);
      if (!p) return;
      p.costo = l.costo;
      if (l.precio != null && l.precio !== '' && Number(l.precio) > 0) p.precio = Number(l.precio);
      if (!p.proveedorId && datos.proveedorId) p.proveedorId = datos.proveedorId;
    });
    if (await G.persist()) { cerrarCompra(); G.renderActive(); }
  });

  async function anularCompra(id){
    const c = byId(db().compras, id);
    if (!c || c.anulada) return;
    if (!(await ui.showConfirmDialog('¿Anular la compra No. ' + c.numero + '? Sus productos se restan del inventario.', 'Anular compra'))) return;
    c.anulada = true;
    c.anuladaEl = todayStr();
    aplicarCompra(c.lineas, -1);
    await G.persist();
    G.renderActive();
  }

  const searchCompras = $('searchCompras');
  searchCompras.addEventListener('input', renderCompras);
  function renderCompras(){
    const el = $('tableCompras');
    if (!db().compras.length) {
      el.innerHTML = emptyState('Todavía no hay compras', 'Registra la mercancía que llega de tus proveedores: se suma sola al inventario.',
        '<button type="button" class="btn-brass" data-act="ap-nueva-compra">+ Nueva compra</button>');
      return;
    }
    const q = normalize(searchCompras.value);
    const list = db().compras.filter(c => !q || normalize([c.numero, c.factura, proveedorNombre(c.proveedorId), c.notas].concat(c.lineas.map(l => l.nombre + ' ' + l.codigo)).join(' ')).includes(q))
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.numero - a.numero);
    if (!list.length) { el.innerHTML = emptyState('Sin resultados', 'Ninguna compra coincide con la búsqueda.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Compra</th><th>Fecha</th><th>Proveedor</th><th>Productos</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
      list.map(c => '<tr' + (c.anulada ? ' class="ap-anulada"' : '') + '><td class="nowrap"><span class="cell-main">No. ' + esc(c.numero) + '</span>' + (c.anulada ? badge('atrasado', 'Anulada') : '') +
          (c.factura ? '<span class="cell-sub">Fact. ' + esc(c.factura) + '</span>' : '') + '</td>' +
        '<td class="nowrap">' + esc(fmtDate(c.fecha)) + '</td>' +
        '<td>' + (c.proveedorId ? esc(proveedorNombre(c.proveedorId) || '(eliminado)') : '<span class="muted">—</span>') + '</td>' +
        '<td>' + esc(plural(c.lineas.reduce((s, l) => s + Number(l.cantidad), 0), 'unidad', 'unidades')) + '<span class="cell-sub">' + esc(c.lineas.map(l => l.nombre).join(', ').slice(0, 90)) + '</span></td>' +
        '<td class="num"><span class="cell-main">' + esc(fmtMoney(c.total, c.moneda)) + '</span></td>' +
        '<td><div class="row-actions">' + (c.anulada ? '' : '<button type="button" class="btn-panel" data-act="ap-editar-compra" data-id="' + esc(c.id) + '">Editar</button>') +
          rowMenu([!c.anulada && { act:'ap-anular-compra', id:c.id, label:'Anular…', danger:true }]) + '</div></td></tr>').join('') + '</tbody></table>';
  }

  // ---------- Proveedores ----------
  const searchProveedores = $('searchProveedores');
  searchProveedores.addEventListener('input', renderProveedores);
  const PROVEEDOR_FIELDS = [
    { name:'nombre', label:'Nombre o empresa', required:true, full:true },
    { name:'rnc', label:'RNC / Cédula', documento:'cedula-rnc' },
    { name:'contacto', label:'Persona de contacto' },
    { name:'telefono', label:'Teléfono', type:'tel' },
    { name:'email', label:'Correo electrónico', type:'email' },
    { name:'direccion', label:'Dirección', full:true },
    { name:'notas', label:'Notas (días de entrega, crédito, cuenta...)', type:'textarea', full:true }
  ];
  function openProveedorForm(id){
    const current = id ? byId(db().proveedores, id) : null;
    G.openForm({
      title: current ? 'Editar proveedor' : 'Nuevo proveedor',
      fields: PROVEEDOR_FIELDS,
      values: current || {},
      onSave(v){
        const rep = db().proveedores.find(x => x.id !== (current && current.id) && normalize(x.nombre) === normalize(v.nombre));
        if (rep) return 'Ya hay un proveedor llamado "' + rep.nombre + '".';
        if (current) Object.assign(current, v);
        else db().proveedores.push(Object.assign({ id: uid('prv'), creado: new Date().toISOString() }, v));
        return G.persist();
      }
    });
  }
  async function borrarProveedor(id){
    const x = byId(db().proveedores, id);
    if (!x) return;
    const compras = db().compras.filter(c => c.proveedorId === id).length;
    if (compras) { await ui.showNotice(x.nombre + ' tiene ' + plural(compras, 'compra registrada', 'compras registradas') + '. Para conservar el historial no se puede eliminar.', 'No se puede eliminar'); return; }
    if (!(await ui.showConfirmDialog('¿Eliminar al proveedor ' + x.nombre + '?', 'Eliminar proveedor'))) return;
    db().proveedores = db().proveedores.filter(p => p.id !== id);
    db().productos.forEach(p => { if (p.proveedorId === id) p.proveedorId = ''; });
    await G.persist();
    G.renderActive();
  }
  function renderProveedores(){
    const el = $('tableProveedores');
    if (!db().proveedores.length) {
      el.innerHTML = emptyState('Todavía no hay proveedores', 'Las empresas o personas a quienes les compras las piezas.',
        '<button type="button" class="btn-brass" data-act="ap-nuevo-proveedor">+ Nuevo proveedor</button>');
      return;
    }
    const q = normalize(searchProveedores.value);
    const list = db().proveedores.filter(x => !q || normalize([x.nombre, x.rnc, x.contacto, x.telefono, x.email].join(' ')).includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (!list.length) { el.innerHTML = emptyState('Sin resultados', 'Ningún proveedor coincide con la búsqueda.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Proveedor</th><th>Contacto</th><th class="num">Productos</th><th class="num">Comprado este año</th><th></th></tr></thead><tbody>' +
      list.map(x => {
        const anio = todayStr().slice(0, 4);
        const comprado = round2(db().compras.filter(c => !c.anulada && c.proveedorId === x.id && (c.fecha || '').startsWith(anio)).reduce((s, c) => s + c.total, 0));
        return '<tr><td><span class="cell-main">' + esc(x.nombre) + '</span>' + (x.rnc ? '<span class="cell-sub">' + esc(x.rnc) + '</span>' : '') + '</td>' +
          '<td>' + esc([x.contacto, x.telefono].filter(Boolean).join(' · ') || '—') + (x.email ? '<span class="cell-sub">' + esc(x.email) + '</span>' : '') + '</td>' +
          '<td class="num">' + db().productos.filter(p => p.proveedorId === x.id).length + '</td>' +
          '<td class="num">' + (comprado ? esc(money(comprado)) : '<span class="muted">—</span>') + '</td>' +
          '<td><div class="row-actions">' +
            (G.vistaPermitida('compras') ? '<button type="button" class="btn-brass" data-act="ap-compra-proveedor" data-id="' + esc(x.id) + '">+ Compra</button>' : '') +
            '<button type="button" class="btn-panel" data-act="ap-editar-proveedor" data-id="' + esc(x.id) + '">Editar</button>' +
            rowMenu([{ act:'ap-borrar-proveedor', id:x.id, label:'Eliminar', danger:true }]) +
          '</div></td></tr>';
      }).join('') + '</tbody></table>';
  }

  // ---------- Excel ----------
  function hojasExcel(enAnio){
    const hojas = [];
    if (G.vistaPermitida('inventario')) hojas.push({ name:'Inventario', columns:[{ header:'Código', width:14 }, { header:'Descripción', width:32 }, { header:'Marca', width:14 },
        { header:'No. de parte', width:16 }, { header:'Categoría', width:16 }, { header:'Vehículos', width:30 }, { header:'Ubicación', width:12 }, { header:'Proveedor', width:22 },
        { header:'Existencia', type:'number', width:10 }, { header:'Mínimo', type:'number', width:9 }, { header:'Costo', type:'money', width:12 }, { header:'Precio', type:'money', width:12 },
        { header:'Valor al costo', type:'money', width:14 }],
      rows: db().productos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(p => [p.codigo, p.nombre, p.marca, p.numeroParte, p.categoria, p.vehiculos, p.ubicacion,
        proveedorNombre(p.proveedorId), stockDe(p), Number(p.stockMinimo) || 0, Number(p.costo) || 0, Number(p.precio) || 0, round2(Math.max(0, stockDe(p)) * (Number(p.costo) || 0))]) });
    if (G.vistaPermitida('ventas')) hojas.push({ name:'Ventas', columns:[{ header:'Factura', width:9 }, { header:'Fecha', type:'date', width:11 }, { header:'Cliente', width:26 },
        { header:'Documento', width:15 }, { header:'Pago', width:13 }, { header:'Productos', width:40 }, { header:'Descuento', type:'money', width:12 }, { header:'Subtotal', type:'money', width:13 },
        { header:'ITBIS', type:'money', width:12 }, { header:'Total', type:'money', width:13 }, { header:'Estado', width:10 }],
      rows: db().ventas.filter(v => enAnio(v.fecha)).sort((a, b) => a.numero - b.numero).map(v => [String(v.numero).padStart(6, '0'), v.fecha, v.cliente || 'Consumidor final',
        v.clienteDocumento, v.metodo, v.lineas.map(l => fmtCant(l.cantidad) + ' × ' + l.nombre).join('; '), v.descuento || 0, v.subtotal, v.itbis, v.total, v.anulada ? 'Anulada' : '']) });
    if (G.vistaPermitida('compras')) hojas.push({ name:'Compras', columns:[{ header:'Compra', width:9 }, { header:'Fecha', type:'date', width:11 }, { header:'Proveedor', width:26 },
        { header:'Factura / NCF', width:16 }, { header:'Productos', width:40 }, { header:'Total', type:'money', width:13 }, { header:'Estado', width:10 }],
      rows: db().compras.filter(c => enAnio(c.fecha)).sort((a, b) => a.numero - b.numero).map(c => [String(c.numero), c.fecha, proveedorNombre(c.proveedorId), c.factura,
        c.lineas.map(l => fmtCant(l.cantidad) + ' × ' + l.nombre).join('; '), c.total, c.anulada ? 'Anulada' : '']) });
    return hojas;
  }
  G.registrarHojasExcel((enAnio) => db().productos.length || db().ventas.length || db().compras.length ? hojasExcel(enAnio) : []);
  $('btnInventarioExcel').addEventListener('click', async () => {
    if (!window.rcExport) { await ui.showNotice('La exportación a Excel solo está disponible en la aplicación de escritorio.'); return; }
    const r = await window.rcExport.xlsx('Autopartes ' + todayStr() + '.xlsx', hojasExcel(() => true));
    if (r.canceled) return;
    if (!r.ok) { await ui.showNotice('No se pudo exportar: ' + r.error, 'Error al exportar'); return; }
    if (await ui.showConfirmDialog('Guardado: ' + r.name + '. ¿Abrirlo en Excel?', 'Exportado')) window.rcExport.openLast();
  });

  // ---------- Acciones ----------
  const ACTIONS = {
    'ap-nuevo-producto': () => openProductoForm(),
    'ap-editar-producto': (id) => openProductoForm(id),
    'ap-duplicar-producto': (id) => {
      const p = byId(db().productos, id);
      if (!p) return;
      const copia = Object.assign({}, p, { codigo:'', stock:0 });
      ['id', 'creado', 'ajustes'].forEach(k => delete copia[k]);
      openProductoForm(null, copia);
    },
    'ap-borrar-producto': borrarProducto,
    'ap-ajustar': openAjusteForm,
    'ap-movimientos': verMovimientos,
    'ap-vender': (id) => { G.showView('ventas'); agregarAlCarrito(id); },
    'ap-comprar': (id) => openCompra(null, id),
    'ap-agregar': agregarAlCarrito,
    'ap-quitar': (i) => { carrito.splice(Number(i), 1); renderCarrito(); },
    'ap-factura': (id) => imprimirFactura(id),
    'ap-factura-pdf': (id) => imprimirFactura(id, true),
    'ap-anular-venta': anularVenta,
    'ap-nueva-compra': () => openCompra(),
    'ap-editar-compra': (id) => openCompra(id),
    'ap-anular-compra': anularCompra,
    'ap-compra-agregar': agregarACompra,
    'ap-compra-quitar': (i) => { if (compraEdit) { compraEdit.lineas.splice(Number(i), 1); renderCompraLineas(); } },
    'ap-compra-nuevo': () => openProductoForm(null, { nombre: compraBuscar.value.trim() }, (p) => agregarACompra(p.id)),
    'ap-compra-proveedor': (id) => { openCompra(); $('compraProveedor').value = id; },
    'ap-nuevo-proveedor': () => openProveedorForm(),
    'ap-editar-proveedor': (id) => openProveedorForm(id),
    'ap-borrar-proveedor': borrarProveedor
  };
  ['inventario', 'ventas', 'compras', 'proveedores'].forEach(v => G.bindActions(document.querySelector('.view[data-view="' + v + '"]'), ACTIONS));
  G.bindActions(compraOverlay, ACTIONS);
  document.querySelectorAll('[data-ap-new]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.apNew;
    if (k === 'producto') openProductoForm();
    else if (k === 'compra') openCompra();
    else if (k === 'proveedor') openProveedorForm();
  }));

  // ---------- Registro en gestion.js ----------
  G.registrarContador('stockBajo', () => db().productos.filter(stockBajo).length);
  G.registrarBuscador((coincide, out, q) => {
    db().productos.forEach(p => { if (coincide(p.codigo, p.nombre, p.marca, p.numeroParte, p.vehiculos)) out.push({ tipo:'Producto', titulo:p.nombre, sub:[p.codigo, 'Existencia ' + fmtCant(p.stock), money(p.precio)].filter(Boolean).join(' · '), abrir: () => { G.showView('inventario'); openProductoForm(p.id); } }); });
    db().proveedores.forEach(x => { if (coincide(x.nombre, x.rnc, x.telefono)) out.push({ tipo:'Proveedor', titulo:x.nombre, sub:[x.rnc, x.telefono].filter(Boolean).join(' · '), abrir: () => { G.showView('proveedores'); openProveedorForm(x.id); } }); });
    const m = /^(?:factura\s*)?(?:no\.?\s*)?0*(\d+)$/.exec(q);
    if (m) {
      const v = db().ventas.find(x => Number(x.numero) === Number(m[1]));
      if (v) out.push({ tipo:'Venta', titulo:'Factura No. ' + String(v.numero).padStart(6, '0'), sub: fmtDate(v.fecha) + ' · ' + fmtMoney(v.total, v.moneda) + (v.cliente ? ' · ' + v.cliente : ''), abrir: () => imprimirFactura(v.id) });
    }
  });
  G.registrarVista('inventario', renderInventario);
  G.registrarVista('ventas', renderVentasVista);
  G.registrarVista('compras', renderCompras);
  G.registrarVista('proveedores', renderProveedores);

  // Una licencia solo de Autopartes: el menú y la búsqueda hablan de la tienda.
  const subMarca = document.querySelector('.side-nav .brand .sub');
  const textoBuscar = document.querySelector('#btnBuscar span');
  const subOriginal = subMarca ? subMarca.textContent : '';
  const buscarOriginal = textoBuscar ? textoBuscar.textContent : '';
  function ajustarMarca(){
    const soloTienda = G.vistaPermitida('inventario') && !['resumen', 'edificios', 'unidades', 'inquilinos', 'contratos', 'cobros', 'clientes', 'casos'].some(G.vistaPermitida);
    if (subMarca) subMarca.textContent = soloTienda ? 'Autopartes' : subOriginal;
    if (textoBuscar) textoBuscar.textContent = soloTienda ? 'Buscar pieza, código, proveedor o factura...' : buscarOriginal;
  }
  document.addEventListener('rc-plan', ajustarMarca);
  ajustarMarca();
})();
