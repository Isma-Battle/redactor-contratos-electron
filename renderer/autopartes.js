(function(){
  // ---------------------------------------------------------------
  // Autopartes: tienda de repuestos. Este archivo tiene los datos, los
  // permisos, la facturación (NCF, tickets, QR), el inventario, las
  // compras, los proveedores, los clientes con crédito y el panel. La caja
  // táctil (punto de venta, cobro y turnos) está en autopartes-caja.js y
  // usa lo de aquí a través de window.rcAP.
  //
  // Secciones (con permiso propio en la licencia): tablero, caja, ventas,
  // apclientes, inventario, compras, proveedores. Permisos internos
  // ("ap-..."): ap-descuentos, ap-precios, ap-credito, ap-anular,
  // ap-devoluciones, ap-costos, ap-ajustes, ap-cuadre, ap-tienda.
  //
  // Datos (en el mismo archivo que el resto del programa):
  //  productos   { id, codigo, nombre, marca, categoria, numeroParte,
  //                equivalencias, vehiculos, ubicacion, proveedorId, costo,
  //                precio, precioMayor, itbis, stock, stockMinimo, notas,
  //                ajustes:[{ fecha, antes, despues, motivo }] }
  //  ventas      facturas y cotizaciones: { id, tipo ('factura'|'cotizacion'),
  //                numero, fecha, hora, clienteId, cliente, clienteDocumento,
  //                clienteTelefono, ncfTipo, ncf, moneda, itbisTasa,
  //                preciosConItbis, lineas:[{ productoId, codigo, nombre,
  //                cantidad, precio, costo, itbis }], descuento, subtotal,
  //                itbis, total, pagos:[{ metodo, monto }], recibido,
  //                devuelta, credito, vence, abonos:[{ id, numero, fecha,
  //                monto, metodo, turnoId }], turnoId, cajero, anulada,
  //                anuladaEl, anuladaMotivo, validaHasta, convertidaEn }
  //  apdevoluciones { id, numero, fecha, ventaId, ncf, lineas, subtotal,
  //                itbis, total, metodo ('Efectivo'... o 'A la factura'),
  //                reingresa, motivo, turnoId }
  //  apclientes  { id, nombre, documento, telefono, email, direccion,
  //                tipoPrecio ('detalle'|'mayor'), credito, limiteCredito,
  //                diasCredito, notas }
  //  apturnos    { id, numero, abierto, cajero, fondo, movimientos:[{ tipo,
  //                monto, motivo, hora }], cerrado, contado, conteo,
  //                esperado, diferencia, notas }
  //  compras     { id, numero, fecha, estado ('pedido'|'recibida'),
  //                proveedorId, factura, notas, moneda, lineas, total, anulada }
  //  proveedores { id, nombre, rnc, contacto, telefono, email, direccion, notas }
  // Las líneas guardan código, nombre y costo del momento: un documento no
  // cambia si después se edita o elimina el producto.
  // ---------------------------------------------------------------
  const G = window.rcGestion;
  if (!G) return;
  const ui = window.rcUI;
  const $ = (id) => document.getElementById(id);
  const { esc, uid, normalize, byId, todayStr, fmtDate, fmtMoney, fmtNumber, plural, round2, monthOf, fmtPeriodo, addMonthsP, badge, rowMenu, emptyState, stat } = G;
  const db = () => G.db;
  const perm = (p) => G.permiso(p);

  const CATEGORIAS = ['Motor', 'Frenos', 'Suspensión', 'Dirección', 'Transmisión / embrague', 'Eléctrico', 'Encendido', 'Enfriamiento',
    'Filtros', 'Lubricantes y fluidos', 'Escape', 'Carrocería', 'Iluminación', 'Neumáticos y aros', 'Baterías', 'Accesorios', 'Otros'];
  const MONEDAS = ['RD$', 'US$', '€', '$'];
  const MOTIVOS_AJUSTE = ['Conteo físico', 'Pieza dañada', 'Uso interno', 'Devolución al proveedor', 'Otro'];
  const METODOS = ['Efectivo', 'Tarjeta', 'Transferencia', 'Cheque'];
  // Comprobantes fiscales (DGII): B01 crédito fiscal, B02 consumo, B04 nota de crédito.
  const NCF_TIPOS = { B01:'Crédito fiscal', B02:'Consumo', B04:'Nota de crédito' };
  const VISTAS_AP = ['tablero', 'caja', 'ventas', 'apclientes', 'inventario', 'compras', 'proveedores'];

  function addDays(s, n){ const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
  const ahoraHora = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const fmtCant = (n) => String(round2(Number(n) || 0)).replace(/\.0+$/, '');
  const num6 = (n) => String(n).padStart(6, '0');

  // ---------- Configuración de la tienda (db.ajustes) ----------
  function tienda(){
    const a = db().ajustes || {};
    const tasa = Number(a.tiendaItbis);
    return {
      nombre: a.tiendaNombre || '', rnc: a.tiendaRnc || '', telefono: a.tiendaTelefono || '', direccion: a.tiendaDireccion || '',
      moneda: a.tiendaMoneda || G.ajuste('moneda') || 'RD$',
      itbis: a.tiendaItbis === undefined || a.tiendaItbis === null || a.tiendaItbis === '' || isNaN(tasa) ? 18 : tasa,
      conItbis: a.tiendaPreciosConItbis !== false,
      pie: a.tiendaPie || 'Gracias por su compra.',
      formato: ['ticket80', 'ticket58', 'carta'].includes(a.tiendaFormato) ? a.tiendaFormato : 'ticket80',
      impresora: a.tiendaImpresora || '',
      exigirTurno: a.tiendaExigirTurno !== false,
      sinExistencia: !!a.tiendaSinExistencia,
      qr: a.tiendaQr !== false,
      validezCotizacion: Number(a.tiendaValidezCotizacion) || 15,
      ncf: a.apNcf || {},
      comprobante: a.tiendaComprobante === undefined ? 'B02' : a.tiendaComprobante,
      cajero: localStorage.getItem('ap.cajero') || ''
    };
  }
  const money = (n) => fmtMoney(round2(n), tienda().moneda);

  // ---------- NCF ----------
  function ncfEstado(tipo){
    const c = tienda().ncf[tipo];
    if (!c || !(Number(c.siguiente) > 0)) return { ok:false, motivo:'No hay secuencia de ' + tipo + ' configurada.' };
    const n = Number(c.siguiente);
    if (Number(c.hasta) > 0 && n > Number(c.hasta)) return { ok:false, motivo:'Se agotó la secuencia de ' + tipo + '.' };
    if (c.vence && c.vence < todayStr()) return { ok:false, motivo:'La secuencia de ' + tipo + ' venció el ' + fmtDate(c.vence) + '.' };
    return { ok:true, n, restantes: Number(c.hasta) > 0 ? Number(c.hasta) - n + 1 : null, vence: c.vence || '' };
  }
  // Toma el siguiente NCF (se guarda con persist() de quien lo usa).
  function tomarNcf(tipo){
    const e = ncfEstado(tipo);
    if (!e.ok) return null;
    db().ajustes.apNcf[tipo].siguiente = e.n + 1;
    return { ncf: tipo + String(e.n).padStart(8, '0'), vence: e.vence };
  }

  // ---------- QR y sonido ----------
  function qrSvg(texto, px){
    if (typeof window.qrcode !== 'function') return '';
    try {
      const q = window.qrcode(0, 'M');
      q.addData(unescape(encodeURIComponent(String(texto))));
      q.make();
      const n = q.getModuleCount();
      const celda = Math.max(1, Math.floor((px || 120) / (n + 2)));
      return q.createSvgTag({ cellSize: celda, margin: celda, scalable: false });
    } catch (err) { return ''; }
  }
  // Pitido corto al escanear o agregar (confirma sin mirar la pantalla).
  let audio = null;
  function beep(ok){
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = ok === false ? 220 : 1046;
      g.gain.value = 0.08;
      o.connect(g); g.connect(audio.destination);
      o.start(); o.stop(audio.currentTime + (ok === false ? 0.25 : 0.07));
    } catch (err) { /* sin audio */ }
  }

  // ---------- Ventanas (modales) táctiles ----------
  // abrirModal({ titulo, html, clase, botones:[{ texto, clase, accion }] })
  // -> { el, cerrar }. accion(el) devuelve false para no cerrar.
  const modales = [];
  function abrirModal(cfg){
    const ov = document.createElement('div');
    ov.className = 'overlay show ap-overlay';
    ov.innerHTML = '<div class="modal ap-modal ' + (cfg.clase || '') + '" role="dialog" aria-modal="true">' +
      (cfg.titulo ? '<h3>' + esc(cfg.titulo) + '</h3>' : '') + '<div class="ap-modal-body">' + (cfg.html || '') + '</div>' +
      (cfg.botones && cfg.botones.length ? '<div class="modal-actions">' + cfg.botones.map((b, i) =>
        '<button type="button" class="' + (b.clase || 'btn-text') + '" data-boton="' + i + '">' + esc(b.texto) + '</button>').join('') + '</div>' : '') + '</div>';
    document.body.appendChild(ov);
    const m = { el: ov, cerrar(){ if (!ov.isConnected) return; ov.remove(); modales.splice(modales.indexOf(m), 1); if (cfg.alCerrar) cfg.alCerrar(); } };
    modales.push(m);
    ov.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-boton]');
      if (!b) return;
      const def = cfg.botones[Number(b.dataset.boton)];
      if (def.accion && (await def.accion(ov)) === false) return;
      m.cerrar();
    });
    if (cfg.alAbrir) cfg.alAbrir(ov, m);
    const primero = ov.querySelector('[autofocus]') || ov.querySelector('input, select, button');
    if (primero) primero.focus();
    return m;
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !modales.length) return;
    const top = modales[modales.length - 1];
    if (document.querySelector('#mgmtFormOverlay.show, #noticeOverlay.show')) return;
    e.stopPropagation();
    top.cerrar();
  }, true);

  // ---------- Impresión ----------
  // Documentos de caja (factura, cotización, devolución, abono, cierre):
  // en el formato de la tienda; con impresora elegida, directo y sin
  // diálogo. Documentos de hoja (etiquetas, orden de compra, estado de
  // cuenta): por el navegador, en el papel de Configuración.
  function anchoTicket(f){ return f === 'ticket58' ? 58 : f === 'ticket80' ? 80 : 0; }
  function envolverTicket(inner, f){
    const w = anchoTicket(f);
    return w ? '<div style="width:' + (w - 6) + 'mm;margin:0 auto;font:' + (w === 58 ? '10.5px' : '12px') + '/1.35 Consolas,\'Courier New\',monospace;color:#000;">' + inner + '</div>'
      : '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:720px;margin:0 auto;font-size:10.5pt;">' + inner + '</div>';
  }
  async function imprimirCaja(inner, titulo, opciones){
    const o = opciones || {};
    const t = tienda();
    const f = o.formato || t.formato;
    const cuerpo = envolverTicket(inner, f);
    if (!o.pdf && t.impresora && window.rcPrint && window.rcPrint.directo) {
      const w = anchoTicket(f);
      const html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>' + esc(titulo) + '</title><style>' +
        (w ? '@page{margin:0}html,body{margin:0;padding:2mm 3mm;background:#fff}' : '@page{size:Letter;margin:1.5cm}html,body{margin:0;background:#fff}') +
        'table{border-collapse:collapse;width:100%}svg{display:block}</style></head><body>' + cuerpo + '</body></html>';
      const r = await window.rcPrint.directo({ html, impresora: t.impresora, anchoMm: w, pageSize:'Letter' });
      if (r && r.ok) return true;
      await ui.showNotice('No se pudo imprimir en "' + t.impresora + '" (' + ((r && r.error) || 'sin respuesta') + '). Se abrirá en el navegador.', 'Impresora');
    }
    await G.printHtml(cuerpo, titulo, !!o.pdf);
    return true;
  }

  // Piezas comunes de los documentos de caja.
  const linea = (a, b, fuerte) => '<tr><td style="padding:1px 0;' + (fuerte ? 'font-weight:bold;font-size:1.2em;' : '') + '">' + a + '</td><td style="text-align:right;padding:1px 0;white-space:nowrap;' + (fuerte ? 'font-weight:bold;font-size:1.2em;' : '') + '">' + b + '</td></tr>';
  const sep = '<div style="border-top:1px dashed #000;margin:5px 0;"></div>';
  function cabeceraTienda(){
    const t = tienda();
    return '<div style="text-align:center;">' +
      '<div style="font-weight:bold;font-size:1.3em;">' + esc(t.nombre || 'Tienda de repuestos') + '</div>' +
      (t.rnc ? '<div>RNC ' + esc(t.rnc) + '</div>' : '') +
      (t.direccion ? '<div>' + esc(t.direccion) + '</div>' : '') +
      (t.telefono ? '<div>Tel. ' + esc(t.telefono) + '</div>' : '') + '</div>';
  }
  function tablaLineas(lineas, moneda){
    return '<table style="width:100%;border-collapse:collapse;">' + lineas.map(l =>
      '<tr><td colspan="2" style="padding-top:3px;">' + esc(l.nombre) + (l.itbis ? '' : ' (E)') + '</td></tr>' +
      '<tr><td style="color:#333;">' + esc(fmtCant(l.cantidad)) + ' x ' + esc(fmtNumber(l.precio)) + (l.codigo ? ' · ' + esc(l.codigo) : '') + '</td>' +
      '<td style="text-align:right;white-space:nowrap;">' + esc(fmtNumber(l.cantidad * l.precio)) + '</td></tr>').join('') + '</table>';
  }
  function bloqueQr(texto){
    if (!tienda().qr) return '';
    const svg = qrSvg(texto, 110);
    return svg ? '<div style="display:flex;justify-content:center;margin-top:8px;">' + svg + '</div>' : '';
  }
  const textoQrVenta = (v) => (v.tipo === 'cotizacion' ? 'Cotizacion ' : 'Factura ') + num6(v.numero) +
    (v.ncf ? ' NCF ' + v.ncf : '') + ' | ' + fmtDate(v.fecha) + ' | Total ' + fmtMoney(v.total, v.moneda) + (tienda().rnc ? ' | RNC ' + tienda().rnc : '');

  function ventaHtml(v){
    const t = tienda();
    const m = (n) => esc(fmtMoney(n, v.moneda));
    const cot = v.tipo === 'cotizacion';
    const pagos = pagosDe(v);
    const titulo = cot ? 'COTIZACIÓN' : v.ncfTipo === 'B01' ? 'FACTURA DE CRÉDITO FISCAL' : v.ncf ? 'FACTURA DE CONSUMO' : 'FACTURA';
    return (v.anulada ? '<div style="border:2px solid #000;text-align:center;font-weight:bold;padding:3px;margin-bottom:6px;">ANULADA ' + esc(fmtDate(v.anuladaEl)) + '</div>' : '') +
      cabeceraTienda() + sep +
      '<div style="text-align:center;font-weight:bold;">' + titulo + '</div>' +
      '<table style="width:100%;">' + linea((cot ? 'Cotización' : 'Factura') + ' No.', esc(num6(v.numero))) +
        (v.ncf ? linea('NCF', esc(v.ncf)) + (v.ncfVence ? linea('Válido hasta', esc(fmtDate(v.ncfVence))) : '') : '') +
        linea('Fecha', esc(fmtDate(v.fecha)) + ' ' + esc(v.hora || '')) +
        (v.cajero ? linea('Atendió', esc(v.cajero)) : '') +
        (cot && v.validaHasta ? linea('Válida hasta', esc(fmtDate(v.validaHasta))) : '') + '</table>' + sep +
      '<div>Cliente: <b>' + esc(v.cliente || 'Consumidor final') + '</b></div>' +
      (v.clienteDocumento ? '<div>' + (v.ncfTipo === 'B01' ? 'RNC/Cédula: ' : 'Doc.: ') + esc(v.clienteDocumento) + '</div>' : '') +
      (v.clienteTelefono ? '<div>Tel. ' + esc(v.clienteTelefono) + '</div>' : '') + sep +
      tablaLineas(v.lineas, v.moneda) + sep +
      '<table style="width:100%;">' +
        (v.descuento ? linea('Descuento', '-' + m(v.descuento)) : '') +
        linea('Subtotal', m(v.subtotal)) + linea('ITBIS ' + esc(fmtCant(v.itbisTasa == null ? t.itbis : v.itbisTasa)) + '%', m(v.itbis)) +
        linea('TOTAL', m(v.total), true) + '</table>' +
      (cot ? '' : sep + '<table style="width:100%;">' + pagos.map(p => linea(esc(p.metodo), m(p.monto))).join('') +
        (v.devuelta ? linea('Recibido', m(v.recibido)) + linea('Devuelta', m(v.devuelta)) : '') +
        (v.credito ? linea('A crédito', m(saldoVenta(v))) + (v.vence ? linea('Vence', esc(fmtDate(v.vence))) : '') : '') + '</table>') +
      (v.lineas.some(l => !l.itbis) ? '<div style="font-size:.85em;">(E) Exento de ITBIS</div>' : '') +
      bloqueQr(textoQrVenta(v)) +
      '<div style="text-align:center;margin-top:8px;">' + esc(cot ? 'Precios sujetos a existencia.' : t.pie) + '</div>';
  }
  function imprimirVenta(id, pdf){
    const v = byId(db().ventas, id);
    if (!v) return;
    return imprimirCaja(ventaHtml(v), (v.tipo === 'cotizacion' ? 'Cotizacion_' : 'Factura_') + num6(v.numero), { pdf });
  }

  // ---------- Productos ----------
  const stockDe = (p) => Number(p.stock) || 0;
  const agotado = (p) => stockDe(p) <= 0;
  const stockBajo = (p) => agotado(p) || (Number(p.stockMinimo) > 0 && stockDe(p) <= Number(p.stockMinimo));
  const qrProducto = (p) => p.codigo || ('AP:' + p.id);
  function productoTexto(p){ return [p.codigo, p.nombre, p.marca, p.numeroParte, p.equivalencias, p.vehiculos, p.categoria, p.ubicacion].join(' '); }
  function buscarProductos(texto, max, categoria){
    const palabras = normalize(texto).split(/\s+/).filter(Boolean);
    let lista = db().productos;
    if (categoria) lista = lista.filter(p => p.categoria === categoria);
    if (palabras.length) lista = lista.filter(p => { const h = normalize(productoTexto(p)); return palabras.every(w => h.includes(w)); });
    return lista.slice().sort((a, b) => (agotado(a) - agotado(b)) || a.nombre.localeCompare(b.nombre)).slice(0, max || 100000);
  }
  // Código exacto: lo que manda un lector de código de barras o de QR.
  function productoPorCodigo(texto){
    const k = String(texto || '').trim().toLowerCase();
    if (!k) return null;
    if (k.startsWith('ap:')) return byId(db().productos, String(texto).trim().slice(3)) || null;
    const igual = (s) => String(s || '').toLowerCase() === k;
    return db().productos.find(p => igual(p.codigo)) || db().productos.find(p => igual(p.numeroParte)) ||
      db().productos.find(p => String(p.equivalencias || '').toLowerCase().split(/[,;\s]+/).includes(k)) || null;
  }
  function precioPara(p, cliente){
    return cliente && cliente.tipoPrecio === 'mayor' && Number(p.precioMayor) > 0 ? Number(p.precioMayor) : Number(p.precio) || 0;
  }
  function proveedorNombre(id){ const x = byId(db().proveedores, id); return x ? x.nombre : ''; }
  function opcionesProveedores(vacio){
    return [{ value:'', label: vacio }].concat(db().proveedores.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(x => ({ value:x.id, label:x.nombre })));
  }

  // ---------- Ventas: totales, pagos, crédito ----------
  // El descuento se reparte entre las líneas; el ITBIS se separa (precios
  // con ITBIS) o se suma (precios sin ITBIS).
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
  const esFactura = (v) => (v.tipo || 'factura') === 'factura';
  // Ventas de versiones anteriores: un solo método y todo pagado.
  const pagosDe = (v) => Array.isArray(v.pagos) ? v.pagos : v.tipo === 'cotizacion' ? [] : [{ metodo: v.metodo || 'Efectivo', monto: v.total }];
  const devolucionesDe = (v) => db().apdevoluciones.filter(d => d.ventaId === v.id);
  function saldoVenta(v){
    if (!esFactura(v) || v.anulada || !v.credito) return 0;
    const pagado = pagosDe(v).reduce((s, p) => s + Number(p.monto), 0) + (v.abonos || []).reduce((s, a) => s + Number(a.monto), 0) +
      devolucionesDe(v).filter(d => d.metodo === 'A la factura').reduce((s, d) => s + d.total, 0);
    return Math.max(0, round2(v.total - pagado));
  }
  const vencida = (v) => saldoVenta(v) > 0 && v.vence && v.vence < todayStr();
  function siguienteNumero(lista){ return lista.reduce((m, x) => Math.max(m, Number(x.numero) || 0), 0) + 1; }
  const costoDe = (v) => v.lineas.reduce((s, l) => s + (Number(l.costo) || 0) * l.cantidad, 0);

  // Registra una factura o cotización armada en la caja. Devuelve la venta o
  // un texto con el problema. datos: { tipo, lineas, descuento, cliente
  // (registro o null), clienteNombre, clienteDocumento, clienteTelefono,
  // ncfTipo, pagos, recibido, credito }
  async function registrarVenta(datos){
    const t = tienda();
    const cot = datos.tipo === 'cotizacion';
    const turno = turnoAbierto();
    if (!cot && t.exigirTurno && !turno) return 'Abre un turno de caja para cobrar.';
    const x = totalesDe(datos.lineas, datos.descuento);
    const pagado = round2((datos.pagos || []).reduce((s, p) => s + Number(p.monto), 0));
    const cl = datos.cliente || null;
    if (!cot && pagado < x.total - 0.004) {
      if (!datos.credito) return 'Falta cobrar ' + money(x.total - pagado) + '.';
      if (!cl || !cl.credito) return 'Ese cliente no tiene crédito autorizado.';
      const disp = creditoDisponible(cl);
      if (disp != null && x.total - pagado > disp + 0.004) return 'Supera el crédito disponible de ' + cl.nombre + ' (' + money(disp) + ').';
    }
    let ncf = null;
    if (!cot && datos.ncfTipo) {
      if (datos.ncfTipo === 'B01' && !(cl && cl.documento) && !datos.clienteDocumento) return 'El crédito fiscal (B01) necesita el RNC o la cédula del cliente.';
      const e = ncfEstado(datos.ncfTipo);
      if (!e.ok) return e.motivo;
      ncf = tomarNcf(datos.ncfTipo);
    }
    const lista = db().ventas.filter(v => (v.tipo || 'factura') === (cot ? 'cotizacion' : 'factura'));
    const ahora = new Date();
    const v = {
      id: uid(cot ? 'cot' : 'vta'), tipo: cot ? 'cotizacion' : 'factura', numero: siguienteNumero(lista), fecha: todayStr(), hora: ahoraHora(),
      clienteId: cl ? cl.id : '', cliente: cl ? cl.nombre : (datos.clienteNombre || ''), clienteDocumento: cl ? (cl.documento || datos.clienteDocumento || '') : (datos.clienteDocumento || ''),
      clienteTelefono: cl ? (cl.telefono || '') : (datos.clienteTelefono || ''),
      ncfTipo: ncf ? datos.ncfTipo : '', ncf: ncf ? ncf.ncf : '', ncfVence: ncf ? ncf.vence : '',
      moneda: t.moneda, itbisTasa: t.itbis, preciosConItbis: t.conItbis,
      lineas: datos.lineas.map(l => ({ productoId:l.productoId, codigo:l.codigo, nombre:l.nombre, cantidad:l.cantidad, precio:l.precio, costo:l.costo, itbis:l.itbis })),
      descuento: x.descuento, subtotal: x.subtotal, itbis: x.itbis, total: x.total,
      pagos: cot ? [] : (datos.pagos || []).map(p => ({ metodo:p.metodo, monto: round2(p.monto) })),
      recibido: round2(datos.recibido || 0), devuelta: round2(datos.devuelta || 0),
      credito: !cot && pagado < x.total - 0.004, abonos: [],
      turnoId: turno ? turno.id : '', cajero: t.cajero, creado: ahora.toISOString()
    };
    if (v.credito) v.vence = addDays(v.fecha, Number(cl.diasCredito) || 30);
    if (cot) v.validaHasta = addDays(v.fecha, t.validezCotizacion);
    if (datos.origenCotizacion) {
      v.origenCotizacion = datos.origenCotizacion;
      const c = byId(db().ventas, datos.origenCotizacion);
      if (c) c.convertidaEn = v.id;
    }
    if (!cot) v.lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) - l.cantidad; });
    db().ventas.push(v);
    if (!(await G.persist())) {
      db().ventas.pop();
      if (!cot) v.lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) + l.cantidad; });
      if (ncf) db().ajustes.apNcf[datos.ncfTipo].siguiente -= 1;
      return 'No se pudo guardar la venta.';
    }
    return v;
  }

  async function anularVenta(id){
    const v = byId(db().ventas, id);
    if (!v || v.anulada || !perm('ap-anular')) return;
    if (devolucionesDe(v).length) { await ui.showNotice('Esta factura tiene devoluciones. Para corregirla, haz una devolución de lo que falte.', 'No se puede anular'); return; }
    if ((v.abonos || []).length) { await ui.showNotice('Esta factura tiene abonos registrados. No se puede anular.', 'No se puede anular'); return; }
    const cot = v.tipo === 'cotizacion';
    if (!(await ui.showConfirmDialog('¿Anular la ' + (cot ? 'cotización' : 'factura') + ' No. ' + v.numero + ' por ' + fmtMoney(v.total, v.moneda) + '?' +
      (cot ? '' : ' Los productos vuelven al inventario.'), cot ? 'Anular cotización' : 'Anular factura'))) return;
    v.anulada = true;
    v.anuladaEl = todayStr();
    if (!cot) v.lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) + Number(l.cantidad); });
    await G.persist();
    G.renderActive();
  }

  // ---------- Devoluciones ----------
  function devueltoDe(v, i){
    return devolucionesDe(v).reduce((s, d) => s + d.lineas.filter(l => l.linea === i).reduce((a, l) => a + l.cantidad, 0), 0);
  }
  function abrirDevolucion(id){
    const v = byId(db().ventas, id);
    if (!v || !esFactura(v) || v.anulada || !perm('ap-devoluciones')) return;
    const quedan = v.lineas.map((l, i) => l.cantidad - devueltoDe(v, i));
    if (!quedan.some(n => n > 0)) { ui.showNotice('Ya se devolvió todo lo de esta factura.', 'Sin nada que devolver'); return; }
    const saldo = saldoVenta(v);
    const opciones = METODOS.concat(saldo > 0 ? ['A la factura'] : []);
    G.openForm({
      title: 'Devolución de la factura No. ' + num6(v.numero),
      subtitle: (v.cliente || 'Consumidor final') + ' · ' + fmtDate(v.fecha) + (v.ncf ? ' · ' + v.ncf : ''),
      fields: v.lineas.map((l, i) => quedan[i] > 0 && ({ name:'dev_' + i, label: l.nombre + ' (máx. ' + fmtCant(quedan[i]) + ')', type:'number', min:0, max:quedan[i], step:1 })).filter(Boolean).concat([
        { name:'metodo', label:'Reintegro', type:'select', options: opciones.map(o => ({ value:o, label: o === 'A la factura' ? 'Rebajar del saldo a crédito (' + money(saldo) + ')' : o })) },
        { name:'reingresa', label:'Las piezas vuelven al inventario (están en buen estado)', type:'checkbox', full:true },
        { name:'motivo', label:'Motivo', full:true, required:true, placeholder:'Ej. pieza equivocada, no le sirvió al vehículo' }
      ]),
      values: Object.assign({ metodo: saldo > 0 ? 'A la factura' : 'Efectivo', reingresa:true }, ...v.lineas.map((l, i) => ({ ['dev_' + i]: 0 }))),
      async onSave(val){
        const lineas = v.lineas.map((l, i) => ({ linea:i, productoId:l.productoId, codigo:l.codigo, nombre:l.nombre, precio:l.precio, itbis:l.itbis,
          cantidad: Math.min(quedan[i], Math.round(Number(val['dev_' + i]) || 0)) })).filter(l => l.cantidad > 0);
        if (!lineas.length) return 'Indica cuántas piezas devuelve.';
        // Con el mismo descuento proporcional que la factura.
        const factor = v.subtotal + v.itbis > 0 && v.descuento ? (v.total / (v.total + v.descuento)) : 1;
        const x = totalesDe(lineas.map(l => Object.assign({}, l, { precio: l.precio * factor })), 0);
        if (val.metodo === 'A la factura' && x.total > saldo + 0.004) return 'La devolución (' + money(x.total) + ') es mayor que el saldo de la factura (' + money(saldo) + '). Elige otro reintegro.';
        let ncf = null;
        if (v.ncf) {
          const e = ncfEstado('B04');
          if (!e.ok) return e.motivo + ' (la factura tiene NCF: la devolución necesita una nota de crédito B04).';
          ncf = tomarNcf('B04');
        }
        const turno = turnoAbierto();
        const d = { id: uid('dev'), numero: siguienteNumero(db().apdevoluciones), fecha: todayStr(), hora: ahoraHora(), ventaId: v.id,
          ncf: ncf ? ncf.ncf : '', ncfModificado: v.ncf || '', lineas, subtotal: x.subtotal, itbis: x.itbis, total: x.total,
          metodo: val.metodo, reingresa: !!val.reingresa, motivo: val.motivo, turnoId: turno ? turno.id : '', cajero: tienda().cajero, creado: new Date().toISOString() };
        if (d.reingresa) lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) + l.cantidad; });
        db().apdevoluciones.push(d);
        const ok = await G.persist();
        if (ok) setTimeout(() => imprimirDevolucion(d.id), 50);
        return ok;
      }
    });
  }
  function devolucionHtml(d){
    const v = byId(db().ventas, d.ventaId) || {};
    const m = (n) => esc(money(n));
    return cabeceraTienda() + sep + '<div style="text-align:center;font-weight:bold;">' + (d.ncf ? 'NOTA DE CRÉDITO' : 'DEVOLUCIÓN') + '</div>' +
      '<table style="width:100%;">' + linea('Devolución No.', esc(num6(d.numero))) + (d.ncf ? linea('NCF', esc(d.ncf)) + linea('Modifica', esc(d.ncfModificado)) : '') +
      linea('Factura', esc(num6(v.numero || 0))) + linea('Fecha', esc(fmtDate(d.fecha)) + ' ' + esc(d.hora || '')) + '</table>' + sep +
      '<div>Cliente: <b>' + esc(v.cliente || 'Consumidor final') + '</b></div><div>Motivo: ' + esc(d.motivo) + '</div>' + sep +
      tablaLineas(d.lineas, v.moneda) + sep + '<table style="width:100%;">' + linea('Subtotal', m(d.subtotal)) + linea('ITBIS', m(d.itbis)) +
      linea('TOTAL', m(d.total), true) + linea('Reintegro', esc(d.metodo === 'A la factura' ? 'Rebajado del saldo' : d.metodo)) + '</table>' +
      '<div style="margin-top:28px;border-top:1px solid #000;text-align:center;">Firma del cliente</div>';
  }
  function imprimirDevolucion(id, pdf){
    const d = byId(db().apdevoluciones, id);
    if (d) return imprimirCaja(devolucionHtml(d), 'Devolucion_' + num6(d.numero), { pdf });
  }

  // ---------- Turnos de caja ----------
  const turnoAbierto = () => db().apturnos.find(t => !t.cerrado) || null;
  // Lo que debería haber en la caja y lo cobrado por método.
  function resumenTurno(t){
    const ventas = db().ventas.filter(v => v.turnoId === t.id && esFactura(v));
    const validas = ventas.filter(v => !v.anulada);
    const porMetodo = {};
    const sumar = (m, n) => { porMetodo[m] = round2((porMetodo[m] || 0) + Number(n)); };
    validas.forEach(v => pagosDe(v).forEach(p => sumar(p.metodo, p.monto)));
    let abonos = 0;
    db().ventas.forEach(v => (v.abonos || []).forEach(a => { if (a.turnoId === t.id) { sumar(a.metodo, a.monto); abonos += Number(a.monto); } }));
    const devs = db().apdevoluciones.filter(d => d.turnoId === t.id);
    const devEfectivo = round2(devs.filter(d => d.metodo === 'Efectivo').reduce((s, d) => s + d.total, 0));
    const entradas = round2((t.movimientos || []).filter(m => m.tipo === 'entrada').reduce((s, m) => s + Number(m.monto), 0));
    const salidas = round2((t.movimientos || []).filter(m => m.tipo === 'salida').reduce((s, m) => s + Number(m.monto), 0));
    const esperado = round2((Number(t.fondo) || 0) + (porMetodo.Efectivo || 0) + entradas - salidas - devEfectivo);
    return { ventas: validas.length, anuladas: ventas.length - validas.length, total: round2(validas.reduce((s, v) => s + v.total, 0)),
      credito: round2(validas.reduce((s, v) => s + (v.credito ? v.total - pagosDe(v).reduce((a, p) => a + Number(p.monto), 0) : 0), 0)),
      porMetodo, abonos: round2(abonos), devoluciones: devs.length, devEfectivo, devTotal: round2(devs.reduce((s, d) => s + d.total, 0)), entradas, salidas, esperado };
  }
  function cierreHtml(t){
    const r = resumenTurno(t);
    const m = (n) => esc(money(n));
    const verCuadre = perm('ap-cuadre');
    return cabeceraTienda() + sep + '<div style="text-align:center;font-weight:bold;">' + (t.cerrado ? 'CIERRE DE CAJA' : 'CORTE PARCIAL') + '</div>' +
      '<table style="width:100%;">' + linea('Turno No.', esc(t.numero)) + linea('Cajero', esc(t.cajero || '—')) +
      linea('Apertura', esc(fmtDate(t.abierto.slice(0, 10))) + ' ' + esc(t.abierto.slice(11, 16))) +
      (t.cerrado ? linea('Cierre', esc(fmtDate(t.cerrado.slice(0, 10))) + ' ' + esc(t.cerrado.slice(11, 16))) : '') + '</table>' + sep +
      '<table style="width:100%;">' + linea('Facturas', esc(r.ventas) + (r.anuladas ? ' (+' + r.anuladas + ' anuladas)' : '')) + linea('Vendido', m(r.total)) +
      (r.credito ? linea('A crédito', m(r.credito)) : '') + (r.abonos ? linea('Abonos cobrados', m(r.abonos)) : '') +
      (r.devoluciones ? linea('Devoluciones', m(r.devTotal)) : '') + '</table>' + sep +
      '<div style="font-weight:bold;">Cobrado por método</div><table style="width:100%;">' +
      (Object.keys(r.porMetodo).length ? Object.entries(r.porMetodo).map(([k, n]) => linea(esc(k), m(n))).join('') : linea('—', '')) + '</table>' + sep +
      '<div style="font-weight:bold;">Efectivo</div><table style="width:100%;">' + linea('Fondo inicial', m(t.fondo)) +
      linea('Ventas y abonos', m(r.porMetodo.Efectivo || 0)) + (r.entradas ? linea('Entradas', m(r.entradas)) : '') + (r.salidas ? linea('Salidas', '-' + m(r.salidas)) : '') +
      (r.devEfectivo ? linea('Devoluciones', '-' + m(r.devEfectivo)) : '') +
      (verCuadre ? linea('Esperado', m(r.esperado), true) : '') +
      (t.cerrado ? linea('Contado', m(t.contado), true) + (verCuadre ? linea(t.diferencia < 0 ? 'Faltante' : t.diferencia > 0 ? 'Sobrante' : 'Cuadre', m(Math.abs(t.diferencia))) : '') : '') + '</table>' +
      ((t.movimientos || []).length ? sep + '<div style="font-weight:bold;">Movimientos</div><table style="width:100%;">' +
        t.movimientos.map(x => linea(esc(x.hora + ' ' + (x.tipo === 'entrada' ? '+ ' : '- ') + x.motivo), m(x.monto))).join('') + '</table>' : '') +
      (t.notas ? sep + '<div>Notas: ' + esc(t.notas) + '</div>' : '') +
      '<div style="margin-top:28px;border-top:1px solid #000;text-align:center;">Firma del cajero</div>' +
      '<div style="margin-top:24px;border-top:1px solid #000;text-align:center;">Firma del supervisor</div>';
  }
  function imprimirTurno(id, pdf){
    const t = byId(db().apturnos, id);
    if (t) return imprimirCaja(cierreHtml(t), 'Cierre_caja_' + t.numero, { pdf });
  }

  // ---------- Clientes de la tienda y crédito ----------
  function saldoCliente(cl){ return round2(db().ventas.filter(v => v.clienteId === cl.id).reduce((s, v) => s + saldoVenta(v), 0)); }
  function creditoDisponible(cl){
    if (!cl || !cl.credito) return 0;
    if (!(Number(cl.limiteCredito) > 0)) return null; // sin límite
    return Math.max(0, round2(Number(cl.limiteCredito) - saldoCliente(cl)));
  }
  const facturasPendientes = (cl) => db().ventas.filter(v => v.clienteId === cl.id && saldoVenta(v) > 0).sort((a, b) => (a.fecha + a.numero).localeCompare(b.fecha + b.numero));

  const searchApClientes = $('searchApClientes');
  searchApClientes.addEventListener('input', renderApClientes);
  function renderApClientes(){
    const lista = db().apclientes;
    const conSaldo = lista.map(c => ({ c, s: saldoCliente(c), venc: facturasPendientes(c).filter(vencida) })).filter(x => x.s > 0);
    $('apClientesStats').innerHTML = [
      stat('Clientes', lista.length, plural(lista.filter(c => c.credito).length, 'con crédito', 'con crédito')),
      stat('Por cobrar', esc(money(conSaldo.reduce((s, x) => s + x.s, 0))), plural(conSaldo.length, 'cliente con saldo', 'clientes con saldo'), true),
      stat('Vencido', esc(money(conSaldo.reduce((s, x) => s + x.venc.reduce((a, v) => a + saldoVenta(v), 0), 0))), plural(conSaldo.filter(x => x.venc.length).length, 'cliente atrasado', 'clientes atrasados'), true)
    ].join('');
    const el = $('tableApClientes');
    if (!lista.length) { el.innerHTML = emptyState('Todavía no hay clientes', 'Talleres, mecánicos y clientes frecuentes: con precio de mayorista o crédito.', '<button type="button" class="btn-brass" data-act="ap-nuevo-cliente" data-id="">+ Nuevo cliente</button>'); return; }
    const q = normalize(searchApClientes.value);
    const filas = lista.filter(c => !q || normalize([c.nombre, c.documento, c.telefono, c.email].join(' ')).includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (!filas.length) { el.innerHTML = emptyState('Sin resultados', 'Ningún cliente coincide con la búsqueda.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Cliente</th><th>Contacto</th><th>Precio</th><th class="num">Crédito</th><th class="num">Saldo</th><th></th></tr></thead><tbody>' +
      filas.map(c => {
        const s = saldoCliente(c);
        const venc = facturasPendientes(c).filter(vencida);
        const disp = creditoDisponible(c);
        return '<tr><td><span class="cell-main">' + esc(c.nombre) + '</span>' + (c.documento ? '<span class="cell-sub">' + esc(c.documento) + '</span>' : '') + '</td>' +
          '<td>' + esc([c.telefono, c.email].filter(Boolean).join(' · ') || '—') + '</td>' +
          '<td>' + (c.tipoPrecio === 'mayor' ? badge('proximo', 'Mayorista') : '<span class="muted">Detalle</span>') + '</td>' +
          '<td class="num">' + (c.credito ? (disp == null ? 'Sin límite' : esc(money(c.limiteCredito))) + '<span class="cell-sub">' + esc(c.diasCredito || 30) + ' días' + (disp != null ? ' · disponible ' + esc(money(disp)) : '') + '</span>' : '<span class="muted">No</span>') + '</td>' +
          '<td class="num">' + (s > 0 ? '<span class="cell-main' + (venc.length ? ' negative' : '') + '">' + esc(money(s)) + '</span>' + (venc.length ? '<span class="cell-sub">' + plural(venc.length, 'factura vencida', 'facturas vencidas') + '</span>' : '') : '<span class="muted">—</span>') + '</td>' +
          '<td><div class="row-actions">' +
            (s > 0 && perm('ap-credito') ? '<button type="button" class="btn-brass" data-act="ap-abonar" data-id="' + esc(c.id) + '">Abonar</button>' : '') +
            '<button type="button" class="btn-panel" data-act="ap-editar-cliente" data-id="' + esc(c.id) + '">Editar</button>' +
            rowMenu([{ act:'ap-estado-cuenta', id:c.id, label:'Estado de cuenta' }, G.vistaPermitida('caja') && { act:'ap-vender-cliente', id:c.id, label:'Venderle en caja' },
              { act:'ap-borrar-cliente', id:c.id, label:'Eliminar', danger:true }]) +
          '</div></td></tr>';
      }).join('') + '</tbody></table>';
  }
  function openApClienteForm(id, despues){
    const cur = id ? byId(db().apclientes, id) : null;
    const puedeCredito = perm('ap-credito');
    G.openForm({
      title: cur ? 'Editar cliente' : 'Nuevo cliente',
      fields: [
        { name:'nombre', label:'Nombre o empresa', required:true, full:true },
        { name:'documento', label:'RNC / Cédula', documento:'cedula-rnc', help:'Necesario para facturas de crédito fiscal (B01).' },
        { name:'telefono', label:'Teléfono', type:'tel' },
        { name:'email', label:'Correo', type:'email' },
        { name:'tipoPrecio', label:'Precio', type:'select', options:[{ value:'detalle', label:'Al detalle' }, { value:'mayor', label:'Mayorista (si el producto lo tiene)' }] },
        { name:'direccion', label:'Dirección', full:true },
        puedeCredito && { name:'_c', type:'heading', label:'Crédito' },
        puedeCredito && { name:'credito', label:'Puede comprar a crédito', type:'checkbox', full:true },
        puedeCredito && { name:'limiteCredito', label:'Límite (' + tienda().moneda + ')', type:'number', min:0, step:'0.01', help:'Vacío o 0: sin límite.' },
        puedeCredito && { name:'diasCredito', label:'Días para pagar', type:'number', min:1, step:1 },
        { name:'notas', label:'Notas', type:'textarea', full:true }
      ].filter(Boolean),
      values: cur || { tipoPrecio:'detalle', diasCredito:30 },
      async onSave(val){
        const rep = db().apclientes.find(x => x.id !== (cur && cur.id) && normalize(x.nombre) === normalize(val.nombre));
        if (rep) return 'Ya hay un cliente llamado "' + rep.nombre + '".';
        let c = cur;
        if (cur) Object.assign(cur, val);
        else { c = Object.assign({ id: uid('apc'), creado: new Date().toISOString(), credito:false }, val); db().apclientes.push(c); }
        const ok = await G.persist();
        if (ok && despues) despues(c);
        return ok;
      }
    });
  }
  async function borrarApCliente(id){
    const c = byId(db().apclientes, id);
    if (!c) return;
    if (db().ventas.some(v => v.clienteId === id)) { await ui.showNotice(c.nombre + ' tiene facturas o cotizaciones. Para conservar el historial no se puede eliminar.', 'No se puede eliminar'); return; }
    if (!(await ui.showConfirmDialog('¿Eliminar al cliente ' + c.nombre + '?', 'Eliminar cliente'))) return;
    db().apclientes = db().apclientes.filter(x => x.id !== id);
    await G.persist();
    G.renderActive();
  }
  // Abono: se aplica a las facturas más viejas primero.
  function abrirAbono(id){
    const c = byId(db().apclientes, id);
    if (!c || !perm('ap-credito')) return;
    const s = saldoCliente(c);
    if (!(s > 0)) return;
    G.openForm({
      title: 'Abono de ' + c.nombre,
      subtitle: 'Debe ' + money(s) + ' en ' + plural(facturasPendientes(c).length, 'factura', 'facturas') + '. Se aplica a las más viejas primero.',
      fields: [{ name:'monto', label:'Monto', type:'number', min:0, step:'0.01', required:true }, { name:'metodo', label:'Forma de pago', type:'select', options: METODOS.map(m => ({ value:m, label:m })) }],
      values: { monto: s, metodo:'Efectivo' },
      async onSave(val){
        if (!(val.monto > 0)) return 'Indica el monto.';
        if (val.monto > s + 0.004) return 'El abono es mayor que lo que debe (' + money(s) + ').';
        if (tienda().exigirTurno && val.metodo === 'Efectivo' && !turnoAbierto()) return 'Abre un turno de caja para recibir efectivo.';
        const turno = turnoAbierto();
        const numero = db().ventas.reduce((m, v) => Math.max(m, ...(v.abonos || []).map(a => Number(a.numero) || 0)), 0) + 1;
        let resto = round2(val.monto);
        const aplicado = [];
        for (const v of facturasPendientes(c)) {
          if (resto <= 0) break;
          const n = Math.min(resto, saldoVenta(v));
          v.abonos = (v.abonos || []).concat({ id: uid('abo'), numero, fecha: todayStr(), monto: round2(n), metodo: val.metodo, turnoId: turno ? turno.id : '' });
          aplicado.push({ v, n: round2(n) });
          resto = round2(resto - n);
        }
        const ok = await G.persist();
        if (ok) setTimeout(() => imprimirCaja(cabeceraTienda() + sep + '<div style="text-align:center;font-weight:bold;">RECIBO DE ABONO No. ' + num6(numero) + '</div>' +
          '<div>' + esc(fmtDate(todayStr())) + ' ' + esc(ahoraHora()) + '</div><div>Cliente: <b>' + esc(c.nombre) + '</b></div>' + sep +
          '<table style="width:100%;">' + aplicado.map(x => linea('Factura ' + esc(num6(x.v.numero)), esc(money(x.n)))).join('') + linea('TOTAL', esc(money(val.monto)), true) +
          linea('Forma de pago', esc(val.metodo)) + linea('Saldo pendiente', esc(money(saldoCliente(c)))) + '</table>' +
          '<div style="margin-top:28px;border-top:1px solid #000;text-align:center;">Recibido por</div>', 'Abono_' + num6(numero)), 50);
        return ok;
      }
    });
  }
  async function estadoCuenta(id){
    const c = byId(db().apclientes, id);
    if (!c) return;
    const t = tienda();
    const pend = facturasPendientes(c);
    const th = (s, r) => '<th style="text-align:' + (r ? 'right' : 'left') + ';border-bottom:1px solid #999;padding:5px 4px;font-size:9.5pt;">' + s + '</th>';
    const td = (s, r) => '<td style="text-align:' + (r ? 'right' : 'left') + ';border-bottom:1px solid #e3e3e3;padding:5px 4px;font-size:10pt;">' + s + '</td>';
    const body = '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;">' +
      '<div style="font-size:15pt;font-weight:bold;">' + esc(t.nombre || 'Estado de cuenta') + '</div>' + (t.rnc ? '<div>RNC ' + esc(t.rnc) + '</div>' : '') +
      '<div style="font-size:13pt;font-weight:bold;margin-top:14px;">ESTADO DE CUENTA</div>' +
      '<div>Cliente: <b>' + esc(c.nombre) + '</b>' + (c.documento ? ' · ' + esc(c.documento) : '') + '</div><div>Al ' + esc(fmtDate(todayStr())) + '</div>' +
      '<table style="width:100%;border-collapse:collapse;margin-top:12px;"><tr>' + th('Factura') + th('Fecha') + th('Vence') + th('Total', true) + th('Pagado', true) + th('Saldo', true) + '</tr>' +
      (pend.length ? pend.map(v => '<tr>' + td(esc(num6(v.numero)) + (v.ncf ? ' · ' + esc(v.ncf) : '')) + td(esc(fmtDate(v.fecha))) + td(esc(fmtDate(v.vence)) + (vencida(v) ? ' <b>(vencida)</b>' : '')) +
        td(esc(fmtNumber(v.total)), true) + td(esc(fmtNumber(v.total - saldoVenta(v))), true) + td(esc(fmtNumber(saldoVenta(v))), true) + '</tr>').join('')
        : '<tr>' + td('No tiene facturas pendientes.') + '</tr>') + '</table>' +
      '<div style="text-align:right;font-size:13pt;font-weight:bold;margin-top:12px;">Total adeudado: ' + esc(money(saldoCliente(c))) + '</div></div>';
    await G.printHtml(body, 'Estado_cuenta_' + c.nombre.replace(/[^a-zA-Z0-9]+/g, '_'));
  }

  // ---------- Inventario ----------
  const searchProductos = $('searchProductos');
  const filterCategoria = $('filterProductosCategoria');
  const filterStock = $('filterProductosStock');
  filterCategoria.innerHTML = '<option value="">Todas las categorías</option>' + CATEGORIAS.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
  [searchProductos, filterCategoria, filterStock].forEach(el => el.addEventListener('input', renderInventario));
  function productosFiltrados(){
    let list = buscarProductos(searchProductos.value.trim(), 0, filterCategoria.value);
    if (filterStock.value === 'bajo') list = list.filter(stockBajo);
    else if (filterStock.value === 'agotado') list = list.filter(agotado);
    return list;
  }
  function renderInventario(){
    const prods = db().productos;
    const costos = perm('ap-costos');
    const valorCosto = prods.reduce((s, p) => s + Math.max(0, stockDe(p)) * (Number(p.costo) || 0), 0);
    const valorVenta = prods.reduce((s, p) => s + Math.max(0, stockDe(p)) * (Number(p.precio) || 0), 0);
    const bajos = prods.filter(stockBajo);
    $('invStats').innerHTML = [
      stat('Productos', prods.length, plural(prods.reduce((s, p) => s + Math.max(0, stockDe(p)), 0), 'unidad en existencia', 'unidades en existencia')),
      costos && stat('Valor al costo', esc(money(valorCosto)), 'Lo que costó lo que hay', true),
      stat('Valor a precio de venta', esc(money(valorVenta)), 'Si se vendiera todo', true),
      stat('Existencia baja', bajos.length, bajos.length ? plural(prods.filter(agotado).length, 'agotado', 'agotados') : 'Todo con existencia')
    ].filter(Boolean).join('');
    const el = $('tableProductos');
    if (!prods.length) { el.innerHTML = emptyState('Todavía no hay productos', 'Registra las piezas que vendes, con su código, precio y existencia.', '<button type="button" class="btn-brass" data-act="ap-nuevo-producto" data-id="">+ Nuevo producto</button>'); return; }
    const list = productosFiltrados();
    if (!list.length) { el.innerHTML = emptyState('Sin resultados', 'Ningún producto coincide con la búsqueda.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Código</th><th>Pieza</th><th>Vehículos</th><th>Ubicación</th><th class="num">Existencia</th>' +
      (costos ? '<th class="num">Costo</th>' : '') + '<th class="num">Precio</th><th></th></tr></thead><tbody>' +
      list.map(p => '<tr>' +
        '<td class="nowrap">' + (p.codigo ? esc(p.codigo) : '<span class="muted">—</span>') + '</td>' +
        '<td><span class="cell-main">' + esc(p.nombre) + '</span><span class="cell-sub">' + esc([p.marca, p.numeroParte && 'No. parte ' + p.numeroParte, p.equivalencias && 'Equiv. ' + p.equivalencias, p.categoria].filter(Boolean).join(' · ')) + '</span></td>' +
        '<td>' + (p.vehiculos ? esc(p.vehiculos) : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (p.ubicacion ? esc(p.ubicacion) : '<span class="muted">—</span>') + '</td>' +
        '<td class="num">' + (agotado(p) ? badge('atrasado', 'Agotado' + (stockDe(p) < 0 ? ' (' + fmtCant(p.stock) + ')' : '')) : stockBajo(p) ? badge('por-vencer', fmtCant(p.stock) + ' · baja') : esc(fmtCant(p.stock))) +
          (Number(p.stockMinimo) > 0 ? '<span class="cell-sub">mín. ' + esc(fmtCant(p.stockMinimo)) + '</span>' : '') + '</td>' +
        (costos ? '<td class="num">' + esc(money(p.costo)) + '</td>' : '') +
        '<td class="num"><span class="cell-main">' + esc(money(p.precio)) + '</span>' + (Number(p.precioMayor) > 0 ? '<span class="cell-sub">Mayor ' + esc(money(p.precioMayor)) + '</span>' : '') + (p.itbis === false ? '<span class="cell-sub">Exento</span>' : '') + '</td>' +
        '<td><div class="row-actions">' +
          (G.vistaPermitida('caja') ? '<button type="button" class="btn-brass" data-act="ap-vender" data-id="' + esc(p.id) + '"' + (agotado(p) && !tienda().sinExistencia ? ' disabled' : '') + '>Vender</button>' : '') +
          '<button type="button" class="btn-panel" data-act="ap-editar-producto" data-id="' + esc(p.id) + '">Editar</button>' +
          rowMenu([
            { act:'ap-etiquetas', id:p.id, label:'Etiquetas QR…' },
            perm('ap-ajustes') && { act:'ap-ajustar', id:p.id, label:'Ajustar existencia…' },
            G.vistaPermitida('compras') && { act:'ap-comprar', id:p.id, label:'Registrar compra…' },
            { act:'ap-movimientos', id:p.id, label:'Ver movimientos' },
            { act:'ap-duplicar-producto', id:p.id, label:'Duplicar' },
            { act:'ap-borrar-producto', id:p.id, label:'Eliminar', danger:true }
          ]) + '</div></td></tr>').join('') + '</tbody></table>';
  }
  function openProductoForm(id, preset, despues){
    const cur = id ? byId(db().productos, id) : null;
    const costos = perm('ap-costos');
    const m = tienda().moneda;
    G.openForm({
      title: cur ? 'Editar producto' : 'Nuevo producto',
      fields: [
        { name:'codigo', label:'Código / código de barras', placeholder:'Ej. FIL-0231 (o escanéalo)' },
        { name:'numeroParte', label:'Número de parte (OEM)' },
        { name:'nombre', label:'Descripción de la pieza', required:true, full:true, placeholder:'Ej. Filtro de aceite' },
        { name:'marca', label:'Marca', placeholder:'Ej. Bosch, Denso, original...' },
        { name:'categoria', label:'Categoría', type:'select', options:[{ value:'', label:'—' }].concat(CATEGORIAS.map(c => ({ value:c, label:c }))) },
        { name:'vehiculos', label:'Vehículos compatibles', full:true, placeholder:'Ej. Toyota Corolla 2009-2013, Honda Civic 2006-2011' },
        { name:'equivalencias', label:'Números equivalentes', full:true, placeholder:'Otros números de parte que la sustituyen, separados por coma' },
        costos ? { name:'costo', label:'Costo (' + m + ')', type:'number', step:'0.01', min:0 } : null,
        { name:'precio', label:'Precio de venta (' + m + ')', type:'number', step:'0.01', min:0, required:true },
        { name:'precioMayor', label:'Precio mayorista (' + m + ')', type:'number', step:'0.01', min:0, help:'Para clientes con precio de mayorista.' },
        { name:'itbis', label:'Lleva ITBIS', type:'checkbox' },
        { name:'_e', type:'heading', label:'Existencia' },
        cur ? { name:'_stock', type:'html', html:'<label>Existencia: ' + esc(fmtCant(cur.stock)) + '</label><div class="field-help">Cambia con compras, ventas, devoluciones o "Ajustar existencia".</div>' }
          : { name:'stock', label:'Existencia inicial', type:'number', step:'1', min:0 },
        { name:'stockMinimo', label:'Avisar cuando queden', type:'number', step:'1', min:0, help:'0 = solo al agotarse.' },
        { name:'ubicacion', label:'Ubicación en el almacén', placeholder:'Ej. Estante B-3' },
        { name:'proveedorId', label:'Proveedor habitual', type:'select', options: opcionesProveedores('—') },
        { name:'notas', label:'Notas', type:'textarea', full:true }
      ].filter(Boolean),
      values: cur ? Object.assign({}, cur) : Object.assign({ itbis:true, stock:0, stockMinimo:0 }, preset || {}),
      async onSave(v){
        if (v.codigo) {
          const rep = db().productos.find(x => x.id !== (cur && cur.id) && String(x.codigo || '').toLowerCase() === v.codigo.toLowerCase());
          if (rep) return 'El código "' + v.codigo + '" ya es de "' + rep.nombre + '".';
        }
        let p = cur;
        if (cur) Object.assign(cur, v);
        else { p = Object.assign({ id: uid('prd'), creado: new Date().toISOString(), ajustes:[] }, v, { stock: Number(v.stock) || 0 }); db().productos.push(p); }
        const ok = await G.persist();
        if (ok && despues) despues(p);
        return ok;
      }
    });
  }
  function openAjusteForm(id){
    const p = byId(db().productos, id);
    if (!p || !perm('ap-ajustes')) return;
    G.openForm({
      title: 'Ajustar existencia', subtitle: p.nombre + (p.codigo ? ' · ' + p.codigo : '') + ' · ahora hay ' + fmtCant(p.stock),
      fields: [{ name:'nueva', label:'Existencia real', type:'number', step:'1', min:0, required:true },
        { name:'motivo', label:'Motivo', type:'select', options: MOTIVOS_AJUSTE.map(m => ({ value:m, label:m })) }, { name:'nota', label:'Detalle', full:true }],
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
  function verMovimientos(id){
    const p = byId(db().productos, id);
    if (!p) return;
    const movs = [];
    db().compras.filter(c => !c.anulada && c.estado !== 'pedido').forEach(c => c.lineas.forEach(l => { if (l.productoId === id) movs.push({ fecha:c.fecha, txt:'Compra No. ' + c.numero + (c.proveedorId ? ' · ' + proveedorNombre(c.proveedorId) : ''), n: Number(l.cantidad) }); }));
    db().ventas.filter(v => esFactura(v) && !v.anulada).forEach(v => v.lineas.forEach(l => { if (l.productoId === id) movs.push({ fecha:v.fecha, txt:'Factura No. ' + v.numero + (v.cliente ? ' · ' + v.cliente : ''), n: -Number(l.cantidad) }); }));
    db().apdevoluciones.filter(d => d.reingresa).forEach(d => d.lineas.forEach(l => { if (l.productoId === id) movs.push({ fecha:d.fecha, txt:'Devolución No. ' + d.numero, n: Number(l.cantidad) }); }));
    (p.ajustes || []).forEach(a => movs.push({ fecha:a.fecha, txt:'Ajuste: ' + a.motivo, n: a.despues - a.antes }));
    movs.sort((a, b) => b.fecha.localeCompare(a.fecha));
    abrirModal({ titulo: 'Movimientos · ' + p.nombre, clase:'ap-modal-ancho',
      html: '<p class="modal-sub">Existencia actual: <b>' + esc(fmtCant(p.stock)) + '</b></p>' + (movs.length
        ? '<div class="ap-scroll"><table class="data-table compact"><thead><tr><th>Fecha</th><th>Movimiento</th><th class="num">Cantidad</th></tr></thead><tbody>' +
          movs.slice(0, 300).map(m => '<tr><td class="nowrap">' + esc(fmtDate(m.fecha)) + '</td><td>' + esc(m.txt) + '</td><td class="num' + (m.n < 0 ? ' negative' : '') + '">' + (m.n > 0 ? '+' : '') + esc(fmtCant(m.n)) + '</td></tr>').join('') + '</tbody></table></div>'
        : '<div class="field-help">Este producto no tiene compras, ventas ni ajustes.</div>'),
      botones:[{ texto:'Cerrar', clase:'btn-brass' }] });
  }
  async function borrarProducto(id){
    const p = byId(db().productos, id);
    if (!p) return;
    if (!(await ui.showConfirmDialog('¿Eliminar "' + p.nombre + '" del inventario? Las ventas y compras ya registradas no cambian.', 'Eliminar producto'))) return;
    db().productos = db().productos.filter(x => x.id !== id);
    await G.persist();
    G.renderActive();
  }

  // ---------- Etiquetas con QR ----------
  // Hoja carta con etiquetas de 3 columnas: QR (el código del producto),
  // nombre, código, precio y ubicación. El QR lo lee la caja.
  async function imprimirEtiquetas(items){
    const celdas = [];
    items.forEach(({ p, n }) => { for (let i = 0; i < n; i++) celdas.push(p); });
    if (!celdas.length) return;
    const svgs = {};
    const html = '<div style="font-family:Arial,Helvetica,sans-serif;display:grid;grid-template-columns:repeat(3,1fr);gap:4mm;">' + celdas.map(p => {
      svgs[p.id] = svgs[p.id] || qrSvg(qrProducto(p), 86);
      return '<div style="border:1px dashed #bbb;border-radius:2mm;padding:2.5mm;display:flex;gap:2.5mm;align-items:center;break-inside:avoid;height:24mm;overflow:hidden;">' + svgs[p.id] +
        '<div style="min-width:0;"><div style="font-weight:bold;font-size:9pt;line-height:1.15;max-height:2.3em;overflow:hidden;">' + esc(p.nombre) + '</div>' +
        '<div style="font-size:8pt;color:#333;">' + esc(p.codigo || '') + (p.ubicacion ? ' · ' + esc(p.ubicacion) : '') + '</div>' +
        '<div style="font-size:12pt;font-weight:bold;margin-top:1mm;">' + esc(money(p.precio)) + '</div></div></div>';
    }).join('') + '</div>';
    await G.printHtml(html, 'Etiquetas');
  }
  function pedirEtiquetas(id){
    const p = byId(db().productos, id);
    if (!p) return;
    G.openForm({ title:'Etiquetas QR', subtitle: p.nombre,
      fields:[{ name:'n', label:'Cuántas', type:'number', min:1, step:1, required:true }, { name:'_qr', type:'html', full:true, html:'<div class="ap-qr-muestra">' + qrSvg(qrProducto(p), 120) + '<span>' + esc(qrProducto(p)) + '</span></div>' }],
      values:{ n: Math.max(1, stockDe(p)) },
      onSave(v){ setTimeout(() => imprimirEtiquetas([{ p, n: Math.min(300, v.n) }]), 30); return true; } });
  }

  // ---------- Compras y órdenes de compra ----------
  const compraOverlay = $('compraOverlay');
  const compraBuscar = $('compraBuscar');
  const compraResultados = $('compraResultados');
  let compraEdit = null;
  function resultadosHtml(list, act, vacio){
    if (!list.length) return '<div class="pos-vacio">' + vacio + '</div>';
    return list.map(p => '<button type="button" class="pos-item" data-act="' + act + '" data-id="' + esc(p.id) + '">' +
      '<span class="pos-item-main"><strong>' + esc(p.nombre) + '</strong><span>' + esc([p.codigo, p.marca, p.vehiculos].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="pos-item-side"><strong>' + esc(money(p.precio)) + '</strong><span class="' + (agotado(p) ? 'negative' : stockBajo(p) ? 'warn-text' : '') + '">' +
      (agotado(p) ? 'Agotado' : 'Hay ' + esc(fmtCant(p.stock))) + '</span></span></button>').join('');
  }
  function openCompra(id, productoId, preset){
    const c = id ? byId(db().compras, id) : null;
    compraEdit = { id: c ? c.id : null, lineas: c ? c.lineas.map(l => Object.assign({}, l)) : (preset && preset.lineas) || [] };
    $('compraTitulo').textContent = c ? (c.estado === 'pedido' ? 'Orden de compra No. ' : 'Compra No. ') + c.numero : 'Nueva compra';
    $('compraProveedor').innerHTML = opcionesProveedores('— Sin proveedor —').map(o => '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>').join('');
    $('compraProveedor').value = c ? (c.proveedorId || '') : (preset && preset.proveedorId) || '';
    $('compraFecha').value = c ? c.fecha : todayStr();
    $('compraFactura').value = c ? (c.factura || '') : '';
    $('compraNotas').value = c ? (c.notas || '') : '';
    $('compraEstado').value = c ? (c.estado || 'recibida') : (preset && preset.estado) || 'recibida';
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
    beep();
  }
  compraBuscar.addEventListener('input', () => {
    const q = compraBuscar.value.trim();
    compraResultados.innerHTML = q ? resultadosHtml(buscarProductos(q, 8), 'ap-compra-agregar',
      'Ningún producto coincide. <button type="button" class="link-btn" data-act="ap-compra-nuevo" data-id="">Crear "' + esc(q) + '"</button>') : '';
  });
  compraBuscar.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const exacto = productoPorCodigo(compraBuscar.value);
    const lista = exacto ? [exacto] : buscarProductos(compraBuscar.value, 2);
    if (lista.length === 1) agregarACompra(lista[0].id); else beep(false);
  });
  const totalCompra = (lineas) => round2(lineas.reduce((s, l) => s + l.cantidad * l.costo, 0));
  function renderCompraLineas(){
    const el = $('compraLineas');
    if (!compraEdit || !compraEdit.lineas.length) { el.innerHTML = '<div class="pos-vacio">Busca, escanea o agrega los productos.</div>'; return; }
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
  const sumaStock = (c) => !c.anulada && (c.estado || 'recibida') === 'recibida';
  function aplicarCompra(lineas, signo){ lineas.forEach(l => { const p = byId(db().productos, l.productoId); if (p) p.stock = stockDe(p) + signo * Number(l.cantidad); }); }
  $('compraGuardar').addEventListener('click', async () => {
    if (!compraEdit) return;
    if (!compraEdit.lineas.length) { await ui.showNotice('Agrega al menos un producto.', 'Compra vacía'); return; }
    const datos = { fecha: $('compraFecha').value || todayStr(), proveedorId: $('compraProveedor').value, factura: $('compraFactura').value.trim(), notas: $('compraNotas').value.trim(),
      estado: $('compraEstado').value, moneda: tienda().moneda, lineas: compraEdit.lineas.map(l => Object.assign({}, l)), total: totalCompra(compraEdit.lineas) };
    const ant = compraEdit.id ? byId(db().compras, compraEdit.id) : null;
    if (ant) { if (sumaStock(ant)) aplicarCompra(ant.lineas, -1); Object.assign(ant, datos); }
    else db().compras.push(Object.assign({ id: uid('cmp'), numero: siguienteNumero(db().compras), creado: new Date().toISOString() }, datos));
    const c = ant || db().compras[db().compras.length - 1];
    if (sumaStock(c)) {
      aplicarCompra(datos.lineas, 1);
      c.recibidaEl = c.recibidaEl || todayStr();
      datos.lineas.forEach(l => {
        const p = byId(db().productos, l.productoId);
        if (!p) return;
        p.costo = l.costo;
        if (Number(l.precio) > 0) p.precio = Number(l.precio);
        if (!p.proveedorId && datos.proveedorId) p.proveedorId = datos.proveedorId;
      });
    }
    if (await G.persist()) {
      cerrarCompra();
      G.renderActive();
      if (c.estado === 'pedido') { if (await ui.showConfirmDialog('Orden de compra No. ' + c.numero + ' guardada. ¿Imprimirla para enviarla al proveedor?', 'Orden de compra')) imprimirOrden(c.id); }
      else if (await ui.showConfirmDialog('Compra registrada: la existencia ya se actualizó. ¿Imprimir las etiquetas QR de lo que llegó?', 'Compra registrada')) {
        imprimirEtiquetas(c.lineas.map(l => ({ p: byId(db().productos, l.productoId), n: l.cantidad })).filter(x => x.p));
      }
    }
  });
  async function recibirOrden(id){
    const c = byId(db().compras, id);
    if (!c || c.estado !== 'pedido') return;
    openCompra(id);
    $('compraEstado').value = 'recibida';
    $('compraTitulo').textContent = 'Recibir la orden No. ' + c.numero + ': revisa cantidades y costos';
  }
  async function anularCompra(id){
    const c = byId(db().compras, id);
    if (!c || c.anulada) return;
    if (!(await ui.showConfirmDialog('¿Anular la ' + (c.estado === 'pedido' ? 'orden de compra' : 'compra') + ' No. ' + c.numero + '?' + (sumaStock(c) ? ' Sus productos se restan del inventario.' : ''), 'Anular'))) return;
    if (sumaStock(c)) aplicarCompra(c.lineas, -1);
    c.anulada = true;
    c.anuladaEl = todayStr();
    await G.persist();
    G.renderActive();
  }
  async function imprimirOrden(id){
    const c = byId(db().compras, id);
    if (!c) return;
    const t = tienda();
    const pr = byId(db().proveedores, c.proveedorId) || {};
    const th = (s, r) => '<th style="text-align:' + (r ? 'right' : 'left') + ';border-bottom:1px solid #999;padding:5px 4px;">' + s + '</th>';
    const td = (s, r) => '<td style="text-align:' + (r ? 'right' : 'left') + ';border-bottom:1px solid #e3e3e3;padding:5px 4px;">' + s + '</td>';
    await G.printHtml('<div style="font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#111;">' +
      '<div style="font-size:15pt;font-weight:bold;">' + esc(t.nombre || '') + '</div>' + (t.rnc ? '<div>RNC ' + esc(t.rnc) + '</div>' : '') + (t.telefono ? '<div>Tel. ' + esc(t.telefono) + '</div>' : '') +
      '<div style="font-size:13pt;font-weight:bold;margin-top:14px;">' + (c.estado === 'pedido' ? 'ORDEN DE COMPRA' : 'COMPRA') + ' No. ' + esc(num6(c.numero)) + '</div><div>Fecha: ' + esc(fmtDate(c.fecha)) + '</div>' +
      '<div>Proveedor: <b>' + esc(pr.nombre || '—') + '</b>' + (pr.rnc ? ' · RNC ' + esc(pr.rnc) : '') + (pr.telefono ? ' · Tel. ' + esc(pr.telefono) : '') + '</div>' +
      '<table style="width:100%;border-collapse:collapse;margin-top:12px;"><tr>' + th('Código') + th('Descripción') + th('Cantidad', true) + th('Costo', true) + th('Importe', true) + '</tr>' +
      c.lineas.map(l => '<tr>' + td(esc(l.codigo || '')) + td(esc(l.nombre)) + td(esc(fmtCant(l.cantidad)), true) + td(esc(fmtNumber(l.costo)), true) + td(esc(fmtNumber(l.cantidad * l.costo)), true) + '</tr>').join('') +
      '</table><div style="text-align:right;font-weight:bold;font-size:12pt;margin-top:10px;">Total: ' + esc(fmtMoney(c.total, c.moneda)) + '</div>' +
      (c.notas ? '<div style="margin-top:10px;">Notas: ' + esc(c.notas) + '</div>' : '') + '</div>', 'Orden_compra_' + num6(c.numero));
  }
  // Lo que hay que pedir: productos en existencia baja, agrupados por
  // proveedor; la cantidad lleva la existencia al doble del mínimo.
  function pedidoSugerido(){
    const bajos = db().productos.filter(stockBajo);
    if (!bajos.length) { ui.showNotice('No hay productos con existencia baja.', 'Pedido sugerido'); return; }
    const grupos = {};
    bajos.forEach(p => { (grupos[p.proveedorId || ''] = grupos[p.proveedorId || ''] || []).push(p); });
    const sugerida = (p) => Math.max(1, Math.max(Number(p.stockMinimo) || 1, 1) * 2 - Math.max(0, stockDe(p)));
    abrirModal({ titulo:'Pedido sugerido', clase:'ap-modal-ancho',
      html:'<p class="modal-sub">Productos con existencia baja o agotados. Crea una orden de compra por proveedor.</p><div class="ap-scroll">' +
        Object.entries(grupos).map(([prv, ps]) => '<div class="ap-pedido"><div class="ap-pedido-cab"><strong>' + esc(proveedorNombre(prv) || 'Sin proveedor habitual') + '</strong>' +
          '<button type="button" class="btn-brass" data-act="ap-crear-orden" data-id="' + esc(prv) + '">Crear orden</button></div>' +
          '<table class="data-table compact"><tbody>' + ps.map(p => '<tr><td><span class="cell-main">' + esc(p.nombre) + '</span><span class="cell-sub">' + esc(p.codigo || '') + '</span></td>' +
            '<td class="num">Hay ' + esc(fmtCant(p.stock)) + ' · mín. ' + esc(fmtCant(p.stockMinimo || 0)) + '</td><td class="num"><b>Pedir ' + esc(fmtCant(sugerida(p))) + '</b></td></tr>').join('') +
          '</tbody></table></div>').join('') + '</div>',
      botones:[{ texto:'Cerrar' }],
      alAbrir(el, m){
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-act="ap-crear-orden"]');
          if (!b) return;
          const ps = grupos[b.dataset.id] || [];
          m.cerrar();
          openCompra(null, null, { proveedorId: b.dataset.id, estado:'pedido',
            lineas: ps.map(p => ({ productoId:p.id, codigo:p.codigo || '', nombre:p.nombre, cantidad: sugerida(p), costo:Number(p.costo) || 0, precio:Number(p.precio) || 0 })) });
        });
      } });
  }
  const searchCompras = $('searchCompras');
  searchCompras.addEventListener('input', renderCompras);
  function renderCompras(){
    const el = $('tableCompras');
    if (!db().compras.length) { el.innerHTML = emptyState('Todavía no hay compras', 'Registra lo que llega de tus proveedores (suma solo al inventario) o crea órdenes de compra.', '<button type="button" class="btn-brass" data-act="ap-nueva-compra" data-id="">+ Nueva compra</button>'); return; }
    const q = normalize(searchCompras.value);
    const costos = perm('ap-costos');
    const list = db().compras.filter(c => !q || normalize([c.numero, c.factura, proveedorNombre(c.proveedorId), c.notas].concat(c.lineas.map(l => l.nombre + ' ' + l.codigo)).join(' ')).includes(q))
      .sort((a, b) => ((a.estado === 'pedido' && !a.anulada) ? 0 : 1) - ((b.estado === 'pedido' && !b.anulada) ? 0 : 1) || (b.fecha || '').localeCompare(a.fecha || '') || b.numero - a.numero);
    if (!list.length) { el.innerHTML = emptyState('Sin resultados', 'Ninguna compra coincide con la búsqueda.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Documento</th><th>Fecha</th><th>Proveedor</th><th>Productos</th>' + (costos ? '<th class="num">Total</th>' : '') + '<th></th></tr></thead><tbody>' +
      list.map(c => {
        const pedido = c.estado === 'pedido';
        return '<tr' + (c.anulada ? ' class="ap-anulada"' : '') + '><td class="nowrap"><span class="cell-main">' + (pedido ? 'Orden' : 'Compra') + ' No. ' + esc(c.numero) + '</span>' +
          (c.anulada ? badge('atrasado', 'Anulada') : pedido ? badge('por-vencer', 'Por recibir') : '') + (c.factura ? '<span class="cell-sub">Fact. ' + esc(c.factura) + '</span>' : '') + '</td>' +
          '<td class="nowrap">' + esc(fmtDate(c.fecha)) + '</td><td>' + (c.proveedorId ? esc(proveedorNombre(c.proveedorId) || '(eliminado)') : '<span class="muted">—</span>') + '</td>' +
          '<td>' + esc(plural(c.lineas.reduce((s, l) => s + Number(l.cantidad), 0), 'unidad', 'unidades')) + '<span class="cell-sub">' + esc(c.lineas.map(l => l.nombre).join(', ').slice(0, 90)) + '</span></td>' +
          (costos ? '<td class="num"><span class="cell-main">' + esc(fmtMoney(c.total, c.moneda)) + '</span></td>' : '') +
          '<td><div class="row-actions">' + (c.anulada ? '' : pedido ? '<button type="button" class="btn-brass" data-act="ap-recibir-orden" data-id="' + esc(c.id) + '">Recibir</button>'
            : '<button type="button" class="btn-panel" data-act="ap-editar-compra" data-id="' + esc(c.id) + '">Editar</button>') +
          rowMenu([{ act:'ap-imprimir-orden', id:c.id, label:'Imprimir' }, !pedido && { act:'ap-etiquetas-compra', id:c.id, label:'Etiquetas QR de esta compra' },
            !c.anulada && { act:'ap-anular-compra', id:c.id, label:'Anular…', danger:true }]) + '</div></td></tr>';
      }).join('') + '</tbody></table>';
  }

  // ---------- Proveedores ----------
  const searchProveedores = $('searchProveedores');
  searchProveedores.addEventListener('input', renderProveedores);
  function openProveedorForm(id){
    const cur = id ? byId(db().proveedores, id) : null;
    G.openForm({ title: cur ? 'Editar proveedor' : 'Nuevo proveedor',
      fields: [{ name:'nombre', label:'Nombre o empresa', required:true, full:true }, { name:'rnc', label:'RNC / Cédula', documento:'cedula-rnc' },
        { name:'contacto', label:'Persona de contacto' }, { name:'telefono', label:'Teléfono', type:'tel' }, { name:'email', label:'Correo electrónico', type:'email' },
        { name:'direccion', label:'Dirección', full:true }, { name:'notas', label:'Notas (días de entrega, crédito, cuenta...)', type:'textarea', full:true }],
      values: cur || {},
      onSave(v){
        const rep = db().proveedores.find(x => x.id !== (cur && cur.id) && normalize(x.nombre) === normalize(v.nombre));
        if (rep) return 'Ya hay un proveedor llamado "' + rep.nombre + '".';
        if (cur) Object.assign(cur, v); else db().proveedores.push(Object.assign({ id: uid('prv'), creado: new Date().toISOString() }, v));
        return G.persist();
      } });
  }
  async function borrarProveedor(id){
    const x = byId(db().proveedores, id);
    if (!x) return;
    const n = db().compras.filter(c => c.proveedorId === id).length;
    if (n) { await ui.showNotice(x.nombre + ' tiene ' + plural(n, 'compra registrada', 'compras registradas') + '. Para conservar el historial no se puede eliminar.', 'No se puede eliminar'); return; }
    if (!(await ui.showConfirmDialog('¿Eliminar al proveedor ' + x.nombre + '?', 'Eliminar proveedor'))) return;
    db().proveedores = db().proveedores.filter(p => p.id !== id);
    db().productos.forEach(p => { if (p.proveedorId === id) p.proveedorId = ''; });
    await G.persist();
    G.renderActive();
  }
  function renderProveedores(){
    const el = $('tableProveedores');
    if (!db().proveedores.length) { el.innerHTML = emptyState('Todavía no hay proveedores', 'Las empresas o personas a quienes les compras las piezas.', '<button type="button" class="btn-brass" data-act="ap-nuevo-proveedor" data-id="">+ Nuevo proveedor</button>'); return; }
    const q = normalize(searchProveedores.value);
    const costos = perm('ap-costos');
    const anio = todayStr().slice(0, 4);
    const list = db().proveedores.filter(x => !q || normalize([x.nombre, x.rnc, x.contacto, x.telefono, x.email].join(' ')).includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (!list.length) { el.innerHTML = emptyState('Sin resultados', 'Ningún proveedor coincide con la búsqueda.'); return; }
    el.innerHTML = '<table class="data-table"><thead><tr><th>Proveedor</th><th>Contacto</th><th class="num">Productos</th>' + (costos ? '<th class="num">Comprado este año</th>' : '') + '<th></th></tr></thead><tbody>' +
      list.map(x => {
        const comprado = round2(db().compras.filter(c => sumaStock(c) && c.proveedorId === x.id && (c.fecha || '').startsWith(anio)).reduce((s, c) => s + c.total, 0));
        return '<tr><td><span class="cell-main">' + esc(x.nombre) + '</span>' + (x.rnc ? '<span class="cell-sub">' + esc(x.rnc) + '</span>' : '') + '</td>' +
          '<td>' + esc([x.contacto, x.telefono].filter(Boolean).join(' · ') || '—') + (x.email ? '<span class="cell-sub">' + esc(x.email) + '</span>' : '') + '</td>' +
          '<td class="num">' + db().productos.filter(p => p.proveedorId === x.id).length + '</td>' +
          (costos ? '<td class="num">' + (comprado ? esc(money(comprado)) : '<span class="muted">—</span>') + '</td>' : '') +
          '<td><div class="row-actions">' + (G.vistaPermitida('compras') ? '<button type="button" class="btn-brass" data-act="ap-compra-proveedor" data-id="' + esc(x.id) + '">+ Compra</button>' : '') +
          '<button type="button" class="btn-panel" data-act="ap-editar-proveedor" data-id="' + esc(x.id) + '">Editar</button>' +
          rowMenu([{ act:'ap-borrar-proveedor', id:x.id, label:'Eliminar', danger:true }]) + '</div></td></tr>';
      }).join('') + '</tbody></table>';
  }

  // ---------- Ventas: facturas, cotizaciones, devoluciones y turnos ----------
  const ventasMes = $('ventasMes');
  const searchVentas = $('searchVentas');
  let ventasTab = 'facturas';
  ventasMes.value = monthOf(todayStr());
  ventasMes.addEventListener('input', renderVentas);
  searchVentas.addEventListener('input', renderVentas);
  $('ventasPrev').addEventListener('click', () => { ventasMes.value = addMonthsP(ventasMes.value || monthOf(todayStr()), -1); renderVentas(); });
  $('ventasNext').addEventListener('click', () => { ventasMes.value = addMonthsP(ventasMes.value || monthOf(todayStr()), 1); renderVentas(); });
  $('ventasTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { ventasTab = b.dataset.tab; renderVentas(); } });

  function renderVentas(){
    const tabs = [['facturas', 'Facturas'], ['cotizaciones', 'Cotizaciones'], ['devoluciones', 'Devoluciones'], ['turnos', 'Turnos de caja']];
    $('ventasTabs').innerHTML = tabs.map(([k, l]) => '<button type="button" role="tab" class="ap-tab' + (k === ventasTab ? ' activo' : '') + '" aria-selected="' + (k === ventasTab) + '" data-tab="' + k + '">' + l + '</button>').join('');
    const mes = ventasMes.value || monthOf(todayStr());
    const q = normalize(searchVentas.value).replace(/^(factura|cotizacion)\s*/, '');
    const qNum = /^\d+$/.test(q) ? Number(q) : null;
    const costos = perm('ap-costos');
    const el = $('tableVentas');
    const facturasMes = db().ventas.filter(v => esFactura(v) && monthOf(v.fecha) === mes);
    const validas = facturasMes.filter(v => !v.anulada);
    const sum = (fn) => round2(validas.reduce((s, v) => s + fn(v), 0));
    const devMes = db().apdevoluciones.filter(d => monthOf(d.fecha) === mes);
    $('ventasStats').innerHTML = [
      stat('Vendido en ' + fmtPeriodo(mes), esc(money(sum(v => v.total) - devMes.reduce((s, d) => s + d.total, 0))), plural(validas.length, 'factura', 'facturas') + (devMes.length ? ' · menos ' + plural(devMes.length, 'devolución', 'devoluciones') : ''), true),
      stat('ITBIS facturado', esc(money(sum(v => v.itbis) - devMes.reduce((s, d) => s + d.itbis, 0))), 'Neto de notas de crédito', true),
      stat('Ticket promedio', esc(money(validas.length ? sum(v => v.total) / validas.length : 0)), 'Por factura', true),
      costos && stat('Ganancia estimada', esc(money(sum(v => v.subtotal - costoDe(v)))), 'Venta sin ITBIS menos el costo', true)
    ].filter(Boolean).join('');
    const coincide = (v) => !q || (qNum != null && Number(v.numero) === qNum) || normalize([v.numero, v.cliente, v.clienteDocumento, v.ncf].concat(v.lineas.map(l => l.nombre + ' ' + l.codigo)).join(' ')).includes(q);

    if (ventasTab === 'facturas' || ventasTab === 'cotizaciones') {
      const cot = ventasTab === 'cotizaciones';
      const list = db().ventas.filter(v => (cot ? v.tipo === 'cotizacion' : esFactura(v)) && (q ? true : monthOf(v.fecha) === mes) && coincide(v)).sort((a, b) => b.numero - a.numero);
      if (!list.length) { el.innerHTML = emptyState(q ? 'Sin resultados' : cot ? 'Sin cotizaciones este mes' : 'Sin ventas este mes', q ? 'Ningún documento coincide con la búsqueda.' : 'Se crean desde la caja.'); return; }
      el.innerHTML = '<table class="data-table"><thead><tr><th>' + (cot ? 'Cotización' : 'Factura') + '</th><th>Fecha</th><th>Cliente</th><th>Productos</th><th>' + (cot ? 'Estado' : 'Pago') + '</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
        list.map(v => {
          const saldo = saldoVenta(v);
          const estado = cot ? (v.anulada ? badge('atrasado', 'Anulada') : v.convertidaEn ? badge('pagado', 'Facturada') : v.validaHasta < todayStr() ? badge('vencido', 'Vencida') : badge('vigente', 'Vigente'))
            : (v.anulada ? badge('atrasado', 'Anulada') : saldo > 0 ? badge(vencida(v) ? 'atrasado' : 'parcial', 'Debe ' + money(saldo)) : esc(pagosDe(v).map(p => p.metodo).join(' + ')));
          return '<tr' + (v.anulada ? ' class="ap-anulada"' : '') + '><td class="nowrap"><span class="cell-main">No. ' + esc(num6(v.numero)) + '</span>' + (v.ncf ? '<span class="cell-sub">' + esc(v.ncf) + '</span>' : '') + '</td>' +
            '<td class="nowrap">' + esc(fmtDate(v.fecha)) + '<span class="cell-sub">' + esc(v.hora || '') + (v.cajero ? ' · ' + esc(v.cajero) : '') + '</span></td>' +
            '<td>' + (v.cliente ? esc(v.cliente) : '<span class="muted">Consumidor final</span>') + (v.clienteDocumento ? '<span class="cell-sub">' + esc(v.clienteDocumento) + '</span>' : '') + '</td>' +
            '<td>' + esc(plural(v.lineas.reduce((s, l) => s + Number(l.cantidad), 0), 'unidad', 'unidades')) + '<span class="cell-sub">' + esc(v.lineas.map(l => l.nombre).join(', ').slice(0, 80)) + '</span></td>' +
            '<td>' + estado + (devolucionesDe(v).length ? '<span class="cell-sub">' + plural(devolucionesDe(v).length, 'devolución', 'devoluciones') + '</span>' : '') + '</td>' +
            '<td class="num"><span class="cell-main">' + esc(fmtMoney(v.total, v.moneda)) + '</span></td>' +
            '<td><div class="row-actions">' +
              (cot && !v.anulada && !v.convertidaEn && G.vistaPermitida('caja') ? '<button type="button" class="btn-brass" data-act="ap-cot-a-caja" data-id="' + esc(v.id) + '">Facturar</button>' : '') +
              '<button type="button" class="btn-panel" data-act="ap-imprimir-venta" data-id="' + esc(v.id) + '">Imprimir</button>' +
              rowMenu([{ act:'ap-pdf-venta', id:v.id, label:'Guardar PDF' },
                !cot && !v.anulada && perm('ap-devoluciones') && { act:'ap-devolucion', id:v.id, label:'Devolución…' },
                !v.anulada && perm('ap-anular') && { act:'ap-anular-venta', id:v.id, label:'Anular…', danger:true }]) +
            '</div></td></tr>';
        }).join('') + '</tbody></table>';
      return;
    }
    if (ventasTab === 'devoluciones') {
      const list = db().apdevoluciones.filter(d => monthOf(d.fecha) === mes).sort((a, b) => b.numero - a.numero);
      if (!list.length) { el.innerHTML = emptyState('Sin devoluciones este mes', 'Se hacen desde una factura (menú "⋯" → Devolución).'); return; }
      el.innerHTML = '<table class="data-table"><thead><tr><th>Devolución</th><th>Fecha</th><th>Factura</th><th>Motivo</th><th>Reintegro</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
        list.map(d => { const v = byId(db().ventas, d.ventaId) || {};
          return '<tr><td><span class="cell-main">No. ' + esc(num6(d.numero)) + '</span>' + (d.ncf ? '<span class="cell-sub">' + esc(d.ncf) + '</span>' : '') + '</td><td>' + esc(fmtDate(d.fecha)) + '</td>' +
            '<td>No. ' + esc(num6(v.numero || 0)) + '<span class="cell-sub">' + esc(v.cliente || 'Consumidor final') + '</span></td><td>' + esc(d.motivo) + (d.reingresa ? '' : '<span class="cell-sub">No volvió al inventario</span>') + '</td>' +
            '<td>' + esc(d.metodo === 'A la factura' ? 'Rebajado del saldo' : d.metodo) + '</td><td class="num">' + esc(money(d.total)) + '</td>' +
            '<td><button type="button" class="btn-panel" data-act="ap-imprimir-devolucion" data-id="' + esc(d.id) + '">Imprimir</button></td></tr>'; }).join('') + '</tbody></table>';
      return;
    }
    // Turnos
    const list = db().apturnos.filter(t => monthOf(t.abierto.slice(0, 10)) === mes || !t.cerrado).sort((a, b) => b.numero - a.numero);
    if (!list.length) { el.innerHTML = emptyState('Sin turnos este mes', 'Se abren y cierran en la caja.'); return; }
    const cuadre = perm('ap-cuadre');
    el.innerHTML = '<table class="data-table"><thead><tr><th>Turno</th><th>Cajero</th><th>Horario</th><th class="num">Vendido</th>' + (cuadre ? '<th class="num">Esperado</th><th class="num">Contado</th><th class="num">Diferencia</th>' : '') + '<th></th></tr></thead><tbody>' +
      list.map(t => { const r = resumenTurno(t);
        return '<tr><td><span class="cell-main">No. ' + esc(t.numero) + '</span>' + (t.cerrado ? '' : badge('vigente', 'Abierto')) + '</td><td>' + esc(t.cajero || '—') + '</td>' +
          '<td>' + esc(fmtDate(t.abierto.slice(0, 10)) + ' ' + t.abierto.slice(11, 16)) + (t.cerrado ? '<span class="cell-sub">hasta ' + esc(fmtDate(t.cerrado.slice(0, 10)) + ' ' + t.cerrado.slice(11, 16)) + '</span>' : '') + '</td>' +
          '<td class="num">' + esc(money(r.total)) + '<span class="cell-sub">' + plural(r.ventas, 'factura', 'facturas') + '</span></td>' +
          (cuadre ? '<td class="num">' + esc(money(t.cerrado ? t.esperado : r.esperado)) + '</td><td class="num">' + (t.cerrado ? esc(money(t.contado)) : '—') + '</td>' +
            '<td class="num' + (t.cerrado && t.diferencia < 0 ? ' negative' : '') + '">' + (t.cerrado ? (t.diferencia ? (t.diferencia > 0 ? '+' : '') + esc(fmtNumber(t.diferencia)) : 'Cuadra') : '—') + '</td>' : '') +
          '<td><button type="button" class="btn-panel" data-act="ap-imprimir-turno" data-id="' + esc(t.id) + '">' + (t.cerrado ? 'Imprimir cierre' : 'Corte parcial') + '</button></td></tr>'; }).join('') + '</tbody></table>';
  }

  // ---------- Panel de la tienda ----------
  function renderPanel(){
    const hoy = todayStr();
    const mes = monthOf(hoy);
    const fact = db().ventas.filter(v => esFactura(v) && !v.anulada);
    const deHoy = fact.filter(v => v.fecha === hoy);
    const delMes = fact.filter(v => monthOf(v.fecha) === mes);
    const costos = perm('ap-costos');
    const devMes = db().apdevoluciones.filter(d => monthOf(d.fecha) === mes);
    const porCobrar = round2(db().ventas.reduce((s, v) => s + saldoVenta(v), 0));
    const vencidas = db().ventas.filter(vencida);
    const turno = turnoAbierto();
    const stats = [
      stat('Vendido hoy', esc(money(deHoy.reduce((s, v) => s + v.total, 0))), plural(deHoy.length, 'factura', 'facturas'), true),
      stat('Vendido en ' + fmtPeriodo(mes), esc(money(delMes.reduce((s, v) => s + v.total, 0) - devMes.reduce((s, d) => s + d.total, 0))), plural(delMes.length, 'factura', 'facturas'), true),
      costos && stat('Ganancia del mes', esc(money(delMes.reduce((s, v) => s + v.subtotal - costoDe(v), 0))), 'Estimada, sin ITBIS', true),
      stat('Por cobrar', esc(money(porCobrar)), vencidas.length ? plural(vencidas.length, 'factura vencida', 'facturas vencidas') : 'Nada vencido', true)
    ].filter(Boolean).join('');
    // Ventas de los últimos 14 días (una serie: el color de acento).
    const dias = [];
    for (let i = 13; i >= 0; i--) { const d = addDays(hoy, -i); dias.push({ d, n: round2(fact.filter(v => v.fecha === d).reduce((s, v) => s + v.total, 0)) }); }
    const max = Math.max(...dias.map(x => x.n), 0);
    const iMax = dias.findIndex(x => x.n === max && max > 0);
    const diaCorto = (d) => ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][new Date(d + 'T12:00:00').getDay()];
    const grafico = '<div class="ap-graf" role="img" aria-label="Ventas de los últimos 14 días">' + dias.map((x, i) =>
      '<div class="ap-graf-col" tabindex="0" data-tip="' + esc(fmtDate(x.d) + ': ' + money(x.n)) + '">' +
        '<span class="ap-graf-val">' + (i === iMax || i === dias.length - 1 ? esc(fmtNumber(x.n).replace(/[.,]00$/, '')) : '') + '</span>' +
        '<span class="ap-graf-bar" style="height:' + (max ? Math.max(x.n ? 2 : 0, Math.round(x.n / max * 100)) : 0) + '%"></span>' +
        '<span class="ap-graf-dia' + (i === dias.length - 1 ? ' hoy' : '') + '">' + esc(i === dias.length - 1 ? 'hoy' : diaCorto(x.d)) + '<br>' + esc(x.d.slice(8)) + '</span></div>').join('') + '</div>' +
      '<details class="ap-graf-tabla"><summary>Ver como tabla</summary><table class="data-table compact"><tbody>' + dias.slice().reverse().map(x => '<tr><td>' + esc(fmtDate(x.d)) + '</td><td class="num">' + esc(money(x.n)) + '</td></tr>').join('') + '</tbody></table></details>';
    // Más vendidos del mes.
    const top = {};
    delMes.forEach(v => v.lineas.forEach(l => { const k = l.productoId || l.nombre; top[k] = top[k] || { nombre:l.nombre, n:0, monto:0 }; top[k].n += Number(l.cantidad); top[k].monto += l.cantidad * l.precio; }));
    const topList = Object.values(top).sort((a, b) => b.n - a.n).slice(0, 8);
    // Avisos.
    const avisos = [];
    if (turno && turno.abierto.slice(0, 10) < hoy) avisos.push(['atrasado', 'Turno sin cerrar', 'El turno No. ' + turno.numero + ' (' + (turno.cajero || 'sin cajero') + ') sigue abierto desde el ' + fmtDate(turno.abierto.slice(0, 10)) + '.', 'ap-ir-caja', 'Ir a la caja']);
    Object.keys(NCF_TIPOS).forEach(k => {
      const c = tienda().ncf[k];
      if (!c || !c.siguiente) return;
      const e = ncfEstado(k);
      if (!e.ok) avisos.push(['atrasado', 'NCF ' + k, e.motivo, perm('ap-tienda') ? 'ap-config-tienda' : '', 'Configurar']);
      else if ((e.restantes != null && e.restantes <= 50) || (e.vence && e.vence <= addDays(hoy, 30))) avisos.push(['por-vencer', 'NCF ' + k, (e.restantes != null ? 'Quedan ' + e.restantes + ' comprobantes' : '') + (e.vence ? (e.restantes != null ? '; ' : '') + 'vence el ' + fmtDate(e.vence) : '') + '. Solicita más a la DGII.', perm('ap-tienda') ? 'ap-config-tienda' : '', 'Configurar']);
    });
    const bajos = db().productos.filter(stockBajo);
    if (bajos.length) avisos.push(['por-vencer', 'Existencia baja', plural(bajos.length, 'producto', 'productos') + ': ' + bajos.slice(0, 4).map(p => p.nombre).join(', ') + (bajos.length > 4 ? '…' : ''), G.vistaPermitida('compras') ? 'ap-pedido-sugerido' : '', 'Pedido sugerido']);
    if (vencidas.length) avisos.push(['atrasado', 'Crédito vencido', plural(new Set(vencidas.map(v => v.clienteId)).size, 'cliente debe', 'clientes deben') + ' ' + money(vencidas.reduce((s, v) => s + saldoVenta(v), 0)) + ' vencido.', 'ap-ir-clientes', 'Ver clientes']);
    const pedidos = db().compras.filter(c => c.estado === 'pedido' && !c.anulada);
    if (pedidos.length) avisos.push(['proximo', 'Órdenes de compra', plural(pedidos.length, 'orden por recibir', 'órdenes por recibir') + '.', 'ap-ir-compras', 'Ver']);
    $('apPanel').innerHTML = '<div class="stat-grid">' + stats + '</div>' +
      '<div class="mgmt-columns"><div class="mgmt-card"><h3>Ventas de los últimos 14 días</h3>' + (max ? grafico : emptyState('Sin ventas en estos 14 días', 'Las ventas de la caja aparecerán aquí, día por día.')) + '</div>' +
      '<div class="mgmt-card"><h3>Avisos</h3>' + (avisos.length ? avisos.map(a => '<div class="alert-row">' + badge(a[0], a[1]) + '<div class="alert-main"><span class="cell-sub" style="margin:0;">' + esc(a[2]) + '</span></div>' +
        (a[3] ? '<button type="button" class="btn-panel" data-act="' + a[3] + '" data-id="">' + esc(a[4]) + '</button>' : '') + '</div>').join('') : emptyState('Todo en orden', 'Sin avisos de existencia, crédito ni comprobantes.')) + '</div></div>' +
      '<div class="mgmt-card" style="margin-top:14px;"><h3>Más vendidos en ' + esc(fmtPeriodo(mes)) + '</h3>' + (topList.length
        ? '<table class="data-table compact"><thead><tr><th>Producto</th><th class="num">Unidades</th><th class="num">Vendido</th></tr></thead><tbody>' +
          topList.map(x => '<tr><td>' + esc(x.nombre) + '</td><td class="num">' + esc(fmtCant(x.n)) + '</td><td class="num">' + esc(money(x.monto)) + '</td></tr>').join('') + '</tbody></table>'
        : emptyState('Sin ventas este mes', 'Cuando vendas, aquí verás lo que más sale.')) + '</div>';
  }

  // ---------- Configuración de la tienda ----------
  async function abrirConfigTienda(){
    if (!perm('ap-tienda')) return;
    const t = tienda();
    const impresoras = window.rcPrint && window.rcPrint.impresoras ? await window.rcPrint.impresoras() : [];
    const nc = (k, campo) => (t.ncf[k] || {})[campo];
    G.openForm({
      title: 'Configurar la tienda',
      fields: [
        { name:'tiendaNombre', label:'Nombre de la tienda', full:true },
        { name:'tiendaRnc', label:'RNC' }, { name:'tiendaTelefono', label:'Teléfono', type:'tel' },
        { name:'tiendaDireccion', label:'Dirección', full:true },
        { name:'tiendaMoneda', label:'Moneda', type:'select', options: MONEDAS.map(m => ({ value:m, label:m })) },
        { name:'tiendaItbis', label:'ITBIS (%)', type:'number', step:'0.01', min:0 },
        { name:'tiendaPreciosConItbis', label:'Los precios de venta ya incluyen el ITBIS', type:'checkbox', full:true },
        { name:'_imp', type:'heading', label:'Impresión', help:'Con una impresora elegida, la caja imprime directo, sin diálogo.' },
        { name:'tiendaFormato', label:'Formato de factura', type:'select', options:[{ value:'ticket80', label:'Ticket de 80 mm' }, { value:'ticket58', label:'Ticket de 58 mm' }, { value:'carta', label:'Hoja carta' }] },
        { name:'tiendaImpresora', label:'Impresora', type:'select', options:[{ value:'', label:'Preguntar (abrir en el navegador)' }].concat(impresoras.map(p => ({ value:p.nombre, label:p.descripcion + (p.predeterminada ? ' (predeterminada)' : '') }))) },
        { name:'tiendaQr', label:'Imprimir un QR en las facturas', type:'checkbox', full:true },
        { name:'tiendaPie', label:'Nota al pie de la factura', full:true, placeholder:'Gracias por su compra. Cambios con factura en 30 días.' },
        { name:'_caja', type:'heading', label:'Caja' },
        { name:'tiendaExigirTurno', label:'Exigir un turno de caja abierto para cobrar', type:'checkbox', full:true },
        { name:'tiendaSinExistencia', label:'Permitir vender sin existencia (queda en negativo)', type:'checkbox', full:true },
        { name:'tiendaValidezCotizacion', label:'Días de validez de una cotización', type:'number', min:1, step:1 },
        { name:'tiendaComprobante', label:'Comprobante por defecto', type:'select', options:[{ value:'B02', label:'B02 · Consumo' }, { value:'', label:'Sin comprobante fiscal' }] },
        { name:'_ncf', type:'heading', label:'Comprobantes fiscales (NCF)', help:'Las secuencias que te autorizó la DGII. "Siguiente" es el número que se usará ahora.' }
      ].concat(...Object.keys(NCF_TIPOS).map(k => [
        { name:'ncf_' + k + '_siguiente', label:k + ' ' + NCF_TIPOS[k] + ': siguiente', type:'number', min:1, step:1 },
        { name:'ncf_' + k + '_hasta', label:k + ': último autorizado', type:'number', min:1, step:1 },
        { name:'ncf_' + k + '_vence', label:k + ': vence', type:'date' }
      ])),
      values: Object.assign({ tiendaNombre:t.nombre, tiendaRnc:t.rnc, tiendaTelefono:t.telefono, tiendaDireccion:t.direccion, tiendaMoneda:t.moneda, tiendaItbis:t.itbis,
        tiendaPreciosConItbis:t.conItbis, tiendaFormato:t.formato, tiendaImpresora:t.impresora, tiendaQr:t.qr, tiendaPie:(db().ajustes || {}).tiendaPie || '',
        tiendaExigirTurno:t.exigirTurno, tiendaSinExistencia:t.sinExistencia, tiendaValidezCotizacion:t.validezCotizacion, tiendaComprobante:t.comprobante },
        ...Object.keys(NCF_TIPOS).map(k => ({ ['ncf_' + k + '_siguiente']: nc(k, 'siguiente'), ['ncf_' + k + '_hasta']: nc(k, 'hasta'), ['ncf_' + k + '_vence']: nc(k, 'vence') }))),
      onSave(v){
        const ncf = {};
        Object.keys(NCF_TIPOS).forEach(k => {
          const s = v['ncf_' + k + '_siguiente'];
          if (s) ncf[k] = { siguiente: s, hasta: v['ncf_' + k + '_hasta'] || null, vence: v['ncf_' + k + '_vence'] || '' };
          ['siguiente', 'hasta', 'vence'].forEach(c => delete v['ncf_' + k + '_' + c]);
        });
        if (v.tiendaComprobante === 'B02' && !ncf.B02) v.tiendaComprobante = '';
        db().ajustes = Object.assign(db().ajustes || {}, v, { apNcf: ncf });
        return G.persist();
      }
    });
  }

  // ---------- Escáner con la cámara (QR) ----------
  // Lee QR con la cámara de la computadora o de una tableta. alLeer(texto)
  // devuelve true para seguir escaneando (varios productos seguidos).
  function escanearCamara(alLeer, titulo){
    if (!window.jsQR || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { ui.showNotice('Este equipo no tiene cámara disponible.', 'Cámara'); return; }
    let stream = null, activo = true, ultimo = '', ultimoT = 0;
    const m = abrirModal({ titulo: titulo || 'Escanear QR', clase:'ap-modal-camara',
      html:'<div class="ap-camara"><video playsinline muted></video><div class="ap-camara-marco"></div></div><p class="modal-sub" data-estado>Apunta la cámara al código QR.</p>',
      botones:[{ texto:'Terminar', clase:'btn-brass' }],
      alCerrar(){ activo = false; if (stream) stream.getTracks().forEach(t => t.stop()); },
      async alAbrir(el){
        const video = el.querySelector('video');
        const estado = el.querySelector('[data-estado]');
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode:'environment', width:{ ideal:1280 } }, audio:false });
        } catch (err) { estado.textContent = 'No se pudo abrir la cámara (' + err.message + ').'; return; }
        if (!activo) { stream.getTracks().forEach(t => t.stop()); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently:true });
        const paso = () => {
          if (!activo) return;
          if (video.videoWidth) {
            const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * w / video.videoWidth);
            canvas.width = w; canvas.height = h;
            ctx.drawImage(video, 0, 0, w, h);
            const r = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts:'dontInvert' });
            if (r && r.data && (r.data !== ultimo || Date.now() - ultimoT > 1800)) {
              ultimo = r.data; ultimoT = Date.now();
              const seguir = alLeer(r.data, estado);
              if (!seguir) { m.cerrar(); return; }
            }
          }
          setTimeout(() => requestAnimationFrame(paso), 120);
        };
        paso();
      } });
  }

  // ---------- Excel ----------
  function hojasExcel(enAnio){
    const hojas = [];
    const costos = perm('ap-costos');
    if (G.vistaPermitida('inventario')) hojas.push({ name:'Inventario', columns:[{ header:'Código', width:14 }, { header:'Descripción', width:32 }, { header:'Marca', width:14 },
        { header:'No. de parte', width:16 }, { header:'Equivalencias', width:18 }, { header:'Categoría', width:16 }, { header:'Vehículos', width:30 }, { header:'Ubicación', width:12 }, { header:'Proveedor', width:22 },
    { header:'Existencia', type:'number', width:10 }, { header:'Mínimo', type:'number', width:9 }].concat(costos ? [{ header:'Costo', type:'money', width:12 }] : [],
      [{ header:'Precio', type:'money', width:12 }, { header:'Precio mayor', type:'money', width:12 }, { header:'ITBIS', width:10 }]),
      rows: db().productos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(p => [p.codigo, p.nombre, p.marca, p.numeroParte, p.equivalencias, p.categoria, p.vehiculos, p.ubicacion,
    proveedorNombre(p.proveedorId), stockDe(p), Number(p.stockMinimo) || 0].concat(costos ? [Number(p.costo) || 0] : [],
      [Number(p.precio) || 0, Number(p.precioMayor) || 0, p.itbis === false ? 'Exento' : 'Sí'])) });
    if (G.vistaPermitida('ventas')) hojas.push({ name:'Ventas', columns:[{ header:'Factura', width:9 }, { header:'NCF', width:14 }, { header:'Fecha', type:'date', width:11 }, { header:'Cliente', width:26 },
        { header:'RNC / Cédula', width:15 }, { header:'Pago', width:18 }, { header:'Productos', width:40 }, { header:'Descuento', type:'money', width:12 }, { header:'Subtotal', type:'money', width:13 },
        { header:'ITBIS', type:'money', width:12 }, { header:'Total', type:'money', width:13 }, { header:'Saldo', type:'money', width:12 }, { header:'Estado', width:10 }],
      rows: db().ventas.filter(v => esFactura(v) && enAnio(v.fecha)).sort((a, b) => a.numero - b.numero).map(v => [num6(v.numero), v.ncf || '', v.fecha, v.cliente || 'Consumidor final',
        v.clienteDocumento, pagosDe(v).map(p => p.metodo).join(' + ') + (v.credito ? ' + Crédito' : ''), v.lineas.map(l => fmtCant(l.cantidad) + ' × ' + l.nombre).join('; '), v.descuento || 0, v.subtotal, v.itbis, v.total, saldoVenta(v), v.anulada ? 'Anulada' : '']) });
    if (G.vistaPermitida('ventas')) hojas.push({ name:'Devoluciones', columns:[{ header:'No.', width:8 }, { header:'NCF', width:14 }, { header:'Modifica', width:14 }, { header:'Fecha', type:'date', width:11 },
        { header:'Factura', width:9 }, { header:'Motivo', width:30 }, { header:'Subtotal', type:'money', width:12 }, { header:'ITBIS', type:'money', width:12 }, { header:'Total', type:'money', width:12 }],
      rows: db().apdevoluciones.filter(d => enAnio(d.fecha)).map(d => [num6(d.numero), d.ncf, d.ncfModificado, d.fecha, num6((byId(db().ventas, d.ventaId) || {}).numero || 0), d.motivo, d.subtotal, d.itbis, d.total]) });
    if (G.vistaPermitida('compras') && costos) hojas.push({ name:'Compras', columns:[{ header:'No.', width:8 }, { header:'Tipo', width:10 }, { header:'Fecha', type:'date', width:11 }, { header:'Proveedor', width:26 },
        { header:'Factura / NCF', width:16 }, { header:'Productos', width:40 }, { header:'Total', type:'money', width:13 }, { header:'Estado', width:10 }],
      rows: db().compras.filter(c => enAnio(c.fecha)).sort((a, b) => a.numero - b.numero).map(c => [String(c.numero), c.estado === 'pedido' ? 'Orden' : 'Compra', c.fecha, proveedorNombre(c.proveedorId), c.factura,
        c.lineas.map(l => fmtCant(l.cantidad) + ' × ' + l.nombre).join('; '), c.total, c.anulada ? 'Anulada' : c.estado === 'pedido' ? 'Por recibir' : '']) });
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
  $('btnImportarProductos').addEventListener('click', importarProductos);

  const normalizarEncabezado = (v) => normalize(String(v == null ? '' : v)).replace(/[^a-z0-9]/g, '');
  const COLUMNAS_IMPORTACION = {
    codigo: ['codigo', 'codigodebarras', 'sku', 'code'],
    numeroParte: ['numerodeparte', 'numeroparte', 'nodeparte', 'oem', 'partnumber'],
    nombre: ['descripcion', 'nombre', 'pieza', 'producto', 'description', 'name'],
    marca: ['marca', 'brand'],
    categoria: ['categoria', 'category'],
    vehiculos: ['vehiculos', 'vehiculoscompatibles', 'compatibilidad', 'vehicles'],
    equivalencias: ['equivalencias', 'numerosequivalentes', 'equivalents'],
    ubicacion: ['ubicacion', 'almacen', 'location'],
    proveedor: ['proveedor', 'proveedorhabitual', 'supplier'],
    stock: ['existencia', 'stock', 'cantidad', 'quantity'],
    stockMinimo: ['minimo', 'stockminimo', 'existenciaminima', 'minimum'],
    costo: ['costo', 'cost'],
    precio: ['precio', 'preciodeventa', 'price'],
    precioMayor: ['preciomayor', 'preciomayorista', 'wholesaleprice'],
    itbis: ['itbis', 'llevaitbis', 'impuesto']
  };
  function numeroImportado(value, entero){
    if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
    let s = String(value == null ? '' : value).trim().replace(/[^\d,.-]/g, '');
    if (!s) return NaN;
    const coma = s.lastIndexOf(','), punto = s.lastIndexOf('.');
    if (coma > punto) s = s.replace(/\./g, '').replace(',', '.');
    else if (punto > coma) s = s.replace(/,/g, '');
    else if (coma >= 0) s = s.slice(coma + 1).length === 3 ? s.replace(/,/g, '') : s.replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 && (!entero || Number.isInteger(n)) ? n : NaN;
  }
  function valorItbis(value){
    if (typeof value === 'boolean') return value;
    const s = normalizarEncabezado(value);
    if (['si', 'yes', 'true', '1', 'grava'].includes(s)) return true;
    if (['no', 'false', '0', 'exento'].includes(s)) return false;
    return null;
  }
  async function importarProductos(){
    if (!window.rcInventory) { await ui.showNotice('La importación desde Excel solo está disponible en la aplicación de escritorio.'); return; }
    const button = $('btnImportarProductos');
    button.disabled = true;
    try {
      const archivo = await window.rcInventory.importProducts();
      if (!archivo || archivo.canceled) return;
      if (!archivo.ok) { await ui.showNotice(archivo.error || 'No se pudo abrir el archivo.', 'Importar inventario'); return; }

      const encabezados = archivo.headers.map(normalizarEncabezado);
      const indices = {};
      Object.entries(COLUMNAS_IMPORTACION).forEach(([key, aliases]) => {
        indices[key] = encabezados.findIndex(h => aliases.includes(h));
      });
      if (indices.nombre < 0 || indices.precio < 0) {
        await ui.showNotice('La hoja "' + archivo.sheetName + '" debe incluir columnas de Descripción y Precio. Usa el archivo exportado desde Inventario como plantilla.', 'Formato de Excel');
        return;
      }

      const filaVacia = (values) => values.every(v => String(v == null ? '' : v).trim() === '');
      const productosPorCodigo = new Map(db().productos.filter(p => p.codigo).map(p => [normalize(p.codigo), p]));
      const codigosEnArchivo = new Set();
      const nuevos = [], actualizados = [], errores = [];
      let filasVacias = 0;
      archivo.rows.forEach(row => {
        const values = row.values;
        if (filaVacia(values)) { filasVacias++; return; }
        const get = (key) => indices[key] >= 0 ? values[indices[key]] : undefined;
        const codigo = String(get('codigo') == null ? '' : get('codigo')).trim();
        const claveCodigo = codigo ? normalize(codigo) : '';
        if (claveCodigo && codigosEnArchivo.has(claveCodigo)) {
          errores.push('Fila ' + row.line + ': el código "' + codigo + '" está repetido en el archivo.');
          return;
        }
        if (claveCodigo) codigosEnArchivo.add(claveCodigo);
        const existente = claveCodigo ? productosPorCodigo.get(claveCodigo) : null;
        const nombre = String(get('nombre') == null ? '' : get('nombre')).trim();
        if (!nombre) { errores.push('Fila ' + row.line + ': falta la descripción.'); return; }
        const precio = numeroImportado(get('precio'), false);
        if (Number.isNaN(precio)) { errores.push('Fila ' + row.line + ': el precio debe ser un número igual o mayor que cero.'); return; }
        const stock = !existente && indices.stock >= 0 && String(get('stock') == null ? '' : get('stock')).trim() !== '' ? numeroImportado(get('stock'), true) : 0;
        const minimo = indices.stockMinimo >= 0 && String(get('stockMinimo') == null ? '' : get('stockMinimo')).trim() !== '' ? numeroImportado(get('stockMinimo'), true) : 0;
        const costo = perm('ap-costos') && indices.costo >= 0 && String(get('costo') == null ? '' : get('costo')).trim() !== '' ? numeroImportado(get('costo'), false) : 0;
        const precioMayor = indices.precioMayor >= 0 && String(get('precioMayor') == null ? '' : get('precioMayor')).trim() !== '' ? numeroImportado(get('precioMayor'), false) : 0;
        if ([stock, minimo, precioMayor].concat(perm('ap-costos') && indices.costo >= 0 ? [costo] : []).some(Number.isNaN)) {
          errores.push('Fila ' + row.line + ': existencia, mínimo y precios deben ser números iguales o mayores que cero; existencia y mínimo deben ser enteros.');
          return;
        }
        const categoria = String(get('categoria') == null ? '' : get('categoria')).trim();
        if (categoria && !CATEGORIAS.some(c => normalize(c) === normalize(categoria))) {
          errores.push('Fila ' + row.line + ': la categoría "' + categoria + '" no existe en Autopartes.');
          return;
        }
        const proveedor = String(get('proveedor') == null ? '' : get('proveedor')).trim();
        const proveedorEncontrado = proveedor ? db().proveedores.find(p => normalize(p.nombre) === normalize(proveedor)) : null;
        if (proveedor && !proveedorEncontrado) {
          errores.push('Fila ' + row.line + ': no se encontró el proveedor "' + proveedor + '".');
          return;
        }
        const itbis = indices.itbis >= 0 && String(get('itbis') == null ? '' : get('itbis')).trim() !== '' ? valorItbis(get('itbis')) : null;
        if (itbis === null && indices.itbis >= 0 && String(get('itbis') == null ? '' : get('itbis')).trim() !== '') {
          errores.push('Fila ' + row.line + ': ITBIS debe ser Sí/No o Exento.');
          return;
        }
        const campos = { nombre, precio };
        ['codigo', 'numeroParte', 'marca', 'categoria', 'vehiculos', 'equivalencias', 'ubicacion'].forEach(key => {
          if (indices[key] >= 0) campos[key] = String(get(key) == null ? '' : get(key)).trim();
        });
        if (indices.proveedor >= 0) campos.proveedorId = proveedorEncontrado ? proveedorEncontrado.id : '';
        if (perm('ap-costos') && indices.costo >= 0) campos.costo = costo;
        if (indices.precioMayor >= 0) campos.precioMayor = precioMayor;
        if (indices.stockMinimo >= 0) campos.stockMinimo = minimo;
        if (itbis !== null) campos.itbis = itbis;
        const entrada = { existente, campos, stock };
        (existente ? actualizados : nuevos).push(entrada);
      });

      if (errores.length) {
        const muestra = errores.slice(0, 8).join('\n') + (errores.length > 8 ? '\n… y ' + (errores.length - 8) + ' error(es) más.' : '');
        await ui.showNotice('No se importó nada. Corrige estos errores en el Excel y vuelve a intentarlo:\n\n' + muestra, 'Revisar Excel');
        return;
      }
      if (!nuevos.length && !actualizados.length) {
        await ui.showNotice('La hoja no contiene productos para importar.', 'Importar inventario');
        return;
      }
      const confirmacion = 'Archivo: ' + archivo.fileName + '\nSe agregarán ' + plural(nuevos.length, 'producto nuevo', 'productos nuevos') +
        ' y se actualizarán ' + plural(actualizados.length, 'producto existente', 'productos existentes') +
        '. La existencia de los productos existentes se conservará; los nuevos usarán la cantidad del Excel.' +
        (filasVacias ? '\nSe omitirán ' + plural(filasVacias, 'fila vacía', 'filas vacías') + '.' : '') + '\n¿Continuar?';
      if (!(await ui.showConfirmDialog(confirmacion, 'Importar inventario'))) return;

      const productosOriginales = db().productos;
      db().productos = productosOriginales.slice();
      actualizados.forEach(({ existente, campos }) => {
        const indice = db().productos.findIndex(p => p.id === existente.id);
        if (indice >= 0) db().productos[indice] = Object.assign({}, existente, campos, { stock: existente.stock, ajustes: existente.ajustes || [] });
      });
      nuevos.forEach(({ campos, stock }) => db().productos.push(Object.assign({
        id:uid('prd'), creado:new Date().toISOString(), ajustes: stock ? [{ fecha:todayStr(), antes:0, despues:stock, motivo:'Inventario importado' }] : [],
        itbis:true, stock, stockMinimo:0, costo:0, precioMayor:0, proveedorId:''
      }, campos)));
      if (!(await G.persist())) { db().productos = productosOriginales; return; }
      G.renderActive();
      await ui.showNotice('Importación completada: ' + plural(nuevos.length, 'producto agregado', 'productos agregados') +
        ' y ' + plural(actualizados.length, 'producto actualizado', 'productos actualizados') + '. ' +
        (filasVacias ? plural(filasVacias, 'fila vacía omitida.', 'filas vacías omitidas.') : ''), 'Inventario importado');
    } catch (err) {
      await ui.showNotice('No se pudo completar la importación: ' + err.message, 'Importar inventario');
    } finally {
      button.disabled = false;
    }
  }

  // ---------- Acciones ----------
  const AP = window.rcAP = {
    G, ui, db, perm, esc, money, fmtCant, num6, tienda, CATEGORIAS, METODOS, NCF_TIPOS, abrirModal, beep, qrSvg, escanearCamara,
    stockDe, agotado, stockBajo, buscarProductos, productoPorCodigo, precioPara, totalesDe, registrarVenta, imprimirVenta, imprimirCaja, imprimirTurno, cierreHtml,
    turnoAbierto, resumenTurno, saldoCliente, creditoDisponible, ncfEstado, siguienteNumero, ahoraHora, openApClienteForm, abrirConfigTienda, openProductoForm,
    // La caja registra aquí su función para recibir productos o una cotización.
    alCaja: null
  };
  const irACaja = (fn) => { G.showView('caja'); if (AP.alCaja) AP.alCaja(fn); };
  const ACTIONS = {
    'ap-config-tienda': abrirConfigTienda,
    'ap-ir-caja': () => G.showView('caja'),
    'ap-ir-clientes': () => G.showView('apclientes'),
    'ap-ir-compras': () => G.showView('compras'),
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
    'ap-etiquetas': pedirEtiquetas,
    'ap-etiquetas-lista': () => {
      const list = productosFiltrados();
      if (!list.length) return;
      if (list.length > 60) { ui.showNotice('Hay ' + list.length + ' productos en la lista. Filtra (búsqueda, categoría o existencia) para imprimir menos de 60.', 'Etiquetas'); return; }
      imprimirEtiquetas(list.map(p => ({ p, n:1 })));
    },
    'ap-etiquetas-compra': (id) => { const c = byId(db().compras, id); if (c) imprimirEtiquetas(c.lineas.map(l => ({ p: byId(db().productos, l.productoId), n: l.cantidad })).filter(x => x.p)); },
    'ap-vender': (id) => irACaja((caja) => caja.agregar(id)),
    'ap-vender-cliente': (id) => irACaja((caja) => caja.cliente(id)),
    'ap-cot-a-caja': (id) => irACaja((caja) => caja.cargarCotizacion(id)),
    'ap-comprar': (id) => openCompra(null, id),
    'ap-imprimir-venta': (id) => imprimirVenta(id),
    'ap-pdf-venta': (id) => imprimirVenta(id, true),
    'ap-anular-venta': anularVenta,
    'ap-devolucion': abrirDevolucion,
    'ap-imprimir-devolucion': (id) => imprimirDevolucion(id),
    'ap-imprimir-turno': (id) => imprimirTurno(id),
    'ap-escanear': () => escanearCamara((texto) => {
      const m = /(?:Factura|Cotizacion)\s+0*(\d+)/i.exec(texto);
      ventasTab = /^Cotizacion/i.test(texto) ? 'cotizaciones' : 'facturas';
      searchVentas.value = m ? m[1] : texto;
      beep(!!m);
      renderVentas();
      return false;
    }, 'Escanear el QR de una factura'),
    'ap-nuevo-cliente': () => openApClienteForm(),
    'ap-editar-cliente': (id) => openApClienteForm(id),
    'ap-borrar-cliente': borrarApCliente,
    'ap-abonar': abrirAbono,
    'ap-estado-cuenta': estadoCuenta,
    'ap-nueva-compra': () => openCompra(),
    'ap-editar-compra': (id) => openCompra(id),
    'ap-recibir-orden': recibirOrden,
    'ap-imprimir-orden': imprimirOrden,
    'ap-anular-compra': anularCompra,
    'ap-pedido-sugerido': pedidoSugerido,
    'ap-compra-agregar': agregarACompra,
    'ap-compra-quitar': (i) => { if (compraEdit) { compraEdit.lineas.splice(Number(i), 1); renderCompraLineas(); } },
    'ap-compra-nuevo': () => openProductoForm(null, { nombre: compraBuscar.value.trim() }, (p) => agregarACompra(p.id)),
    'ap-compra-proveedor': (id) => { openCompra(); $('compraProveedor').value = id; },
    'ap-nuevo-proveedor': () => openProveedorForm(),
    'ap-editar-proveedor': (id) => openProveedorForm(id),
    'ap-borrar-proveedor': borrarProveedor
  };
  AP.ACTIONS = ACTIONS;
  VISTAS_AP.forEach(v => G.bindActions(document.querySelector('.view[data-view="' + v + '"]'), ACTIONS));
  G.bindActions(compraOverlay, ACTIONS);

  // Botones que dependen de un permiso interno (data-ap-perm).
  function aplicarPermisosUi(){ document.querySelectorAll('[data-ap-perm]').forEach(b => { b.hidden = !perm(b.dataset.apPerm); }); }

  // ---------- Registro en gestion.js ----------
  G.registrarContador('stockBajo', () => db().productos.filter(stockBajo).length);
  G.registrarContador('cxcVencidas', () => new Set(db().ventas.filter(vencida).map(v => v.clienteId)).size);
  G.registrarContador('pedidosAbiertos', () => db().compras.filter(c => c.estado === 'pedido' && !c.anulada).length);
  G.registrarContador('turnoAbierto', () => turnoAbierto() ? '●' : '');
  G.registrarBuscador((coincide, out, q) => {
    db().productos.forEach(p => { if (coincide(p.codigo, p.nombre, p.marca, p.numeroParte, p.equivalencias, p.vehiculos)) out.push({ tipo:'Producto', titulo:p.nombre, sub:[p.codigo, 'Existencia ' + fmtCant(p.stock), money(p.precio)].filter(Boolean).join(' · '), abrir: () => { G.showView('inventario'); openProductoForm(p.id); } }); });
    db().proveedores.forEach(x => { if (coincide(x.nombre, x.rnc, x.telefono)) out.push({ tipo:'Proveedor', titulo:x.nombre, sub:[x.rnc, x.telefono].filter(Boolean).join(' · '), abrir: () => { G.showView('proveedores'); openProveedorForm(x.id); } }); });
    db().apclientes.forEach(x => { if (coincide(x.nombre, x.documento, x.telefono)) out.push({ tipo:'Cliente de la tienda', titulo:x.nombre, sub:[x.documento, saldoCliente(x) > 0 ? 'Debe ' + money(saldoCliente(x)) : ''].filter(Boolean).join(' · '), abrir: () => { G.showView('apclientes'); openApClienteForm(x.id); } }); });
    const m = /^(?:factura\s*)?(?:no\.?\s*)?0*(\d+)$/.exec(q);
    if (m) {
      const v = db().ventas.find(x => esFactura(x) && Number(x.numero) === Number(m[1]));
      if (v) out.push({ tipo:'Venta', titulo:'Factura No. ' + num6(v.numero), sub: fmtDate(v.fecha) + ' · ' + fmtMoney(v.total, v.moneda) + (v.cliente ? ' · ' + v.cliente : ''), abrir: () => imprimirVenta(v.id) });
    }
  });
  G.registrarVista('tablero', () => { aplicarPermisosUi(); renderPanel(); });
  G.registrarVista('ventas', renderVentas);
  G.registrarVista('apclientes', renderApClientes);
  G.registrarVista('inventario', renderInventario);
  G.registrarVista('compras', renderCompras);
  G.registrarVista('proveedores', renderProveedores);

  // Una licencia solo de Autopartes: el menú y la búsqueda hablan de la tienda.
  const subMarca = document.querySelector('.side-nav .brand .sub');
  const textoBuscar = document.querySelector('#btnBuscar span');
  const subOriginal = subMarca ? subMarca.textContent : '';
  const buscarOriginal = textoBuscar ? textoBuscar.textContent : '';
  function ajustarMarca(){
    const soloTienda = VISTAS_AP.some(G.vistaPermitida) && !['resumen', 'edificios', 'unidades', 'inquilinos', 'contratos', 'cobros', 'clientes', 'casos'].some(G.vistaPermitida);
    if (subMarca) subMarca.textContent = soloTienda ? 'Autopartes' : subOriginal;
    if (textoBuscar) textoBuscar.textContent = soloTienda ? 'Buscar pieza, código, cliente o factura...' : buscarOriginal;
    aplicarPermisosUi();
  }
  document.addEventListener('rc-plan', ajustarMarca);
  ajustarMarca();
})();
