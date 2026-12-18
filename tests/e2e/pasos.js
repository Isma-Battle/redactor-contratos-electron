(async () => {
  const log = [];
  try {
  const wait = (ms) => new Promise(r => setTimeout(r, ms || 150));
  const $ = (s) => document.querySelector(s);
  const check = (label, cond) => log.push((cond ? 'OK   ' : 'FALLA') + ' ' + label);
  const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const submit = async () => { $('#mgmtForm').requestSubmit(); await wait(250); };
  const noticeText = () => $('#noticeOverlay').classList.contains('show') ? $('#noticeMessage').textContent : null;
  const okNotice = async () => { $('#noticeOkBtn').click(); await wait(); };

  document.getElementById('licenseGate').classList.add('gate-hidden');
  await wait(400);

  check('arranca en Resumen', document.body.dataset.activeView === 'resumen' && !$('[data-view="resumen"].view').hidden);
  check('sin cuenta abierta no hay botón de cerrar sesión', $('#btnCerrarSesion').hidden);
  check('acciones del redactor ocultas fuera del redactor', $('#btnSaveNow').offsetParent === null);
  check('menú lateral visible con 24 vistas', document.querySelectorAll('.nav-item[data-view]').length === 24);
  // Redactor sin documento: pantalla de inicio en lugar de una página vacía
  $('.nav-item[data-view="redactor"]').click(); await wait();
  check('redactor sin documento: pantalla de inicio con 3 opciones', !$('#rdEmpty').hidden && $('#editor').hidden && document.querySelectorAll('[data-rd-start]').length === 3);
  document.querySelector('[data-rd-start="texto"]').click(); await wait();
  check('"Cargar texto" desde la pantalla de inicio', $('#loadOverlay').classList.contains('show'));
  $('#loadCancel').click(); await wait();
  $('.nav-item[data-view="resumen"]').click(); await wait();

  // Edificio
  $('.nav-item[data-view="edificios"]').click(); await wait();
  check('vista Edificios activa', $('#viewTitle').textContent === 'Edificios');
  $('[data-view="edificios"] [data-new="edificio"]').click(); await wait();
  set('mf-nombre', 'Residencial Las Palmas');
  set('mf-direccion', 'Calle 5 #12, Santo Domingo');
  set('mf-propietarioNuevo', 'María Gómez');
  set('mf-cantidad', '6');
  set('mf-pisos', '2');
  await submit();
  check('edificio en la vista', $('#tableEdificios').textContent.includes('Residencial Las Palmas'));
  const tileIds = () => [...document.querySelectorAll('#tableEdificios .unit-tile:not(.tile-add) .tile-id')].map(e => e.textContent);
  check('crea 6 casillas por piso (201-203 arriba)', tileIds().join(',') === '201,202,203,101,102,103');
  check('etiquetas de piso', $('#tableEdificios').textContent.includes('Piso 2') && $('#tableEdificios').textContent.includes('Piso 1'));

  // Campo requerido vacío
  $('[data-view="edificios"] [data-new="edificio"]').click(); await wait();
  await submit();
  check('valida campo requerido', (noticeText() || '').includes('Nombre del edificio'));
  await okNotice();
  $('#mgmtFormCancel').click(); await wait();

  // Apartamento
  $('.nav-item[data-view="unidades"]').click(); await wait();
  $('[data-view="unidades"] [data-new="unidad"]').click(); await wait();
  const edfOpt = [...$('#mf-edificioId').options].find(o => o.value);
  set('mf-edificioId', edfOpt.value);
  set('mf-identificador', '3B');
  set('mf-renta', '25000');
  await submit();
  check('apartamento disponible', $('#tableUnidades').textContent.includes('3B') && $('#tableUnidades').textContent.includes('Disponible'));

  // Apartamento repetido
  $('[data-view="unidades"] [data-new="unidad"]').click(); await wait();
  set('mf-edificioId', edfOpt.value);
  set('mf-identificador', '3b');
  await submit();
  check('impide apartamento repetido', (noticeText() || '').includes('Ya existe'));
  await okNotice();
  $('#mgmtFormCancel').click(); await wait();

  // Inquilino
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  $('[data-view="inquilinos"] [data-new="inquilino"]').click(); await wait();
  set('mf-nombre', 'Juan Pérez');
  // Cédula: aviso en vivo si el dígito verificador no coincide
  set('mf-documento', '00112345678');
  check('cédula con dígito verificador incorrecto: aviso en vivo', $('#docchk-documento').textContent.includes('dígito verificador') && $('#docchk-documento').classList.contains('doc-invalida'));
  set('mf-documento', 'AB1234567');
  check('pasaporte: no se valida como cédula', $('#docchk-documento').textContent.includes('pasaporte'));
  set('mf-documento', '00112345678');
  set('mf-nacionalidad', 'dominicano');
  $('#mgmtForm').requestSubmit(); await wait(300);
  check('al guardar una cédula inválida pide confirmación', (noticeText() || '').includes('¿Guardar de todos modos?'));
  $('#noticeCancelBtn').click(); await wait();
  check('si no se confirma, el formulario sigue abierto', $('#mgmtFormOverlay').classList.contains('show'));
  set('mf-documento', '00112345673');
  check('cédula válida: aviso en verde con su formato', $('#docchk-documento').textContent.includes('✓ Cédula válida (001-1234567-3)'));
  await submit();
  check('inquilino en la tabla', $('#tableInquilinos').textContent.includes('Juan Pérez'));
  check('la cédula se guarda con su formato', $('#tableInquilinos').textContent.includes('001-1234567-3'));

  // Contrato desde "Alquilar"
  $('.nav-item[data-view="unidades"]').click(); await wait();
  [...document.querySelectorAll('#tableUnidades tr')].find(tr => tr.textContent.includes('3B')).querySelector('[data-act="alquilar"]').click(); await wait();
  check('monto propuesto desde la renta', $('#mf-monto').value === '25000');
  const inqOpt = [...$('#mf-inquilinoId').options].find(o => o.value);
  set('mf-inquilinoId', inqOpt.value);
  set('mf-fechaInicio', '2026-01-01');
  check('fecha de fin propuesta a un año', $('#mf-fechaFin').value === '2026-12-31');
  set('mf-deposito', '50000');
  await submit();
  check('apartamento pasa a Ocupado', $('#tableUnidades').textContent.includes('Ocupado') && $('#tableUnidades').textContent.includes('Juan Pérez'));

  // Segundo contrato sobre el mismo apartamento: no debe aparecer en la lista
  $('.nav-item[data-view="contratos"]').click(); await wait();
  $('[data-view="contratos"] [data-new="contrato"]').click(); await wait();
  check('apartamento ocupado no se ofrece', ![...$('#mf-unidadId').options].some(o => o.textContent.includes('3B')));
  $('#mgmtFormCancel').click(); await wait();

  // Casillas: aumentar, reducir y hacer clic
  $('.nav-item[data-view="edificios"]').click(); await wait();
  check('casilla 3B ocupada con nombre corto', !!document.querySelector('.unit-tile.tile-ocupado') && $('.unit-tile.tile-ocupado').textContent.includes('Juan P.'));
  $('#tableEdificios [data-act="editar-edificio"]').click(); await wait();
  check('formulario muestra la cantidad actual', $('#mf-cantidad').value === '7');
  set('mf-cantidad', '8');
  await submit();
  check('al aumentar crea el que falta (104)', tileIds().includes('104') && tileIds().length === 8);
  $('#tableEdificios [data-act="editar-edificio"]').click(); await wait();
  set('mf-cantidad', '5');
  $('#mgmtForm').requestSubmit(); await wait(250);
  check('pide confirmación al reducir', (noticeText() || '').includes('201, 202, 203'));
  await okNotice(); await wait(250);
  check('al reducir quita los libres del piso alto y conserva el ocupado', tileIds().length === 5 && tileIds().includes('3B') && !tileIds().includes('203'));
  $('#tableEdificios [data-act="editar-edificio"]').click(); await wait();
  set('mf-cantidad', '0');
  await submit();
  check('no reduce por debajo de los que tienen contrato', (noticeText() || '').includes('no se eliminan'));
  await okNotice();
  $('#mgmtFormCancel').click(); await wait();
  $('.unit-tile.tile-disponible').click(); await wait();
  check('clic en casilla libre abre nuevo contrato con ese apartamento', $('#mgmtFormOverlay').classList.contains('show') && $('#mgmtFormTitle').textContent === 'Nuevo contrato' && $('#mf-unidadId').selectedOptions[0].textContent.includes('Residencial'));
  $('#mgmtFormCancel').click(); await wait();
  $('.unit-tile.tile-ocupado').click(); await wait();
  check('clic en casilla ocupada abre la ficha del inquilino', $('#tenantDetailOverlay').classList.contains('show'));
  $('#tenantDetailClose').click(); await wait();
  $('.unit-tile .tile-edit').click(); await wait();
  check('lápiz de la casilla edita el apartamento', $('#mgmtFormTitle').textContent === 'Editar apartamento');
  $('#mgmtFormCancel').click(); await wait();
  $('.nav-item[data-view="contratos"]').click(); await wait();

  check('contrato en la tabla con estado', $('#tableContratos').textContent.includes('Juan Pérez') && $('#tableContratos .badge') !== null);

  // Resumen
  $('.nav-item[data-view="resumen"]').click(); await wait();
  check('ocupación 20% en resumen (1 de 5)', $('#dashStats').textContent.includes('20%'));
  check('alquiler mensual en resumen', $('#dashStats').textContent.includes('RD$'));
  check('contadores del menú', $('[data-count="contratos"]').textContent === '1');

  // Ficha del inquilino
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  $('#tableInquilinos [data-act="ver-inquilino"]').click(); await wait();
  check('ficha del inquilino con su contrato', $('#tenantDetailOverlay').classList.contains('show') && $('#tenantDetailBody').textContent.includes('Residencial Las Palmas · 3B'));
  $('#tenantDetailEdit').click(); await wait();
  check('formulario por encima de la ficha', Number(getComputedStyle($('#mgmtFormOverlay')).zIndex) > Number(getComputedStyle($('#tenantDetailOverlay')).zIndex));
  set('mf-telefono', '809-555-1234');
  await submit();
  check('ficha se actualiza al editar', $('#tenantDetailBody').textContent.includes('809-555-1234'));
  $('#tenantDetailClose').click(); await wait();

  // Modelo con campos -> documento del contrato
  localStorage.setItem('redactorContratos.plantillas.v1', JSON.stringify([{
    id: 'tpl-test', name: 'Contrato de prueba', savedAt: new Date().toISOString(),
    html: '<p>Yo, <span class="campo" id="c1" contenteditable="false" data-label="Nombre del inquilino" data-value="">[Nombre del inquilino]</span>, cédula <span class="campo" id="c2" contenteditable="false" data-label="Cédula" data-value="">[Cédula]</span>, alquilo el apto <span class="campo" id="c3" contenteditable="false" data-label="Apartamento" data-value="">[Apartamento]</span> por <span class="campo" id="c4" contenteditable="false" data-label="renta" data-value="">[renta]</span> desde el <span class="campo" id="c5" contenteditable="false" data-label="Fecha de inicio" data-value="">[Fecha de inicio]</span>. Arrendador: <span class="campo" id="c6" contenteditable="false" data-label="Arrendador" data-value="">[Arrendador]</span>. Otro: <span class="campo" id="c7" contenteditable="false" data-label="Campo libre" data-value="">[Campo libre]</span></p>'
  }]));
  $('.nav-item[data-view="contratos"]').click(); await wait();
  $('#tableContratos [data-act="documento"]').click(); await wait(500);
  check('migra el modelo antiguo a la carpeta y avisa', (noticeText() || '').includes('Modelos') && localStorage.getItem('redactorContratos.plantillas.v1') === null);
  await okNotice();
  check('selector de modelos abierto', $('#templatePickerOverlay').classList.contains('show') && $('#templatePickerList').textContent.includes('Contrato de prueba'));
  $('#templatePickerList [data-pick="tpl"]').click(); await wait(300);
  for (let i = 0; i < 20 && document.body.dataset.activeView !== 'redactor'; i++) await wait(100);
  const text =$('#editor').textContent;
  check('cambia al redactor', document.body.dataset.activeView === 'redactor');
  check('rellena nombre, cédula y apartamento', text.includes('Juan Pérez') && text.includes('001-1234567-3') && text.includes('3B'));
  check('rellena renta, fecha y arrendador', text.includes('RD$') && text.includes('1 de enero de 2026') && text.includes('María Gómez'));
  check('deja sin tocar campos desconocidos', text.includes('[Campo libre]'));
  check('barra del contrato visible', !$('#contractLinkBar').hidden);
  check('acciones del redactor visibles', $('#btnSaveNow').offsetParent !== null);
  check('sugerencias de campos cargadas', $('#fieldLabelSuggestions').options.length > 10);

  $('#btnLinkSave').click(); await wait(300);
  check('documento guardado en el contrato', $('#contractLinkText').textContent.includes('guardado el'));
  for (let i = 0; i < 40 && !$('#saveStatus').textContent.includes('PDF'); i++) await wait(100);
  check('y su PDF en el expediente del inquilino', $('#saveStatus').textContent.includes('y su PDF en el expediente'));
  $('.nav-item[data-view="contratos"]').click(); await wait();
  check('contrato muestra "Redactado" y sin firmar', $('#tableContratos').textContent.includes('Redactado') && $('#tableContratos').textContent.includes('sin firmar'));
  // Contrato firmado y escaneado
  const filaRedactada = () => [...document.querySelectorAll('#tableContratos tbody tr')].find(tr => tr.textContent.includes('Redactado') || tr.textContent.includes('Firmado ✓'));
  check('menú del contrato: PDF y subir firmado', !!filaRedactada().querySelector('.row-menu [data-act="contrato-pdf"]') && !!filaRedactada().querySelector('.row-menu [data-act="subir-firmado"]'));
  filaRedactada().querySelector('.row-menu [data-act="subir-firmado"]').click(); await wait(800);
  check('subir el contrato firmado: queda "Firmado ✓"', filaRedactada().textContent.includes('Firmado ✓') && !!filaRedactada().querySelector('[data-act="ver-firmado"]') &&
    filaRedactada().querySelector('.row-menu [data-act="subir-firmado"]').textContent.startsWith('Reemplazar'));
  filaRedactada().querySelector('[data-act="ver-firmado"]').click(); await wait(300);
  filaRedactada().querySelector('.row-menu [data-act="contrato-pdf"]').click(); await wait(300);
  // En la ficha del inquilino: el contrato firmado y los dos archivos en el expediente
  filaRedactada().querySelector('[data-act="ver-inquilino"]').click(); await wait(800);
  check('la ficha muestra el contrato firmado y sus archivos', $('#tenantDetailBody').textContent.includes('Firmado ✓') &&
    $('#expFiles').textContent.includes('(firmado).pdf') && /Contrato - .*\.pdf/.test($('#expFiles').textContent));
  check('subir el firmado queda en el seguimiento', $('#tenantDetailBody').textContent.includes('Contrato firmado subido'));
  $('#tenantDetailClose').click(); await wait();

  // ---------- Redactor: carpeta de trabajo, documentos y modelos ----------
  $('.nav-item[data-view="redactor"]').click(); await wait();
  check('carpeta de trabajo visible en la cabecera', $('#folderName').textContent === 'trabajo' && !$('#btnOpenFolder').disabled);
  check('nada del redactor en la barra superior', !document.querySelector('.topbar #btnSaveNow, .topbar #baseName'));
  check('nombre del documento propuesto sin acentos', $('#baseName').value === 'contrato_Juan_Perez_3B');
  $('#btnSaveNow').click(); await wait(500);
  check('guarda .doc en la carpeta y lo lista', $('#folderFilesList').textContent.includes('contrato_Juan_Perez_3B_') && $('#libCountDocs').textContent === '1');
  $('#btnSaveTemplate').click(); await wait();
  $('#templateNameInput').value = 'Arrendamiento: estándar';
  $('#templateSaveConfirm').click(); await wait(500);
  check('guarda modelo en Modelos y cambia a la pestaña', $('[data-lib-tab="modelos"]').classList.contains('active') && $('#folderFilesList').textContent.includes('Arrendamiento- estándar') && $('#libCountModelos').textContent === '2');
  $('#btnSaveTemplate').click(); await wait();
  $('#templateNameInput').value = 'Arrendamiento: estándar';
  $('#templateSaveConfirm').click(); await wait(400);
  check('pide confirmar al reemplazar un modelo', (noticeText() || '').includes('Ya existe'));
  $('#noticeCancelBtn').click(); await wait(300);
  // Usar un modelo desde la biblioteca
  [...document.querySelectorAll('#folderFilesList .lib-item')].find(el => el.textContent.includes('Contrato de prueba')).querySelector('[data-lib="usar"]').click(); await wait();
  check('pide confirmar antes de reemplazar el documento', (noticeText() || '').includes('reemplazará'));
  await okNotice(); await wait(300);
  check('usa el modelo de la carpeta', $('#editor').textContent.includes('[Nombre del inquilino]'));
  // Abrir un documento guardado
  document.querySelector('[data-lib-tab="documentos"]').click(); await wait();
  document.querySelector('#folderFilesList [data-lib="abrir"]').click(); await wait();
  await okNotice(); await wait(300);
  check('abre el .doc guardado con sus campos', $('#editor').textContent.includes('Juan Pérez') && $('#editor .campo') !== null && $('#baseName').value === 'contrato_Juan_Perez_3B');
  // Búsqueda en la biblioteca
  set('folderFilesSearch', 'zzz');
  check('búsqueda en la biblioteca', $('#folderFilesList').textContent.includes('Ningún documento'));
  set('folderFilesSearch', '');
  $('.nav-item[data-view="contratos"]').click(); await wait();

  // Finalizar
  $('#tableContratos [data-act="finalizar"]').click(); await wait();
  $('#noticeOkBtn').click(); await wait(300);
  check('contrato finalizado', $('#tableContratos').textContent.includes('Finalizado'));
  $('.nav-item[data-view="unidades"]').click(); await wait();
  check('apartamento vuelve a Disponible', $('#tableUnidades').textContent.includes('Disponible'));

  // Borrado protegido
  [...document.querySelectorAll('#tableUnidades tr')].find(tr => tr.textContent.includes('3B')).querySelector('[data-act="borrar-unidad"]').click(); await wait();
  check('no deja borrar apartamento con historial', (noticeText() || '').includes('historial'));
  await okNotice();

  // ---------- Finanzas ----------
  const hoy = new Date();
  const mesActual = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0');
  $('.nav-item[data-view="cobros"]').click(); await wait();
  check('cobros abre en el mes actual', $('#cobrosMes').value === mesActual);
  check('cuota del mes atrasada', $('#cobrosCuotas').textContent.includes('Juan Pérez') && $('#cobrosCuotas').textContent.includes('Atrasado'));
  // El contrato de prueba empieza en enero de 2026: la deuda crece con cada mes que pasa.
  // Mes vencido: la cuota de un mes vence el día 1 del siguiente, así que la del
  // mes en curso todavía no es deuda (en diciembre se deben enero a noviembre).
  const mesAnterior = (() => { const d = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })();
  const mesesDeuda = (hoy.getFullYear() - 2026) * 12 + hoy.getMonth() + (hoy.getDate() > 1 ? 0 : -1);
  const montoTexto = (n) => n.toLocaleString(undefined, { minimumFractionDigits:2, maximumFractionDigits:2 });
  check('deuda acumulada de ' + mesesDeuda + ' meses', $('#cobrosCuotas').textContent.includes(montoTexto(mesesDeuda * 25000)) && $('#cobrosCuotas').textContent.includes(mesesDeuda + ' meses'));
  check('menú marca 1 contrato atrasado', $('[data-count="atrasados"]').textContent === '1');
  $('#cobrosCuotas [data-act="pagar"]').click(); await wait();
  check('pago propone el saldo', $('#mf-monto').value === '25000' && $('#mf-periodo').value === mesAnterior);
  check('pago muestra la cuota', ($('#pagoHint').textContent || '').includes('saldo'));
  set('mf-referencia', 'TRX-001');
  await submit();
  check('cuota pasa a Pagado', $('#cobrosCuotas').textContent.includes('Pagado'));
  check('pago listado con recibo No. 00001', $('#cobrosPagos').textContent.includes('No. 00001'));
  // Abono parcial al mes anterior
  $('#cobrosPrev').click(); await wait();
  $('#cobrosCuotas [data-act="pagar"]').click(); await wait();
  set('mf-monto', '10000');
  await submit();
  check('abono parcial atrasado', $('#cobrosCuotas').textContent.includes('Parcial · atrasado'));
  // Pago fuera del contrato pide confirmación
  $('[data-view="cobros"] [data-new="pago"]').click(); await wait();
  set('mf-contratoId', [...$('#mf-contratoId').options].find(o => o.value).value);
  set('mf-periodo', '2030-01');
  check('aviso de mes fuera del contrato', ($('#pagoHint').textContent || '').includes('no cubre'));
  set('mf-monto', '5');
  $('#mgmtForm').requestSubmit(); await wait(250);
  check('confirma pago fuera del contrato', (noticeText() || '').includes('no cubre'));
  $('#noticeCancelBtn').click(); await wait();
  $('#mgmtFormCancel').click(); await wait();
  // Recibo
  $('#cobrosNext').click(); await wait();
  $('#cobrosPagos [data-act="recibo"]').click(); await wait(400);
  // Contrato con pagos no se puede borrar
  $('.nav-item[data-view="contratos"]').click(); await wait();
  $('#tableContratos [data-act="borrar-contrato"]').click(); await wait();
  check('no deja borrar contrato con pagos', (noticeText() || '').includes('pagos registrados') || (noticeText() || '').includes('pago registrado'));
  await okNotice();

  // Gastos
  $('.nav-item[data-view="gastos"]').click(); await wait();
  $('[data-view="gastos"] [data-new="gasto"]').click(); await wait();
  set('mf-categoria', 'Electricidad');
  set('mf-descripcion', 'Luz áreas comunes');
  set('mf-monto', '3500');
  set('mf-proveedor', 'Edesur');
  await submit();
  $('[data-view="gastos"] [data-new="gasto"]').click(); await wait();
  check('opciones de apartamento según edificio', [...$('#mf-unidadId').options].some(o => o.textContent === 'Apartamento 101'));
  set('mf-unidadId', [...$('#mf-unidadId').options].find(o => o.textContent === 'Apartamento 101').value);
  set('mf-categoria', 'Reparación');
  set('mf-descripcion', 'Cambio de llave de agua');
  set('mf-monto', '8000');
  await submit();
  check('gastos en la tabla', $('#gastosTabla').textContent.includes('Luz áreas comunes') && $('#gastosTabla').textContent.includes('Apartamento 101') && $('#gastosTabla').textContent.includes('Áreas comunes'));
  check('total de gastos', $('#gastosStats').textContent.includes('11,500.00'));
  [...document.querySelectorAll('#gastosTabla tr')].find(tr => tr.textContent.includes('Luz')).querySelector('[data-act="duplicar-gasto"]').click(); await wait();
  check('repetir gasto copia los datos', $('#mf-descripcion').value === 'Luz áreas comunes' && $('#mf-monto').value === '3500' && $('#mgmtFormTitle').textContent === 'Nuevo gasto');
  $('#mgmtFormCancel').click(); await wait();
  set('gastosCategoria', 'Reparación');
  check('filtro por categoría', !$('#gastosTabla').textContent.includes('Luz') && $('#gastosTabla').textContent.includes('llave'));
  set('gastosCategoria', '');

  // Balance
  $('.nav-item[data-view="balance"]').click(); await wait();
  check('balance: ingresos 35,000', $('#balanceStats').textContent.includes('35,000.00'));
  check('balance: neto 23,500', $('#balanceStats').textContent.includes('23,500.00'));
  check('gráfico con 12 meses', document.querySelectorAll('#balanceChart .chart-group').length === 12);
  const grupoMes = document.querySelectorAll('#balanceChart .chart-group')[hoy.getMonth()];
  grupoMes.dispatchEvent(new MouseEvent('mouseenter'));
  await wait();
  check('tooltip del mes', !$('#balanceChart .chart-tip').hidden && $('#balanceChart .chart-tip').textContent.includes('35,000.00'));
  check('gastos por categoría', $('#balanceCategorias').textContent.includes('Reparación') && $('#balanceCategorias').textContent.includes('Electricidad'));
  check('tabla mensual con total', $('#balanceTabla').textContent.includes('Total'));

  // Resumen y ficha
  $('.nav-item[data-view="resumen"]').click(); await wait();
  check('resumen avisa del pago atrasado', $('#dashAlerts').textContent.includes('Pago atrasado'));
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  $('#tableInquilinos [data-act="ver-inquilino"]').click(); await wait();
  check('ficha muestra deuda y pagos', $('#tenantDetailBody').textContent.includes('Debe') && $('#tenantDetailBody').textContent.includes('No. 00002'));
  $('#tenantDetailClose').click(); await wait();

  // ---------- Propietarios y liquidaciones ----------
  $('.nav-item[data-view="propietarios"]').click(); await wait();
  check('propietario creado desde el edificio', $('#tablePropietarios').textContent.includes('María Gómez') && $('#tablePropietarios').textContent.includes('5 apartamentos'));
  $('#tablePropietarios [data-act="editar-propietario"]').click(); await wait();
  check('el propietario ya no lleva comisión', !$('#mf-comisionValor'));
  set('mf-cuenta', '123-456789-0');
  set('mf-banco', 'Banco Popular');
  await submit();
  check('cuenta del propietario', $('#tablePropietarios').textContent.includes('123-456789-0'));
  // La comisión del abogado se define en el edificio
  $('.nav-item[data-view="edificios"]').click(); await wait();
  $('#tableEdificios [data-act="editar-edificio"]').click(); await wait();
  set('mf-comisionTipo', 'porcentaje');
  set('mf-comisionValor', '10');
  await submit();
  check('comisión del abogado en el edificio', $('#tableEdificios').textContent.includes('Comisión: 10% de lo cobrado'));
  $('.nav-item[data-view="propietarios"]').click(); await wait();
  $('[data-view="propietarios"] [data-new="propietario"]').click(); await wait();
  set('mf-nombre', 'Pedro Dueño');
  // Propietario empresa: RNC (el de la DGII, válido) se acepta y se formatea
  set('mf-documento', '401506254');
  check('RNC válido reconocido', $('#docchk-documento').textContent.includes('✓ RNC válido (4-01-50625-4)'));
  await submit();
  check('el RNC se guarda con su formato', $('#tablePropietarios').textContent.includes('4-01-50625-4'));
  // El apartamento 101 es de otro propietario
  $('.nav-item[data-view="unidades"]').click(); await wait();
  [...document.querySelectorAll('#tableUnidades tr')].find(tr => tr.textContent.includes('· 101') || tr.querySelector('.cell-main') && tr.querySelector('.cell-main').textContent === '101').querySelector('[data-act="editar-unidad"]').click(); await wait();
  set('mf-propietarioId', [...$('#mf-propietarioId').options].find(o => o.textContent === 'Pedro Dueño').value);
  // y no lleva comisión: la suya reemplaza la del edificio
  set('mf-comisionTipo', 'ninguna');
  await submit();
  $('.nav-item[data-view="propietarios"]').click(); await wait();
  check('apartamento suelto cuenta para su propietario', [...document.querySelectorAll('#tablePropietarios tr')].find(tr => tr.textContent.includes('Pedro Dueño')).textContent.includes('1 apartamento'));
  $('#tablePropietarios [data-act="borrar-propietario"]').click(); await wait();
  check('no deja borrar propietario con inmuebles', (noticeText() || '').includes('asignado'));
  await okNotice();

  $('.nav-item[data-view="liquidaciones"]').click(); await wait();
  check('liquidaciones abre en el mes anterior', $('#liqMes').value !== mesActual);
  $('#liqNext').click(); await wait();
  const filaMaria = () => [...document.querySelectorAll('#liqTabla tbody tr')].find(tr => tr.textContent.includes('María Gómez'));
  const filaPedro = () => [...document.querySelectorAll('#liqTabla tbody tr')].find(tr => tr.textContent.includes('Pedro Dueño'));
  check('María: cobrado 35,000, gastos 3,500, comisión 3,500, neto 28,000', filaMaria() && ['35,000.00', '3,500.00', '28,000.00'].every(s => filaMaria().textContent.includes(s)));
  check('Pedro: gasto del 101 a su cargo', filaPedro() && filaPedro().textContent.includes('8,000.00') && filaPedro().textContent.includes('A cargo del propietario'));
  check('tu comisión', $('#liqStats').textContent.includes('Tu comisión') && $('#liqStats').textContent.includes('3,500.00'));
  check('la fila es del edificio, con desglose por apartamento', filaMaria().textContent.includes('Residencial Las Palmas') && !!filaMaria().querySelector('.liq-desglose li') &&
    filaMaria().querySelector('.liq-desglose').textContent.includes('10% de lo cobrado'));
  // Descontar gastos se configura por edificio
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  const chkGastos = document.querySelector('[data-cfg-gastos]');
  check('opción de descontar gastos por edificio en Configuración', !!chkGastos && chkGastos.checked && chkGastos.closest('label').textContent.includes('Residencial Las Palmas'));
  chkGastos.checked = false; chkGastos.dispatchEvent(new Event('change', { bubbles:true })); await wait(300);
  $('.nav-item[data-view="liquidaciones"]').click(); await wait();
  check('sin descontar gastos: neto 31,500 y Pedro sin cargo', filaMaria().textContent.includes('No se descuentan') && filaMaria().textContent.includes('31,500.00') && !filaPedro());
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  const chkGastos2 = document.querySelector('[data-cfg-gastos]');
  check('la opción queda guardada', !chkGastos2.checked);
  chkGastos2.checked = true; chkGastos2.dispatchEvent(new Event('change', { bubbles:true })); await wait(300);
  $('.nav-item[data-view="liquidaciones"]').click(); await wait();
  filaMaria().querySelector('[data-act="estado-cuenta"]').click(); await wait(400);
  filaMaria().querySelector('[data-act="registrar-liquidacion"]').click(); await wait();
  check('transferencia propone el neto', $('#mf-monto').value === '28000' && $('#mgmtFormSub').textContent.includes('123-456789-0'));
  set('mf-referencia', 'TRF-777');
  await submit();
  check('liquidación registrada', filaMaria().textContent.includes('Liquidado'));
  // "Todo": todas las liquidaciones de todos los meses, con su mes
  const mesLiq = $('#liqMes').value;
  const filasDelMes = document.querySelectorAll('#liqTabla tbody tr').length;
  document.querySelector('[data-liq-modo="todo"]').click(); await wait();
  const filasTodo = () => [...document.querySelectorAll('#liqTabla tbody tr')];
  check('modo Todo: lista con columna Mes y sin selector de mes', $('#liqMesControles').hidden && $('#btnEnvioEstados').hidden && $('#liqTitulo').textContent.startsWith('Todas las liquidaciones') &&
    $('#liqTabla thead').textContent.startsWith('Mes') && filasTodo().length >= 2 && filasTodo().some(tr => tr.textContent.includes('María Gómez') && tr.textContent.includes('Liquidado')));
  const mesesTodo = filasTodo().map(tr => tr.querySelector('.liq-mes').textContent);
  check('incluye todas las del mes (y las de otros meses)', filasTodo().length >= filasDelMes && mesesTodo.length === filasTodo().length);
  set('liqEstado', 'pendientes'); await wait();
  check('filtro "Pendientes": quita las registradas', filasTodo().length > 0 && filasTodo().every(tr => !tr.textContent.includes('Liquidado')));
  // Imprimir y registrar funcionan desde Todo (la fila sabe su mes)
  const filaPendTodo = filasTodo().find(tr => tr.querySelector('[data-act="registrar-liquidacion"]'));
  const mesFilaPend = filaPendTodo.querySelector('.liq-mes').textContent;
  filaPendTodo.querySelector('[data-act="registrar-liquidacion"]').click(); await wait();
  check('registrar desde Todo usa el mes de la fila', $('#mgmtFormSub').textContent.includes(mesFilaPend));
  $('#mgmtFormCancel').click(); await wait();
  set('liqEstado', 'registradas'); await wait();
  check('filtro "Registradas"', filasTodo().length > 0 && filasTodo().every(tr => !!tr.querySelector('[data-act="anular-liquidacion"]')));
  set('liqEstado', ''); await wait();
  document.querySelector('[data-liq-modo="mes"]').click(); await wait();
  check('vuelve a "Por mes" en el mismo mes', !$('#liqMesControles').hidden && $('#liqMes').value === mesLiq && !!filaMaria());
  // Un pago nuevo después de registrar: avisa la diferencia
  $('.nav-item[data-view="cobros"]').click(); await wait();
  $('#cobrosPrev').click(); $('#cobrosPrev').click(); await wait();
  $('#cobrosCuotas [data-act="pagar"]').click(); await wait();
  set('mf-monto', '1000');
  await submit();
  $('.nav-item[data-view="liquidaciones"]').click(); await wait();
  check('avisa si cambió después de registrar', filaMaria().textContent.includes('Cambió'));
  filaMaria().querySelector('[data-act="anular-liquidacion"]').click(); await wait();
  await okNotice(); await wait(300);
  check('anular deja pendiente', filaMaria().textContent.includes('Pendiente'));

  // Un registro sigue visible aunque desaparezcan sus movimientos
  filaPedro().querySelector('[data-act="registrar-liquidacion"]').click(); await wait();
  await submit();
  check('cobro al propietario registrado', filaPedro().textContent.includes('Cobrado'));
  $('.nav-item[data-view="gastos"]').click(); await wait();
  [...document.querySelectorAll('#gastosTabla tbody tr')].find(tr => tr.textContent.includes('llave')).querySelector('[data-act="borrar-gasto"]').click(); await wait();
  await okNotice(); await wait(300);
  $('.nav-item[data-view="unidades"]').click(); await wait();
  [...document.querySelectorAll('#tableUnidades tr')].find(tr => tr.querySelector('.cell-main') && tr.querySelector('.cell-main').textContent === '101').querySelector('[data-act="editar-unidad"]').click(); await wait();
  set('mf-propietarioId', '');
  set('mf-comisionTipo', '');
  await submit();
  $('.nav-item[data-view="liquidaciones"]').click(); await wait();
  check('sin movimientos, el registro sigue visible y avisa la diferencia', !!filaPedro() && filaPedro().textContent.includes('Cobrado') && filaPedro().textContent.includes('Cambió') && !!filaPedro().querySelector('[data-act="anular-liquidacion"]'));
  // Al intentar eliminar al propietario: dice el mes y lleva a la liquidación
  $('.nav-item[data-view="propietarios"]').click(); await wait();
  [...document.querySelectorAll('#tablePropietarios tbody tr')].find(tr => tr.textContent.includes('Pedro Dueño')).querySelector('[data-act="borrar-propietario"]').click(); await wait();
  const mesNombre = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][hoy.getMonth()] + ' ' + hoy.getFullYear();
  check('eliminar propietario con liquidación: dice el mes', (noticeText() || '').includes(mesNombre) && (noticeText() || '').includes('anúlala'));
  await okNotice(); await wait(300);
  check('lleva a Liquidaciones filtrado por ese propietario', document.body.dataset.activeView === 'liquidaciones' && $('#liqPropietario').selectedOptions[0].textContent === 'Pedro Dueño' && !!filaPedro() && !filaMaria());
  filaPedro().querySelector('[data-act="anular-liquidacion"]').click(); await wait();
  await okNotice(); await wait(300);
  check('anulado, el propietario ya no tiene registros', !filaPedro());
  set('liqPropietario', ''); await wait();

  // Respaldo automático
  check('respaldo de hoy en el menú', !$('#backupStatus').hidden && $('#backupStatusText').textContent.startsWith('Hoy'));

  // ---------- Ciclo del contrato: varios inquilinos, fiador, mora ----------
  const pad2 = (n) => String(n).padStart(2, '0');
  const primerDia = (offset) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() + offset, 1); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-01'; };
  const mesVencido = hoy.getDate() > 6; // día de pago 1 + 5 días de gracia
  const hoyStr = hoy.getFullYear() + '-' + pad2(hoy.getMonth() + 1) + '-' + pad2(hoy.getDate());
  const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const inicioNuevo = new Date(hoy.getFullYear(), hoy.getMonth() - 4, 1);
  const desdeNuevo = 'desde ' + MESES[inicioNuevo.getMonth()] + ' ' + inicioNuevo.getFullYear();
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  $('[data-view="inquilinos"] [data-new="inquilino"]').click(); await wait();
  set('mf-nombre', 'Ana Rodríguez');
  set('mf-documento', '40200000004');
  await submit();
  $('.nav-item[data-view="unidades"]').click(); await wait();
  [...document.querySelectorAll('#tableUnidades tr')].find(tr => tr.textContent.includes('3B')).querySelector('[data-act="alquilar"]').click(); await wait();
  set('mf-inquilinoId', [...$('#mf-inquilinoId').options].find(o => o.textContent.startsWith('Juan')).value);
  [...document.querySelectorAll('[name="cotitulares"]')].find(x => x.parentElement.textContent.includes('Ana')).checked = true;
  set('mf-fechaInicio', primerDia(-4));
  set('mf-monto', '20000');
  set('mf-deposito', '40000');
  set('mf-moraTipo', 'porcentaje');
  set('mf-moraValor', '10');
  set('mf-moraGracia', '5');
  set('mf-fiadorNombre', 'Luis Fiador');
  await submit();
  const filaNueva = () => [...document.querySelectorAll('#tableContratos tbody tr')].find(tr => tr.textContent.includes('Ana Rodríguez') && !tr.textContent.includes('Renovado'));
  $('.nav-item[data-view="contratos"]').click(); await wait();
  check('contrato con dos inquilinos', !!filaNueva() && filaNueva().textContent.includes('y Ana Rodríguez'));
  check('depósito sin recibir', filaNueva().textContent.includes('sin recibir'));
  check('acciones secundarias en el menú ⋯', !!filaNueva().querySelector('[data-menu]') && filaNueva().querySelector('.row-menu').hidden);
  filaNueva().querySelector('[data-menu]').click(); await wait();
  check('el menú se abre', !filaNueva().querySelector('.row-menu').hidden);
  document.body.click(); await wait();

  // Recargo por mora y condonación
  $('.nav-item[data-view="cobros"]').click(); await wait();
  set('cobrosMes', primerDia(-1).slice(0, 7)); await wait();
  const filaCuota =() => [...document.querySelectorAll('#cobrosCuotas tbody tr')].find(tr => tr.textContent.includes('3B') && !tr.textContent.includes('25,000'));
  check('cuota vencida con recargo del 10%' + (filaCuota() ? '' : ' (no hay fila)'), !!filaCuota() && filaCuota().textContent.includes('22,000.00') && filaCuota().textContent.includes('incluye recargo RD$ 2,000.00'));
  filaCuota().querySelector('[data-act="condonar-recargo"]').click(); await wait();
  await okNotice(); await wait(300);
  check('recargo condonado', filaCuota().textContent.includes('recargo condonado') && !filaCuota().textContent.includes('22,000.00'));
  // Mes vencido: 2 cuotas con recargo + la condonada + la del mes pasado, que
  // vence el día 1 de este mes (con recargo pasada la gracia). La de este mes
  // todavía no vence.
  const deudaEsperada = 2 * 22000 + 20000 + (hoy.getDate() > 1 ? (mesVencido ? 22000 : 20000) : 0);
  const fmt = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2 });

  // Reportes: morosidad por antigüedad
  $('.nav-item[data-view="reportes"]').click(); await wait();
  const filaMora = (total) => [...document.querySelectorAll('#repMorosidad tbody tr')].find(tr => tr.textContent.includes('3B') && tr.textContent.includes(fmt(total)));
  check('morosidad por antigüedad con el total', !!filaMora(deudaEsperada) && filaMora(deudaEsperada).textContent.includes(desdeNuevo));
  check('tramo de más de 90 días', [...filaMora(deudaEsperada).querySelectorAll('td')][4].textContent.trim() !== '—');

  // Recordatorio (WhatsApp interceptado en la prueba)
  $('.nav-item[data-view="contratos"]').click(); await wait();
  filaNueva().querySelector('[data-act="recordar"]').click(); await wait();
  check('recordatorio con deuda y WhatsApp', $('#reminderOverlay').classList.contains('show') && $('#reminderText').value.includes(fmt(deudaEsperada)) && $('#reminderContacts').textContent.includes('+18095551234'));
  $('#reminderWhatsApp').click(); await wait(400);
  $('#reminderClose').click(); await wait();

  // Estado de cuenta del inquilino
  filaNueva().querySelector('[data-act="estado-cuenta-inquilino"]').click(); await wait(400);

  // Depósito: recibir, validar y liquidar aplicando lo retenido a la deuda
  filaNueva().querySelector('[data-act="deposito"]').click(); await wait();
  set('mf-fechaRecibido', primerDia(-4));
  await submit();
  check('depósito en custodia', filaNueva().textContent.includes('40,000.00 en custodia'));
  filaNueva().querySelector('[data-act="deposito"]').click(); await wait();
  set('mf-fechaLiquidacion', hoyStr);
  set('mf-devuelto', '10000');
  set('mf-retenido', '30000');
  await submit();
  check('pide motivo de la retención', (noticeText() || '').includes('motivo'));
  await okNotice();
  set('mf-motivo', 'Daños en la cocina');
  $('#mf-aplicarDeuda').checked = true;
  await submit();
  check('depósito liquidado', filaNueva().textContent.includes('liquidado: devuelto RD$ 10,000.00, retenido RD$ 30,000.00'));
  $('.nav-item[data-view="reportes"]').click(); await wait();
  check('lo retenido se aplicó a la deuda', !!filaMora(deudaEsperada - 30000));

  // Renovación (el apartamento ocupado impide renovar el contrato viejo)
  $('.nav-item[data-view="contratos"]').click(); await wait();
  const filaVieja = [...document.querySelectorAll('#tableContratos tbody tr')].find(tr => !tr.textContent.includes('Ana'));
  filaVieja.querySelector('[data-act="renovar"]').click(); await wait();
  await submit();
  check('no renueva si el apartamento tiene otro contrato activo', (noticeText() || '').includes('otro contrato activo'));
  await okNotice();
  $('#mgmtFormCancel').click(); await wait();
  filaNueva().querySelector('[data-act="renovar"]').click(); await wait();
  set('mf-aumento', '10');
  check('renovación calcula el aumento', $('#mf-monto').value === '22000');
  await submit();
  await okNotice();
  const filasAna = [...document.querySelectorAll('#tableContratos tbody tr')].filter(tr => tr.textContent.includes('Ana Rodríguez'));
  check('renovación crea un contrato nuevo y marca el anterior', filasAna.length === 2 && filasAna.some(tr => tr.textContent.includes('Renovación') && tr.textContent.includes('22,000.00')) && filasAna.some(tr => tr.textContent.includes('Renovado')));
  check('el nuevo no hereda el depósito ya devuelto', filasAna.find(tr => tr.textContent.includes('Renovación')).textContent.includes('sin recibir'));

  // Expediente: notas y archivos
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  [...document.querySelectorAll('#tableInquilinos [data-act="ver-inquilino"]')].find(b => b.textContent === 'Juan Pérez').click(); await wait(300);
  check('el recordatorio quedó en el seguimiento', $('#tenantDetailBody').textContent.includes('Recordatorio de pago enviado por WhatsApp'));
  $('#notaTexto').value = 'Llamó para acordar un plan de pagos';
  $('#tenantDetailBody [data-act="nota-agregar"]').click(); await wait(300);
  check('nota añadida', $('#tenantDetailBody').textContent.includes('Llamó para acordar un plan de pagos'));
  $('#tenantDetailBody [data-act="exp-adjuntar"]').click(); await wait(600);
  check('archivo adjuntado al expediente', $('#expFiles').textContent.includes('cedula-escaneada.txt'));
  check('ficha con contratos de cotitular', $('#tenantDetailBody').textContent.includes('3B'));
  $('#tenantDetailClose').click(); await wait();

  // Exportar a Excel (el diálogo de guardar se intercepta en la prueba)
  $('.nav-item[data-view="reportes"]').click(); await wait();
  $('[data-view="reportes"] [data-act="exportar-excel"]').click(); await wait(600);
  check('exporta el libro de Excel', $('#repExportStatus').textContent.includes('Guardado'));

  // Variables nuevas en el documento
  check('sugerencias con fiador y todos los inquilinos', [...$('#fieldLabelSuggestions').options].some(o => o.value === 'Nombre del fiador') && [...$('#fieldLabelSuggestions').options].some(o => o.value === 'Todos los inquilinos'));

  // Versión de la app en la marca (en la prueba Electron informa la suya;
  // con "npm start" o instalada es la del package.json).
  check('versión en la marca', /^R\d+\.\d+\.\d+$/.test($('#appVersion').textContent));

  // ---------- Pago de varios meses juntos ----------
  // Contrato original de Juan (25,000 al mes): enero a julio sin pagar.
  $('.nav-item[data-view="cobros"]').click(); await wait();
  const filaJuan = () => [...document.querySelectorAll('#cobrosCuotas tbody tr')].find(tr => tr.textContent.includes('Juan Pérez') && tr.textContent.includes('25,000'));
  // Mes vencido: la cuota de enero se cobra en febrero.
  set('cobrosMes', '2026-02'); await wait();
  filaJuan().querySelector('[data-act="pagar"]').click(); await wait();
  check('casilla de repartir marcada por defecto', $('#mf-repartir') && $('#mf-repartir').checked);
  set('mf-monto', '75000'); await wait();
  check('muestra el reparto antes de guardar', ['enero 2026 RD$ 25,000.00', 'febrero 2026 RD$ 25,000.00', 'marzo 2026 RD$ 25,000.00'].every(s => $('#pagoReparto').textContent.includes(s)));
  set('mf-referencia', 'TRX-3MESES');
  await submit(); await wait(100);
  // Desde la V19 cada mes es un pago independiente con su propio recibo.
  check('un pago por mes, con recibos consecutivos', /Se registraron 3 pagos.*enero 2026, febrero 2026 y marzo 2026/.test(noticeText() || ''));
  await okNotice();
  const filaPagoMes = () => [...document.querySelectorAll('#cobrosPagos tbody tr')].find(tr => tr.textContent.includes('TRX-3MESES') || tr.textContent.includes('MES-EDITADO'));
  check('el pago de enero en su mes, por la cuota', !!filaPagoMes() && filaPagoMes().textContent.includes('enero 2026') && filaPagoMes().textContent.includes('25,000.00') && filaJuan().textContent.includes('Pagado'));
  set('cobrosMes', '2026-03'); await wait();
  check('febrero queda pagado', filaJuan().textContent.includes('Pagado'));
  check('febrero tiene su propio pago', !!filaPagoMes() && filaPagoMes().textContent.includes('febrero 2026'));
  filaPagoMes().querySelector('[data-act="recibo"]').click(); await wait(400);
  filaPagoMes().querySelector('[data-act="editar-pago"]').click(); await wait();
  check('el pago de un mes se edita completo', !!$('#mf-monto') && $('#mf-monto').value === '25000');
  set('mf-referencia', 'MES-EDITADO');
  await submit();
  check('la edición se guarda', filaPagoMes().textContent.includes('MES-EDITADO'));
  // Se eliminan los tres pagos: los meses vuelven a quedar pendientes.
  for (const mes of ['2026-03', '2026-02', '2026-04']) {
    set('cobrosMes', mes); await wait();
    filaPagoMes().querySelector('[data-act="borrar-pago"]').click(); await wait();
    check('eliminar pide confirmar (' + mes + ')', (noticeText() || '').includes('volverán a quedar pendientes'));
    await okNotice(); await wait(300);
    check('al eliminarlo la cuota vuelve a quedar pendiente (' + mes + ')', !filaPagoMes() && filaJuan().textContent.includes('Atrasado'));
  }
  // Más dinero que deuda: avisa antes de registrarlo como adelantado
  set('cobrosMes', '2026-10'); await wait();
  filaJuan().querySelector('[data-act="pagar"]').click(); await wait();
  // Lo que se debe de septiembre en adelante depende de la fecha: se mide con un
  // monto enorme y se pagan 5,000 más de eso.
  set('mf-monto', '10000000'); await wait();
  const sobraEnorme = Number((($('#pagoReparto').textContent.match(/sobran RD\$ ([\d,]+\.\d\d)/) || [])[1] || '0').replace(/,/g, ''));
  set('mf-monto', String(Math.round((10000000 - sobraEnorme + 5000) * 100) / 100)); await wait();
  check('el reparto avisa del sobrante', $('#pagoReparto').textContent.includes('sobran RD$ 5,000.00'));
  $('#mgmtForm').requestSubmit(); await wait(300);
  check('pide confirmar el pago mayor que la deuda', (noticeText() || '').includes('sobran RD$ 5,000.00'));
  $('#noticeCancelBtn').click(); await wait();
  $('#mgmtFormCancel').click(); await wait();

  // ---------- PIN de acceso ----------
  check('sin PIN no hay botón de bloquear', $('#btnLockNow').hidden);
  $('#btnPinSettings').click(); await wait();
  $('#pinNew').value = '1234';
  $('#pinNew2').value = '4321';
  $('#pinSetupSave').click(); await wait(600);
  check('PIN: avisa si no coinciden', (noticeText() || '').includes('no coinciden'));
  await okNotice();
  $('#pinNew2').value = '1234';
  $('#pinSetupSave').click(); await wait(800);
  await okNotice();
  check('PIN guardado sin guardar el PIN en claro', !$('#btnLockNow').hidden && !localStorage.getItem('renthouse.pin').includes('1234'));
  $('#btnLockNow').click(); await wait();
  check('bloquea la aplicación', !$('#pinLock').hidden && document.querySelector('.app-shell').inert);
  $('#pinLockInput').value = '9999';
  $('#pinLockBtn').click(); await wait(800);
  check('PIN incorrecto no desbloquea', !$('#pinLock').hidden && $('#pinLockStatus').textContent.includes('incorrecto'));
  $('#pinLockInput').value = '1234';
  $('#pinLockBtn').click(); await wait(800);
  check('PIN correcto desbloquea', $('#pinLock').hidden && !document.querySelector('.app-shell').inert);
  $('#btnLockNow').click(); await wait();
  $('#pinForgot').click();
  $('#pinLockInput').value = 'una-clave-cualquiera';
  $('#pinLockBtn').click(); await wait(500);
  check('sin sesión de cuenta, la contraseña no quita el PIN', !$('#pinLock').hidden && localStorage.getItem('renthouse.pin') !== null && $('#pinLockStatus').textContent.includes('sesión'));
  $('#pinForgot').click();
  $('#pinLockInput').value = '1234';
  $('#pinLockBtn').click(); await wait(800);
  $('#btnPinSettings').click(); await wait();
  $('#pinCurrent').value = '1234';
  $('#pinRemove').click(); await wait(600);
  check('quitar el PIN desde su configuración', $('#pinLock').hidden && localStorage.getItem('renthouse.pin') === null && $('#btnLockNow').hidden);

  // ---------- Autocompletar por documento ----------
  const sug = (campo) => ($('#docsug-' + campo) || {}).textContent || '';
  // Un propietario con la cédula de un inquilino ya registrado: se rellena solo
  $('.nav-item[data-view="propietarios"]').click(); await wait();
  $('[data-view="propietarios"] [data-new="propietario"]').click(); await wait();
  set('mf-documento', '00112345673'); await wait(300);
  check('con el nombre vacío se rellena solo desde tus registros', $('#mf-nombre').value === 'Juan Pérez' && sug('documento').includes('Completado con los datos de inquilino: Juan Pérez'));
  $('#docsug-documento [data-autofill-deshacer]').click(); await wait();
  check('"Deshacer" quita lo completado', $('#mf-nombre').value === '' && sug('documento').includes('Se quitaron'));
  // Si ya hay algo escrito, no lo pisa: pregunta con un botón
  set('mf-nombre', 'Nombre escrito a mano');
  set('mf-documento', '00112345673'); await wait(400);
  check('con el nombre ya escrito, pregunta antes de reemplazarlo', $('#mf-nombre').value === 'Nombre escrito a mano' && sug('documento').includes('Registrado como inquilino: Juan Pérez') && !!$('#docsug-documento [data-autofill]'));
  $('#docsug-documento [data-autofill]').click(); await wait();
  check('"Usar sus datos" lo reemplaza', $('#mf-nombre').value === 'Juan Pérez');
  $('#mgmtFormCancel').click(); await wait();
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  $('[data-view="inquilinos"] [data-new="inquilino"]').click(); await wait();
  set('mf-documento', '00100000009'); await wait(400);
  check('cédula que no está en tus registros: lo dice', $('#mf-nombre').value === '' && sug('documento').includes('No está en tus registros. Completa los datos a mano.'));
  check('ya no existe el listado de la DGII', !document.getElementById('dgiiOverlay') && !window.rcDgii && !document.querySelector('[data-dgii-open]'));
  // Propios registros: otro inquilino con el mismo documento solo avisa
  set('mf-documento', '402-0000000-4'); await wait(300);
  check('mismo documento que otro inquilino: solo avisa', sug('documento').includes('Ya hay un inquilino con este documento: Ana Rodríguez') && !$('#docsug-documento [data-autofill]') && $('#mf-nombre').value === '');
  $('#mgmtFormCancel').click(); await wait();
  // Al editar un registro existente no aparecen avisos de "no encontrado"
  [...document.querySelectorAll('#tableInquilinos [data-act="ver-inquilino"]')].find(b => b.textContent === 'Juan Pérez').click(); await wait(300);
  $('#tenantDetailEdit').click(); await wait(400);
  check('al editar un registro no muestra avisos de autocompletar', sug('documento') === '');
  $('#mgmtFormCancel').click(); await wait();
  $('#tenantDetailClose').click(); await wait();
  // Un inquilino que pasa a ser propietario: se rellenan sus datos
  $('.nav-item[data-view="propietarios"]').click(); await wait();
  $('[data-view="propietarios"] [data-new="propietario"]').click(); await wait();
  set('mf-documento', '00112345673'); await wait(300);
  check('documento de un inquilino: se rellenan nombre y teléfono', sug('documento').includes('Completado con los datos de inquilino: Juan Pérez') && $('#mf-nombre').value === 'Juan Pérez' && $('#mf-telefono').value === '809-555-1234');
  $('#mgmtFormCancel').click(); await wait();
  // Fiador que ya es inquilino (si el contrato ya tenía fiador, pregunta antes)
  $('.nav-item[data-view="contratos"]').click(); await wait();
  document.querySelector('#tableContratos [data-act="editar-contrato"]').click(); await wait();
  set('mf-fiadorDocumento', '40200000004'); await wait(300);
  if ($('#docsug-fiadorDocumento [data-autofill]')) { $('#docsug-fiadorDocumento [data-autofill]').click(); await wait(); }
  check('fiador que ya es inquilino: se usan sus datos', $('#mf-fiadorNombre').value === 'Ana Rodríguez' && sug('fiadorDocumento').includes('Ana Rodríguez'));
  $('#mgmtFormCancel').click(); await wait();

  // ---------- Verificación con la JCE (Didit simulado) ----------
  const jce = (campo) => ($('#docjce-' + campo) || {}).textContent || '';
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  $('[data-view="inquilinos"] [data-new="inquilino"]').click(); await wait();
  set('mf-documento', '00100000009'); await wait(400);
  check('JCE sin configurar: ofrece configurarla', jce('documento').includes('Configurar verificación con la JCE'));
  $('#docjce-documento [data-didit-open]').click(); await wait(700);
  check('ventana de Didit sin configurar', $('#diditOverlay').classList.contains('show') && $('#diditStatus').textContent.includes('Sin configurar'));
  $('#diditKey').value = 'clave-mala-123';
  $('#diditSave').click(); await wait(500);
  check('clave guardada', $('#diditStatus').textContent.includes('Configurado'));
  check('al guardar prueba la clave y explica que no la reconoce', $('#diditPrueba').textContent.includes('no reconoce la clave'));
  $('#diditClose').click(); await wait(300);
  check('con clave: botón "Verificar con la JCE" (no consulta sola)', !!$('#docjce-documento [data-jce-verify]') && jce('documento').includes('Usa 1 consulta'));
  $('#docjce-documento [data-jce-verify]').click(); await wait(500);
  check('clave no reconocida: lo explica al verificar', jce('documento').includes('no reconoce la clave'));
  // Caso real: cuenta sin la primera recarga de saldo (403)
  $('[data-view="configuracion"] [data-didit-open]').click(); await wait(300);
  $('#diditKey').value = '  "clave-sin-saldo-123"  ';
  $('#diditSave').click(); await wait(500);
  check('cuenta sin recarga: explica que hay que recargar saldo', $('#diditPrueba').textContent.includes('recargues saldo por primera vez') && $('#diditPrueba').classList.contains('error'));
  $('#diditTest').click(); await wait(400);
  check('"Probar clave" repite la comprobación', $('#diditPrueba').textContent.includes('recargues saldo'));
  // Clave sin permiso para este servicio (403 genérico)
  $('#diditKey').value = 'clave-sin-permiso-123';
  $('#diditSave').click(); await wait(500);
  check('clave sin permiso: explica las causas y qué revisar', $('#diditPrueba').textContent.includes('no le permite verificar cédulas') &&
    $('#diditPrueba').textContent.includes('sandbox') && $('#diditPrueba').textContent.includes('soporte'));
  $('#diditKey').value = 'clave-buena-123456';
  $('#diditSave').click(); await wait(500);
  check('clave buena: confirma que funciona', $('#diditPrueba').textContent.includes('La clave funciona') && $('#diditPrueba').classList.contains('ok'));
  $('#diditClose').click(); await wait(300);
  $('#docjce-documento [data-jce-verify]').click(); await wait(600);
  check('JCE confirma la cédula', jce('documento').includes('La JCE confirma que esta cédula existe'));
  check('si la JCE devuelve el nombre, se rellena solo', $('#mf-nombre').value === 'Pedro Pablo Gomez' && sug('documento').includes('Completado con los datos de JCE'));
  set('mf-documento', '00100000017'); await wait(400);
  check('otra cédula: borra el nombre anterior y vuelve a ofrecer verificar', $('#mf-nombre').value === '' && !!$('#docjce-documento [data-jce-verify]'));
  $('#docjce-documento [data-jce-verify]').click(); await wait(600);
  check('JCE no encuentra la cédula: lo avisa', jce('documento').includes('La JCE no encontró esta cédula'));
  set('mf-documento', '00100000009'); await wait(500);
  check('cédula ya verificada: muestra el resultado sin consultar otra vez', jce('documento').includes('La JCE confirma') && jce('documento').includes('Verificada') && !$('#docjce-documento [data-jce-verify]'));
  $('#mgmtFormCancel').click(); await wait();

  // ---------- Menú recortado ----------
  const ancho = () => document.querySelector('.side-nav').getBoundingClientRect().width;
  // La ventana de la prueba está oculta y Electron frena ahí las transiciones.
  const sinAnimacion = document.createElement('style');
  sinAnimacion.textContent = '.app-shell{transition:none !important}';
  document.head.appendChild(sinAnimacion);
  check('menú completo por defecto', ancho() > 200 && $('#btnNavToggle').getAttribute('aria-pressed') === 'false');
  $('#btnNavToggle').click(); await wait(400);
  const etiqueta = document.querySelector('.nav-item[data-view="cobros"] > span');
  check('recortado: solo íconos, sin ocultarse (ancho ' + Math.round(ancho()) + ', etiqueta ' + getComputedStyle(etiqueta).display + ')', document.documentElement.classList.contains('nav-collapsed') && ancho() > 50 && ancho() < 80 && getComputedStyle(etiqueta).display === 'none');
  check('recortado: los íconos conservan su nombre como tooltip', document.querySelector('.nav-item[data-view="cobros"]').title === 'Cobros');
  const alerta = $('[data-count="atrasados"]');
  check('recortado: el aviso de atrasados sigue visible', !alerta.textContent || getComputedStyle(alerta).display !== 'none');
  check('recortado: se recuerda', localStorage.getItem('renthouse.menuRecortado') === '1' && $('#btnNavToggle').getAttribute('aria-pressed') === 'true');
  $('#btnNavToggle').click(); await wait(400);
  check('vuelve al menú completo (ancho ' + Math.round(ancho()) + ')', !document.documentElement.classList.contains('nav-collapsed') && ancho() > 200 && localStorage.getItem('renthouse.menuRecortado') === '0');

  // ---------- Animaciones y barra del menú ----------
  sinAnimacion.remove();
  check('el menú lateral no muestra barra de desplazamiento', getComputedStyle(document.querySelector('.side-nav')).scrollbarWidth === 'none');
  $('.nav-item[data-view="contratos"]').click(); await wait(50);
  check('al cambiar de vista se anima la entrada', document.querySelector('.view[data-view="contratos"]').classList.contains('view-enter') && document.getAnimations().length > 0);
  await wait(1500);
  const tarjeta = document.querySelector('.view[data-view="contratos"] .mgmt-card');
  check('al terminar no queda ningún transform (los menús ⋯ se ubican bien)', !document.querySelector('.view-enter') && getComputedStyle(tarjeta).transform === 'none');
  const filaMenu = document.querySelector('#tableContratos tbody tr');
  filaMenu.querySelector('[data-menu]').click(); await wait(300);
  const rBtn = filaMenu.querySelector('[data-menu]').getBoundingClientRect();
  const rMenu = filaMenu.querySelector('.row-menu').getBoundingClientRect();
  check('el menú ⋯ se abre junto a su botón', Math.abs(rMenu.right - rBtn.right) < 2 && rMenu.top >= rBtn.bottom - 1 && rMenu.top < rBtn.bottom + 12);
  document.body.click();

  // ---------- Configuración ----------
  check('la barra superior ya no tiene tema ni actualizaciones', !document.querySelector('.topbar [data-ap], .topbar #btnCheckUpdates'));
  $('.nav-item[data-view="configuracion"]').click(); await wait(500);
  const cfg = (sel) => document.querySelector('[data-view="configuracion"] ' + sel);
  check('configuración reúne tema, actualizaciones, respaldos, PIN e integraciones',
    ['[data-ap="tema"]', '#btnCheckUpdates', '#btnExportData', '#btnImportData', '#btnPinSettings', '[data-didit-open]'].every(s => !!cfg(s)));
  check('muestra el estado de cada cosa', $('#cfgDidit').textContent.includes('Activada') &&
    $('#cfgRespaldo').textContent.includes('Último') && $('#cfgCarpeta').textContent.includes('trabajo') && $('#cfgPin').textContent.includes('Desactivado'));
  // Apariencia
  const html = document.documentElement;
  const ap = (clave, valor) => cfg('[data-ap="' + clave + '"][data-valor="' + valor + '"]');
  const temaAntes = html.getAttribute('data-theme');
  ap('tema', temaAntes === 'light' ? 'dark' : 'light').click(); await wait(300);
  check('cambia el tema', html.getAttribute('data-theme') !== temaAntes && ap('tema', html.getAttribute('data-theme')).classList.contains('active'));
  ap('tema', 'system').click(); await wait(300);
  check('tema "Sistema" sigue a Windows', localStorage.getItem('redactorContratos.tema') === 'system' &&
    html.getAttribute('data-theme') === (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  const acentoAntes = getComputedStyle(html).getPropertyValue('--accent').trim();
  ap('acento', 'vino').click(); await wait(300);
  check('cambia el color de acento', html.dataset.acento === 'vino' && getComputedStyle(html).getPropertyValue('--accent').trim() !== acentoAntes &&
    ap('acento', 'vino').classList.contains('active') && $('#cfgAcentoNombre').textContent.includes('Vino'));
  const dpr = window.devicePixelRatio;
  ap('escala', '1.25').click(); await wait(400);
  check('agranda la interfaz', Math.abs(window.devicePixelRatio / dpr - 1.25) < 0.05);
  ap('densidad', 'compacta').click(); await wait(200);
  const celda = document.querySelector('.data-table td');
  check('densidad compacta', html.classList.contains('densidad-compacta') && (!celda || parseFloat(getComputedStyle(celda).paddingTop) <= 6));
  ap('fuente', 'serif').click(); await wait(200);
  check('cambia la fuente de la interfaz', getComputedStyle(document.body).fontFamily.includes('Source Serif'));
  ap('animaciones', 'no').click(); await wait(200);
  check('reduce las animaciones', html.classList.contains('sin-animaciones') && getComputedStyle(cfg('.seg-tab')).transitionDuration === '0s');
  const guardada = JSON.parse(localStorage.getItem('renthouse.apariencia'));
  check('la apariencia se guarda en este equipo', guardada.acento === 'vino' && guardada.escala === '1.25' && guardada.densidad === 'compacta' && guardada.fuente === 'serif' && guardada.animaciones === 'no');
  cfg('[data-ap-reset]').click(); await wait(400);
  check('"Restablecer" vuelve a la apariencia original', html.getAttribute('data-theme') === 'dark' && html.dataset.acento === 'azul' &&
    !html.classList.contains('densidad-compacta') && !html.classList.contains('sin-animaciones') && Math.abs(window.devicePixelRatio - dpr) < 0.05 &&
    ap('tema', 'dark').classList.contains('active'));
  if (temaAntes === 'light') { ap('tema', 'light').click(); await wait(300); }
  // Menú
  cfg('[data-cfg-menu="recortado"]').click(); await wait(300);
  check('recorta el menú desde configuración', document.documentElement.classList.contains('nav-collapsed') && cfg('[data-cfg-menu="recortado"]').classList.contains('active'));
  cfg('[data-cfg-menu="completo"]').click(); await wait(300);
  check('y lo vuelve a mostrar completo', !document.documentElement.classList.contains('nav-collapsed'));
  // Ajustes que se guardan con los datos
  const ajustar = async (clave, valor) => {
    const el = cfg('[data-ajuste="' + clave + '"]');
    el.value = valor;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(300);
  };
  await ajustar('despacho', 'Bufete Prueba SRL');
  check('avisa que se guardó', $('#cfgGuardado').textContent.includes('Guardado'));
  await ajustar('despachoTelefono', '809-555-0000');
  await ajustar('firma', 'Lic. Prueba');
  await ajustar('moneda', 'US$');
  await ajustar('diaPago', '5');
  await ajustar('duracionMeses', '6');
  await ajustar('moraTipo', 'porcentaje');
  await ajustar('moraValor', '3');
  await ajustar('papel', 'A4');
  await ajustar('diaPago', '45');
  check('rechaza valores fuera de rango', (noticeText() || '').includes('entre 1 y 31'));
  await okNotice(); await wait(300);
  check('y conserva el valor anterior', cfg('[data-ajuste="diaPago"]').value === '5');
  check('el papel del redactor sigue el ajuste', $('#paperSizeSelect').value === 'A4');
  // Los valores predeterminados llegan al crear un contrato
  $('.nav-item[data-view="contratos"]').click(); await wait();
  $('[data-view="contratos"] [data-new="contrato"]').click(); await wait();
  set('mf-fechaInicio', '2027-01-01');
  check('contrato nuevo con los valores predeterminados', $('#mf-moneda').value === 'US$' && $('#mf-diaPago').value === '5' &&
    $('#mf-moraTipo').value === 'porcentaje' && $('#mf-moraValor').value === '3' && $('#mf-fechaFin').value === '2027-06-30');
  $('#mgmtFormCancel').click(); await wait();
  // Recibo con el despacho y el papel configurados (se revisa en run.js)
  $('.nav-item[data-view="cobros"]').click(); await wait();
  set('cobrosMes', mesActual); await wait();
  $('#cobrosPagos [data-act="recibo"]').click(); await wait(400);
  // Datos para la concordancia en los documentos: sexo, estado civil, abogado
  const editarInquilino = async (nombre, datos) => {
    $('.nav-item[data-view="inquilinos"]').click(); await wait();
    [...document.querySelectorAll('#tableInquilinos [data-act="ver-inquilino"]')].find(b => b.textContent === nombre).click(); await wait();
    $('#tenantDetailEdit').click(); await wait();
    Object.entries(datos).forEach(([k, v]) => set('mf-' + k, v));
    await submit();
    if ($('#tenantDetailOverlay').classList.contains('show')) { $('#tenantDetailClose').click(); await wait(); }
  };
  await editarInquilino('Juan Pérez', { sexo:'M', estadoCivil:'Casado/a' });
  await editarInquilino('Ana Rodríguez', { sexo:'F', nacionalidad:'Dominicana', estadoCivil:'Casado/a' });
  $('.nav-item[data-view="propietarios"]').click(); await wait();
  [...document.querySelectorAll('#tablePropietarios tbody tr')].find(tr => tr.textContent.includes('María Gómez')).querySelector('[data-act="editar-propietario"]').click(); await wait();
  check('propietario: persona o empresa y representante', [...$('#mf-sexo').options].map(o => o.value).join(',') === ',M,F,E' && !!$('#mf-representante'));
  set('mf-sexo', 'F');
  await submit();
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  [['abogadoNombre', 'Carmen Díaz'], ['abogadoSexo', 'F'], ['abogadoCedula', '001-0000001-2'], ['abogadoMatricula', '1234-567-89'], ['abogadoDomicilio', 'Av. Lincoln 100, Santo Domingo']].forEach(([k, v]) => {
    const el = document.querySelector('[data-ajuste="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('change', { bubbles:true }));
  });
  await wait(400);

  // Recordatorio con la firma configurada
  $('.nav-item[data-view="contratos"]').click(); await wait();
  const conDeuda = [...document.querySelectorAll('#tableContratos [data-act="recordar"]')][0];
  conDeuda.click(); await wait(300);
  check('recordatorio con la firma y el teléfono del despacho', $('#reminderText').value.includes('Lic. Prueba') && $('#reminderText').value.includes('Tel. 809-555-0000'));
  $('#reminderClose').click(); await wait();

  // ---------- Casos de cobro y desalojo ----------
  const diaStr = (n) => { const d = new Date(); d.setDate(d.getDate() + (n || 0)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const filaDeudor = conDeuda.closest('tr');
  const deudor = filaDeudor.querySelector('[data-act="ver-inquilino"]').textContent;
  check('contrato con atraso: "Abrir caso de cobro…" en su menú', !!filaDeudor.querySelector('.row-menu [data-act="abrir-caso"]'));
  filaDeudor.querySelector('.row-menu [data-act="abrir-caso"]').click(); await wait(300);
  const opcionesProceso = () => [...$('#mf-tipo').options].map(o => o.value);
  check('desde un contrato se elige el proceso (solo los de un contrato)', $('#mgmtFormTitle').textContent === 'Nuevo caso' && $('#mf-tipo').value === 'cobro-desalojo' &&
    ['desahucio', 'embargo-conservatorio', 'deposito', 'cheque', 'cobro-pesos'].every(v => opcionesProceso().includes(v)) && !opcionesProceso().includes('transferencia') && !opcionesProceso().includes('intrusos'));
  await submit(); await wait(200);
  check('formulario del caso con el contrato elegido', $('#mgmtFormTitle').textContent === 'Nuevo caso: Cobro de alquileres y desalojo' && $('#mf-contratoId').selectedOptions[0].textContent.includes(deudor) && $('#mf-contratoId').selectedOptions[0].textContent.includes('debe'));
  set('mf-tribunal', 'Juzgado de Paz de la Primera Circunscripción');
  set('mf-numeroExpediente', '034-2026-00123');
  set('mf-alguacil', 'Pedro Ministerial');
  await submit(); await wait(300);
  const casoTxt = () => $('#casoBody').textContent;
  check('al crearlo se abre la ficha del caso', $('#casoOverlay').classList.contains('show') && casoTxt().includes(deudor) && casoTxt().includes('034-2026-00123'));
  check('empieza en "Intimación de pago" con 5 requisitos', $('.caso-etapas li.actual').textContent.includes('Intimación') && document.querySelectorAll('.caso-reqs li').length === 5 && casoTxt().includes('0/5'));
  check('el historial anota la deuda al abrir', casoTxt().includes('Caso abierto: Cobro de alquileres y desalojo. Deuda: RD$'));
  document.querySelector('.caso-reqs input[type="checkbox"]').click(); await wait(300);
  check('marcar un requisito', casoTxt().includes('1/5') && document.querySelector('.caso-reqs li').classList.contains('hecho'));
  $('#casoReqTexto').value = 'Copia de la cédula del inquilino';
  document.querySelector('[data-act="caso-req-agregar"]').click(); await wait(300);
  check('añadir un requisito propio', document.querySelectorAll('.caso-reqs li').length === 6 && casoTxt().includes('Copia de la cédula del inquilino'));
  // Pasar a la demanda y agendar la audiencia
  document.querySelector('.caso-etapas [data-id="demanda"]').click(); await wait(300);
  check('pasar de etapa pide el detalle y la próxima fecha', $('#mgmtFormTitle').textContent === 'Pasar a: Demanda' && $('#mf-proxTipo').value === 'audiencia');
  set('mf-nota', 'Demanda depositada.');
  set('mf-proxFecha', diaStr(2));
  set('mf-proxHora', '09:30');
  set('mf-proxTitulo', 'Audiencia de conocimiento');
  await submit(); await wait(300);
  check('etapa actual: Demanda, con su anotación', $('.caso-etapas li.actual').textContent.includes('Demanda') && document.querySelectorAll('.caso-etapas li.hecha').length === 1 && casoTxt().includes('Etapa: Demanda. Demanda depositada.'));
  check('la audiencia queda en las fechas del caso', casoTxt().includes('Audiencia de conocimiento') && casoTxt().includes('09:30'));
  // Acto con los datos del caso
  const campoHtml = (l) => '<span class="campo" contenteditable="false" data-label="' + l + '" data-value="">[' + l + ']</span>';
  const camposNuevos = ['Generales del inquilino', 'Tratamiento del inquilino', 'El inquilino', 'Domiciliado (inquilino)', 'Nacionalidad del inquilino', 'Estado civil del inquilino',
    'Todos los inquilinos', 'Generales del propietario', 'El arrendador', 'Generales del abogado', 'Tratamiento del abogado', 'Matrícula del abogado',
    'Inquilino: obligado/obligada', 'Propietario: obligado/obligada', 'Fiador: obligado/obligada', 'Fecha de inicio en letras', 'Fecha de hoy en letras', 'Duración en letras',
    'Día de pago en letras', 'Moneda', 'Tipo de inmueble', 'Nombre del inquilino en mayúsculas', 'Campo inventado/sin persona'];
  window.rcEditor.loadHtml(camposNuevos.map(l => '<p>' + campoHtml(l) + '</p>').join('') + '<p>Intimamos a <span class="campo" contenteditable="false" data-label="Nombre del inquilino" data-value="">[Nombre del inquilino]</span> a pagar <span class="campo" contenteditable="false" data-label="Deuda en letras" data-value="">[Deuda en letras]</span> por <span class="campo" contenteditable="false" data-label="Meses adeudados" data-value="">[Meses adeudados]</span> (<span class="campo" contenteditable="false" data-label="Detalle de la deuda" data-value="">[Detalle de la deuda]</span>). Tribunal: <span class="campo" contenteditable="false" data-label="Juzgado" data-value="">[Juzgado]</span>, expediente <span class="campo" contenteditable="false" data-label="Número de expediente" data-value="">[Número de expediente]</span>. Alquiler: <span class="campo" contenteditable="false" data-label="Monto del alquiler en letras" data-value="">[x]</span>.</p>');
  $('#casoRedactar').click(); await wait(400);
  check('"Redactar acto" abre el selector de modelos del caso', $('#templatePickerOverlay').classList.contains('show') && $('#templatePickerSub').textContent.startsWith('Acto del caso de'));
  document.querySelector('[data-pick="current"]').click(); await wait(500);
  const valorCampo = (label) => ($('#editor .campo[data-label="' + label + '"]') || {}).textContent || '';
  check('el acto se rellena con la deuda en letras', /^[A-ZÁÉÍÓÚÑ ]+ PESOS DOMINICANOS( CON \d\d\/100)? \(RD\$[\d,]+\.\d\d\)$/.test(valorCampo('Deuda en letras')));
  check('y con meses, tribunal (por alias) y expediente', /\d+ mes/.test(valorCampo('Meses adeudados')) && valorCampo('Detalle de la deuda').length > 4 &&
    valorCampo('Juzgado') === 'Juzgado de Paz de la Primera Circunscripción' && valorCampo('Número de expediente') === '034-2026-00123');
  check('monto en letras correcto', valorCampo('Monto del alquiler en letras') === 'VEINTE MIL PESOS DOMINICANOS (RD$20,000.00)');
  // Concordancia de género: singular o plural según los inquilinos del contrato
  const varios = valorCampo('Todos los inquilinos').includes(' y ');
  const vc = valorCampo;
  check('tratamiento y rol del inquilino concuerdan (' + vc('Tratamiento del inquilino') + ')', varios
    ? vc('Tratamiento del inquilino') === 'los señores' && vc('El inquilino') === 'los inquilinos' && vc('Domiciliado (inquilino)') === 'domiciliados' && vc('Inquilino: obligado/obligada') === 'obligados'
    : vc('Tratamiento del inquilino') === 'el señor' && vc('El inquilino') === 'el inquilino' && vc('Domiciliado (inquilino)') === 'domiciliado' && vc('Inquilino: obligado/obligada') === 'obligado');
  check('nacionalidad y estado civil en su género (' + vc('Nacionalidad del inquilino') + ', ' + vc('Estado civil del inquilino') + ')', varios
    ? vc('Nacionalidad del inquilino') === 'dominicanos' && vc('Estado civil del inquilino') === 'casados'
    : vc('Nacionalidad del inquilino') === 'dominicano' && vc('Estado civil del inquilino') === 'casado');
  check('generales del inquilino', /^el señor JUAN PÉREZ, dominicano, mayor de edad, casado, .*portador de la cédula de identidad y electoral No\. 001-?1234567-?3/.test(vc('Generales del inquilino')) &&
    (!varios || /; y la señora ANA RODRÍGUEZ, dominicana, mayor de edad, casada/.test(vc('Generales del inquilino'))));
  check('propietaria: generales y "la arrendadora"', vc('Generales del propietario').startsWith('la señora MARÍA GÓMEZ') && vc('El arrendador') === 'la arrendadora' && vc('Propietario: obligado/obligada') === 'obligada');
  check('abogada desde Configuración', vc('Generales del abogado') === 'la Licenciada CARMEN DÍAZ, abogada de los tribunales de la República, portadora de la cédula de identidad y electoral No. 001-0000001-2, matriculada en el Colegio de Abogados de la República Dominicana con el No. 1234-567-89, con estudio profesional abierto en Av. Lincoln 100, Santo Domingo' &&
    vc('Tratamiento del abogado') === 'la Licda.' && vc('Matrícula del abogado') === '1234-567-89');
  check('sin fiador o sin su sexo: el campo queda pendiente', $('#editor .campo[data-label="Fiador: obligado/obligada"]').getAttribute('data-value') === '');
  check('campo libre sin persona conocida: pendiente', $('#editor .campo[data-label="Campo inventado/sin persona"]').getAttribute('data-value') === '');
  check('fechas y plazos en letras', /^(a los [a-záéíóúñ ]+ \(\d+\) días|al primer \(1er\.\) día) del mes de [a-z]+ del año dos mil [a-záéíóúñ ]+ \(\d{4}\)$/.test(vc('Fecha de hoy en letras')) &&
    /^(a los|al primer)/.test(vc('Fecha de inicio en letras')) && /^[a-záéíóúñ ]+ \(\d+\) (año|años|mes|meses)$/.test(vc('Duración en letras')) && /\(\d+(ro\.)?\)$/.test(vc('Día de pago en letras')));
  check('moneda, tipo de inmueble y nombre en mayúsculas', vc('Moneda') === 'pesos dominicanos' && vc('Tipo de inmueble') === 'apartamento' && vc('Nombre del inquilino en mayúsculas') === 'JUAN PÉREZ');
  check('el acto no se asocia al documento del contrato', $('#contractLinkBar').hidden && $('#baseName').value.startsWith('acto_'));
  // Contratos y ficha del inquilino muestran el caso
  $('.nav-item[data-view="contratos"]').click(); await wait();
  const filaCaso = [...document.querySelectorAll('#tableContratos tbody tr')].find(tr => tr.textContent.includes('En caso: Demanda'));
  check('el contrato indica la etapa del caso', !!filaCaso && !!filaCaso.querySelector('.row-menu [data-act="ver-caso"]') && !!filaCaso.querySelector('.row-menu [data-act="abrir-caso"]'));

  // ---------- Clientes y otros procesos ----------
  $('.nav-item[data-view="clientes"]').click(); await wait();
  check('Clientes: vacío, ofrece crear', $('#tableClientes').textContent.includes('Todavía no hay clientes'));
  $('[data-view="clientes"] [data-new="cliente"]').click(); await wait();
  set('mf-nombre', 'Rosa Herrera'); set('mf-sexo', 'F'); set('mf-telefono', '809-555-2222'); set('mf-direccion', 'Calle 8, Santiago');
  await submit();
  const filaRosa = () => [...document.querySelectorAll('#tableClientes tbody tr')].find(tr => tr.textContent.includes('Rosa Herrera'));
  check('cliente creado', !!filaRosa() && filaRosa().textContent.includes('Ninguno'));
  filaRosa().querySelector('[data-act="caso-cliente"]').click(); await wait();
  check('desde un cliente: solo procesos de clientes', opcionesProceso().includes('herederos') && opcionesProceso().includes('cheque') && !opcionesProceso().includes('desahucio') && !opcionesProceso().includes('cobro-desalojo'));
  set('mf-tipo', 'herederos'); await submit(); await wait(200);
  check('formulario propio del proceso', $('#mgmtFormTitle').textContent === 'Nuevo caso: Determinación de herederos y partición' && !$('#mf-contratoId') &&
    $('#mf-clienteId').selectedOptions[0].textContent === 'Rosa Herrera' && !!$('#mf-inmueble') && !$('#mf-monto'));
  set('mf-inmueble', 'Parcela 123, D.C. 5, Santiago'); set('mf-tribunal', 'Tribunal de Tierras de Santiago');
  await submit(); await wait(300);
  check('ficha con las etapas y requisitos del proceso', $('#casoOverlay').classList.contains('show') && $('.caso-etapas li.actual').textContent.includes('Documentos') &&
    document.querySelectorAll('.caso-etapas li').length === 6 && casoTxt().includes('Acta de defunción') && casoTxt().includes('Parcela 123') && casoTxt().includes('Rosa Herrera'));
  document.querySelector('.caso-etapas [data-id="declaracion-sucesoral"]').click(); await wait();
  check('pasar de etapa con su nombre', $('#mgmtFormTitle').textContent === 'Pasar a: Declaración sucesoral (DGII)');
  await submit(); await wait(300);
  check('etapa actual del proceso', $('.caso-etapas li.actual').textContent.includes('Declaración sucesoral'));
  // Contrato de servicios y honorarios del caso
  check('el caso trae su contrato y honorarios', casoTxt().includes('Contrato y honorarios') && casoTxt().includes('Sin redactar') && casoTxt().includes('Honorarios sin acordar'));
  document.querySelector('#casoBody [data-act="caso-honorarios"]').click(); await wait();
  set('mf-tipo', 'fijo'); set('mf-monto', '50000'); set('mf-moneda', 'RD$');
  await submit(); await wait(300);
  check('honorarios fijos acordados', casoTxt().includes('RD$ 50,000.00') && casoTxt().includes('pendiente RD$ 50,000.00'));
  document.querySelector('#casoBody [data-act="caso-pago-honorarios"]').click(); await wait();
  check('el pago propone lo pendiente', $('#mf-monto').value === '50000');
  set('mf-monto', '20000'); set('mf-nota', 'Anticipo');
  await submit(); await wait(300);
  check('pago de honorarios con recibo y saldo', casoTxt().includes('Recibo No. 0000') && casoTxt().includes('pendiente RD$ 30,000.00') && casoTxt().includes('Pago de honorarios: RD$ 20,000.00 (Anticipo)'));
  document.querySelector('#casoBody [data-act="caso-recibo-honorarios"]').click(); await wait(400);
  // Redactar el contrato de servicios: misma barra del redactor que los contratos de alquiler
  document.querySelector('#casoBody [data-act="caso-contrato"]').click(); await wait(400);
  check('redactar el contrato de servicios abre el selector de modelos', $('#templatePickerOverlay').classList.contains('show') && $('#templatePickerSub').textContent.startsWith('Contrato de servicios de Rosa Herrera'));
  document.querySelector('[data-pick="blank"]').click(); await wait(300);
  if ((noticeText() || '').includes('reemplazará')) { await okNotice(); await wait(400); }
  check('barra del redactor vinculada al caso', !$('#contractLinkBar').hidden && $('#contractLinkText').textContent.startsWith('Contrato de servicios: Rosa Herrera') && $('#baseName').value.startsWith('contrato_servicios_Rosa_Herrera'));
  window.rcEditor.loadHtml('<p>' + ['Generales del cliente', 'Honorarios', 'Honorarios en letras'].map(campoHtml).join(' — ') + '</p>');
  $('#btnLinkFill').click(); await wait(300); await okNotice();
  check('el contrato se rellena con los honorarios', valorCampo('Honorarios') === 'RD$ 50,000.00' && valorCampo('Honorarios en letras') === 'CINCUENTA MIL PESOS DOMINICANOS (RD$50,000.00)' && valorCampo('Generales del cliente').startsWith('la señora ROSA HERRERA'));
  $('#btnLinkSave').click(); await wait(300);
  for (let i = 0; i < 40 && !$('#saveStatus').textContent.includes('PDF'); i++) await wait(100);
  check('guardado en el caso y su PDF en el expediente de la clienta', $('#saveStatus').textContent.includes('Contrato de servicios guardado') && $('#saveStatus').textContent.includes('PDF en el expediente'));
  $('#btnLinkClose').click(); await wait();
  $('.nav-item[data-view="casos"]').click(); await wait();
  [...document.querySelectorAll('#tableCasos tbody tr')].find(tr => tr.textContent.includes('Rosa Herrera')).querySelector('[data-act="ver-caso"]').click(); await wait(300);
  check('el caso muestra el contrato redactado', casoTxt().includes('Redactado') && casoTxt().includes('sin firmar') && !!$('#casoBody [data-act="caso-contrato-pdf"]'));
  document.querySelector('#casoBody [data-act="caso-subir-firmado"]').click(); await wait(800);
  check('contrato de servicios firmado', casoTxt().includes('Firmado ✓') && casoTxt().includes('Contrato de servicios firmado subido'));
  // Acto del caso de un cliente: se rellenan los datos del cliente y del caso, no los de un contrato
  window.rcEditor.loadHtml('<p>' + ['Generales del cliente', 'Inmueble del caso', 'Cliente: requeriente/requeriente', 'Nombre del inquilino'].map(campoHtml).join(' ') + '</p>');
  $('#casoRedactar').click(); await wait(400);
  check('"Redactar acto" también para clientes', $('#templatePickerOverlay').classList.contains('show') && $('#templatePickerSub').textContent.includes('Rosa Herrera'));
  document.querySelector('[data-pick="current"]').click(); await wait(500);
  check('acto con los datos del cliente y del caso', valorCampo('Generales del cliente') === 'la señora ROSA HERRERA, mayor de edad, domiciliada y residente en Calle 8, Santiago' &&
    valorCampo('Inmueble del caso') === 'Parcela 123, D.C. 5, Santiago' && $('#editor .campo[data-label="Nombre del inquilino"]').getAttribute('data-value') === '');
  // Cheque sin fondos desde Casos: cliente, contraparte y monto
  $('.nav-item[data-view="casos"]').click(); await wait();
  $('[data-view="casos"] [data-new="caso"]').click(); await wait();
  set('mf-tipo', 'cheque'); await submit(); await wait(200);
  check('proceso de contrato o cliente: ofrece los dos', !!$('#mf-contratoId') && !!$('#mf-clienteId') && !!$('#mf-monto') && !!$('#mf-contraparte'));
  await submit(); await wait(200);
  check('pide el contrato o el cliente', (noticeText() || '').includes('Elige el contrato o el cliente'));
  await okNotice();
  set('mf-clienteId', [...$('#mf-clienteId').options].find(o => o.textContent === 'Rosa Herrera').value);
  set('mf-contraparte', 'Carlos Méndez'); set('mf-monto', '15000');
  await submit(); await wait(300);
  check('cheque sin fondos: sus etapas', $('.caso-etapas li.actual').textContent.includes('Protesto') && casoTxt().includes('Carlos Méndez'));
  $('#casoClose').click(); await wait();
  set('filterCasosTipo', 'cheque'); await wait();
  const filasCasos = () => [...document.querySelectorAll('#tableCasos tbody tr')];
  check('filtro por proceso y monto reclamado', filasCasos().length === 1 && filasCasos()[0].textContent.includes('Rosa Herrera vs. Carlos Méndez') &&
    filasCasos()[0].textContent.includes('15,000.00') && filasCasos()[0].textContent.includes('Reclamado'));
  set('filterCasosTipo', ''); await wait();
  $('.nav-item[data-view="clientes"]').click(); await wait();
  check('el cliente muestra sus casos abiertos y lo que debe de honorarios', filaRosa().textContent.includes('2 abiertos') && filaRosa().textContent.includes('30,000.00'));
  filaRosa().querySelector('.row-menu [data-act="borrar-cliente"]').click(); await wait();
  check('no se elimina un cliente con casos', (noticeText() || '').includes('2 casos'));
  await okNotice();
  check('contador de casos abiertos en el menú (desalojo, herencia y cheque)', $('[data-count="casosAbiertos"]').textContent === '3');
  // Resumen: la audiencia de los próximos días
  $('.nav-item[data-view="resumen"]').click(); await wait();
  check('el Resumen avisa de la audiencia', $('#dashAlerts').textContent.includes('Audiencia de conocimiento') && $('#dashAlerts').textContent.includes('En 2 días'));
  // Vista Casos
  $('.nav-item[data-view="casos"]').click(); await wait();
  check('lista de casos con etapa y próxima fecha', $('#tableCasos').textContent.includes(deudor) && $('#tableCasos').textContent.includes('Demanda') && $('#tableCasos').textContent.includes('Audiencia de conocimiento'));

  // ---------- Agenda ----------
  $('.nav-item[data-view="agenda"]').click(); await wait(300);
  check('calendario del mes con sus días', document.querySelectorAll('#agendaCal .ag-dia').length >= 28 && !!$('#agendaCal .ag-dia.hoy'));
  check('pendientes: la audiencia en los próximos 7 días', $('#agendaLista').textContent.includes('Próximos 7 días') && $('#agendaLista').textContent.includes('Audiencia de conocimiento'));
  for (let i = 0; i < 36 && !document.querySelector('#agendaCal .ag-dia:not(.fuera) .ag-puntos i.ag-vencimiento'); i++) { $('#agendaNext').click(); await wait(50); }
  check('los vencimientos de contratos aparecen solos en el calendario', !!document.querySelector('#agendaCal .ag-dia:not(.fuera) .ag-puntos i.ag-vencimiento') && $('#agendaCal').textContent.includes('Vence el contrato'));
  $('#agendaHoy').click(); await wait();
  $('[data-view="agenda"] [data-new="evento"]').click(); await wait();
  set('mf-titulo', 'Depositar la certificación');
  set('mf-tipo', 'plazo');
  set('mf-fecha', diaStr(-1));
  await submit(); await wait(300);
  check('un plazo vencido aparece como atrasado', $('#agendaLista').textContent.includes('Atrasado') && $('#agendaLista .ag-item.atrasado').textContent.includes('Depositar la certificación'));
  check('y cuenta en el menú', $('[data-count="agendaPendiente"]').textContent === '1');
  $('#agendaLista .ag-item.atrasado [data-act="evento-hecho"]').click(); await wait(300);
  check('marcarlo como hecho lo quita de pendientes', !$('#agendaLista').textContent.includes('Depositar la certificación') && $('[data-count="agendaPendiente"]').textContent === '');
  if (!document.querySelector('#agendaCal [data-dia="' + diaStr(2) + '"]')) { $('#agendaNext').click(); await wait(); }
  document.querySelector('#agendaCal [data-dia="' + diaStr(2) + '"]').click(); await wait();
  check('elegir un día muestra lo de ese día', !!$('#agendaCal .ag-dia.elegido[data-dia="' + diaStr(2) + '"]') &&$('#agendaLista').textContent.includes('Audiencia de conocimiento') && !!$('#agendaLista [data-act="nuevo-evento-dia"]'));
  $('#agendaLista [data-act="agenda-todo"]').click(); await wait();
  // Cerrar el caso
  $('#agendaLista [data-act="ver-caso"]').click(); await wait(300);
  $('#casoCerrar').click(); await wait();
  set('mf-resultado', 'acuerdo');
  set('mf-nota', 'Acuerdo de pago en 3 cuotas.');
  await submit(); await wait(300);
  check('cerrar el caso con su resultado', casoTxt().includes('Cerrado el') && casoTxt().includes('Acuerdo de pago') && $('#casoCerrar').textContent === 'Reabrir caso' && document.querySelectorAll('.caso-etapas button:not([disabled])').length === 0);
  check('sus fechas pendientes se dan por hechas', !document.querySelector('#casoBody .ag-item:not(.hecho)'));
  $('#casoClose').click(); await wait();
  check('al cerrarlo quedan los dos de la clienta', $('[data-count="casosAbiertos"]').textContent === '2');

  // ---------- Búsqueda global (Ctrl+K) ----------
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'k', ctrlKey:true, bubbles:true })); await wait();
  check('Ctrl+K abre la búsqueda', $('#buscarOverlay').classList.contains('show') && document.activeElement === $('#buscarInput'));
  set('buscarInput', deudor.split(' ')[0].toLowerCase()); await wait();
  const tiposBusqueda = [...document.querySelectorAll('#buscarResultados .busca-tipo')].map(e => e.textContent);
  check('encuentra al inquilino, su contrato y su caso', tiposBusqueda.includes('Inquilino') && tiposBusqueda.includes('Contrato') && tiposBusqueda.includes('Caso'));
  set('buscarInput', '034-2026'); await wait();
  check('busca por número de expediente', $('#buscarResultados').textContent.includes('Exp. 034-2026-00123'));
  set('buscarInput', deudor); await wait();
  $('#buscarInput').dispatchEvent(new KeyboardEvent('keydown', { key:'Enter', bubbles:true })); await wait(300);
  check('Enter abre el primer resultado (la ficha del inquilino)', !$('#buscarOverlay').classList.contains('show') && $('#tenantDetailOverlay').classList.contains('show') && $('#tenantDetailBody').textContent.includes(deudor));
  check('la ficha del inquilino muestra su caso', $('#tenantDetailBody').textContent.includes('Caso cerrado'));
  $('#tenantDetailClose').click(); await wait();

  // ---------- Recordatorios en lote ----------
  $('.nav-item[data-view="cobros"]').click(); await wait();
  $('#btnLote').click(); await wait();
  const filasLote = () => [...document.querySelectorAll('#loteLista .lote-fila')];
  check('lista de recordatorios con todos los atrasados', $('#loteOverlay').classList.contains('show') && filasLote().length === Number($('[data-count="atrasados"]').textContent) && filasLote().length > 0);
  const filaWa = filasLote().find(f => !f.querySelector('[data-lote="wa"]').disabled);
  const nombreWa = filaWa.querySelector('strong').textContent;
  const filaAtrasado = () => filasLote().find(f => f.querySelector('strong').textContent === nombreWa);
  const conWhatsApp = filasLote().filter(f => !f.querySelector('[data-lote="wa"]').disabled).length;

  // Enviar a todos sin correo configurado: lo avisa y guía los WhatsApp uno a uno
  $('#loteTodos').click(); await wait(400);
  check('sin correo configurado: empieza el WhatsApp guiado', !$('#loteGuia').hidden && $('#loteGuiaPaso').textContent === 'WhatsApp 1 de ' + conWhatsApp &&
    filasLote().some(f => f.classList.contains('actual')) && $('#loteTodos').disabled);
  for (let i = 0; i < conWhatsApp; i++) { $('#loteGuiaAbrir').click(); await wait(250); }
  check('al abrir el último chat termina y lo resume', $('#loteGuia').hidden && $('#loteEstado').textContent.startsWith('Listo') &&
    $('#loteEstado').textContent.includes(conWhatsApp + ' WhatsApp abierto') && filaAtrasado().textContent.includes('Enviado por WhatsApp ✓'));
  filaAtrasado().querySelector('[data-lote="wa"]').click(); await wait(300);
  check('el botón de WhatsApp de cada fila sigue funcionando', filaAtrasado().textContent.includes('Enviado por WhatsApp'));
  $('#loteClose').click(); await wait();

  // Se le añade correo al inquilino
  $('.nav-item[data-view="inquilinos"]').click(); await wait();
  [...document.querySelectorAll('#tableInquilinos [data-act="ver-inquilino"]')].find(b => b.textContent === nombreWa).click(); await wait();
  $('#tenantDetailEdit').click(); await wait();
  set('mf-email', 'inquilino@ejemplo.com');
  await submit();
  if ($('#tenantDetailOverlay').classList.contains('show')) { $('#tenantDetailClose').click(); await wait(); }

  // Configurar el correo de envío (servidor simulado en run.js)
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  check('Configuración: correo sin configurar', $('#cfgCorreo').textContent.startsWith('Sin configurar'));
  document.querySelector('.cfg-row [data-correo-open]').click(); await wait(300);
  check('ventana del correo: Gmail por defecto y su ayuda', $('#correoOverlay').classList.contains('show') && $('#correoProveedor').value === 'gmail' && $('#correoServidor').hidden && !$('#correoAyudaGmail').hidden && $('#correoProbar').disabled);
  set('correoUsuario', 'despacho@gmail.com');
  set('correoPass', 'mala mala');
  $('#correoGuardar').click(); await wait(300);
  $('#correoProbar').click(); await wait(400);
  check('contraseña rechazada: explica la contraseña de aplicación', $('#correoPrueba').textContent.includes('contraseña de aplicación'));
  set('correoPass', 'abcd efgh ijkl mnop');
  $('#correoGuardar').click(); await wait(300);
  $('#correoProbar').click(); await wait(400);
  check('correo configurado y probado', $('#correoEstado').textContent === 'Configurado: despacho@gmail.com' && $('#correoPrueba').textContent.startsWith('Funciona') && $('#correoPass').value === '');
  set('correoProveedor', 'otro'); $('#correoProveedor').dispatchEvent(new Event('change')); await wait();
  check('"Otro" pide servidor y puerto', !$('#correoServidor').hidden && $('#correoAyudaGmail').hidden);
  $('#correoCerrar').click(); await wait(300);
  check('Configuración: correo activado', $('#cfgCorreo').textContent.includes('despacho@gmail.com'));

  // Enviar a todos con correo: se envía solo, sin repetir el WhatsApp
  $('.nav-item[data-view="cobros"]').click(); await wait();
  $('#btnLote').click(); await wait();
  $('#loteTodos').click(); await wait(800);
  check('Enviar a todos: correo automático, sin volver a abrir WhatsApp', $('#loteGuia').hidden && /\d+ correos? enviados?/.test($('#loteEstado').textContent) &&
    filaAtrasado().textContent.includes('Enviado por correo y WhatsApp ✓'));
  $('#loteTodos').click(); await wait(400);
  check('una segunda vez no repite envíos', $('#loteGuia').hidden && !$('#loteEstado').textContent.includes('enviado'));

  // Envío rápido: avisos a todos los inquilinos activos, con plantilla propia
  set('loteDestino', 'activos'); await wait();
  const activosLote = filasLote().length;
  check('destinatarios: todos los inquilinos con contrato activo', activosLote >= 1 && $('#loteSub').textContent.includes('con contrato activo') && filasLote().some(f => f.textContent.includes('al día') || f.textContent.includes('debe')));
  check('la plantilla de avisos es otra', $('#lotePlantilla').value.includes('(Escriba aquí su aviso.)'));
  $('#lotePlantilla').value = 'Hola {primer_nombre}: el agua se cortará el lunes en {edificio}. ';
  $('#lotePlantilla').setSelectionRange($('#lotePlantilla').value.length, $('#lotePlantilla').value.length);
  document.querySelector('#loteVariables [data-var="firma"]').click(); await wait(600);
  check('las variables se insertan con un clic y la plantilla se guarda', $('#lotePlantilla').value.endsWith('{firma}') && !$('#lotePlantillaPor').hidden);
  filasLote()[0].querySelector('[data-lote="ver"]').click(); await wait();
  check('el mensaje se rellena con los datos de cada uno', /^Hola [^\s{]+: el agua se cortará el lunes en Residencial Las Palmas\. /.test($('#reminderText').value) && !$('#reminderText').value.includes('{'));
  $('#reminderClose').click(); await wait();
  // WhatsApp con la app (sin páginas intermedias) y S para saltar
  $('#loteClose').click(); await wait();
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  const modoWa = document.querySelector('[data-ajuste="whatsappModo"]');
  modoWa.value = 'app'; modoWa.dispatchEvent(new Event('change', { bubbles:true })); await wait(300);
  $('.nav-item[data-view="cobros"]').click(); await wait();
  $('#btnLote').click(); await wait();
  check('recuerda el destinatario elegido', $('#loteDestino').value === 'activos');
  $('#loteWaTambien').checked = true;
  $('#loteTodos').click(); await wait(800);
  const colaWa = parseInt(($('#loteGuiaPaso').textContent.match(/de (\d+)/) || [])[1] || '0', 10);
  check('envío guiado de avisos (también a quien recibió correo)', !$('#loteGuia').hidden && colaWa >= 1);
  // S salta a todos sin abrir nada; al volver a "Enviar a todos" siguen pendientes
  for (let i = 0; i < colaWa; i++) { document.body.dispatchEvent(new KeyboardEvent('keydown', { key:'s', bubbles:true })); await wait(200); }
  check('S salta sin abrir WhatsApp', $('#loteGuia').hidden && $('#loteEstado').textContent.includes('0 WhatsApp abiertos'));
  $('#loteTodos').click(); await wait(800);
  check('los saltados siguen pendientes', !$('#loteGuia').hidden && $('#loteGuiaPaso').textContent === 'WhatsApp 1 de ' + colaWa);
  for (let i = 0; i < colaWa; i++) { document.body.dispatchEvent(new KeyboardEvent('keydown', { key:'Enter', bubbles:true })); await wait(250); }
  check('Enter abre cada chat y al terminar, el resumen', $('#loteGuia').hidden && $('#loteEstado').textContent.startsWith('Listo') &&
    $('#loteEstado').textContent.includes(colaWa + (colaWa === 1 ? ' WhatsApp abierto' : ' WhatsApp abiertos')));
  $('#loteWaTambien').checked = false;
  $('#lotePlantillaPor').click(); await wait(300);
  check('"Restablecer" vuelve a la plantilla de siempre', $('#lotePlantilla').value.includes('(Escriba aquí su aviso.)') && $('#lotePlantillaPor').hidden);
  set('loteDestino', 'atrasados'); await wait();
  $('#loteClose').click(); await wait();
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  modoWa.value = 'wame'; modoWa.dispatchEvent(new Event('change', { bubbles:true })); await wait(300);

  // ---------- Aumento anual ----------
  const masUnMes = (p) => { const [y, m] = p.split('-').map(Number); const d = new Date(y, m, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const mesHoy = diaStr(0).slice(0, 7);
  const dinero = (t) => Number(String(t).replace(/[^\d.]/g, ''));
  // La ayuda del pago dice qué días cubre y luego "Cuota RD$ X".
  const cuotaDeAyuda = () => dinero((($('#pagoHint').textContent || '').match(/Cuota [^\d]*([\d,]+\.\d\d)/) || [])[1] || 'x');
  $('.nav-item[data-view="contratos"]').click(); await wait();
  const filaAum = [...document.querySelectorAll('#tableContratos tbody tr')].find(tr => tr.querySelector('.row-menu [data-act="aumento"]'));
  const ctrAum = filaAum.querySelector('[data-act="aumento"]').dataset.id;
  const inqAum = filaAum.querySelector('[data-act="ver-inquilino"]').textContent;
  filaAum.querySelector('[data-act="aumento"]').click(); await wait(300);
  const alquilerAntes = Number($('#mf-monto').value);
  const mesIni = $('#mf-desde').value;
  check('"Aplicar aumento…" propone desde el mes siguiente (o el inicio del contrato) con el monto actual', $('#mgmtFormTitle').textContent === 'Aplicar aumento' && alquilerAntes > 0 && mesIni >= masUnMes(mesHoy));
  const mesAum = masUnMes(mesIni);
  set('mf-desde', mesAum);
  set('mf-pct', '10'); await wait();
  check('el porcentaje calcula el nuevo alquiler', Math.abs(Number($('#mf-monto').value) - alquilerAntes * 1.1) < 0.01);
  await submit(); await wait(400);
  check('prepara el aviso de aumento para el inquilino', $('#reminderOverlay').classList.contains('show') && $('#reminderTitulo').textContent === 'Aviso de aumento' &&
    $('#reminderText').value.includes(inqAum) && $('#reminderText').value.includes('a partir de'));
  $('#reminderClose').click(); await wait();
  // La cuota anterior al aumento conserva el monto; la del mes del aumento, el nuevo.
  $('.nav-item[data-view="cobros"]').click(); await wait();
  $('[data-view="cobros"] [data-new="pago"]').click(); await wait();
  set('mf-contratoId', ctrAum); set('mf-periodo', mesIni); await wait();
  const cuotaAntes = cuotaDeAyuda();
  set('mf-periodo', mesAum); await wait();
  const cuotaDespues = cuotaDeAyuda();
  check('las cuotas anteriores conservan su monto y las nuevas llevan el aumento', Math.abs(cuotaAntes - alquilerAntes) < 0.01 && Math.abs(cuotaDespues - alquilerAntes * 1.1) < 0.01);
  $('#mgmtFormCancel').click(); await wait();

  // ---------- ITBIS del alquiler y retención de ISR ----------
  $('.nav-item[data-view="contratos"]').click(); await wait();
  [...document.querySelectorAll('#tableContratos [data-act="editar-contrato"]')].find(b => b.dataset.id === ctrAum).click(); await wait(300);
  const alqNuevo = Math.round(alquilerAntes * 110) / 100;
  check('el contrato tiene aumento anual, ITBIS y retención', !!$('#mf-aumentoPct') && !!$('#mf-itbis') && !!$('#mf-retencionIsr') && Number($('#mf-monto').value) === alqNuevo);
  set('mf-itbis', '18'); set('mf-retencionIsr', '10');
  await submit(); await wait(300);
  $('.nav-item[data-view="cobros"]').click(); await wait();
  $('[data-view="cobros"] [data-new="pago"]').click(); await wait();
  set('mf-contratoId', ctrAum); set('mf-periodo', mesAum); await wait();
  const itbisNuevo = Math.round(alqNuevo * 18) / 100;
  const retNuevo = Math.round(alqNuevo * 10) / 100;
  check('la cuota incluye el ITBIS', $('#pagoHint').textContent.includes('incluye ITBIS') && Math.abs(cuotaDeAyuda() - (alqNuevo + itbisNuevo)) < 0.02);
  check('propone la retención de ISR sobre el alquiler y el resto como recibido', Math.abs(Number($('#mf-retencion').value) - retNuevo) < 0.01 && Math.abs(Number($('#mf-monto').value) - (alqNuevo + itbisNuevo - retNuevo)) < 0.02);
  set('mf-referencia', 'TRX-ISR');
  await submit(); await wait(300);
  // Mes vencido: la cuota de mesAum se cobra el mes siguiente.
  set('cobrosMes', masUnMes(mesAum)); await wait();
  const filaIsr = [...document.querySelectorAll('#cobrosPagos tbody tr')].find(tr => tr.textContent.includes('TRX-ISR'));
  check('el pago con retención salda la cuota y muestra lo retenido', !!filaIsr && filaIsr.textContent.includes('ISR retenido') &&
    [...document.querySelectorAll('#cobrosCuotas tbody tr')].some(tr => tr.textContent.includes(inqAum) && tr.textContent.includes('Pagado')));
  filaIsr.querySelector('[data-act="recibo"]').click(); await wait(400);
  // Liquidación: el ISR retenido y el ITBIS de la comisión
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  const itbisCfg = document.querySelector('[data-ajuste="itbisComision"]');
  itbisCfg.value = '18'; itbisCfg.dispatchEvent(new Event('change', { bubbles:true })); await wait(300);
  $('.nav-item[data-view="liquidaciones"]').click(); await wait();
  set('liqMes', mesHoy); await wait();
  const liqTxt = $('#liqTabla').textContent;
  check('liquidaciones con el ITBIS de la comisión', liqTxt.includes('+ ITBIS'));
  check('lo retenido aparece en la liquidación del propietario', liqTxt.includes('ISR retenido'));
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  itbisCfg.value = ''; itbisCfg.dispatchEvent(new Event('change', { bubbles:true })); await wait(300);

  // ---------- PDF ----------
  document.querySelector('#cobrosPagos .row-menu [data-act="recibo-pdf"]').click(); await wait(2500);
  check('"Guardar recibo en PDF" lo guarda y ofrece abrirlo', noticeText() !== null && noticeText().includes('PDF guardado: Recibo_'));
  $('#noticeCancelBtn').click(); await wait();

  // ---------- Mantenimiento ----------
  $('.nav-item[data-view="mantenimiento"]').click(); await wait();
  check('mantenimiento sin solicitudes', $('#tableReparaciones').textContent.includes('Sin solicitudes'));
  $('[data-view="mantenimiento"] [data-new="reparacion"]').click(); await wait();
  set('mf-edificioId', document.querySelector('#mf-edificioId option[value]:not([value=""])').value); await wait();
  const aptoRep = [...$('#mf-unidadId').options].find(o => o.value);
  set('mf-unidadId', aptoRep.value);
  set('mf-descripcion', 'Filtración en el baño principal');
  set('mf-prioridad', 'urgente');
  set('mf-reportadoPor', 'Inquilino');
  await submit(); await wait(300);
  check('la solicitud aparece sin resolver y cuenta en el menú', $('#tableReparaciones').textContent.includes('Filtración en el baño principal') && $('#tableReparaciones').textContent.includes('Urgente') &&
    $('[data-count="reparacionesAbiertas"]').textContent === '1');
  $('.nav-item[data-view="resumen"]').click(); await wait();
  check('el Resumen avisa de la reparación urgente', $('#dashAlerts').textContent.includes('Filtración en el baño principal'));
  $('.nav-item[data-view="mantenimiento"]').click(); await wait();
  document.querySelector('#tableReparaciones [data-act="resolver-reparacion"]').click(); await wait();
  set('mf-costo', '3500'); set('mf-responsable', 'Plomería Rápida');
  await submit(); await wait(300);
  check('resolverla la quita de pendientes', !$('#tableReparaciones').textContent.includes('Filtración') && $('[data-count="reparacionesAbiertas"]').textContent === '');
  set('mntEstado', 'resuelta'); await wait();
  check('y queda como resuelta con su costo en Gastos', $('#tableReparaciones').textContent.includes('Resuelta') && $('#tableReparaciones').textContent.includes('en Gastos'));
  $('.nav-item[data-view="gastos"]').click(); await wait();
  set('gastosMes', diaStr(0).slice(0, 7)); await wait();
  check('el gasto de la reparación se registró', [...document.querySelectorAll('[data-view="gastos"] tbody tr')].some(tr => tr.textContent.includes('Filtración en el baño principal') && tr.textContent.includes('3,500.00') && tr.textContent.includes('Reparación')));

  // ---------- Estados de cuenta del mes ----------
  $('.nav-item[data-view="liquidaciones"]').click(); await wait();
  set('liqMes', diaStr(0).slice(0, 7)); await wait();
  const filasLiq = document.querySelectorAll('#liqTabla tbody tr').length;
  $('#btnEnvioEstados').click(); await wait();
  const filasEnvio = () => [...document.querySelectorAll('#envioLista .lote-fila')];
  check('lista de estados de cuenta del mes, uno por propietario', $('#envioOverlay').classList.contains('show') && filasEnvio().length === filasLiq && filasLiq > 0);
  filasEnvio()[0].querySelector('[data-envio="pdf"]').click(); await wait(2500);
  check('estado de cuenta en PDF', noticeText() !== null && noticeText().includes('PDF guardado: Liquidacion_'));
  $('#noticeCancelBtn').click(); await wait();
  const conCanal = filasEnvio().find(f => !f.querySelector('[data-envio="wa"]').disabled || !f.querySelector('[data-envio="correo"]').disabled);
  if (conCanal) {
    (conCanal.querySelector('[data-envio="wa"]:not([disabled])') || conCanal.querySelector('[data-envio="correo"]')).click(); await wait(300);
    check('enviarlo lo marca como enviado', filasEnvio().some(f => f.classList.contains('enviado')));
  }
  $('#envioTodos').click(); await wait(2500);
  check('todas las liquidaciones en un PDF', noticeText() !== null && noticeText().includes('Liquidaciones_'));
  $('#noticeCancelBtn').click(); await wait();
  $('#envioClose').click(); await wait();

  // ---------- Acta de entrega y devolución ----------
  $('.nav-item[data-view="contratos"]').click(); await wait();
  const filaActa = [...document.querySelectorAll('#tableContratos tbody tr')].find(tr => tr.querySelector('.row-menu [data-act="acta"]'));
  const idActa = filaActa.querySelector('.row-menu [data-act="acta"]').dataset.id;
  filaActa.querySelector('.row-menu [data-act="acta"]').click(); await wait(300);
  const filasActa = () => [...document.querySelectorAll('#actaItems tr')];
  check('acta de entrega con el inventario básico en "Bueno"', $('#actaOverlay').classList.contains('show') && $('#actaTitulo').textContent === 'Acta de entrega del inmueble' &&
    filasActa().length === 21 && filasActa().every(tr => tr.querySelector('[data-k="estado"]').value === 'Bueno') && $('#actaColEntrega').hidden);
  filasActa()[1].querySelector('[data-k="estado"]').value = 'Regular';
  filasActa()[1].querySelector('[data-k="nota"]').value = 'Rayado frente a la puerta';
  $('#acta-luz').value = '12345'; $('#acta-llaves').value = '3';
  $('#actaAddItem').click(); await wait();
  filasActa()[21].querySelector('[data-k="elemento"]').value = 'Lámpara de techo';
  $('#actaGuardar').click(); await wait(300);
  check('guardar el acta de entrega', !$('#actaBorrar').hidden && filasActa().length === 22);
  $('#actaClose').click(); await wait();
  const filaActa2 = [...document.querySelectorAll('#tableContratos tbody tr')].find(tr => tr.querySelector('.row-menu [data-act="acta"][data-id="' + idActa + '"]'));
  check('el contrato ofrece ver el acta y hacer la de devolución', filaActa2.textContent.includes('Ver acta de entrega') && !!filaActa2.querySelector('.row-menu [data-act="acta"][data-id$="|devolucion"]'));
  filaActa2.querySelector('.row-menu [data-act="acta"][data-id$="|devolucion"]').click(); await wait(300);
  check('la devolución parte del inventario de la entrega', $('#actaTitulo').textContent === 'Acta de devolución del inmueble' && !$('#actaColEntrega').hidden &&
    filasActa().length === 22 && filasActa()[1].querySelector('.acta-entrega').textContent === 'Regular' && filasActa()[21].querySelector('[data-k="elemento"]').value === 'Lámpara de techo');
  const selPiso = filasActa()[1].querySelector('[data-k="estado"]');
  selPiso.value = 'Malo'; selPiso.dispatchEvent(new Event('change', { bubbles:true })); await wait();
  check('marca lo que está peor que al entregar', filasActa()[1].classList.contains('acta-peor') && $('#actaResumen').textContent.startsWith('1 elemento está en peor estado'));
  $('#actaFotosAdd').click(); await wait(400);
  check('adjuntar fotos al acta (en el expediente)', $('#actaFotos').textContent.includes('cedula-escaneada.txt'));
  $('#actaGuardar').click(); await wait(300);
  $('#actaImprimir').click(); await wait(400);
  $('#actaClose').click(); await wait();

  // ---------- Redactor: página real, zoom, panel, campos agrupados ----------
  $('.nav-item[data-view="redactor"]').click(); await wait(400);
  const ed = $('#editor');
  check('la página usa el papel configurado (A4)', ed.style.getPropertyValue('--page-w') === '210mm' && ed.style.getPropertyValue('--page-h') === '297mm');
  set('paperSizeSelect', 'Letter'); $('#paperSizeSelect').dispatchEvent(new Event('change'));
  $('#landscapeCheckbox').checked = true; $('#landscapeCheckbox').dispatchEvent(new Event('change')); await wait();
  check('papel Carta horizontal: 11 × 8.5 in', ed.style.getPropertyValue('--page-w') === '11in' && ed.style.getPropertyValue('--page-h') === '8.5in');
  $('#landscapeCheckbox').checked = false; $('#landscapeCheckbox').dispatchEvent(new Event('change')); await wait();
  $('#zoomIn').click(); await wait();
  const zoomManual = $('#zoomValue').textContent;
  $('#zoomFit').click(); await wait(200);
  check('"Ajustar" encaja la página en el ancho disponible', /^\d+%$/.test($('#zoomValue').textContent) && parseInt($('#zoomValue').textContent, 10) <= 100 && $('#zoomValue').textContent !== zoomManual);
  check('contador de palabras y páginas', /\d+ palabras? · \d+ páginas?/.test($('#rdStats').textContent));
  // Panel lateral plegable
  $('#rdPanelToggle').click(); await wait();
  check('el panel lateral se puede ocultar', $('#rdShell').classList.contains('panel-oculto') && $('#rdSide').offsetParent === null);
  $('#rdPanelToggle').click(); await wait();
  check('y volver a mostrar', $('#rdSide').offsetParent !== null);
  // Campos agrupados por nombre y edición de todos a la vez
  window.rcEditor.loadHtml('<p>Arrendatario: <span class="campo" id="t1" contenteditable="false" data-label="Nombre" data-value="">[Nombre]</span>. Firma: <span class="campo" id="t2" contenteditable="false" data-label="Nombre" data-value="">[Nombre]</span>. Ciudad: <span class="campo" id="t3" contenteditable="false" data-label="Ciudad" data-value="Santo Domingo">Santo Domingo</span>.</p>');
  document.querySelector('[data-lib-tab="campos"]').click(); await wait();
  const filas = () => [...document.querySelectorAll('#fieldsList .field-row')];
  check('pestaña Campos: una fila por nombre, con repeticiones y pendientes', filas().length === 2 && filas()[0].textContent.includes('×2') && filas()[0].classList.contains('is-empty') &&
    $('#fieldsSummary').textContent === '2 campos · 1 sin completar' && $('#libCountCampos').textContent === '2');
  filas()[0].querySelector('[data-fr="editar"]').click(); await wait();
  check('editar ofrece aplicar a todos los iguales', !$('#fieldApplyAllWrap').hidden && $('#fieldApplyAllText').textContent.includes('los 2 campos "Nombre"'));
  $('#fieldValue').value = 'Ana Rodríguez';
  $('#fieldSave').click(); await wait();
  check('se actualizan todos los campos iguales', ed.querySelectorAll('.campo')[0].textContent === 'Ana Rodríguez' && ed.querySelectorAll('.campo')[1].textContent === 'Ana Rodríguez' && $('#fieldsSummary').textContent.includes('todos completos'));
  filas()[1].querySelector('[data-fr="quitar"]').click(); await wait();
  check('quitar un campo desde el panel', ed.querySelectorAll('.campo').length === 2 && filas().length === 1);
  // Salto de página
  const rango = document.createRange(); rango.selectNodeContents(ed.querySelector('p')); rango.collapse(false);
  ed.focus(); window.getSelection().removeAllRanges(); window.getSelection().addRange(rango); await wait();
  $('#btnPageBreak').click(); await wait();
  check('inserta un salto de página', !!ed.querySelector('.salto-pagina'));
  // Ctrl+S guarda una versión .doc
  const docsAntes = Number($('#libCountDocs').textContent || 0);
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'s', ctrlKey:true, bubbles:true })); await wait(1300);
  check('Ctrl+S guarda una versión .doc', Number($('#libCountDocs').textContent || 0) === docsAntes + 1);
  $('#btnPdf').click(); await wait(2500);
  check('botón PDF del redactor', $('#saveStatus').textContent.startsWith('PDF guardado:'));
  check('lo que sigue al salto de página empieza en la hoja 2', /· 2 páginas/.test($('#rdStats').textContent) && !!ed.querySelector('.salto-pagina ~ .pag-salto'));

  // Hojas como en Word: ninguna línea cruza el final de una hoja; los
  // párrafos que no caben se parten (con al menos 2 líneas en cada hoja)
  const textoLargo = 'El inquilino se obliga a cumplir lo pactado en este contrato y a conservar el inmueble en buen estado. '.repeat(110);
  window.rcEditor.loadHtml(Array.from({ length: 70 }, (_, i) => '<p>Cláusula ' + (i + 1) + '. ' + 'El inquilino se obliga a cumplir lo pactado en este contrato. '.repeat(1 + i % 4) + '</p>' +
    (i === 30 ? '<p id="pLargo">' + textoLargo + '</p>' : '')).join('') + '<p></p><p><br></p><p>Fin.</p>');
  await wait(500);
  // Líneas de texto de cada párrafo, con la hoja en que cae cada una
  const lineasTexto = (p) => {
    const alto = 11 * 96, paso = alto + 24;
    const escala = ed.getBoundingClientRect().height / ed.offsetHeight, origen = ed.getBoundingClientRect().top;
    const r = document.createRange(), out = [];
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      r.selectNodeContents(n);
      [...r.getClientRects()].filter(x => x.width > 0).forEach(x => {
        // caja de la línea (con el interlineado), como al imprimir
        const lh = parseFloat(getComputedStyle(p).lineHeight) || 0, g = (x.bottom - x.top) / escala, medio = lh ? (lh - g) / 2 : 0;
        const top = (x.top - origen) / escala - medio, bajo = (x.bottom - origen) / escala + medio;
        if (!out.some(l => Math.abs(l.top - top) < 3)) out.push({ top, bajo, hoja: Math.floor((top + 1) / paso) });
      });
    }
    return out;
  };
  const hojas = () => {
    const alto = 11 * 96, margen = Number($('#margenSelect').value) * 96 / 2.54, paso = alto + 24;
    return [...ed.querySelectorAll('p')].every(p => lineasTexto(p).every(l => l.top >= l.hoja * paso + margen - 1 && l.bajo <= l.hoja * paso + alto - margen + 1));
  };
  const lineasPorHoja = (p) => Object.values(lineasTexto(p).reduce((a, l) => (a[l.hoja] = (a[l.hoja] || 0) + 1, a), {}));
  check('documento largo: varias hojas y ninguna línea fuera del área de texto', parseInt($('#rdStats').textContent.split('·')[1], 10) >= 3 && hojas());
  check('un párrafo muy largo se reparte entre varias hojas', lineasPorHoja($('#pLargo')).length >= 3 && !!$('#pLargo .pag-corte'));
  check('los párrafos partidos dejan al menos 2 líneas en cada hoja', [...ed.querySelectorAll('p')].filter(p => p.querySelector('.pag-corte')).every(p => lineasPorHoja(p).every(n => n >= 2)));
  check('el alto del editor es un número exacto de hojas', Math.abs((ed.offsetHeight + 24) / (11 * 96 + 24) - Math.round((ed.offsetHeight + 24) / (11 * 96 + 24))) < 0.01);
  check('el paginado no se guarda en el documento', !window.rcEditor.getHtml().includes('pag-salto') && !window.rcEditor.getHtml().includes('--pag') && !window.rcEditor.getHtml().includes('pag-corte'));
  const exportado = document.createElement('div'); exportado.innerHTML = window.rcEditor.getHtml();
  check('el texto del párrafo partido queda intacto', exportado.querySelector('#pLargo').textContent === textoLargo && exportado.querySelector('#pLargo').childNodes.length === 1);
  // El cursor no se mueve al repartir el párrafo
  const posCursor = () => { const s = window.getSelection(); const r = document.createRange(); r.setStart($('#pLargo'), 0); r.setEnd(s.anchorNode, s.anchorOffset); return r.toString().length; };
  const ultimoTexto = [...$('#pLargo').childNodes].filter(n => n.nodeType === 3).pop();
  const rCur2 = document.createRange(); rCur2.setStart(ultimoTexto, 40); rCur2.collapse(true);
  ed.focus(); window.getSelection().removeAllRanges(); window.getSelection().addRange(rCur2);
  const antesCursor = posCursor();
  const paginasAntes = parseInt($('#rdStats').textContent.split('·')[1], 10);
  set('margenSelect', '3.18'); $('#margenSelect').dispatchEvent(new Event('change')); await wait(200);
  check('márgenes amplios: la hoja los usa y el texto ocupa más hojas', ed.style.getPropertyValue('--margen') === '3.18cm' && parseInt($('#rdStats').textContent.split('·')[1], 10) > paginasAntes && hojas());
  check('al repaginar el cursor sigue en el mismo sitio del texto', window.getSelection().rangeCount > 0 && posCursor() === antesCursor && $('#pLargo').contains(window.getSelection().anchorNode));
  // El PDF debe tener las mismas páginas que el editor (lo comprueba run.js por el nombre)
  const baseAntes = $('#baseName').value;
  $('#baseName').value = 'paginas_' + parseInt($('#rdStats').textContent.split('·')[1], 10);
  $('#btnPdf').click(); await wait(2500);
  $('#baseName').value = baseAntes;
  set('margenSelect', '2'); $('#margenSelect').dispatchEvent(new Event('change')); await wait(200);

  // Interlineado y espacio entre párrafos
  const p1 = ed.querySelector('p');
  const r1 = document.createRange(); r1.selectNodeContents(p1); ed.focus(); window.getSelection().removeAllRanges(); window.getSelection().addRange(r1);
  $('#btnInterlineado').click(); await wait();
  check('menú de interlineado abierto, con el actual marcado', !$('#menuInterlineado').hidden && $('#menuInterlineado [data-interlineado].active') === null);
  $('#menuInterlineado [data-interlineado="1"]').click(); await wait();
  check('interlineado sencillo en el párrafo elegido', p1.style.lineHeight === '1' && ed.querySelectorAll('p')[1].style.lineHeight === '' && $('#menuInterlineado [data-interlineado="1"]').classList.contains('active'));
  $('#menuInterlineado [data-interlineado-paso="0.1"]').click(); await wait();
  check('"Separar líneas" amplía poco a poco', p1.style.lineHeight === '1.1');
  $('#menuInterlineado [data-parrafo="0"]').click(); await wait();
  check('sin espacio después del párrafo', p1.style.marginBottom === '0pt');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'2', ctrlKey:true, bubbles:true })); await wait();
  check('Ctrl+2: interlineado doble', p1.style.lineHeight === '2');
  $('#interlineadoTodo').checked = true;
  $('#menuInterlineado [data-interlineado="1.15"]').click(); await wait();
  check('aplicar a todo el documento', [...ed.querySelectorAll('p')].every(p => p.style.lineHeight === '1.15'));
  const parrafosAntes = ed.querySelectorAll('p').length;
  $('#menuInterlineado [data-accion="quitar-vacias"]').click(); await wait(300);
  check('quitar líneas vacías', ed.querySelectorAll('p').length === parrafosAntes - 2 && $('#interlineadoNota').textContent.includes('2 líneas vacías') && hojas());
  $('#interlineadoTodo').checked = false;
  document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles:true })); await wait();
  check('el menú se cierra al hacer clic fuera', $('#menuInterlineado').hidden);

  // Los campos toman el formato de la selección (el navegador los salta)
  window.rcEditor.loadHtml('<p>Arrendatario: <span class="campo" id="cf1" contenteditable="false" data-label="Nombre" data-value="">[Nombre]</span>, mayor de edad.</p>');
  await wait(200);
  const selTodo = () => { const r = document.createRange(); r.selectNodeContents(ed.querySelector('p')); ed.focus(); window.getSelection().removeAllRanges(); window.getSelection().addRange(r); };
  const campoF = () => ed.querySelector('.campo');
  const textoF = () => getComputedStyle(ed.querySelector('p font') || ed.querySelector('p'));
  selTodo(); await wait();
  set('formatFontSelect', 'Arial'); $('#formatFontSelect').dispatchEvent(new Event('change')); await wait();
  selTodo(); await wait();
  set('formatSizeSelect', '5'); $('#formatSizeSelect').dispatchEvent(new Event('change')); await wait();
  check('fuente y tamaño también en el campo, iguales al texto', getComputedStyle(campoF()).fontFamily === textoF().fontFamily && getComputedStyle(campoF()).fontSize === textoF().fontSize && /Arial/.test(getComputedStyle(campoF()).fontFamily));
  selTodo(); await wait();
  $('[data-command="bold"]').click(); await wait();
  check('negrita también en el campo', getComputedStyle(campoF()).fontWeight === '700');
  selTodo(); await wait();
  $('[data-command="bold"]').click(); await wait();
  check('y se puede quitar', getComputedStyle(campoF()).fontWeight !== '700');
  campoF().setAttribute('data-value', 'Ana Rodríguez\nPasaporte 123');
  check('el formato se guarda con el documento', /font-family:[^;"]*Arial/.test(window.rcEditor.getHtml()) && /font-size:\s*x-large/.test(window.rcEditor.getHtml()));
  window.rcEditor.fillFields(l => l === 'Nombre' ? 'Ana Rodríguez' : null);
  check('al rellenar el campo conserva su formato', campoF().textContent === 'Ana Rodríguez' && /Arial/.test(getComputedStyle(campoF()).fontFamily));
  selTodo(); await wait();
  $('[data-command="removeFormat"]').click(); await wait();
  check('"Quitar formato" también lo quita del campo', !campoF().getAttribute('style'));
  // Un campo nuevo dentro de texto con otra fuente toma esa fuente
  window.rcEditor.loadHtml('<p><font face="Arial" size="5">Firma de </font></p>');
  await wait(200);
  const fontF = ed.querySelector('font');
  const rCur = document.createRange(); rCur.setStart(fontF.firstChild, fontF.firstChild.length); rCur.collapse(true);
  ed.focus(); window.getSelection().removeAllRanges(); window.getSelection().addRange(rCur); await wait();
  $('#btnInsertField').click(); await wait();
  $('#fieldLabel').value = 'Ciudad'; $('#fieldValue').value = 'Santo Domingo';
  $('#fieldSave').click(); await wait();
  check('campo nuevo con la fuente y el tamaño del texto', getComputedStyle(campoF()).fontFamily === getComputedStyle(fontF).fontFamily && getComputedStyle(campoF()).fontSize === getComputedStyle(fontF).fontSize);
  document.querySelector('[data-lib-tab="documentos"]').click(); await wait();

  // ---------- Redactor: modelos de ejemplo, rellenar campos, fichas, cláusulas, buscar y Word ----------
  const rl = (label) => document.querySelector('#rellenarOverlay [data-campo="' + label + '"]');
  const setRl = (label, v) => { const i = rl(label); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
  const edTxt = () => $('#editor').textContent;
  document.querySelector('[data-lib-tab="modelos"]').click(); await wait();
  $('#folderFilesList [data-lib="paquetes"]').click(); await wait();
  check('modelos de ejemplo: paquete de venta de motores', $('#paquetesOverlay').classList.contains('show') && $('#paquetesOverlay').textContent.includes('Venta de motores') && $('#paquetesOverlay').textContent.includes('Carta de saldo'));
  document.querySelector('[data-paquete="motores"]').click(); await wait(800);
  check('agrega los 6 modelos', (noticeText() || '').includes('Se agregaron 6 modelos'));
  await okNotice();
  const grupos = [...document.querySelectorAll('#folderFilesList .lib-grupo')].map(g => g.textContent);
  check('modelos agrupados por categoría', grupos.includes('Motores') && $('#folderFilesList').textContent.includes('Contrato de venta a plazos'));
  $('#folderFilesList [data-lib="paquetes"]').click(); await wait();
  document.querySelector('[data-paquete="motores"]').click(); await wait(600);
  check('no duplica modelos ya agregados', (noticeText() || '').includes('ya estaban'));
  await okNotice();
  document.querySelector('[data-lib="usar"][data-name="Motores - Contrato de venta a plazos.html"]').click(); await wait();
  if ((noticeText() || '').includes('reemplazará')) { await okNotice(); await wait(300); }
  check('modelo de venta a plazos abierto', edTxt().includes('RESERVA DE PROPIEDAD') && !!$('#editor .campo[data-label="Chasis del vehículo"]'));
  // Rellenar campos en un formulario
  document.querySelector('[data-lib-tab="campos"]').click(); await wait();
  $('#btnRellenarCampos').click(); await wait(400);
  const leyendas = [...document.querySelectorAll('#rellenarOverlay legend')].map(l => l.firstChild.textContent.trim());
  check('formulario agrupado por persona y vehículo', $('#rellenarOverlay').classList.contains('show') && ['Vendedor', 'Comprador', 'Fiador', 'Vehículo', 'Otros datos'].every(g => leyendas.includes(g)));
  check('"en letras" se calcula solo (no se pide)', !rl('Precio de venta en letras') && !!rl('Precio de venta') && rl('Fecha del primer pago').type === 'date');
  setRl('Nombre del comprador', 'Pedro Martínez'); setRl('Documento del comprador', '001-0000000-1'); setRl('Domicilio del comprador', 'Calle 3, Santiago');
  setRl('Marca del vehículo', 'Honda'); setRl('Modelo del vehículo', 'XR150L'); setRl('Chasis del vehículo', 'ABC123');
  setRl('Precio de venta', '125000'); setRl('Inicial', '25000'); setRl('Saldo a financiar', '100000'); setRl('Cantidad de cuotas', '12'); setRl('Monto de la cuota', '8333.33');
  setRl('Fecha del documento', '2026-11-02'); setRl('Fecha del primer pago', '2026-12-02'); setRl('Ciudad', 'Santiago');
  check('vista previa del monto en letras', document.querySelector('#rellenarOverlay [data-derivado="Precio de venta en letras"]').textContent.includes('CIENTO VEINTICINCO MIL PESOS DOMINICANOS (RD$125,000.00)'));
  $('#rellenarForm').requestSubmit(); await wait(300);
  check('campos rellenados con montos y fechas en letras', !$('#rellenarOverlay').classList.contains('show') &&
    valorCampo('Precio de venta en letras') === 'CIENTO VEINTICINCO MIL PESOS DOMINICANOS (RD$125,000.00)' && valorCampo('Cantidad de cuotas en letras') === 'DOCE (12)' &&
    valorCampo('Monto de la cuota en letras') === 'OCHO MIL TRESCIENTOS TREINTA Y TRES PESOS DOMINICANOS CON 33/100 (RD$8,333.33)' &&
    valorCampo('Fecha del documento en letras') === 'a los dos (2) días del mes de noviembre del año dos mil veintiséis (2026)' && valorCampo('Fecha del primer pago') === '2 de diciembre de 2026');
  // Ficha del comprador
  $('#btnRellenarCampos').click(); await wait(400);
  check('el formulario muestra lo ya rellenado', rl('Nombre del comprador').value === 'Pedro Martínez' && rl('Fecha del primer pago').value === '2026-12-02');
  const legComprador = [...document.querySelectorAll('#rellenarOverlay legend')].find(l => l.textContent.startsWith('Comprador'));
  legComprador.querySelector('[data-guardar-ficha]').click(); await wait();
  check('guardar ficha propone un nombre', $('#rcPromptOverlay').classList.contains('show') && $('#rcPromptInput').value === 'Comprador - Pedro Martínez');
  $('#rcPromptOk').click(); await wait(600);
  check('ficha guardada', $('#rellenarSub').textContent.includes('Ficha "Comprador - Pedro Martínez" guardada'));
  $('#rellenarCancelar').click(); await wait();
  // Otro modelo: se rellena con la ficha y con los datos del último documento
  document.querySelector('[data-lib-tab="modelos"]').click(); await wait();
  document.querySelector('[data-lib="usar"][data-name="Motores - Pagaré.html"]').click(); await wait();
  if ((noticeText() || '').includes('reemplazará')) { await okNotice(); await wait(300); }
  document.querySelector('[data-lib-tab="campos"]').click(); await wait();
  $('#btnRellenarCampos').click(); await wait(500);
  const opcionFicha = [...$('#rellenarFicha').options].find(o => o.textContent === 'Comprador - Pedro Martínez');
  check('la ficha aparece para rellenar', !!opcionFicha && [...$('#rellenarFicha').options].some(o => o.value === '__ultimo__'));
  $('#rellenarFicha').value = opcionFicha.value; $('#rellenarFicha').dispatchEvent(new Event('change')); await wait();
  check('rellenar con la ficha', rl('Nombre del comprador').value === 'Pedro Martínez' && rl('Documento del comprador').value === '001-0000000-1' && rl('Marca del vehículo').value === '');
  $('#rellenarFicha').value = '__ultimo__'; $('#rellenarFicha').dispatchEvent(new Event('change')); await wait();
  check('rellenar con los datos del último documento', rl('Marca del vehículo').value === 'Honda' && rl('Saldo a financiar').value === 'RD$100,000.00');
  $('#rellenarForm').requestSubmit(); await wait(300);
  check('pagaré rellenado', valorCampo('Saldo a financiar en letras') === 'CIEN MIL PESOS DOMINICANOS (RD$100,000.00)' && valorCampo('Nombre del comprador') === 'Pedro Martínez');
  // Cláusulas
  document.querySelector('[data-lib-tab="clausulas"]').click(); await wait(400);
  check('cláusulas: vacío, explica cómo guardar', !document.querySelector('[data-rd-panel="clausulas"]').hidden && $('#clausulasLista').textContent.includes('Todavía no hay cláusulas'));
  const pFiador = [...document.querySelectorAll('#editor p')].find(x => x.textContent.startsWith('FIADOR SOLIDARIO:'));
  const rSel = document.createRange(); rSel.selectNodeContents(pFiador);
  window.getSelection().removeAllRanges(); window.getSelection().addRange(rSel);
  $('#btnGuardarClausula').click(); await wait();
  check('guardar la selección como cláusula', $('#rcPromptOverlay').classList.contains('show'));
  $('#rcPromptInput').value = 'Fiador solidario'; $('#rcPromptOk').click(); await wait(600);
  check('cláusula en la lista', $('#clausulasLista').textContent.includes('Fiador solidario') && $('#libCountClausulas').textContent === '1');
  const fiadoresAntes = document.querySelectorAll('#editor .campo[data-label="Nombre del fiador"]').length;
  const rFin = document.createRange(); rFin.selectNodeContents($('#editor')); rFin.collapse(false);
  window.getSelection().removeAllRanges(); window.getSelection().addRange(rFin); await wait();
  document.querySelector('#clausulasLista [data-cl="insertar"]').click(); await wait(400);
  check('cláusula insertada con sus campos', document.querySelectorAll('#editor .campo[data-label="Nombre del fiador"]').length === fiadoresAntes + 1 && $('#saveStatus').textContent.includes('insertada'));
  // Buscar y reemplazar
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', ctrlKey: true, bubbles: true })); await wait();
  check('Ctrl+H abre buscar y reemplazar', !$('#rdBuscar').hidden && $('#rdBuscar').classList.contains('con-reemplazo'));
  set('buscarTexto', 'incondicionalmente'); await wait(300);
  check('busca en el documento', $('#buscarCuenta').textContent === '1 de 1');
  set('buscarTexto', 'cuotas'); await wait(300);
  check('cuenta varias coincidencias', /^1 de [2-9]/.test($('#buscarCuenta').textContent));
  set('buscarTexto', 'incondicionalmente'); await wait(300);
  $('#reemplazarTexto').value = 'de manera incondicional';
  $('#reemplazarTodo').click(); await wait(300);
  check('reemplazar todo', /PAGARÉ\sde manera incondicional/.test(edTxt()) && !edTxt().includes('incondicionalmente') && $('#buscarCuenta').textContent === '1 reemplazo');
  $('#buscarCerrar').click(); await wait();
  check('cerrar la búsqueda', $('#rdBuscar').hidden);
  // Word: guardar .docx y volver a abrirlo
  check('botones Abrir y Word', !$('#btnAbrirDoc').hidden && !$('#btnWord').hidden && !$('#btnWord').disabled);
  $('#btnWord').click();
  for (let i = 0; i < 40 && !$('#saveStatus').textContent.includes('(Word)'); i++) await wait(100);
  check('guardado como Word', $('#saveStatus').textContent.includes('.docx" (Word)'));
  $('#btnAbrirDoc').click(); await wait();
  if ((noticeText() || '').includes('reemplazará')) { await okNotice(); }
  for (let i = 0; i < 30 && !$('#saveStatus').textContent.includes('abierto'); i++) await wait(100);
  const negrita = [...document.querySelectorAll('#editor b')].map(b => b.textContent).join('|');
  check('abrir el .docx guardado: texto, negrita y alineación', /PAGARÉ\sde manera incondicional/.test(edTxt()) && edTxt().includes('Pedro Martínez') && negrita.includes('DEBO Y PAGARÉ') &&
    [...document.querySelectorAll('#editor p')].some(x => x.style.textAlign === 'center' && x.textContent.includes('PAGARÉ')) && !$('#editor .campo'));
  $('#btnAbrirDoc').click(); await wait();
  if ((noticeText() || '').includes('reemplazará')) { await okNotice(); }
  for (let i = 0; i < 30 && !$('#saveStatus').textContent.includes('hecho en Word'); i++) await wait(100);
  const h1 = $('#editor h1');
  const pJust = [...document.querySelectorAll('#editor p')].find(x => x.textContent.startsWith('Texto en'));
  const celdas = [...document.querySelectorAll('#editor td')];
  check('abrir un .docx de Word: título, formato y párrafo justificado', !!h1 && h1.textContent === 'CONTRATO DE PRUEBA' && h1.style.textAlign === 'center' &&
    !!pJust && pJust.style.textAlign === 'justify' && pJust.style.textIndent === '35.45pt' && pJust.querySelector('b').textContent === 'negrita' && pJust.querySelector('i').textContent === 'cursiva' &&
    [...pJust.querySelectorAll('span')].some(s => s.style.fontSize === '16pt' && s.style.fontFamily.includes('Arial')));
  check('lista numerada, tabla con celdas combinadas y salto de página', edTxt().includes('1.\u00a0\u00a0Primera condición') && edTxt().includes('2.\u00a0\u00a0Segunda condición') &&
    celdas.length === 3 && celdas[0].rowSpan === 2 && celdas[0].style.border.includes('1px') && !!$('#editor .salto-pagina') && edTxt().includes('Después del salto'));
  check('nombre del documento abierto', $('#baseName').value === 'Contrato hecho en Word');
  document.querySelector('[data-lib-tab="documentos"]').click(); await wait();

  // ---------- Plazos procesales, mapa de cobros, historial de pago y proyección ----------
  $('.nav-item[data-view="agenda"]').click(); await wait(300);
  $('[data-view="agenda"] [data-new="evento"]').click(); await wait();
  check('el evento trae la calculadora de plazos', !!$('#mf-plazoTipo') && $('#mf-plazoN').closest('div').hidden && $('#plazoRes').hidden);
  set('mf-plazoDesde', '2026-12-16');
  set('mf-plazoTipo', 'octava');
  check('octava franca desde el 16/12/2026: Navidad y fin de semana pasan al lunes 28', $('#mf-fecha').value === '2026-12-28' &&
    $('#plazoRes').textContent.includes('Navidad') && $('#plazoRes').textContent.includes('lunes 28 de diciembre'));
  check('pone el tipo "Plazo" y la descripción', $('#mf-tipo').value === 'plazo' && $('#mf-titulo').value === 'Vence la octava franca');
  set('mf-plazoKm', '70');
  check('distancia: 70 km suman 2 días', $('#mf-fecha').value === '2026-12-28' && $('#plazoRes').textContent.includes('2 días más'));
  set('mf-plazoTipo', 'habiles');
  set('mf-plazoDesde', '2026-11-02');
  set('mf-plazoN', '5');
  check('5 días hábiles saltan el feriado movido de la Constitución (lunes 9)', $('#mf-fecha').value === '2026-11-10' && !$('#mf-plazoN').closest('div').hidden && $('#mf-plazoKm').closest('div').hidden);
  set('mf-plazoTipo', 'apelacion');
  set('mf-plazoKm', '');
  set('mf-plazoDesde', '2026-11-03');
  check('apelación: un mes franco', $('#mf-fecha').value === '2026-12-04' && $('#mf-titulo').value === 'Vence el plazo de apelación');
  await submit(); await wait(300);
  check('se guarda sin los campos de la calculadora', !$('#mgmtFormOverlay').classList.contains('show'));
  for (let i = 0; i < 14 && !document.querySelector('#agendaCal .ag-dia.feriado:not(.fuera)'); i++) { $('#agendaNext').click(); await wait(50); }
  const fer = document.querySelector('#agendaCal .ag-dia.feriado:not(.fuera)');
  check('el calendario marca los feriados', !!fer && fer.title.includes('Feriado:'));
  $('#agendaHoy').click(); await wait();
  // Pasar de etapa con un plazo calculado desde la fecha de la etapa
  $('.nav-item[data-view="casos"]').click(); await wait(300);
  const casoAbiertoBtn = document.querySelector('#tableCasos [data-act="ver-caso"]');
  if (casoAbiertoBtn) {
    casoAbiertoBtn.click(); await wait(300);
    const etapaBtn = document.querySelector('.caso-etapas button:not([disabled])');
    if (etapaBtn) {
      etapaBtn.click(); await wait(300);
      set('mf-fecha', '2026-11-03');
      set('mf-plazoTipo', 'octava');
      check('al pasar de etapa: el plazo se cuenta desde la fecha de la etapa', $('#mf-proxFecha').value === '2026-11-12' && $('#mf-proxTipo').value === 'plazo' && $('#mf-proxTitulo').value === 'Vence la octava franca');
      $('#mgmtFormCancel').click(); await wait();
    }
    $('#casoClose').click(); await wait();
  }
  // Mapa del edificio con el estado de los pagos
  $('.nav-item[data-view="edificios"]').click(); await wait(300);
  const ocupadas = [...document.querySelectorAll('#tableEdificios .unit-tile.tile-ocupado')];
  check('cada casilla ocupada muestra cómo va el pago', ocupadas.length > 0 && ocupadas.every(t => /pago-(al-dia|pendiente|atrasado)/.test(t.className) && !!t.querySelector('.tile-pago')));
  const morosa = document.querySelector('#tableEdificios .unit-tile.pago-atrasado');
  check('la casilla atrasada dice cuánto debe', !morosa || (morosa.querySelector('.tile-pago').textContent.startsWith('Debe ') && morosa.title.includes('cuota')));
  check('leyenda con los estados de pago', document.querySelectorAll('[data-view="edificios"] .tile-legend span').length === 5 && $('[data-view="edificios"] .tile-legend').textContent.includes('Atrasado'));
  check('el edificio resume lo cobrado del mes y la deuda (si hay cuotas)', (!document.querySelector('#tableEdificios .pago-pendiente') || $('#tableEdificios').textContent.includes('Cobrado en ')) && (!morosa || $('#tableEdificios').textContent.includes('Deuda vencida: ')));
  // Historial de pago en la ficha del inquilino moroso
  (morosa || ocupadas[0]).click(); await wait(300);
  check('la ficha muestra el historial de pago', !!$('#tenantDetailBody .hist-pago') && $('#tenantDetailBody').textContent.includes('A tiempo:') && !!$('#tenantDetailBody .hist-mes'));
  check('cada cuota del historial explica cómo se pagó', [...document.querySelectorAll('#tenantDetailBody .hist-mes')].every(x => /: (pagado a tiempo|pagado \d+ días? tarde|sin pagar \(\d+ días? de atraso\))$/.test(x.title)));
  if (morosa) check('las cuotas sin pagar salen en rojo con su atraso', !!$('#tenantDetailBody .hist-mes.impago') && /sin pagar \(\d+ días? de atraso\)/.test($('#tenantDetailBody .hist-mes.impago').title));
  $('#tenantDetailClose').click(); await wait();
  // Proyección de cobros
  $('.nav-item[data-view="reportes"]').click(); await wait(300);
  const filasProy = [...document.querySelectorAll('#repProyeccion tbody tr:not(.total-row)')];
  check('proyección de los próximos 3 meses', filasProy.length === 3 && filasProy[0].textContent.includes('Este mes') && !!$('#repProyeccion .total-row'));
  check('con lo esperado, lo cobrado del mes y la comisión', filasProy.every(r => r.children.length === 7) && !!filasProy[0].querySelector('.proy-barra') && $('#repProyeccion thead').textContent.includes('Tu comisión'));

  // ---------- Visados y trámites para viajar ----------
  $('.nav-item[data-view="casos"]').click(); await wait(300);
  $('[data-view="casos"] [data-new="caso"]').click(); await wait();
  const procesosVisa = [...$('#mf-tipo').options].map(o => o.value);
  check('procesos de visados y trámites para viajar', ['visa-b1b2', 'visa-f1', 'visa-familiar', 'pasaporte', 'apostilla', 'salida-menor', 'antecedentes'].every(v => procesosVisa.includes(v)) &&
    procesosVisa[procesosVisa.length - 1] === 'otro' && [...$('#mf-tipo').options].find(o => o.value === 'visa-b1b2').textContent.startsWith('Visados · Estados Unidos'));
  set('mf-tipo', 'visa-b1b2');
  await submit(); await wait(200);
  check('la visa pide los datos del viaje y no el alguacil', !!$('#mf-beneficiario') && !!$('#mf-pasaporte') && !!$('#mf-pasaporteVence') && !!$('#mf-fechaViaje') && !$('#mf-alguacil') &&
    $('label[for="mf-tribunal"]').textContent.startsWith('Consulado'));
  set('mf-clienteId', [...$('#mf-clienteId').options].find(o => o.textContent === 'Rosa Herrera').value);
  set('mf-destino', 'Miami, Estados Unidos');
  set('mf-fechaViaje', diaStr(20));
  set('mf-fechaRegreso', diaStr(34));
  set('mf-pasaporte', 'RD1234567');
  set('mf-pasaporteVence', diaStr(120));
  await submit(); await wait(400);
  check('la ficha del caso muestra qué hacer en la etapa actual', $('#casoOverlay').classList.contains('show') && $('.guia-ahora').textContent.includes('Qué hacer ahora · Preparar documentos') &&
    document.querySelectorAll('.guia-ahora .guia-pasos li').length >= 3);
  check('avisa que el pasaporte vence menos de 6 meses después del regreso y del viaje cercano', $('.guia').textContent.includes('menos de 6 meses después del regreso') && $('.guia').textContent.includes('El viaje es en 20 días'));
  check('los requisitos traen cómo conseguirlos', document.querySelectorAll('.caso-reqs li').length === 9 && document.querySelectorAll('.caso-reqs .req-ayuda-btn').length >= 6);
  const ayudaBtn = document.querySelector('.caso-reqs .req-ayuda-btn');
  ayudaBtn.click(); await wait();
  check('el "?" muestra la ayuda del requisito', !ayudaBtn.closest('li').querySelector('.req-ayuda').hidden && ayudaBtn.getAttribute('aria-expanded') === 'true');
  check('guía completa con etapas, consejos, modelos y enlaces oficiales', $('.guia-todo').textContent.includes('214(b)') && document.querySelectorAll('.guia-todo h5').length >= 8 &&
    !!$('.guia-todo a[href^="https://do.usembassy.gov"]') && !!$('.guia-todo [data-act="caso-redactar"]') && $('.guia-todo').textContent.includes('Guía orientativa revisada'));
  check('datos del viaje en la ficha', $('#casoBody').textContent.includes('RD1234567') && $('#casoBody').textContent.includes('Miami, Estados Unidos'));
  document.querySelector('.caso-etapas [data-id="vb-cita"]').click(); await wait(300);
  check('la etapa de citas agenda una cita', $('#mf-proxTipo').value === 'cita');
  $('#mgmtFormCancel').click(); await wait();
  // Modelos recomendados: se instalan desde el selector y se rellenan con los datos del viaje
  $('#casoRedactar').click(); await wait(400);
  check('el selector ofrece agregar los modelos de viajes', $('#templatePickerList').textContent.includes('Para este proceso') && !!$('[data-pick="paquete-viajes"]'));
  $('[data-pick="paquete-viajes"]').click(); await wait(1200);
  if ((noticeText() || '').includes('Viajes y visados')) { await okNotice(); await wait(500); }
  const recomendados = [...document.querySelectorAll('#templatePickerList .pick-item[data-pick="tpl"]')].filter(b => b.textContent.includes('Recomendado'));
  check('después aparecen los dos modelos recomendados', $('#templatePickerOverlay').classList.contains('show') && recomendados.length === 2 && !$('[data-pick="paquete-viajes"]'));
  recomendados.find(b => b.textContent.includes('Certificación laboral')).click(); await wait(500);
  if ((noticeText() || '').includes('reemplazará')) { await okNotice(); await wait(500); }
  const vv = (label) => ($('#editor .campo[data-label="' + label + '"]') || {}).textContent || '';
  check('la certificación se rellena con la persona y las fechas del viaje', vv('Persona que viaja en mayúsculas') === 'ROSA HERRERA' && /^\d+ de [a-z]+ de \d{4}$/.test(vv('Fecha del viaje')) && /de \d{4}$/.test(vv('Fecha de regreso')));
  check('el documento no se llama "acto"', $('#baseName').value.startsWith('documento_'));
  $('.nav-item[data-view="agenda"]').click(); await wait(300);
  for (let i = 0; i < 3 && !$('#agendaCal [data-dia="' + diaStr(20) + '"]:not(.fuera)'); i++) { $('#agendaNext').click(); await wait(50); }
  document.querySelector('#agendaCal [data-dia="' + diaStr(20) + '"]').click(); await wait();
  check('el viaje aparece solo en la agenda, con su caso', $('#agendaLista').textContent.includes('Viaje de Rosa Herrera a Miami, Estados Unidos') && !!$('#agendaLista .ag-item.ag-viaje [data-act="ver-caso"]'));
  $('#agendaHoy').click(); await wait();
  // Permiso de salida de un menor: el acompañante y el menor van al modelo
  $('.nav-item[data-view="casos"]').click(); await wait(300);
  $('[data-view="casos"] [data-new="caso"]').click(); await wait();
  set('mf-tipo', 'salida-menor');
  await submit(); await wait(200);
  check('el permiso de menor pide el menor y su acompañante', $('label[for="mf-beneficiario"]').textContent.startsWith('Menor que viaja') && $('label[for="mf-contraparte"]').textContent.startsWith('Acompañante del menor'));
  set('mf-clienteId', [...$('#mf-clienteId').options].find(o => o.textContent === 'Rosa Herrera').value);
  set('mf-beneficiario', 'Luisa Herrera');
  set('mf-contraparte', 'Carmen Díaz');
  set('mf-destino', 'Madrid, España');
  set('mf-fechaViaje', diaStr(40));
  await submit(); await wait(400);
  check('su título lleva al menor', $('#casoBody h3').textContent === 'Rosa Herrera · Luisa Herrera' && $('.guia-ahora').textContent.includes('Acto notarial de autorización'));
  check('y pide anotar el pasaporte', $('.guia').textContent.includes('Anota el pasaporte'));
  $('#casoRedactar').click(); await wait(400);
  const autorizacion = [...document.querySelectorAll('#templatePickerList .pick-item[data-pick="tpl"]')].find(b => b.textContent.includes('Autorización de viaje de menor'));
  check('la autorización de viaje es el modelo recomendado', !!autorizacion && autorizacion.textContent.includes('Recomendado'));
  autorizacion.click(); await wait(500);
  if ((noticeText() || '').includes('reemplazará')) { await okNotice(); await wait(500); }
  check('la autorización se rellena con el menor, el acompañante y el destino', vv('Persona que viaja en mayúsculas') === 'LUISA HERRERA' && vv('Acompañante del menor') === 'Carmen Díaz' && vv('Destino del viaje') === 'Madrid, España');

  // ---------- Ayuda: recorrido interactivo ----------
  check('botón de ayuda en la barra superior', !!$('#btnAyuda') && $('#btnAyuda').offsetParent !== null);
  $('#btnAyuda').click(); await wait();
  const tourMenu = document.querySelector('.tour-menu');
  check('menú de ayuda: completo, esta pantalla y por sección (sin Configuración)', !tourMenu.hidden && !!tourMenu.querySelector('[data-tour="todo"]') &&
    tourMenu.querySelectorAll('.tour-menu-grid button').length === window.rcTour.secciones.length && !window.rcTour.secciones.includes('configuracion') && !/Configuración/.test(tourMenu.textContent));
  tourMenu.querySelector('[data-tour="todo"]').click(); await wait();
  const capaTour = document.querySelector('.tour-capa');
  const cuentaTour = () => capaTour.querySelector('.tour-cuenta').textContent;
  const totalTour = parseInt(cuentaTour().split(' de ')[1], 10);
  check('el recorrido empieza y cierra el menú', !capaTour.hidden && tourMenu.hidden && cuentaTour().startsWith('1 de ') && totalTour > 30);
  const vistasTour = new Set(), sinFoco = [];
  for (let i = 0; i < totalTour; i++) {
    vistasTour.add(document.body.dataset.activeView);
    if (capaTour.querySelector('.tour-foco').classList.contains('sin-foco')) sinFoco.push(capaTour.querySelector('.tour-titulo').textContent + ' (' + document.body.dataset.activeView + ')');
    if (i < totalTour - 1) { document.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', bubbles:true })); await wait(60); }
  }
  check('recorre todas las pantallas menos Configuración', vistasTour.size === 16 && !vistasTour.has('configuracion'));
  check('cada paso resalta su elemento' + (sinFoco.length ? ' (sin foco: ' + sinFoco.join(', ') + ')' : ''), !sinFoco.length);
  const tarjetaTour = capaTour.querySelector('.tour-card').getBoundingClientRect();
  check('la tarjeta queda dentro de la ventana', tarjetaTour.left >= 0 && tarjetaTour.top >= 0 && tarjetaTour.right <= window.innerWidth && tarjetaTour.bottom <= window.innerHeight);
  check('el último paso dice "Terminar"', capaTour.querySelector('[data-tour-acc="siguiente"]').textContent === 'Terminar');
  capaTour.querySelector('[data-tour-acc="siguiente"]').click(); await wait();
  check('al terminar se cierra y no vuelve a llamar la atención', capaTour.hidden && !$('#btnAyuda').classList.contains('pulso') && localStorage.getItem('renthouse.tourVisto') === '1');
  $('.nav-item[data-view="cobros"]').click(); await wait();
  $('#btnAyuda').click(); await wait();
  tourMenu.querySelector('[data-tour="aqui"]').click(); await wait();
  check('"Esta pantalla" recorre solo Cobros', !capaTour.hidden && capaTour.querySelector('.tour-seccion').textContent === 'Cobros' && cuentaTour() === '1 de 4');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true })); await wait();
  check('Esc sale del recorrido', capaTour.hidden);
  check('pantallas sin párrafos de explicación', [...document.querySelectorAll('.view:not([data-view="configuracion"]) .mgmt-head p')].length === 0);

  // ---------- Autopartes: tienda, inventario, compras, caja, crédito y turnos ----------
  const todasLasVistas = [...document.querySelectorAll('.nav-item[data-view]')].map(b => b.dataset.view);
  const permisosAP = ['ap-descuentos', 'ap-precios', 'ap-credito', 'ap-anular', 'ap-devoluciones', 'ap-costos', 'ap-ajustes', 'ap-cuadre', 'ap-tienda'];
  check('sin licencia de tienda, Autopartes no se ve', $('.nav-item[data-view="inventario"]').hidden && $('.nav-item[data-view="caja"]').hidden && !$('.nav-item[data-view="resumen"]').hidden);
  document.dispatchEvent(new CustomEvent('rc-plan', { detail:{ plan:'completo', modulos: todasLasVistas.concat(permisosAP), rol:'' } })); await wait();
  check('con Autopartes en sus secciones, se ve', !$('.nav-item[data-view="inventario"]').hidden && !$('.nav-item[data-view="caja"]').hidden && !$('.nav-item[data-view="tablero"]').hidden);
  const num2 = (n) => Number(n).toLocaleString(undefined, { minimumFractionDigits:2, maximumFractionDigits:2 });
  const stockDe = (codigo) => { const fila = [...document.querySelectorAll('#tableProductos tbody tr')].find(tr => tr.children[0].textContent === codigo); return fila ? fila.children[4].firstChild.textContent : null; };
  const filaDe = (codigo) => [...document.querySelectorAll('#tableProductos tbody tr')].find(tr => tr.children[0].textContent === codigo);
  const modalAP = () => { const m = document.querySelectorAll('.ap-overlay'); return m.length ? m[m.length - 1] : null; };
  const botonModal = (texto) => [...modalAP().querySelectorAll('.modal-actions button')].find(b => b.textContent === texto);
  const teclear = (texto) => { for (const k of texto) modalAP().querySelector('[data-tecla="' + k + '"]').click(); };
  const impresos = [];
  const printHtmlReal = window.rcGestion.printHtml;
  window.rcGestion.printHtml = (body, titulo, pdf) => { impresos.push({ body, titulo }); return printHtmlReal(body, titulo, pdf); };
  const caja = (sel) => document.querySelector('#apCaja ' + sel);
  const tarjetasCfg = () => [...document.querySelectorAll('.view[data-view="configuracion"] .cfg-card')].filter(x => x.offsetParent !== null).map(x => x.querySelector('h3').textContent);

  // Configurar la tienda: datos, NCF B02/B04
  $('.nav-item[data-view="tablero"]').click(); await wait();
  check('panel de la tienda con avisos', $('#apPanel').textContent.includes('Ventas de los últimos 14 días') && $('#apPanel').textContent.includes('Existencia baja') === false);
  $('[data-view="tablero"] [data-act="ap-config-tienda"]').click(); await wait(300);
  set('mf-tiendaNombre', 'Repuestos El Pistón'); set('mf-tiendaRnc', '131000001');
  // La tienda vende en pesos (sin elegirla, tomaría la moneda de los contratos, que un paso anterior pasó a US$).
  set('mf-tiendaMoneda', 'RD$');
  set('mf-ncf_B02_siguiente', '1'); set('mf-ncf_B02_hasta', '500');
  set('mf-ncf_B04_siguiente', '1'); set('mf-ncf_B04_hasta', '50');
  await submit();
  check('tienda configurada con NCF', window.rcGestion.db.ajustes.apNcf.B02.siguiente === 1 && window.rcGestion.db.ajustes.tiendaNombre === 'Repuestos El Pistón' && window.rcGestion.db.ajustes.tiendaMoneda === 'RD$');

  // Configuración por permisos: lo general y lo de las secciones permitidas.
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  check('Configuración completa: con la tienda y lo de gestión', ['Apariencia', 'Despacho', 'Valores predeterminados', 'Abogado', 'Liquidaciones por edificio', 'Tienda', 'Datos y respaldos', 'Integraciones', 'Seguridad', 'Actualizaciones'].every(t => tarjetasCfg().includes(t)));
  document.dispatchEvent(new CustomEvent('rc-plan', { detail:{ plan:'completo', modulos: ['tablero', 'caja', 'ventas', 'inventario', 'configuracion', 'ap-tienda'], rol:'' } })); await wait();
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  check('solo Autopartes: Configuración con lo general y la tienda', tarjetasCfg().join(',') === 'Apariencia,Tienda,Datos y respaldos,Seguridad,Actualizaciones');
  document.querySelector('#cfgTiendaBtn').click(); await wait(300);
  check('"Configurar" abre los datos de la tienda', $('#mgmtFormTitle').textContent === 'Configurar la tienda');
  $('#mgmtFormCancel').click(); await wait();
  document.dispatchEvent(new CustomEvent('rc-plan', { detail:{ plan:'completo', modulos: ['tablero', 'caja', 'ventas', 'inventario', 'configuracion'], rol:'' } })); await wait();
  check('sin permiso de la tienda, tampoco su tarjeta', tarjetasCfg().join(',') === 'Apariencia,Datos y respaldos,Seguridad,Actualizaciones');
  document.dispatchEvent(new CustomEvent('rc-plan', { detail:{ plan:'completo', modulos: ['cobros', 'configuracion'], rol:'' } })); await wait();
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  const ajustesVisibles = () => [...document.querySelectorAll('.view[data-view="configuracion"] [data-ajuste]')].filter(x => x.offsetParent !== null).map(x => x.dataset.ajuste);
  check('solo Cobros: sin los ajustes de contratos, edificios ni liquidaciones', tarjetasCfg().includes('Despacho') && !tarjetasCfg().includes('Abogado') && !tarjetasCfg().includes('Liquidaciones por edificio') &&
    ajustesVisibles().includes('moneda') && ajustesVisibles().includes('whatsappModo') && !ajustesVisibles().includes('diaPago') && !ajustesVisibles().includes('comisionTipo') && !ajustesVisibles().includes('itbisComision') &&
    !$('[data-correo-open]').closest('.cfg-row').hidden && $('[data-didit-open]').closest('.cfg-row').hidden);
  document.dispatchEvent(new CustomEvent('rc-plan', { detail:{ plan:'completo', modulos: todasLasVistas.concat(permisosAP), rol:'' } })); await wait();

  $('.nav-item[data-view="proveedores"]').click(); await wait();
  check('Autopartes: Proveedores vacío, ofrece crear', $('#tableProveedores').textContent.includes('Todavía no hay proveedores'));
  $('[data-view="proveedores"] .mgmt-actions [data-act="ap-nuevo-proveedor"]').click(); await wait();
  set('mf-nombre', 'Repuestos del Caribe SRL'); set('mf-telefono', '809-555-0101');
  await submit();
  check('proveedor guardado', $('#tableProveedores').textContent.includes('Repuestos del Caribe SRL'));
  $('.nav-item[data-view="inventario"]').click(); await wait();
  $('[data-view="inventario"] .mgmt-actions [data-act="ap-nuevo-producto"]').click(); await wait();
  set('mf-codigo', 'FIL-0231'); set('mf-nombre', 'Filtro de aceite'); set('mf-marca', 'Bosch'); set('mf-vehiculos', 'Toyota Corolla 2009-2013');
  set('mf-costo', '150'); set('mf-precio', '295'); set('mf-precioMayor', '250'); set('mf-stock', '2'); set('mf-stockMinimo', '3');
  $('#mf-categoria').value = 'Filtros';
  await submit();
  check('producto en el inventario, con existencia baja', $('#tableProductos').textContent.includes('Filtro de aceite') && stockDe('FIL-0231') === '2 · baja' && $('[data-count="stockBajo"]').textContent === '1');
  $('[data-view="inventario"] .mgmt-actions [data-act="ap-nuevo-producto"]').click(); await wait();
  set('mf-codigo', 'FIL-0231'); set('mf-nombre', 'Otro filtro'); set('mf-precio', '10');
  await submit();
  check('no repite códigos', (noticeText() || '').includes('ya es de "Filtro de aceite"'));
  await okNotice();
  set('mf-codigo', 'BAT-12'); set('mf-nombre', 'Batería 12V 45Ah'); set('mf-precio', '5000'); set('mf-stock', '0');
  $('#mf-itbis').checked = false;
  await submit();
  check('producto agotado y exento', stockDe('BAT-12').includes('Agotado') && $('[data-count="stockBajo"]').textContent === '2' && $('#invStats').textContent.includes('Existencia baja'));
  $('#btnImportarProductos').click(); await wait(500);
  check('previsualiza productos nuevos y existentes antes de importar', (noticeText() || '').includes('agregarán 1 producto') &&
    (noticeText() || '').includes('actualizarán 1 producto existente') && (noticeText() || '').includes('se conservará'));
  await okNotice(); await wait(500);
  check('importa productos y conserva la existencia existente', $('#tableProductos').textContent.includes('Bujía importada') &&
    filaDe('FIL-0231').children[1].textContent.includes('Denso') && stockDe('FIL-0231') === '2 · baja' && stockDe('BUJ-123') === '4');
  check('muestra el resultado de la importación', (noticeText() || '').includes('1 producto agregado') && (noticeText() || '').includes('1 producto actualizado'));
  await okNotice();
  filaDe('FIL-0231').querySelector('[data-act="ap-etiquetas"]').click(); await wait();
  check('etiqueta con QR del producto', $('#mgmtFormFields .ap-qr-muestra svg') !== null);
  const impresasAntes = impresos.length;
  await submit(); await wait(200);
  check('imprime las etiquetas QR', impresos.length > impresasAntes);

  // Pedido sugerido y orden de compra
  $('.nav-item[data-view="compras"]').click(); await wait();
  $('[data-view="compras"] [data-act="ap-pedido-sugerido"]').click(); await wait();
  check('pedido sugerido agrupado por proveedor', modalAP() && modalAP().textContent.includes('Filtro de aceite') && modalAP().textContent.includes('Batería'));
  botonModal('Cerrar').click(); await wait();

  // Compra: suma a la existencia y actualiza el costo
  $('[data-view="compras"] [data-act="ap-nueva-compra"]').click(); await wait();
  check('nueva compra abierta', $('#compraOverlay').classList.contains('show'));
  set('compraBuscar', 'fil-0231'); $('#compraBuscar').dispatchEvent(new KeyboardEvent('keydown', { key:'Enter', bubbles:true })); await wait();
  check('el código exacto agrega el producto a la compra', $('#compraLineas').textContent.includes('Filtro de aceite'));
  $('#compraProveedor').value = [...$('#compraProveedor').options].find(o => o.value).value;
  const cantCompra = $('#compraLineas [data-campo="cantidad"]');
  cantCompra.value = '10'; cantCompra.dispatchEvent(new Event('input', { bubbles:true })); cantCompra.dispatchEvent(new Event('change', { bubbles:true }));
  const costoCompra = $('#compraLineas [data-campo="costo"]');
  costoCompra.value = '160'; costoCompra.dispatchEvent(new Event('input', { bubbles:true })); costoCompra.dispatchEvent(new Event('change', { bubbles:true }));
  set('compraFactura', 'B0100000123');
  $('#compraGuardar').click(); await wait(300);
  check('al registrar la compra ofrece imprimir etiquetas', (noticeText() || '').includes('etiquetas QR'));
  $('#noticeCancelBtn').click(); await wait();
  check('compra registrada con su total', !$('#compraOverlay').classList.contains('show') && $('#tableCompras').textContent.includes('Repuestos del Caribe SRL') && $('#tableCompras').textContent.includes(num2(1600)));
  $('.nav-item[data-view="inventario"]').click(); await wait();
  check('la compra suma a la existencia y cambia el costo', stockDe('FIL-0231') === '12' && $('#tableProductos').textContent.includes(num2(160)) && $('[data-count="stockBajo"]').textContent === '1');

  // Caja táctil: venta con ITBIS incluido, turno, NCF y devuelta
  check('"Vender" desactivado si está agotado', filaDe('BAT-12').querySelector('[data-act="ap-vender"]').disabled);
  filaDe('FIL-0231').querySelector('[data-act="ap-vender"]').click(); await wait();
  check('"Vender" lleva a la caja con el producto', document.body.dataset.activeView === 'caja' && caja('#apcLineas').textContent.includes('Filtro de aceite'));
  set('apcBuscar', 'FIL-0231'); $('#apcBuscar').dispatchEvent(new KeyboardEvent('keydown', { key:'Enter', bubbles:true })); await wait();
  check('volver a escanear suma la cantidad', caja('.apc-cant span').textContent === '2');
  check('total con ITBIS incluido', caja('#apcTotales').textContent.includes(num2(90)) && caja('#apcTotales').textContent.includes(num2(500)) && caja('#apcCobrar').textContent.includes(num2(590)));
  set('apcBuscar', 'bateria'); await wait();
  check('la cuadrícula muestra los agotados, sin poder tocarlos', caja('#apcGrid').textContent.includes('Agotado') && caja('#apcGrid .apc-prod.agotado').disabled);
  set('apcBuscar', '');
  check('categorías en chips', [...document.querySelectorAll('#apcChips .apc-chip')].map(b => b.textContent).join(',') === 'Todo,Filtros');
  caja('.apc-linea-info').click(); await wait();
  check('tocar una línea abre el teclado con el precio (con permiso)', modalAP() && modalAP().querySelector('[data-campo="precio"]') !== null && modalAP().querySelectorAll('.apc-tecla').length >= 12);
  botonModal('Cancelar').click(); await wait();
  caja('#apcCobrar').click(); await wait(200);
  check('sin turno no cobra: pide abrirlo', modalAP() && modalAP().textContent.includes('Fondo inicial'));
  modalAP().querySelector('[data-cajero]').value = 'Ana';
  modalAP().querySelector('[data-fondo]').focus(); teclear('1000');
  botonModal('Abrir turno').click(); await wait(400);
  check('turno abierto y pasa al cobro', window.rcGestion.db.apturnos.length === 1 && window.rcGestion.db.apturnos[0].fondo === 1000 && caja('#apcBarra').textContent.includes('Turno No. 1') &&
    modalAP() && modalAP().textContent.includes('Total a pagar'));
  check('comprobante B02 por defecto', modalAP().querySelector('[data-comp="B02"]').classList.contains('activo'));
  modalAP().querySelector('[data-rapido="1000"]').click(); await wait();
  check('efectivo rápido y devuelta', modalAP().querySelector('[data-res]').textContent.includes('Devuelta') && modalAP().querySelector('[data-res]').textContent.includes(num2(410)));
  botonModal('Cobrar e imprimir').click(); await wait(500);
  check('factura con NCF y devuelta en pantalla', modalAP() && modalAP().textContent.includes('Factura No. 000001') && modalAP().textContent.includes('B0200000001') && modalAP().textContent.includes(num2(410)));
  const factura = impresos.slice(-1)[0];
  check('el ticket lleva NCF, ITBIS y QR', factura && factura.body.includes('B0200000001') && factura.body.includes('FACTURA DE CONSUMO') && factura.body.includes('<svg') && factura.body.includes('Repuestos El Pistón'));
  botonModal('Nueva venta').click(); await wait();
  check('la caja queda vacía', caja('#apcLineas').textContent.includes('Venta vacía') && window.rcGestion.db.ajustes.apNcf.B02.siguiente === 2);
  $('.nav-item[data-view="tablero"]').click(); await wait();
  check('el panel muestra la venta de hoy y lo más vendido', $('#apPanel .ap-graf-col') !== null && $('#apPanel .stat-grid').textContent.includes(num2(590)) && $('#apPanel').textContent.includes('Filtro de aceite'));

  // Cliente con crédito y precio de mayorista
  $('.nav-item[data-view="apclientes"]').click(); await wait();
  $('[data-view="apclientes"] .mgmt-actions [data-act="ap-nuevo-cliente"]').click(); await wait();
  set('mf-nombre', 'Taller Méndez'); $('#mf-tipoPrecio').value = 'mayor'; $('#mf-credito').checked = true; set('mf-diasCredito', '15');
  await submit();
  check('cliente de la tienda con crédito', $('#tableApClientes').textContent.includes('Taller Méndez') && $('#tableApClientes').textContent.includes('Mayorista'));
  $('#tableApClientes [data-act="ap-vender-cliente"]').click(); await wait();
  check('"Venderle en caja" pone al cliente', caja('#apcCliente').textContent.includes('Taller Méndez'));
  caja('#apcGrid .apc-prod:not(.agotado)').click(); await wait();
  check('precio de mayorista para el cliente', caja('#apcCobrar').textContent.includes(num2(250)));
  caja('#apcCobrar').click(); await wait(200);
  modalAP().querySelector('[data-credito]').click(); await wait();
  botonModal('Cobrar sin imprimir').click(); await wait(500);
  check('venta a crédito', modalAP() && modalAP().textContent.includes('A crédito'));
  botonModal('Nueva venta').click(); await wait();
  $('.nav-item[data-view="apclientes"]').click(); await wait();
  check('el cliente debe la factura', $('#tableApClientes').textContent.includes(num2(250)) && $('#apClientesStats').textContent.includes(num2(250)));
  $('#tableApClientes [data-act="ap-abonar"]').click(); await wait();
  await submit(); await wait(200);
  check('abono salda la cuenta e imprime recibo', !$('#tableApClientes [data-act="ap-abonar"]') && impresos.slice(-1)[0].body.includes('RECIBO DE ABONO'));

  // Cotización: se guarda y luego se factura desde la caja
  $('.nav-item[data-view="caja"]').click(); await wait();
  caja('[data-act="modo"][data-id="cotizacion"]').click(); await wait();
  caja('#apcGrid .apc-prod:not(.agotado)').click(); await wait();
  caja('#apcCobrar').click(); await wait(400);
  $('.nav-item[data-view="ventas"]').click(); await wait();
  $('#ventasTabs [data-tab="cotizaciones"]').click(); await wait();
  check('cotización guardada', $('#tableVentas').textContent.includes('000001') && $('#tableVentas').textContent.includes('Vigente'));
  $('#tableVentas [data-act="ap-cot-a-caja"]').click(); await wait();
  check('"Facturar" carga la cotización en la caja', document.body.dataset.activeView === 'caja' && caja('#apcLineas').textContent.includes('Filtro de aceite') && caja('[data-act="modo"][data-id="factura"]').classList.contains('activo'));
  caja('[data-act="vaciar"]').click(); await wait();
  await okNotice();

  // Devolución con nota de crédito (B04)
  $('.nav-item[data-view="ventas"]').click(); await wait();
  $('#ventasTabs [data-tab="facturas"]').click(); await wait();
  check('facturas del mes con su NCF', $('#tableVentas').textContent.includes('B0200000001') && $('#ventasStats').textContent.includes('ITBIS'));
  [...document.querySelectorAll('#tableVentas tbody tr')].find(tr => tr.textContent.includes('B0200000001')).querySelector('[data-act="ap-devolucion"]').click(); await wait();
  set('mf-dev_0', '1'); set('mf-motivo', 'No le sirvió al vehículo');
  await submit(); await wait(200);
  check('devolución con nota de crédito B04', window.rcGestion.db.apdevoluciones.length === 1 && window.rcGestion.db.apdevoluciones[0].ncf === 'B0400000001' && impresos.slice(-1)[0].body.includes('NOTA DE CRÉDITO'));
  [...document.querySelectorAll('#tableVentas tbody tr')].find(tr => tr.textContent.includes('B0200000001')).querySelector('[data-act="ap-anular-venta"]').click(); await wait();
  check('con devoluciones no se anula', (noticeText() || '').includes('devoluciones'));
  await okNotice();
  $('.nav-item[data-view="inventario"]').click(); await wait();
  check('existencia tras ventas y devolución', stockDe('FIL-0231') === '10');
  filaDe('FIL-0231').querySelector('[data-act="ap-movimientos"]').click(); await wait();
  check('movimientos del producto: compra, ventas y devolución', modalAP().textContent.includes('Compra No. 1') && modalAP().textContent.includes('Factura No. 1') && modalAP().textContent.includes('Devolución No. 1') && modalAP().textContent.includes('-2'));
  botonModal('Cerrar').click(); await wait();

  // Cerrar turno contando el efectivo: fondo 1000 + venta 590 + abono 250 − devolución 295 = 1545
  $('.nav-item[data-view="caja"]').click(); await wait();
  caja('[data-act="cerrar-turno"]').click(); await wait();
  modalAP().querySelector('[data-den="1000"][data-d="1"]').click();
  modalAP().querySelector('[data-den="500"][data-d="1"]').click(); await wait();
  check('el cierre muestra el faltante (con permiso de cuadre)', modalAP().querySelector('[data-res]').textContent.includes('Faltante') && modalAP().querySelector('[data-res]').textContent.includes(num2(45)));
  botonModal('Cerrar turno').click(); await wait();
  await okNotice(); await wait(300);
  const turno = window.rcGestion.db.apturnos[0];
  check('turno cerrado con su cuadre', turno.cerrado && turno.contado === 1500 && turno.esperado === 1545 && turno.diferencia === -45 && caja('#apcBarra').textContent.includes('Caja cerrada') &&
    impresos.slice(-1)[0].body.includes('CIERRE DE CAJA'));

  // Permisos internos: sin ellos, no se ven precios de costo, descuentos ni el cuadre
  document.dispatchEvent(new CustomEvent('rc-plan', { detail:{ plan:'completo', modulos: todasLasVistas, rol:'' } })); await wait();
  $('.nav-item[data-view="inventario"]').click(); await wait();
  check('sin "Ver costos": el inventario no muestra el costo', !$('#tableProductos thead').textContent.includes('Costo') && !$('#invStats').textContent.includes('Valor al costo'));
  filaDe('FIL-0231').querySelector('[data-act="ap-vender"]').click(); await wait();
  check('sin "Aplicar descuentos": no hay botón de descuento', caja('#apcBtnDesc').hidden);
  caja('.apc-linea-info').click(); await wait();
  check('sin "Cambiar precios": la línea no deja cambiar el precio', modalAP().querySelector('[data-campo="precio"]') === null);
  botonModal('Cancelar').click(); await wait();
  caja('[data-act="vaciar"]').click(); await wait(); await okNotice();
  $('.nav-item[data-view="tablero"]').click(); await wait();
  check('sin "Configurar la tienda": no aparece el botón', $('[data-view="tablero"] [data-act="ap-config-tienda"]').hidden);

  document.dispatchEvent(new KeyboardEvent('keydown', { key:'k', ctrlKey:true, bubbles:true })); await wait();
  set('buscarInput', 'corolla'); await wait();
  check('la búsqueda global encuentra piezas por vehículo', $('#buscarResultados').textContent.includes('Producto') && $('#buscarResultados').textContent.includes('Filtro de aceite'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true })); await wait();
  $('#buscarOverlay').classList.remove('show');
  document.dispatchEvent(new CustomEvent('rc-plan', { detail:{ plan:'completo' } })); await wait();
  $('.nav-item[data-view="resumen"]').click(); await wait();
  window.rcGestion.printHtml = printHtmlReal;

  // ---------- Cuenta: entrar con correo y contraseña ----------
  // El servidor de cuentas es el simulado de run.js; la licencia "__prueba" lo controla.
  const gateLic = $('#licenseGate');
  const prueba = (d) => window.rcCuenta.vincular({ licencia:'__prueba', empresa: JSON.stringify(d || {}), email:'', clave:'', equipo:'' });
  const estadoLic = () => $('#licenseGateStatus').textContent;
  const navVisibles = () => [...document.querySelectorAll('.side-nav .nav-item[data-view]')].filter(b => b.offsetParent !== null).map(b => b.dataset.view);
  localStorage.setItem('rc_device_id', 'equipo-prueba');
  const entrarCon = async (email, clave) => {
    gateLic.classList.remove('gate-hidden');
    [...gateLic.querySelectorAll('form')].forEach(f => { f.hidden = f.id !== 'gateEntrar'; });
    $('#gateEmail').value = email;
    $('#gateClave').value = clave;
    $('#gateEntrarBtn').click(); await wait(700);
  };

  check('la puerta pide correo y contraseña', !!$('#gateEmail') && $('#gateClave').type === 'password' && !$('#licenseKeyInput'));
  await entrarCon('redactor@prueba.do', 'otra');
  check('contraseña incorrecta: no abre y lo dice', !gateLic.classList.contains('gate-hidden') && /contraseña/i.test(estadoLic()));
  await prueba({ caido:'red' });
  await entrarCon('redactor@prueba.do', 'clave-redactor');
  check('sin conexión con el servidor: lo dice', !gateLic.classList.contains('gate-hidden') && /conex/i.test(estadoLic()));
  await prueba({ caido:502 });
  await entrarCon('redactor@prueba.do', 'clave-redactor');
  check('servidor con error 502: también "sin conexión"', !gateLic.classList.contains('gate-hidden') && /conex/i.test(estadoLic()));
  await prueba({ caido:'incompleto' });
  await entrarCon('redactor@prueba.do', 'clave-redactor');
  check('respuesta incompleta del servidor: explica el problema al entrar', !gateLic.classList.contains('gate-hidden') && /mensaje incompleto/i.test(estadoLic()));
  await prueba({ caido:null });

  // El plan sale del token firmado
  await entrarCon('redactor@prueba.do', 'clave-redactor');
  check('cuenta "solo redactor": abre solo el redactor', gateLic.classList.contains('gate-hidden') && document.body.dataset.plan === 'redactor' &&
    document.body.dataset.activeView === 'redactor' && navVisibles().join(',') === 'redactor,configuracion' && $('#btnBuscar').offsetParent === null);
  check('la sesión no llega a la ventana', !JSON.stringify(window.rcCuentaActual).includes('ses-') && window.rcCuentaActual.email === 'redactor@prueba.do');
  $('.nav-item[data-view="cobros"]').click(); await wait();
  check('no se puede entrar a la gestión', document.body.dataset.activeView === 'redactor');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'k', ctrlKey:true, bubbles:true })); await wait();
  check('ni con la búsqueda (Ctrl+K)', !$('#buscarOverlay').classList.contains('show'));
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  const tarjetasCfgR = () => [...document.querySelectorAll('.view[data-view="configuracion"] .cfg-card')].filter(x => x.offsetParent !== null).map(x => x.querySelector('h3').textContent);
  check('Configuración sin lo de gestión, con el papel', [...document.querySelectorAll('.solo-completo')].every(el => el.offsetParent === null) &&
    document.querySelector('[data-ajuste="papel"]').offsetParent !== null && document.querySelector('[data-ajuste="moneda"]').offsetParent === null &&
    document.querySelector('[data-ajuste="tema"], .cfg-swatch').offsetParent !== null);
  check('solo redactor: Configuración con lo del redactor (despacho, abogado, papel y JCE)', tarjetasCfgR().join(',') === 'Apariencia,Despacho,Valores predeterminados,Abogado,Datos y respaldos,Integraciones,Mi cuenta,Seguridad,Actualizaciones' &&
    ['despacho', 'despachoTelefono', 'papel', 'abogadoNombre'].every(k => document.querySelector('[data-ajuste="' + k + '"]').offsetParent !== null) &&
    ['firma', 'whatsappModo', 'datosPago', 'salida', 'diaPago'].every(k => document.querySelector('[data-ajuste="' + k + '"]').offsetParent === null) &&
    $('[data-correo-open]').offsetParent === null && $('[data-didit-open]').offsetParent !== null);
  check('"Mi cuenta" con su correo y la empresa', !$('#cfgCuenta').hidden && $('#cfgCuentaEmail').textContent.includes('redactor@prueba.do') && $('#cfgCuentaNombre').textContent.includes('Bufete de prueba'));
  $('#btnAyuda').click(); await wait();
  check('la ayuda ofrece solo el redactor', [...document.querySelectorAll('.tour-menu-grid [data-tour]')].filter(b => !b.hidden).map(b => b.dataset.tour).join(',') === 'general,redactor');
  document.querySelector('.tour-menu [data-tour="todo"]').click(); await wait();
  check('recorrido del plan redactor: 9 pasos, sin búsqueda', document.querySelector('.tour-cuenta').textContent === '1 de 9');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true })); await wait();

  // Sincronización: los datos que había se suben a la cuenta
  await window.rcSync.ahora(); await wait(300);
  let srv = await prueba();
  check('los datos del redactor se sincronizan con la cuenta', srv.llamadas.some(l => l.ruta === '/sync' && l.conSesion) && srv.registros > 0 && !window.rcSync.estado().error);
  check('el indicador del menú dice que está al día', $('#syncStatus').dataset.estado === 'ok');

  // ¿Olvidaste el PIN? Con la contraseña de la cuenta
  $('#btnPinSettings').click(); await wait();
  $('#pinNew').value = '2468'; $('#pinNew2').value = '2468';
  $('#pinSetupSave').click(); await wait(800);
  await okNotice();
  $('#btnLockNow').click(); await wait();
  $('#pinForgot').click();
  $('#pinLockInput').value = 'no-es-esta';
  $('#pinLockBtn').click(); await wait(500);
  check('PIN olvidado: otra contraseña no lo quita', !$('#pinLock').hidden && $('#pinLockStatus').textContent.includes('contraseña'));
  $('#pinLockInput').value = 'clave-redactor';
  $('#pinLockBtn').click(); await wait(500);
  check('la contraseña de la cuenta desbloquea y quita el PIN', $('#pinLock').hidden && localStorage.getItem('renthouse.pin') === null);
  await okNotice();

  // Tokens que no valen
  await entrarCon('manipulado@prueba.do', 'clave-falsa');
  check('token manipulado: no abre', !gateLic.classList.contains('gate-hidden') && estadoLic().includes('firma válida'));
  await entrarCon('ajeno@prueba.do', 'clave-ajena');
  check('token de otro equipo: no abre', !gateLic.classList.contains('gate-hidden') && estadoLic().includes('firma válida'));

  // Cuenta completa: vuelve todo
  await entrarCon('completo@prueba.do', 'clave-completo');
  check('cuenta "completa": todo el menú', gateLic.classList.contains('gate-hidden') && document.body.dataset.plan === 'completo' && navVisibles().length === 17 && !navVisibles().includes('inventario') && $('#btnBuscar').offsetParent !== null);
  $('.nav-item[data-view="cobros"]').click(); await wait();
  check('y se puede entrar a la gestión', document.body.dataset.activeView === 'cobros');
  window.rcGestion.db.propietarios.push({ id:'prop-sync', nombre:'Propietaria de la nube', telefono:'809-555-0101' });
  await window.rcGestion.persist(); await window.rcSync.ahora(); await wait(300);
  srv = await prueba();
  check('con la gestión, también se suben sus datos', srv.colecciones.includes('propietarios') && srv.llamadas.some(l => l.ruta === '/sync' && l.cambios > 0) && !window.rcSync.estado().error);
  await prueba({ inyectar:{ c:'propietarios', id:'prop-otro-equipo', datos:{ id:'prop-otro-equipo', nombre:'Creada en la otra caja' } } });
  await window.rcSync.ahora(); await wait(400);
  check('lo que se crea en otro equipo llega a este', window.rcGestion.db.propietarios.some(p => p.id === 'prop-otro-equipo' && p.nombre === 'Creada en la otra caja'));
  $('.nav-item[data-view="propietarios"]').click(); await wait(300);
  check('y se ve en la lista', $('[data-view="propietarios"].view').textContent.includes('Creada en la otra caja'));

  // Secciones limitadas por la cuenta
  await entrarCon('limitado@prueba.do', 'clave-limitado');
  check('cuenta con secciones: solo esas en el menú', gateLic.classList.contains('gate-hidden') && navVisibles().join(',') === 'casos,agenda,redactor,configuracion' &&
    document.body.dataset.activeView === 'casos' && document.body.dataset.plan === 'completo');
  check('sin los títulos de grupos vacíos', [...document.querySelectorAll('.side-nav .nav-label')].filter(l => !l.hidden).map(l => l.textContent).join(',') === 'Legal,Documentos');
  $('.nav-item[data-view="cobros"]').click(); await wait();
  check('no se entra a una sección no permitida', document.body.dataset.activeView === 'casos');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'k', ctrlKey:true, bubbles:true })); await wait();
  $('#buscarInput').value = 'a'; $('#buscarInput').dispatchEvent(new Event('input', { bubbles:true })); await wait();
  check('la búsqueda solo trae casos', $('#buscarOverlay').classList.contains('show') && !$('#buscarOverlay').textContent.match(/Inquilino|Edificio|Apartamento|Recibo|Propietario/));
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true })); await wait();
  $('#buscarOverlay').classList.remove('show');
  $('.nav-item[data-view="configuracion"]').click(); await wait(300);
  check('sin rol: no ve "Usuarios y permisos"', $('#cfgUsuarios').hidden && !$('#cfgCuenta').hidden);
  $('#btnAyuda').click(); await wait();
  check('la ayuda ofrece solo sus secciones', [...document.querySelectorAll('.tour-menu-grid [data-tour]')].filter(b => !b.hidden).map(b => b.dataset.tour).join(',') === 'general,casos,agenda,redactor');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true })); await wait();

  // Cuenta solo de Autopartes (una tienda de repuestos)
  await entrarCon('tienda@prueba.do', 'clave-tienda');
  check('cuenta de tienda: solo Autopartes y Configuración', navVisibles().join(',') === 'tablero,caja,ventas,inventario,configuracion' &&
    ['tablero', 'inventario', 'configuracion'].includes(document.body.dataset.activeView) && [...document.querySelectorAll('.side-nav .nav-label')].filter(l => !l.hidden).map(l => l.textContent).join(',') === 'Autopartes');
  check('el menú dice "Autopartes"', $('.side-nav .brand .sub').textContent === 'Autopartes');
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'k', ctrlKey:true, bubbles:true })); await wait();
  $('#buscarInput').value = 'a'; $('#buscarInput').dispatchEvent(new Event('input', { bubbles:true })); await wait();
  check('su búsqueda no trae datos de alquileres', !$('#buscarOverlay').textContent.match(/Inquilino|Edificio|Apartamento|Recibo|Propietario|Caso/));
  document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true })); await wait();
  $('#buscarOverlay').classList.remove('show');
  await entrarCon('limitado@prueba.do', 'clave-limitado');
  check('otra cuenta: vuelve el subtítulo', $('.side-nav .brand .sub').textContent !== 'Autopartes');

  // Contraseña temporal: hay que cambiarla antes de entrar
  await entrarCon('nueva@prueba.do', 'temp-1234-abcd');
  check('contraseña temporal: pide una nueva', !gateLic.classList.contains('gate-hidden') && !$('#gateCambiar').hidden);
  $('#camNueva').value = 'corta'; $('#camNueva2').value = 'corta';
  $('#camGuardar').click(); await wait(400);
  check('la nueva debe tener 8 caracteres', !$('#gateCambiar').hidden && $('#camStatus').textContent.includes('8'));
  $('#camNueva').value = 'mi-clave-nueva'; $('#camNueva2').value = 'mi-clave-nueva';
  $('#camGuardar').click(); await wait(700);
  check('con la nueva, abre con sus secciones', gateLic.classList.contains('gate-hidden') && navVisibles().join(',') === 'agenda,redactor');

  // Dueña de la empresa: ve sus módulos y da permisos dentro de ellos
  await entrarCon('admin@prueba.do', 'clave-admin');
  $('.nav-item[data-view="configuracion"]').click(); await wait(600);
  const adminLista = () => $('#cfgUsuariosLista').textContent;
  const tarjetaMod = (a) => $('#cfgModulosLista .mod-card[data-mod="' + a + '"]');
  check('administradora: "Usuarios y permisos" con sus empleados y sus permisos por módulo', !$('#cfgUsuarios').hidden && adminLista().includes('Recepción') &&
    adminLista().includes('nueva@prueba.do') && adminLista().includes('Legal: Agenda · Redactor de contratos') && $('#cfgUsuariosDesc').textContent.includes('Usuarios: 1 de 2'));
  check('ve los módulos de su empresa (activos y no incluidos), sin poder activarlos', !$('#cfgModulos').hidden &&
    tarjetaMod('legal').textContent.includes('Activo') && tarjetaMod('redactor').textContent.includes('Activo') &&
    tarjetaMod('autopartes').classList.contains('off') && tarjetaMod('autopartes').textContent.includes('No incluido') && !$('#cfgModulos [data-act="mod-activar"]'));
  srv = await prueba();
  check('la petición va con su sesión', srv.llamadas.some(l => l.ruta === '/admin' && l.accion === 'usuarios-listar' && l.conSesion));
  $('#cfgUsuariosNuevo').click(); await wait(300);
  const accesos = [...document.querySelectorAll('#mgmtFormFields select[name^="acc_"]')].map(x => x.name);
  check('nuevo usuario: permisos solo de los módulos de la empresa', $('#mgmtFormTitle').textContent === 'Nuevo usuario' && accesos.join(',') === 'acc_legal,acc_redactor' && !$('#mf-rol'));
  const bloquePer = (a) => document.querySelector('#mgmtFormFields [name="per_' + a + '"]').closest('.full');
  check('"Todo el módulo" por defecto, sin casillas a la vista', $('#mf-acc_legal').value === 'todo' && bloquePer('legal').hidden && $('#mf-configuracion').checked);
  set('mf-nombre', 'Abogada asociada');
  set('mf-email', 'abogada@prueba.do');
  $('#mf-acc_legal').value = 'elegir'; $('#mf-acc_legal').dispatchEvent(new Event('input', { bubbles:true })); await wait();
  check('"Elegir pantallas y permisos" muestra las pantallas del módulo', !bloquePer('legal').hidden && bloquePer('legal').textContent.includes('Casos') && bloquePer('legal').textContent.includes('Agenda'));
  document.querySelectorAll('#mgmtFormFields input[name="per_legal"]').forEach(x => { x.checked = x.value === 'casos'; });
  await submit(); await wait(600);
  srv = await prueba();
  const creada = srv.llamadas.find(l => l.accion === 'usuario-crear');
  check('crea el usuario con esos permisos', !!creada && creada.nombre === 'Abogada asociada' && creada.email === 'abogada@prueba.do' && creada.modulos.join(',') === 'casos,redactor,configuracion');
  check('y muestra la contraseña temporal', (noticeText() || '').includes('tmp-aaaa-bbbb-cccc') && (noticeText() || '').includes('abogada@prueba.do'));
  await okNotice();
  check('el límite de usuarios desactiva "Nuevo usuario"', $('#cfgUsuariosNuevo').disabled && $('#cfgUsuariosDesc').textContent.includes('2 de 2'));
  document.querySelector('#cfgUsuariosLista [data-act="usr-editar"][data-id="u-temp"]').click(); await wait(300);
  check('editar: muestra lo que tiene por módulo', $('#mf-acc_legal').value === 'elegir' && $('#mf-acc_redactor').value === 'todo' && !$('#mf-configuracion').checked &&
    [...document.querySelectorAll('#mgmtFormFields input[name="per_legal"]:checked')].map(x => x.value).join(',') === 'agenda');
  $('#mf-acc_redactor').value = 'no';
  await submit(); await wait(600);
  srv = await prueba();
  const permisosGuardados = srv.llamadas.find(l => l.accion === 'usuario-guardar');
  check('quitarle un módulo a un empleado', !!permisosGuardados && permisosGuardados.id === 'u-temp' && permisosGuardados.modulos.join(',') === 'agenda' && adminLista().includes('Legal: Agenda') && !adminLista().includes('Legal: Agenda · Redactor'));
  await okNotice();
  document.querySelector('#cfgUsuariosLista [data-act="usr-suspender"][data-id="u-temp"]').click(); await wait(200);
  await okNotice(); await wait(500);
  srv = await prueba();
  check('suspender a un empleado', srv.llamadas.some(l => l.accion === 'usuario-guardar' && l.suspendido === true) && adminLista().includes('Suspendido') &&
    document.querySelector('#cfgUsuariosLista [data-act="usr-suspender"][data-id="u-temp"]').textContent === 'Reactivar');

  // Vendedor: elige los módulos de cada empresa (como las aplicaciones de Odoo)
  await entrarCon('vendedor@prueba.do', 'clave-vendedor');
  $('.nav-item[data-view="configuracion"]').click(); await wait(700);
  check('vendedor: lista de empresas con sus módulos', adminLista().includes('Bufete de prueba') && $('#cfgUsuariosLista .mod-chip[data-mod="legal"]') && !$('#cfgUsuariosLista .mod-chip[data-mod="autopartes"]'));
  check('y el catálogo de módulos con cuántas empresas usan cada uno', tarjetaMod('legal').textContent.includes('En 1 empresa') && tarjetaMod('autopartes').textContent.includes('Sin empresas'));
  document.querySelector('#cfgUsuariosLista [data-act="usr-empresa"]').click(); await wait(700);
  check('dentro de la empresa: activar o quitar cada módulo', !!document.querySelector('#cfgModulos [data-act="mod-activar"][data-id="autopartes"]') &&
    !!document.querySelector('#cfgModulos [data-act="mod-quitar"][data-id="legal"]'));
  document.querySelector('#cfgModulos [data-act="mod-activar"][data-id="finanzas"]').click(); await wait(700);
  srv = await prueba();
  check('activar Finanzas trae también Alquileres', srv.llamadas.filter(l => l.accion === 'empresa-guardar').pop().modulos.join(',') === 'alquileres,finanzas,legal,redactor' &&
    tarjetaMod('alquileres').textContent.includes('Activo') && tarjetaMod('finanzas').textContent.includes('Activo'));
  await okNotice();
  document.querySelector('#cfgModulos [data-act="mod-quitar"][data-id="alquileres"]').click(); await wait(200);
  check('quitar Alquileres avisa que también se va Finanzas', (noticeText() || '').includes('Finanzas'));
  await okNotice(); await wait(700);
  srv = await prueba();
  check('y quedan los demás', srv.llamadas.filter(l => l.accion === 'empresa-guardar').pop().modulos.join(',') === 'legal,redactor' && tarjetaMod('finanzas').classList.contains('off'));
  await okNotice();
  document.querySelector('#cfgUsuariosLista [data-act="usr-volver"]').click(); await wait(700);
  document.querySelector('#cfgUsuariosLista [data-act="emp-editar"]').click(); await wait(300);
  const tarjetasForm = [...document.querySelectorAll('#mgmtFormFields .mod-cards .check-item')];
  check('editar la empresa: módulos como tarjetas con su descripción', tarjetasForm.length === 5 && tarjetasForm[3].textContent.includes('Caja táctil') &&
    [...document.querySelectorAll('#mgmtFormFields input[name="apps"]:checked')].map(x => x.value).join(',') === 'legal,redactor');
  document.querySelector('#mgmtFormFields input[name="apps"][value="autopartes"]').checked = true;
  await submit(); await wait(600);
  srv = await prueba();
  check('guardar la empresa con Autopartes', srv.llamadas.filter(l => l.accion === 'empresa-guardar').pop().modulos.join(',') === 'legal,autopartes,redactor' &&
    !!$('#cfgUsuariosLista .mod-chip[data-mod="autopartes"]'));
  await okNotice();
  document.querySelector('#cfgUsuariosLista [data-menu]').click();
  document.querySelector('#cfgUsuariosLista [data-act="emp-borrar"]').click(); await wait(200);
  check('eliminar empresa pide confirmar el borrado definitivo de sus datos',
    (noticeText() || '').includes('registros sincronizados') && (noticeText() || '').includes('no se puede deshacer'));
  $('#noticeOkBtn').click(); await wait(700);
  srv = await prueba();
  check('el vendedor elimina la empresa y esta desaparece de la lista',
    srv.llamadas.some(l => l.accion === 'empresa-borrar' && l.id === 'emp-prueba') && $('#cfgUsuariosLista').textContent.includes('Sin empresas'));

  // Le quitan el acceso: al renovar la sesión se cierra el programa
  await entrarCon('admin@prueba.do', 'clave-admin');
  await prueba({ suspender:'admin@prueba.do' });
  await window.rcCuentaRenovar(); await wait(300);
  check('cuenta suspendida: vuelve a la puerta y lo dice', !gateLic.classList.contains('gate-hidden') && !$('#gateEntrar').hidden && /suspendid|desactivad|acceso/i.test(estadoLic()));

  // Cerrar sesión
  await entrarCon('completo@prueba.do', 'clave-completo');
  check('al volver a la cuenta completa, todo de nuevo y sin panel de usuarios', navVisibles().length === 17 && $('#cfgUsuarios').hidden);
  check('botón Cerrar sesión en la barra de arriba, junto a Ayuda', !$('#btnCerrarSesion').hidden && $('#btnAyuda').nextElementSibling === $('#btnCerrarSesion') && $('#btnCerrarSesion').offsetParent !== null);
  $('#btnCerrarSesion').click(); await wait(300);
  check('el botón pide confirmar antes de cerrar la sesión', (noticeText() || '').includes('¿Cerrar la sesión en este equipo?'));
  $('#noticeCancelBtn').click(); await wait();
  check('al cancelar, la sesión sigue abierta', (await window.rcCuenta.estado()).conectada === true);
  srv = await prueba();
  const sesionesAntes = srv.llamadas.filter(l => l.ruta === '/cuenta/salir').length;
  window.rcSync.detener();
  await window.rcCuenta.salir();
  srv = await prueba();
  check('cerrar sesión avisa al servidor', srv.llamadas.filter(l => l.ruta === '/cuenta/salir').length === sesionesAntes + 1);
  check('y ya no queda sesión en el equipo', (await window.rcCuenta.estado()).conectada === false);
  gateLic.classList.add('gate-hidden');

  // Vista estrecha
  check('sin scroll horizontal', document.documentElement.scrollWidth <= window.innerWidth);

  } catch (err) {
    log.push('FALLA excepción en los pasos: ' + err.message + ' | ' + String(err.stack || '').split('\n').slice(1, 3).join(' '));
  }
  return { log };
})();
