(function(){
  // ---------------------------------------------------------------
  // Caja táctil de Autopartes (vista "caja", contenedor #apCaja).
  // Pensada para pantallas touch y lectores de código de barras o QR:
  //  - Cuadrícula de productos con categorías; tocar = agregar.
  //  - El lector (que escribe como un teclado y manda Enter) funciona con
  //    el cursor en cualquier parte de la caja. También la cámara (QR).
  //  - Carrito con −/+ grandes; tocar una línea abre el teclado numérico
  //    (cambiar el precio pide el permiso ap-precios).
  //  - Cliente, descuento (ap-descuentos), ventas en espera, cotizaciones.
  //  - Cobro: comprobante fiscal, pagos mixtos, efectivo rápido, devuelta,
  //    crédito (ap-credito).
  //  - Turnos: apertura con fondo, entradas/salidas, cierre contando
  //    billetes; sin ap-cuadre el cierre es a ciegas.
  // Atajos: F2 cobrar, F4 buscar, F8 espera, Esc cierra ventanas.
  // ---------------------------------------------------------------
  const AP = window.rcAP;
  if (!AP) return;
  const { G, ui, db, perm, esc, money, fmtCant, num6, tienda, abrirModal, beep } = AP;
  const raiz = document.getElementById('apCaja');
  if (!raiz) return;
  const byId = G.byId, round2 = G.round2, normalize = G.normalize;

  const CARRITO_KEY = 'ap.carrito', ESPERA_KEY = 'ap.espera';
  const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (err) { return def; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (err) { /* no crítico */ } };
  const vacio = () => ({ lineas: [], clienteId: '', clienteNombre: '', clienteDocumento: '', descuento: 0, modo: 'factura', origenCotizacion: '' });
  let carrito = Object.assign(vacio(), leer(CARRITO_KEY, {}));
  let categoria = '';
  let lineaSel = -1;
  const guardarCarrito = () => guardar(CARRITO_KEY, carrito);
  const clienteActual = () => carrito.clienteId ? byId(db().apclientes, carrito.clienteId) : null;
  const totales = () => AP.totalesDe(carrito.lineas, carrito.descuento);

  // ---------- Teclado numérico ----------
  // Escribe en el campo con foco dentro del contenedor (o en el indicado).
  function tecladoHtml(extra){
    const t = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', '⌫'];
    return '<div class="apc-teclado">' + t.map(k => '<button type="button" class="apc-tecla" data-tecla="' + k + '">' + k + '</button>').join('') +
      (extra || '') + '</div>';
  }
  function activarTeclado(el, alCambiar){
    let campo = el.querySelector('input[data-num]');
    el.addEventListener('focusin', (e) => { if (e.target.matches('input[data-num]')) campo = e.target; });
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('.apc-tecla')) e.preventDefault(); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tecla]');
      if (!b || !campo) return;
      const k = b.dataset.tecla;
      let v = campo.value;
      if (campo.dataset.nuevo === '1') { v = ''; campo.dataset.nuevo = '0'; }
      if (k === '⌫') v = v.slice(0, -1);
      else if (k === 'C') v = '';
      else if (k === '.') { if (!v.includes('.')) v = (v || '0') + '.'; }
      else v = v === '0' ? k : v + k;
      campo.value = v;
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      if (alCambiar) alCambiar(campo);
    });
    // Al tocar un campo, lo primero que se escriba lo reemplaza.
    el.querySelectorAll('input[data-num]').forEach(i => { i.dataset.nuevo = '1'; i.addEventListener('focus', () => { i.dataset.nuevo = '1'; }); i.inputMode = 'none'; });
    return { campo: () => campo };
  }
  const numDe = (el) => { const n = Number(String(el.value).replace(',', '.')); return isNaN(n) ? 0 : n; };

  // ---------- Avisos breves ----------
  let avisoTimer = null;
  function avisar(texto, error){
    const el = raiz.querySelector('.apc-aviso');
    if (!el) return;
    el.textContent = texto;
    el.className = 'apc-aviso visible' + (error ? ' error' : '');
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => { el.className = 'apc-aviso'; }, 2600);
  }

  // ---------- Estructura ----------
  function estructura(){
    if (raiz.querySelector('.apc')) return;
    raiz.innerHTML = '<div class="apc">' +
      '<div class="apc-barra" id="apcBarra"></div>' +
      '<div class="apc-cuerpo">' +
        '<div class="apc-izq">' +
          '<div class="apc-busca"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>' +
            '<input type="search" id="apcBuscar" autocomplete="off" placeholder="Escanea o busca: código, pieza, marca, vehículo (F4)" aria-label="Buscar producto">' +
            '<button type="button" class="apc-icono" data-act="camara" title="Escanear con la cámara" aria-label="Escanear con la cámara"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><path d="M8 9h3v3H8zM13 13h3v3h-3zM13 9h3M8 15h2"/></svg></button></div>' +
          '<div class="apc-chips" id="apcChips" role="tablist" aria-label="Categorías"></div>' +
          '<div class="apc-grid" id="apcGrid"></div>' +
        '</div>' +
        '<div class="apc-der">' +
          '<div class="apc-modo" role="tablist" aria-label="Tipo de documento">' +
            '<button type="button" role="tab" data-act="modo" data-id="factura">Factura</button><button type="button" role="tab" data-act="modo" data-id="cotizacion">Cotización</button></div>' +
          '<button type="button" class="apc-cliente" id="apcCliente" data-act="cliente"></button>' +
          '<div class="apc-lineas" id="apcLineas"></div>' +
          '<div class="apc-totales" id="apcTotales"></div>' +
          '<div class="apc-acciones">' +
            '<button type="button" class="apc-btn" data-act="descuento" id="apcBtnDesc">Descuento</button>' +
            '<button type="button" class="apc-btn" data-act="espera" id="apcBtnEspera">En espera</button>' +
            '<button type="button" class="apc-btn peligro" data-act="vaciar">Vaciar</button></div>' +
          '<button type="button" class="apc-cobrar" id="apcCobrar" data-act="cobrar"></button>' +
        '</div>' +
      '</div><div class="apc-aviso" role="status" aria-live="polite"></div></div>';
    const buscar = raiz.querySelector('#apcBuscar');
    buscar.addEventListener('input', renderGrid);
    buscar.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const txt = buscar.value.trim();
      if (!txt) return;
      const exacto = AP.productoPorCodigo(txt);
      const lista = exacto ? [exacto] : AP.buscarProductos(txt, 2, categoria);
      if (lista.length === 1) { agregar(lista[0].id); buscar.value = ''; renderGrid(); }
      else { beep(false); avisar(lista.length ? 'Hay varios productos: toca el que es.' : 'No hay ningún producto con "' + txt + '".', !lista.length); }
    });
    raiz.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || !raiz.contains(b) || b.disabled) return;
      const fn = ACCIONES[b.dataset.act];
      if (fn) fn(b.dataset.id, b);
    });
  }

  // ---------- Barra del turno ----------
  function renderBarra(){
    const t = AP.turnoAbierto();
    const kiosco = document.body.classList.contains('ap-kiosco');
    raiz.querySelector('#apcBarra').innerHTML =
      '<div class="apc-turno' + (t ? ' abierto' : '') + '"><span class="apc-punto" aria-hidden="true"></span>' +
        (t ? '<span><strong>Turno No. ' + esc(t.numero) + '</strong> · ' + esc(t.cajero || 'Sin nombre') + ' · desde ' + esc(t.abierto.slice(11, 16)) +
            (t.abierto.slice(0, 10) < G.todayStr() ? ' del ' + esc(G.fmtDate(t.abierto.slice(0, 10))) : '') + '</span>'
           : '<span><strong>Caja cerrada</strong>' + (tienda().exigirTurno ? ' · abre un turno para cobrar' : '') + '</span>') + '</div>' +
      '<div class="apc-barra-btns">' +
        (t ? '<button type="button" class="apc-btn" data-act="movimiento">Entrada / salida</button>' +
             '<button type="button" class="apc-btn" data-act="corte">Corte parcial</button>' +
             '<button type="button" class="apc-btn" data-act="cerrar-turno">Cerrar turno</button>'
           : '<button type="button" class="apc-btn primario" data-act="abrir-turno">Abrir turno</button>') +
        '<button type="button" class="apc-icono" data-act="kiosco" title="' + (kiosco ? 'Salir de pantalla completa' : 'Pantalla completa (modo caja)') + '" aria-pressed="' + kiosco + '" aria-label="Pantalla completa">' +
          (kiosco ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>') + '</button>' +
      '</div>';
  }

  // ---------- Categorías y cuadrícula ----------
  function masVendidos(){
    const desde = new Date(); desde.setDate(desde.getDate() - 90);
    const lim = desde.toISOString().slice(0, 10);
    const n = {};
    db().ventas.forEach(v => { if (v.tipo !== 'cotizacion' && !v.anulada && v.fecha >= lim) v.lineas.forEach(l => { n[l.productoId] = (n[l.productoId] || 0) + Number(l.cantidad); }); });
    return n;
  }
  function renderChips(){
    const usadas = AP.CATEGORIAS.filter(c => db().productos.some(p => p.categoria === c));
    raiz.querySelector('#apcChips').innerHTML = ['', ...usadas].map(c => '<button type="button" role="tab" class="apc-chip' + (c === categoria ? ' activo' : '') + '" aria-selected="' + (c === categoria) + '" data-act="categoria" data-id="' + esc(c) + '">' + esc(c || 'Todo') + '</button>').join('');
  }
  function renderGrid(){
    const q = raiz.querySelector('#apcBuscar').value.trim();
    const grid = raiz.querySelector('#apcGrid');
    if (!db().productos.length) {
      grid.innerHTML = '<div class="apc-vacio"><strong>No hay productos</strong>Registra tus piezas en Inventario.' +
        (G.vistaPermitida('inventario') ? '<br><button type="button" class="apc-btn primario" data-act="nuevo-producto">+ Nuevo producto</button>' : '') + '</div>';
      return;
    }
    let lista = AP.buscarProductos(q, 0, categoria);
    if (!q && !categoria) { const n = masVendidos(); lista = lista.slice().sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0) || AP.agotado(a) - AP.agotado(b)); }
    const total = lista.length;
    lista = lista.slice(0, 60);
    if (!lista.length) { grid.innerHTML = '<div class="apc-vacio"><strong>Sin resultados</strong>Prueba con el código, el número de parte o el vehículo.</div>'; return; }
    const cl = clienteActual();
    const sinExist = tienda().sinExistencia || carrito.modo === 'cotizacion';
    grid.innerHTML = lista.map(p => {
      const ag = AP.agotado(p);
      return '<button type="button" class="apc-prod' + (ag ? ' agotado' : '') + '" data-act="agregar" data-id="' + esc(p.id) + '"' + (ag && !sinExist ? ' disabled' : '') + '>' +
        '<span class="apc-prod-nombre">' + esc(p.nombre) + '</span>' +
        '<span class="apc-prod-sub">' + esc([p.codigo, p.marca].filter(Boolean).join(' · ') || ' ') + '</span>' +
        (p.vehiculos ? '<span class="apc-prod-sub">' + esc(p.vehiculos) + '</span>' : '') +
        '<span class="apc-prod-pie"><strong>' + esc(money(AP.precioPara(p, cl))) + '</strong>' +
          '<span class="apc-stock' + (ag ? ' cero' : AP.stockBajo(p) ? ' bajo' : '') + '">' + (ag ? 'Agotado' : esc(fmtCant(p.stock)) + ' disp.') + '</span></span></button>';
    }).join('') + (total > 60 ? '<div class="apc-vacio apc-mas">' + (total - 60) + ' productos más: escribe para filtrar.</div>' : '');
  }

  // ---------- Carrito ----------
  function agregar(id, cantidad){
    const p = byId(db().productos, id);
    if (!p) return false;
    const l = carrito.lineas.find(x => x.productoId === id);
    const nueva = (l ? l.cantidad : 0) + (cantidad || 1);
    if (carrito.modo !== 'cotizacion' && !tienda().sinExistencia && nueva > AP.stockDe(p)) {
      beep(false);
      avisar(AP.stockDe(p) > 0 ? 'Solo hay ' + fmtCant(p.stock) + ' de ' + p.nombre + '.' : p.nombre + ' está agotado.', true);
      return false;
    }
    if (l) l.cantidad = nueva;
    else carrito.lineas.push({ productoId: p.id, codigo: p.codigo || '', nombre: p.nombre, cantidad: cantidad || 1, precio: AP.precioPara(p, clienteActual()),
      precioLista: Number(p.precio) || 0, costo: Number(p.costo) || 0, itbis: p.itbis !== false });
    lineaSel = carrito.lineas.findIndex(x => x.productoId === id);
    beep();
    guardarCarrito();
    renderCarrito(true);
    return true;
  }
  function cambiarCantidad(i, delta){
    const l = carrito.lineas[i];
    if (!l) return;
    const n = l.cantidad + delta;
    if (n <= 0) { carrito.lineas.splice(i, 1); lineaSel = -1; }
    else {
      const p = byId(db().productos, l.productoId);
      if (delta > 0 && p && carrito.modo !== 'cotizacion' && !tienda().sinExistencia && n > AP.stockDe(p)) { beep(false); avisar('Solo hay ' + fmtCant(p.stock) + ' de ' + l.nombre + '.', true); return; }
      l.cantidad = n;
    }
    guardarCarrito();
    renderCarrito();
  }
  function renderCarrito(scroll){
    const el = raiz.querySelector('#apcLineas');
    const cl = clienteActual();
    raiz.querySelectorAll('.apc-modo [data-act="modo"]').forEach(b => { const on = b.dataset.id === carrito.modo; b.classList.toggle('activo', on); b.setAttribute('aria-selected', on); });
    raiz.querySelector('#apcCliente').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg><span><small>Cliente</small><strong>' +
      esc(cl ? cl.nombre : carrito.clienteNombre || 'Consumidor final') + '</strong>' +
      (cl ? '<small>' + esc([cl.tipoPrecio === 'mayor' ? 'Precio mayorista' : '', cl.credito ? 'Crédito' + (AP.saldoCliente(cl) > 0 ? ' · debe ' + money(AP.saldoCliente(cl)) : '') : ''].filter(Boolean).join(' · ')) + '</small>' : '') + '</span>';
    if (!carrito.lineas.length) {
      el.innerHTML = '<div class="apc-vacio"><strong>' + (carrito.modo === 'cotizacion' ? 'Cotización vacía' : 'Venta vacía') + '</strong>Escanea un código o toca un producto.</div>';
    } else {
      el.innerHTML = carrito.lineas.map((l, i) => '<div class="apc-linea' + (i === lineaSel ? ' sel' : '') + '">' +
        '<button type="button" class="apc-linea-info" data-act="editar-linea" data-id="' + i + '"><span class="apc-linea-nombre">' + esc(l.nombre) + '</span>' +
          '<span class="apc-linea-sub">' + esc(fmtCant(l.cantidad)) + ' × ' + esc(money(l.precio)) + (l.precio !== l.precioLista ? ' <s>' + esc(money(l.precioLista)) + '</s>' : '') + '</span></button>' +
        '<div class="apc-cant"><button type="button" data-act="menos" data-id="' + i + '" aria-label="Uno menos">−</button><span>' + esc(fmtCant(l.cantidad)) + '</span>' +
          '<button type="button" data-act="mas" data-id="' + i + '" aria-label="Uno más">+</button></div>' +
        '<strong class="apc-linea-imp">' + esc(money(l.cantidad * l.precio)) + '</strong></div>').join('');
      if (scroll) { const s = el.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); }
    }
    const x = totales();
    const t = tienda();
    raiz.querySelector('#apcTotales').innerHTML =
      '<div><span>' + G.plural(carrito.lineas.reduce((s, l) => s + l.cantidad, 0), 'artículo', 'artículos') + '</span><span>' + esc(money(x.bruto)) + '</span></div>' +
      (x.descuento ? '<div class="desc"><span>Descuento</span><span>−' + esc(money(x.descuento)) + '</span></div>' : '') +
      '<div><span>Subtotal</span><span>' + esc(money(x.subtotal)) + '</span></div>' +
      '<div><span>ITBIS ' + esc(fmtCant(t.itbis)) + '%' + (t.conItbis ? ' (incluido)' : '') + '</span><span>' + esc(money(x.itbis)) + '</span></div>';
    const cobrar = raiz.querySelector('#apcCobrar');
    cobrar.innerHTML = '<span>' + (carrito.modo === 'cotizacion' ? 'Guardar cotización' : 'Cobrar') + ' <kbd>F2</kbd></span><strong>' + esc(money(x.total)) + '</strong>';
    cobrar.disabled = !carrito.lineas.length;
    cobrar.classList.toggle('cotizacion', carrito.modo === 'cotizacion');
    const bd = raiz.querySelector('#apcBtnDesc');
    bd.hidden = !perm('ap-descuentos');
    bd.textContent = x.descuento ? 'Descuento ' + money(x.descuento) : 'Descuento';
    const n = leer(ESPERA_KEY, []).length;
    raiz.querySelector('#apcBtnEspera').textContent = 'En espera' + (n ? ' (' + n + ')' : '');
  }
  function nuevaVenta(){ carrito = vacio(); lineaSel = -1; guardarCarrito(); render(); }
  // Precios según el cliente (las líneas cambiadas a mano se respetan).
  function repreciar(){
    const cl = clienteActual();
    carrito.lineas.forEach(l => { if (l.manual) return; const p = byId(db().productos, l.productoId); if (p) l.precio = AP.precioPara(p, cl); });
  }

  // ---------- Editar una línea (cantidad y precio) ----------
  function editarLinea(i){
    const l = carrito.lineas[Number(i)];
    if (!l) return;
    lineaSel = Number(i);
    renderCarrito();
    const puedePrecio = perm('ap-precios');
    const p = byId(db().productos, l.productoId);
    abrirModal({ titulo: l.nombre, clase: 'apc-modal-teclado',
      html: '<p class="modal-sub">' + esc([l.codigo, p ? 'Hay ' + fmtCant(p.stock) : '', p && Number(p.precioMayor) > 0 ? 'Mayor ' + money(p.precioMayor) : ''].filter(Boolean).join(' · ')) + '</p>' +
        '<div class="apc-campos"><label>Cantidad<input data-num data-campo="cantidad" value="' + esc(fmtCant(l.cantidad)) + '" autofocus></label>' +
        (puedePrecio ? '<label>Precio unitario<input data-num data-campo="precio" value="' + esc(l.precio) + '"></label>' : '<div class="field-help">Cambiar el precio necesita el permiso "Cambiar precios al vender".</div>') + '</div>' +
        tecladoHtml('<button type="button" class="apc-tecla" data-tecla="C">C</button>'),
      botones: [
        { texto: 'Quitar', clase: 'btn-text danger', accion(){ carrito.lineas.splice(Number(i), 1); lineaSel = -1; guardarCarrito(); renderCarrito(); } },
        { texto: 'Cancelar' },
        { texto: 'Aplicar', clase: 'btn-brass', accion(el){
          const cant = Math.round(numDe(el.querySelector('[data-campo="cantidad"]')));
          if (!(cant > 0)) { beep(false); return false; }
          if (p && carrito.modo !== 'cotizacion' && !tienda().sinExistencia && cant > AP.stockDe(p)) { beep(false); avisar('Solo hay ' + fmtCant(p.stock) + '.', true); return false; }
          l.cantidad = cant;
          const pr = el.querySelector('[data-campo="precio"]');
          if (pr && puedePrecio) { const n = round2(numDe(pr)); if (n !== l.precio) { l.precio = n; l.manual = true; } }
          guardarCarrito(); renderCarrito();
        } }
      ],
      alAbrir(el){ activarTeclado(el); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('.modal-actions .btn-brass').click(); } }); } });
  }

  // ---------- Cliente ----------
  function elegirCliente(){
    const lista = () => db().apclientes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
    const filas = (q) => {
      const n = normalize(q);
      const ls = lista().filter(c => !n || normalize([c.nombre, c.documento, c.telefono].join(' ')).includes(n)).slice(0, 40);
      return '<button type="button" class="apc-fila" data-cliente=""><strong>Consumidor final</strong><span>Sin datos del cliente</span></button>' +
        ls.map(c => '<button type="button" class="apc-fila' + (c.id === carrito.clienteId ? ' sel' : '') + '" data-cliente="' + esc(c.id) + '"><strong>' + esc(c.nombre) + '</strong><span>' +
          esc([c.documento, c.telefono, c.tipoPrecio === 'mayor' ? 'Mayorista' : '', c.credito ? 'Crédito' : '', AP.saldoCliente(c) > 0 ? 'Debe ' + money(AP.saldoCliente(c)) : ''].filter(Boolean).join(' · ')) + '</span></button>').join('');
    };
    const m = abrirModal({ titulo: 'Cliente', clase: 'ap-modal-ancho',
      html: '<input type="search" class="search-input apc-modal-buscar" placeholder="Buscar por nombre, RNC o teléfono" autofocus>' +
        '<div class="apc-filas ap-scroll">' + filas('') + '</div>' +
        '<details class="apc-ocasional"><summary>Otro cliente sin registrar</summary><div class="apc-campos">' +
          '<label>Nombre<input type="text" data-o="nombre" value="' + esc(carrito.clienteId ? '' : carrito.clienteNombre) + '"></label>' +
          '<label>RNC / Cédula<input type="text" data-o="documento" value="' + esc(carrito.clienteId ? '' : carrito.clienteDocumento) + '"></label></div>' +
          '<button type="button" class="apc-btn" data-ocasional>Usar estos datos</button></details>',
      botones: [{ texto: '+ Nuevo cliente', clase: 'btn-text', accion(){ AP.openApClienteForm(null, (c) => { carrito.clienteId = c.id; repreciar(); guardarCarrito(); render(); }); } }, { texto: 'Cerrar' }],
      alAbrir(el){
        const inp = el.querySelector('.apc-modal-buscar');
        inp.addEventListener('input', () => { el.querySelector('.apc-filas').innerHTML = filas(inp.value); });
        el.addEventListener('click', (e) => {
          const f = e.target.closest('[data-cliente]');
          if (f) {
            carrito.clienteId = f.dataset.cliente; carrito.clienteNombre = ''; carrito.clienteDocumento = '';
            repreciar(); guardarCarrito(); render(); m.cerrar(); return;
          }
          if (e.target.closest('[data-ocasional]')) {
            carrito.clienteId = '';
            carrito.clienteNombre = el.querySelector('[data-o="nombre"]').value.trim();
            carrito.clienteDocumento = el.querySelector('[data-o="documento"]').value.trim();
            repreciar(); guardarCarrito(); render(); m.cerrar();
          }
        });
      } });
  }

  // ---------- Descuento ----------
  function descuento(){
    if (!perm('ap-descuentos') || !carrito.lineas.length) return;
    const bruto = totales().bruto;
    abrirModal({ titulo: 'Descuento', clase: 'apc-modal-teclado',
      html: '<p class="modal-sub">Sobre ' + esc(money(bruto)) + '</p>' +
        '<div class="apc-rapidos">' + [5, 10, 15, 20].map(p => '<button type="button" class="apc-btn" data-pct="' + p + '">' + p + '%</button>').join('') + '</div>' +
        '<div class="apc-campos"><label>Monto (' + esc(tienda().moneda) + ')<input data-num data-campo="monto" value="' + esc(carrito.descuento || '') + '" autofocus></label>' +
        '<label>Porcentaje<input data-num data-campo="pct" value="' + esc(bruto && carrito.descuento ? round2(carrito.descuento / bruto * 100) : '') + '"></label></div>' + tecladoHtml('<button type="button" class="apc-tecla" data-tecla="C">C</button>'),
      botones: [{ texto: 'Quitar descuento', clase: 'btn-text', accion(){ carrito.descuento = 0; guardarCarrito(); renderCarrito(); } }, { texto: 'Cancelar' },
        { texto: 'Aplicar', clase: 'btn-brass', accion(el){
          const n = round2(numDe(el.querySelector('[data-campo="monto"]')));
          if (n < 0 || n > bruto) { beep(false); return false; }
          carrito.descuento = n; guardarCarrito(); renderCarrito();
        } }],
      alAbrir(el){
        const monto = el.querySelector('[data-campo="monto"]'), pct = el.querySelector('[data-campo="pct"]');
        activarTeclado(el);
        el.addEventListener('input', (e) => {
          if (e.target === pct) monto.value = round2(bruto * Math.min(100, numDe(pct)) / 100) || '';
          else if (e.target === monto) pct.value = bruto ? round2(numDe(monto) / bruto * 100) || '' : '';
        });
        el.addEventListener('click', (e) => { const b = e.target.closest('[data-pct]'); if (b) { pct.value = b.dataset.pct; pct.dispatchEvent(new Event('input', { bubbles: true })); } });
      } });
  }

  // ---------- Ventas en espera ----------
  function espera(){
    const lista = leer(ESPERA_KEY, []);
    const etiqueta = (c) => { const cl = c.clienteId && byId(db().apclientes, c.clienteId); return (cl ? cl.nombre : c.clienteNombre) || 'Venta de las ' + c.hora; };
    const m = abrirModal({ titulo: 'Ventas en espera', clase: 'ap-modal-ancho',
      html: '<p class="modal-sub">Guarda esta venta para atender a otro cliente y recupérala después.</p>' +
        (carrito.lineas.length ? '<button type="button" class="apc-btn primario apc-btn-ancho" data-poner>Poner la venta actual en espera</button>' : '') +
        '<div class="apc-filas">' + (lista.length ? lista.map((c, i) => '<div class="apc-fila-doble"><button type="button" class="apc-fila" data-recuperar="' + i + '"><strong>' + esc(etiqueta(c)) + '</strong><span>' +
          esc(c.hora + ' · ' + G.plural(c.lineas.reduce((s, l) => s + l.cantidad, 0), 'artículo', 'artículos') + ' · ' + money(AP.totalesDe(c.lineas, c.descuento).total)) + '</span></button>' +
          '<button type="button" class="apc-icono" data-borrar="' + i + '" aria-label="Descartar" title="Descartar">×</button></div>').join('') : '<div class="apc-vacio">No hay ventas en espera.</div>') + '</div>',
      botones: [{ texto: 'Cerrar' }],
      alAbrir(el){
        el.addEventListener('click', async (e) => {
          if (e.target.closest('[data-poner]')) {
            lista.push(Object.assign({}, carrito, { hora: AP.ahoraHora() }));
            guardar(ESPERA_KEY, lista); m.cerrar(); nuevaVenta(); avisar('Venta puesta en espera.');
            return;
          }
          const r = e.target.closest('[data-recuperar]');
          if (r) {
            const c = lista.splice(Number(r.dataset.recuperar), 1)[0];
            if (carrito.lineas.length) lista.push(Object.assign({}, carrito, { hora: AP.ahoraHora() }));
            guardar(ESPERA_KEY, lista);
            carrito = Object.assign(vacio(), c); delete carrito.hora;
            guardarCarrito(); m.cerrar(); render();
            return;
          }
          const b = e.target.closest('[data-borrar]');
          if (b && await ui.showConfirmDialog('¿Descartar esta venta en espera?', 'Descartar')) {
            lista.splice(Number(b.dataset.borrar), 1); guardar(ESPERA_KEY, lista); m.cerrar(); renderCarrito(); espera();
          }
        });
      } });
  }

  // ---------- Cobro ----------
  async function cobrar(){
    if (!carrito.lineas.length) return;
    const t = tienda();
    if (carrito.modo === 'cotizacion') return guardarCotizacion();
    if (t.exigirTurno && !AP.turnoAbierto()) { avisar('Abre un turno de caja para cobrar.', true); abrirTurno(cobrar); return; }
    const x = totales();
    const cl = clienteActual();
    const puedeCredito = cl && cl.credito && perm('ap-credito');
    const disp = puedeCredito ? AP.creditoDisponible(cl) : 0;
    const comprobantes = [['', 'Sin comprobante']].concat(['B02', 'B01'].filter(k => t.ncf[k] && t.ncf[k].siguiente).map(k => [k, k + ' · ' + AP.NCF_TIPOS[k]]));
    let comp = comprobantes.some(c => c[0] === t.comprobante) ? t.comprobante : '';
    if (cl && cl.documento && comprobantes.some(c => c[0] === 'B01') && /^\d{9}$/.test(String(cl.documento).replace(/\D/g, ''))) comp = 'B01';
    const docInicial = cl ? cl.documento || '' : carrito.clienteDocumento;
    // Efectivo: el monto exacto y los billetes que lo cubren.
    const rapidos = [x.total].concat([100, 200, 500, 1000, 2000].map(b => Math.ceil(x.total / b) * b)).filter((v, i, a) => v > 0 && a.indexOf(v) === i).slice(0, 5);
    const m = abrirModal({ titulo: 'Cobrar', clase: 'apc-modal-cobro',
      html: '<div class="apc-cobro">' +
        '<div class="apc-cobro-izq">' +
          '<div class="apc-cobro-total"><span>Total a pagar</span><strong>' + esc(money(x.total)) + '</strong></div>' +
          '<div class="apc-seg" role="radiogroup" aria-label="Comprobante">' + comprobantes.map(c => '<button type="button" role="radio" data-comp="' + c[0] + '">' + esc(c[1]) + '</button>').join('') + '</div>' +
          '<label class="apc-doc" hidden>RNC o cédula del cliente (B01)<input type="text" data-doc value="' + esc(docInicial) + '"></label>' +
          '<div class="apc-pagos">' + AP.METODOS.map((mt, i) => '<label class="apc-pago' + (i === 0 ? ' activo' : '') + '"><span>' + esc(mt) + '</span><input data-num data-metodo="' + esc(mt) + '" value="' + (i === 0 ? '' : '') + '" placeholder="0.00">' +
            '<button type="button" class="apc-btn" data-resto="' + esc(mt) + '">Todo</button></label>').join('') + '</div>' +
          '<div class="apc-rapidos">' + rapidos.map(v => '<button type="button" class="apc-btn" data-rapido="' + v + '">' + esc(money(v)) + '</button>').join('') + '</div>' +
          (puedeCredito ? '<label class="apc-credito"><input type="checkbox" data-credito> Dejar el resto a crédito <small>' + (disp == null ? 'sin límite' : 'disponible ' + esc(money(disp))) + ' · ' + esc(cl.diasCredito || 30) + ' días</small></label>' : '') +
        '</div>' +
        '<div class="apc-cobro-der"><div class="apc-cobro-res" data-res></div>' + tecladoHtml('<button type="button" class="apc-tecla" data-tecla="C">C</button>') + '</div></div>',
      botones: [{ texto: 'Cancelar' },
        { texto: 'Cobrar sin imprimir', clase: 'btn-panel', accion: (el) => finalizar(el, false) },
        { texto: 'Cobrar e imprimir', clase: 'btn-brass', accion: (el) => finalizar(el, true) }],
      alAbrir(el){
        const tec = activarTeclado(el, () => recalcular());
        const inputs = [...el.querySelectorAll('[data-metodo]')];
        const pagos = () => inputs.map(i => ({ metodo: i.dataset.metodo, monto: round2(numDe(i)) })).filter(p => p.monto > 0);
        function recalcular(){
          const efectivo = numDe(inputs[0]);
          const otros = round2(inputs.slice(1).reduce((s, i) => s + numDe(i), 0));
          const pagado = round2(efectivo + otros);
          const falta = round2(x.total - pagado);
          const cred = el.querySelector('[data-credito]');
          const res = el.querySelector('[data-res]');
          let html = '<div><span>Pagado</span><strong>' + esc(money(pagado)) + '</strong></div>';
          if (otros > x.total + 0.004) html += '<div class="error"><span>Tarjeta, transferencia y cheque no pueden pasar del total.</span></div>';
          else if (falta > 0.004) html += '<div class="' + (cred && cred.checked ? '' : 'error') + '"><span>' + (cred && cred.checked ? 'A crédito' : 'Falta') + '</span><strong>' + esc(money(falta)) + '</strong></div>';
          else html += '<div class="devuelta"><span>Devuelta</span><strong>' + esc(money(-falta)) + '</strong></div>';
          res.innerHTML = html;
          inputs.forEach(i => i.closest('.apc-pago').classList.toggle('activo', i === tec.campo()));
        }
        function marcarComp(){
          el.querySelectorAll('[data-comp]').forEach(b => { const on = b.dataset.comp === comp; b.classList.toggle('activo', on); b.setAttribute('aria-checked', on); });
          el.querySelector('.apc-doc').hidden = comp !== 'B01';
        }
        el.addEventListener('click', (e) => {
          const c = e.target.closest('[data-comp]');
          if (c) { comp = c.dataset.comp; marcarComp(); return; }
          const r = e.target.closest('[data-resto]');
          if (r) {
            const inp = inputs.find(i => i.dataset.metodo === r.dataset.resto);
            inp.value = '';
            const resto = round2(x.total - inputs.reduce((s, i) => s + numDe(i), 0));
            inp.value = resto > 0 ? resto : '';
            inp.focus(); recalcular(); return;
          }
          const q = e.target.closest('[data-rapido]');
          if (q) { inputs[0].value = q.dataset.rapido; inputs[0].focus(); inputs[0].dataset.nuevo = '1'; recalcular(); }
        });
        el.addEventListener('input', recalcular);
        el.addEventListener('change', recalcular);
        el.addEventListener('focusin', recalcular);
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.target.matches('button')) { e.preventDefault(); el.querySelector('.modal-actions .btn-brass').click(); } });
        el._pagos = pagos;
        marcarComp();
        inputs[0].focus();
        recalcular();
      } });
    async function finalizar(el, imprimir){
      const pagos = el._pagos();
      const pagado = round2(pagos.reduce((s, p) => s + p.monto, 0));
      const efectivo = (pagos.find(p => p.metodo === 'Efectivo') || {}).monto || 0;
      const otros = round2(pagado - efectivo);
      if (otros > x.total + 0.004) { beep(false); return false; }
      const credito = !!(el.querySelector('[data-credito]') || {}).checked;
      if (pagado < x.total - 0.004 && !credito) { beep(false); avisar('Falta cobrar ' + money(x.total - pagado) + '.', true); return false; }
      // Lo que se queda la tienda: el efectivo sin la devuelta.
      const devuelta = Math.max(0, round2(pagado - x.total));
      const pagosNetos = pagos.map(p => p.metodo === 'Efectivo' ? { metodo: p.metodo, monto: round2(p.monto - devuelta) } : p).filter(p => p.monto > 0);
      const doc = (el.querySelector('[data-doc]') || {}).value || '';
      if (comp === 'B01' && !doc.trim()) { beep(false); avisar('El crédito fiscal (B01) necesita el RNC o la cédula.', true); return false; }
      const r = await AP.registrarVenta({ tipo: 'factura', lineas: carrito.lineas, descuento: carrito.descuento, cliente: cl, clienteNombre: carrito.clienteNombre,
        clienteDocumento: comp === 'B01' ? doc.trim() : carrito.clienteDocumento, ncfTipo: comp, pagos: pagosNetos, recibido: efectivo, devuelta, credito, origenCotizacion: carrito.origenCotizacion });
      if (typeof r === 'string') { beep(false); await ui.showNotice(r, 'No se pudo cobrar'); return false; }
      if (comp === 'B01' && cl && !cl.documento && doc.trim()) { cl.documento = doc.trim(); G.persist(); }
      nuevaVenta();
      G.renderActive();
      exito(r, imprimir);
    }
    return m;
  }
  function exito(v, imprimir){
    if (imprimir) AP.imprimirVenta(v.id);
    abrirModal({ titulo: '', clase: 'apc-modal-exito',
      html: '<div class="apc-exito"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.2 3L17 9"/></svg>' +
        '<strong>Factura No. ' + esc(num6(v.numero)) + '</strong>' + (v.ncf ? '<span>' + esc(v.ncf) + '</span>' : '') +
        (v.devuelta ? '<div class="apc-exito-devuelta"><span>Devuelta</span><strong>' + esc(money(v.devuelta)) + '</strong></div>' : '') +
        (v.credito ? '<span>A crédito, vence el ' + esc(G.fmtDate(v.vence)) + '</span>' : '') + '</div>',
      botones: [imprimir ? { texto: 'Reimprimir', accion(){ AP.imprimirVenta(v.id); return false; } } : { texto: 'Imprimir', accion(){ AP.imprimirVenta(v.id); return false; } },
        { texto: 'Nueva venta', clase: 'btn-brass' }],
      alCerrar(){ const b = raiz.querySelector('#apcBuscar'); if (b) b.focus(); } });
  }
  async function guardarCotizacion(){
    const r = await AP.registrarVenta({ tipo: 'cotizacion', lineas: carrito.lineas, descuento: carrito.descuento, cliente: clienteActual(),
      clienteNombre: carrito.clienteNombre, clienteDocumento: carrito.clienteDocumento });
    if (typeof r === 'string') { await ui.showNotice(r, 'No se pudo guardar'); return; }
    nuevaVenta();
    G.renderActive();
    avisar('Cotización No. ' + num6(r.numero) + ' guardada.');
    AP.imprimirVenta(r.id);
  }
  function cargarCotizacion(id){
    const c = byId(db().ventas, id);
    if (!c || c.tipo !== 'cotizacion') return;
    carrito = Object.assign(vacio(), { lineas: c.lineas.map(l => Object.assign({ precioLista: l.precio, manual: true }, l)), clienteId: c.clienteId,
      clienteNombre: c.clienteId ? '' : c.cliente, clienteDocumento: c.clienteId ? '' : c.clienteDocumento, descuento: c.descuento || 0, origenCotizacion: c.id });
    guardarCarrito();
    render();
    const faltan = carrito.lineas.filter(l => { const p = byId(db().productos, l.productoId); return !p || AP.stockDe(p) < l.cantidad; });
    if (faltan.length && !tienda().sinExistencia) avisar('Sin existencia suficiente: ' + faltan.map(l => l.nombre).join(', '), true);
    else avisar('Cotización No. ' + num6(c.numero) + ' cargada. Revisa y cobra.');
  }

  // ---------- Turnos ----------
  function abrirTurno(despues){
    const t = tienda();
    abrirModal({ titulo: 'Abrir turno de caja', clase: 'apc-modal-teclado',
      html: '<div class="apc-campos"><label>Cajero<input type="text" data-cajero value="' + esc(t.cajero || '') + '"></label>' +
        '<label>Fondo inicial en efectivo<input data-num data-fondo value="" placeholder="0.00" autofocus></label></div>' + tecladoHtml('<button type="button" class="apc-tecla" data-tecla="C">C</button>'),
      botones: [{ texto: 'Cancelar' }, { texto: 'Abrir turno', clase: 'btn-brass', async accion(el){
        if (AP.turnoAbierto()) return;
        const cajero = el.querySelector('[data-cajero]').value.trim();
        if (!cajero) { beep(false); el.querySelector('[data-cajero]').focus(); return false; }
        try { localStorage.setItem('ap.cajero', cajero); } catch (err) { /* no crítico */ }
        const turno = { id: G.uid('tur'), numero: AP.siguienteNumero(db().apturnos), abierto: localISO(), cajero, fondo: round2(numDe(el.querySelector('[data-fondo]'))), movimientos: [] };
        db().apturnos.push(turno);
        if (!(await G.persist())) { db().apturnos.pop(); return false; }
        G.renderActive();
        avisar('Turno No. ' + turno.numero + ' abierto.');
        if (typeof despues === 'function') setTimeout(despues, 50);
      } }],
      alAbrir(el){ activarTeclado(el); el.querySelector('[data-fondo]').focus(); } });
  }
  // Fecha y hora local (no UTC) para que el turno muestre la hora del reloj.
  function localISO(){ const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19); }

  function movimiento(){
    const t = AP.turnoAbierto();
    if (!t) return;
    let tipo = 'salida';
    abrirModal({ titulo: 'Entrada o salida de efectivo', clase: 'apc-modal-teclado',
      html: '<div class="apc-seg" role="radiogroup"><button type="button" data-tipo="salida" class="activo">Salida (pago, gasto)</button><button type="button" data-tipo="entrada">Entrada (cambio, aporte)</button></div>' +
        '<div class="apc-campos"><label>Monto<input data-num data-monto placeholder="0.00" autofocus></label><label>Motivo<input type="text" data-motivo placeholder="Ej. pago de delivery"></label></div>' + tecladoHtml('<button type="button" class="apc-tecla" data-tecla="C">C</button>'),
      botones: [{ texto: 'Cancelar' }, { texto: 'Registrar', clase: 'btn-brass', async accion(el){
        const monto = round2(numDe(el.querySelector('[data-monto]')));
        const motivo = el.querySelector('[data-motivo]').value.trim();
        if (!(monto > 0) || !motivo) { beep(false); avisar('Indica el monto y el motivo.', true); return false; }
        t.movimientos = (t.movimientos || []).concat({ tipo, monto, motivo, hora: AP.ahoraHora() });
        await G.persist();
        avisar((tipo === 'entrada' ? 'Entrada' : 'Salida') + ' de ' + money(monto) + ' registrada.');
      } }],
      alAbrir(el){
        activarTeclado(el);
        el.querySelector('[data-monto]').focus();
        el.addEventListener('click', (e) => { const b = e.target.closest('[data-tipo]'); if (b) { tipo = b.dataset.tipo; el.querySelectorAll('[data-tipo]').forEach(x => x.classList.toggle('activo', x === b)); } });
      } });
  }

  function denominaciones(){
    return tienda().moneda === 'RD$' ? [2000, 1000, 500, 200, 100, 50, 25, 10, 5, 1] : [100, 50, 20, 10, 5, 1, 0.25, 0.1, 0.05, 0.01];
  }
  function cerrarTurno(){
    const t = AP.turnoAbierto();
    if (!t) return;
    const r = AP.resumenTurno(t);
    const verCuadre = perm('ap-cuadre');
    const dens = denominaciones();
    abrirModal({ titulo: 'Cerrar el turno No. ' + t.numero, clase: 'apc-modal-cierre',
      html: '<p class="modal-sub">' + (verCuadre ? 'Cuenta el efectivo de la caja.' : 'Cuenta el efectivo de la caja. El resultado del cuadre lo verá el supervisor.') + '</p>' +
        '<div class="apc-cierre"><div class="apc-dens">' + dens.map(d => '<div class="apc-den"><span>' + esc(G.fmtNumber(d).replace(/[.,]00$/, '')) + '</span>' +
          '<button type="button" data-den="' + d + '" data-d="-1" aria-label="Uno menos">−</button><input data-num data-cuenta="' + d + '" value="0" aria-label="Cantidad de ' + d + '">' +
          '<button type="button" data-den="' + d + '" data-d="1" aria-label="Uno más">+</button><strong data-sub="' + d + '">0</strong></div>').join('') + '</div>' +
        '<div class="apc-cierre-der">' + tecladoHtml('<button type="button" class="apc-tecla" data-tecla="C">C</button>') +
          '<div class="apc-cobro-res" data-res></div><label class="apc-notas">Notas<input type="text" data-notas placeholder="Opcional"></label></div></div>',
      botones: [{ texto: 'Cancelar' }, { texto: 'Imprimir corte', accion(){ AP.imprimirTurno(t.id); return false; } }, { texto: 'Cerrar turno', clase: 'btn-brass', async accion(el){
        const conteo = {};
        let contado = 0;
        el.querySelectorAll('[data-cuenta]').forEach(i => { const n = Math.max(0, Math.round(numDe(i))); if (n) conteo[i.dataset.cuenta] = n; contado += n * Number(i.dataset.cuenta); });
        contado = round2(contado);
        if (!(await ui.showConfirmDialog('¿Cerrar el turno con ' + money(contado) + ' en efectivo contado?', 'Cerrar turno'))) return false;
        const fin = AP.resumenTurno(t);
        Object.assign(t, { cerrado: localISO(), contado, conteo, esperado: fin.esperado, diferencia: round2(contado - fin.esperado), notas: el.querySelector('[data-notas]').value.trim() });
        if (!(await G.persist())) { delete t.cerrado; return false; }
        G.renderActive();
        AP.imprimirTurno(t.id);
        if (verCuadre) avisar(t.diferencia ? (t.diferencia < 0 ? 'Faltante de ' : 'Sobrante de ') + money(Math.abs(t.diferencia)) : 'La caja cuadra.', t.diferencia < 0);
        else avisar('Turno cerrado.');
      } }],
      alAbrir(el){
        activarTeclado(el);
        const calc = () => {
          let total = 0;
          el.querySelectorAll('[data-cuenta]').forEach(i => { const s = Math.max(0, Math.round(numDe(i))) * Number(i.dataset.cuenta); total += s; el.querySelector('[data-sub="' + i.dataset.cuenta + '"]').textContent = G.fmtNumber(s); });
          total = round2(total);
          const dif = round2(total - r.esperado);
          el.querySelector('[data-res]').innerHTML = '<div><span>Contado</span><strong>' + esc(money(total)) + '</strong></div>' +
            (verCuadre ? '<div><span>Esperado</span><strong>' + esc(money(r.esperado)) + '</strong></div>' +
              '<div class="' + (dif < 0 ? 'error' : dif > 0 ? '' : 'devuelta') + '"><span>' + (dif < 0 ? 'Faltante' : dif > 0 ? 'Sobrante' : 'Cuadra') + '</span><strong>' + esc(money(Math.abs(dif))) + '</strong></div>' : '');
        };
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-den]');
          if (!b) return;
          const inp = el.querySelector('[data-cuenta="' + b.dataset.den + '"]');
          inp.value = Math.max(0, Math.round(numDe(inp)) + Number(b.dataset.d));
          calc();
        });
        el.addEventListener('input', calc);
        calc();
      } });
  }

  // ---------- Pantalla completa (modo caja) ----------
  function kiosco(){
    const on = document.body.classList.toggle('ap-kiosco');
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch (err) { /* sin pantalla completa */ }
    renderBarra();
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.classList.contains('ap-kiosco')) { document.body.classList.remove('ap-kiosco'); if (raiz.querySelector('.apc')) renderBarra(); }
  });

  // ---------- Acciones ----------
  const ACCIONES = {
    agregar: (id) => agregar(id),
    mas: (i) => cambiarCantidad(Number(i), 1),
    menos: (i) => cambiarCantidad(Number(i), -1),
    'editar-linea': editarLinea,
    categoria: (c) => { categoria = c || ''; renderChips(); renderGrid(); },
    modo: (m) => { carrito.modo = m; guardarCarrito(); renderCarrito(); renderGrid(); },
    cliente: elegirCliente,
    descuento,
    espera,
    vaciar: async () => { if (carrito.lineas.length && !(await ui.showConfirmDialog('¿Vaciar la venta actual?', 'Vaciar'))) return; nuevaVenta(); },
    cobrar,
    camara: () => AP.escanearCamara((texto, estado) => {
      const p = AP.productoPorCodigo(texto);
      if (p && agregar(p.id)) estado.textContent = 'Agregado: ' + p.nombre + '. Sigue escaneando o toca Terminar.';
      else if (!p) { beep(false); estado.textContent = 'No hay ningún producto con el código "' + texto + '".'; }
      return true;
    }, 'Escanear productos'),
    'abrir-turno': () => abrirTurno(),
    'cerrar-turno': cerrarTurno,
    movimiento,
    corte: () => { const t = AP.turnoAbierto(); if (t) AP.imprimirTurno(t.id); },
    kiosco,
    'nuevo-producto': () => AP.openProductoForm()
  };

  // ---------- Teclado: atajos y lector de códigos ----------
  document.addEventListener('keydown', (e) => {
    if (G.vistaActiva() !== 'caja' || document.querySelector('.ap-overlay, .overlay.show')) return;
    const buscar = raiz.querySelector('#apcBuscar');
    if (!buscar) return;
    if (e.key === 'F2') { e.preventDefault(); cobrar(); return; }
    if (e.key === 'F4') { e.preventDefault(); buscar.focus(); buscar.select(); return; }
    if (e.key === 'F8') { e.preventDefault(); espera(); return; }
    // Un lector de código escribe como un teclado: si el cursor no está en
    // un campo, las teclas van a la búsqueda.
    const enCampo = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
    if (!enCampo && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) buscar.focus();
  });

  // ---------- Render ----------
  function render(){
    estructura();
    renderBarra();
    renderChips();
    renderGrid();
    renderCarrito();
  }
  G.registrarVista('caja', render);
  AP.alCaja = (fn) => { render(); fn({ agregar: (id) => agregar(id), cliente: (id) => { carrito.clienteId = id; repreciar(); guardarCarrito(); render(); }, cargarCotizacion }); };
})();
