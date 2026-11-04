// ---------------------------------------------------------------
// Herramientas del redactor para cualquier documento (no solo contratos
// de alquiler): sirven igual con la licencia "solo redactor".
//
//  - Rellenar campos: un formulario con todos los campos del documento,
//    agrupados por persona o cosa ("... del comprador", "... del
//    vehículo"). Los campos "X en letras" y "X en mayúsculas" se calculan
//    solos a partir de "X"; los montos se escriben con su moneda y las
//    fechas con el calendario.
//  - Fichas: los datos de un grupo (un cliente, un vehículo, tu negocio)
//    se guardan en <carpeta de trabajo>/Fichas para rellenar con ellos
//    cualquier otro documento.
//  - Cláusulas: trozos de texto guardados en <carpeta>/Cláusulas para
//    insertarlos donde esté el cursor.
//  - Buscar y reemplazar (Ctrl+F / Ctrl+H).
//  - Modelos de ejemplo: paquetes de modelos listos para usar (venta de
//    motores: contado, a plazos, pagaré, recibo, carta de saldo y acto
//    de venta para el traspaso).
// ---------------------------------------------------------------
(function(){
  'use strict';
  const ed = window.rcEditor;
  const ui = window.rcUI;
  const files = window.rcFiles || null;
  if (!ed || !ui) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const texto = () => window.rcTexto || {};
  const safeFileName = (name) => String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80);
  const carpetaLista = () => !!(files && ed.hasWorkFolder && ed.hasWorkFolder());

  // ---------- Fechas, montos y cantidades ----------
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function parseFecha(v){
    v = String(v || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (m) return v;
    m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    m = /^(\d{1,2}) de ([a-záéíóú]+) (?:de|del) (\d{4})$/i.exec(v);
    if (m && MESES.includes(m[2].toLowerCase())) return m[3] + '-' + String(MESES.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return '';
  }
  function fechaLarga(iso){
    const [a, m, d] = iso.split('-').map(Number);
    return d + ' de ' + MESES[m - 1] + ' de ' + a;
  }
  // "a los dos (2) días del mes de noviembre del año dos mil veintiséis (2026)"
  function fechaEnLetras(iso){
    const [a, m, d] = iso.split('-').map(Number);
    const enLetras = texto().numeroEnLetras || String;
    return (d === 1 ? 'al primer (1er.) día' : 'a los ' + enLetras(d) + ' (' + d + ') días') + ' del mes de ' + MESES[m - 1] + ' del año ' + enLetras(a) + ' (' + a + ')';
  }
  const esFecha = (label) => /^fecha\b/i.test(label);
  const esCantidad = (label) => /\b(cantidad|n[uú]mero de (cuotas|meses|pagos|d[ií]as)|meses|d[ií]as|a[ñn]os|plazo|cuotas de atraso)\b/i.test(label);
  const esMonto = (label) => !esFecha(label) && !esCantidad(label) && !/\b(n[uú]mero|frecuencia|forma|concepto|recargo|porcentaje)\b/i.test(label) &&
    /\b(precio|monto|inicial|saldo|cuota|valor|importe|honorarios?|alquiler|dep[oó]sito|deuda|suma|pago|abono|total)\b/i.test(label);
  function monedaDe(v){
    const m = /(US\$|RD\$|€|\$)/.exec(String(v || ''));
    return m ? m[1] : '';
  }
  function parseNumero(v){
    const limpio = String(v == null ? '' : v).replace(/US\$|RD\$|€|\$/g, '').replace(/,/g, '').trim();
    return /^-?\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : NaN;
  }
  function fmtDinero(n, moneda){
    return moneda + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // "X en letras" y "X en mayúsculas" se calculan a partir de "X". Si "X" no
  // está en el documento, el formulario la pide igual (sin escribirla en él).
  function derivadoDe(label){
    let m = /^(.*) en letras$/i.exec(label);
    if (m) return { fuente: m[1], tipo: 'letras' };
    m = /^(.*) en may[uú]sculas$/i.exec(label);
    if (m) return { fuente: m[1], tipo: 'mayus' };
    return null;
  }
  // El valor de "X" a partir de lo que ya dice "X en letras" (para volver a
  // abrir el formulario de un documento ya rellenado).
  function valorDesdeDerivado(d, v){
    v = String(v || '').trim();
    if (!v || d.tipo === 'mayus') return v;
    if (esFecha(d.fuente)) {
      const m = /(?:\((\d{1,2})\)\s*d[ií]as|primer \(1er\.\) d[ií]a) del mes de ([a-záéíóú]+) del año .*\((\d{4})\)/i.exec(v);
      const mes = m ? MESES.indexOf(m[2].toLowerCase()) : -1;
      return m && mes >= 0 ? m[3] + '-' + String(mes + 1).padStart(2, '0') + '-' + String(m[1] || 1).padStart(2, '0') : '';
    }
    const m = /\(([^()]*)\)\s*$/.exec(v);
    return m ? m[1].trim() : '';
  }
  function calcularDerivado(d, valorFuente, moneda){
    const v = String(valorFuente || '').trim();
    if (!v) return '';
    if (d.tipo === 'mayus') return v.toUpperCase();
    if (esFecha(d.fuente)) { const iso = parseFecha(v); return iso ? fechaEnLetras(iso) : ''; }
    const n = parseNumero(v);
    if (isNaN(n)) return '';
    if (esMonto(d.fuente) && texto().montoEnLetras) return texto().montoEnLetras(n, monedaDe(v) || moneda);
    return texto().numeroEnLetras ? texto().numeroEnLetras(n).toUpperCase() + ' (' + n + ')' : String(n);
  }
  // Lo que se escribe en el formulario, como queda en el documento.
  function valorFinal(label, v, moneda){
    v = String(v == null ? '' : v).trim();
    if (!v) return '';
    if (esFecha(label) && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fechaLarga(v);
    if (esMonto(label)) {
      const n = parseNumero(v);
      if (!isNaN(n)) return fmtDinero(n, monedaDe(v) || moneda);
    }
    return v;
  }

  // Grupo de un campo: lo que va tras el último "del/de la" ("Nombre del
  // comprador" -> "comprador"). Los grupos de un solo campo van a "Otros datos".
  function grupoDe(label){
    const m = /\s(?:del|de la|de los|de las)\s+([^]+)$/i.exec(label);
    if (!m) return '';
    const resto = m[1];
    const otra = /\s(?:del|de la|de los|de las)\s+([^]+)$/i.exec(resto);
    return (otra ? otra[1] : resto).toLowerCase();
  }
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------- Diálogo pequeño para pedir un nombre ----------
  const promptOverlay = document.createElement('div');
  promptOverlay.className = 'overlay';
  promptOverlay.id = 'rcPromptOverlay';
  promptOverlay.innerHTML = '<div class="modal"><h3 id="rcPromptTitulo"></h3><div class="modal-sub" id="rcPromptSub"></div>' +
    '<label for="rcPromptInput" id="rcPromptLabel"></label><input type="text" id="rcPromptInput" autocomplete="off">' +
    '<div class="modal-actions"><button type="button" class="btn-text" id="rcPromptCancelar">Cancelar</button><button type="button" class="btn-brass" id="rcPromptOk">Guardar</button></div></div>';
  document.body.appendChild(promptOverlay);
  let promptResolver = null;
  function pedirTexto(titulo, label, opciones){
    opciones = opciones || {};
    $('rcPromptTitulo').textContent = titulo;
    $('rcPromptSub').textContent = opciones.sub || '';
    $('rcPromptLabel').textContent = label;
    $('rcPromptInput').value = opciones.valor || '';
    $('rcPromptInput').placeholder = opciones.placeholder || '';
    promptOverlay.classList.add('show');
    setTimeout(() => $('rcPromptInput').focus(), 30);
    return new Promise(resolve => { promptResolver = resolve; });
  }
  function cerrarPrompt(valor){
    promptOverlay.classList.remove('show');
    const r = promptResolver;
    promptResolver = null;
    if (r) r(valor);
  }
  $('rcPromptCancelar').addEventListener('click', () => cerrarPrompt(null));
  $('rcPromptOk').addEventListener('click', () => cerrarPrompt($('rcPromptInput').value.trim() || null));
  $('rcPromptInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('rcPromptOk').click(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarPrompt(null); }
  });

  function archivoHtml(nombre, html, tipo){
    return '<!DOCTYPE html>\n<html lang="es">\n<head>\n<meta charset="UTF-8">\n<meta name="generator" content="RentHouse - ' + tipo + '">\n<title>' +
      esc(nombre) + '</title>\n</head>\n<body>\n' + html + '\n</body>\n</html>\n';
  }
  function cuerpoDe(textoArchivo){
    const doc = new DOMParser().parseFromString(String(textoArchivo || '').replace(/^﻿/, ''), 'text/html');
    return doc && doc.body ? doc.body.innerHTML : '';
  }
  // Escribe en la carpeta; si ya existe, pregunta antes de reemplazar.
  async function escribirArchivo(tipo, archivo, contenido, queEs){
    let r = await files.write(tipo, archivo, contenido, false);
    if (!r.ok && r.error === 'existe') {
      if (!(await ui.showConfirmDialog('Ya existe ' + queEs + ' "' + archivo.replace(/\.(json|html)$/i, '') + '". ¿Reemplazarla?', 'Reemplazar'))) return false;
      r = await files.write(tipo, archivo, contenido, true);
    }
    if (!r.ok) { await ui.showNotice('No se pudo guardar: ' + r.error); return false; }
    return true;
  }
  async function pedirCarpeta(){
    if (carpetaLista()) return true;
    await ui.showNotice('Primero elige tu carpeta de trabajo (pestaña Documentos del redactor): ahí se guardan tus fichas, cláusulas y modelos.', 'Carpeta de trabajo');
    return false;
  }

  // ---------- Fichas ----------
  // { nombre, campos: { "Nombre del comprador": "...", ... } }
  const ULTIMO_KEY = 'redactorContratos.ultimosDatos.v1';
  async function leerFichas(){
    if (!carpetaLista()) return [];
    const lista = await files.list();
    if (!lista.ok) return [];
    const fichas = [];
    for (const f of (lista.fichas || []).sort((a, b) => a.name.localeCompare(b.name))) {
      const r = await files.read('ficha', f.name);
      if (!r.ok) continue;
      try {
        const datos = JSON.parse(r.text);
        if (datos && datos.campos) fichas.push({ archivo: f.name, nombre: datos.nombre || f.name.replace(/\.json$/i, ''), campos: datos.campos });
      } catch (err) { /* ficha dañada: se ignora */ }
    }
    return fichas;
  }

  // ---------- Formulario "Rellenar campos" ----------
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.id = 'rellenarOverlay';
  overlay.innerHTML = '<div class="modal modal-form rellenar-modal">' +
    '<h3>Rellenar campos</h3><div class="modal-sub" id="rellenarSub"></div>' +
    '<div class="rellenar-barra">' +
      '<label>Rellenar con <select id="rellenarFicha"></select></label>' +
      '<label>Moneda <select id="rellenarMoneda"><option>RD$</option><option>US$</option><option>€</option><option>$</option></select></label>' +
    '</div>' +
    '<form id="rellenarForm" novalidate><div id="rellenarGrupos"></div>' +
    '<div class="modal-actions"><button type="button" class="btn-text" id="rellenarCancelar">Cancelar</button><button type="submit" class="btn-brass" id="rellenarOk">Rellenar</button></div></form></div>';
  document.body.appendChild(overlay);

  let estado = null; // { campos, derivados: Map(label -> {fuente,tipo}), grupos, fichas }

  function inputDe(label){ return overlay.querySelector('[data-campo="' + CSS.escape(label) + '"]'); }
  function valorDe(label){
    const i = inputDe(label);
    return i ? valorFinal(label, i.value, $('rellenarMoneda').value) : '';
  }
  function actualizarDerivados(){
    if (!estado) return;
    estado.derivados.forEach((d, label) => {
      const nota = overlay.querySelector('[data-derivado="' + CSS.escape(label) + '"]');
      if (nota) {
        const v = calcularDerivado(d, valorDe(d.fuente), $('rellenarMoneda').value);
        nota.textContent = v ? (d.tipo === 'mayus' ? 'En mayúsculas: ' : 'En letras: ') + v : '';
      }
    });
  }

  function controlHtml(c){
    const id = 'rl-' + Math.random().toString(36).slice(2, 9);
    const corto = estado.grupoDeCampo.get(c.label) ? c.label.replace(/\s(?:del|de la|de los|de las)\s+[^]+$/i, '') : c.label;
    let control;
    const iso = esFecha(c.label) ? parseFecha(c.value) : '';
    if (esFecha(c.label) && (iso || !c.value)) {
      control = '<input type="date" id="' + id + '" data-campo="' + esc(c.label) + '" value="' + esc(iso) + '">';
    } else if (c.value.length > 70 || /\b(generales|descripci[oó]n|observaciones|cl[aá]usula|notas?)\b/i.test(c.label)) {
      control = '<textarea id="' + id + '" data-campo="' + esc(c.label) + '" rows="2">' + esc(c.value) + '</textarea>';
    } else {
      control = '<input type="text" id="' + id + '" data-campo="' + esc(c.label) + '" value="' + esc(c.value) + '"' +
        (esMonto(c.label) ? ' inputmode="decimal" placeholder="0.00"' : '') + ' autocomplete="off">';
    }
    const derivados = [...estado.derivados.entries()].filter(([, d]) => d.fuente === c.label).map(([l]) => '<div class="field-help rellenar-derivado" data-derivado="' + esc(l) + '"></div>').join('');
    return '<div' + (control.startsWith('<textarea') ? ' class="full"' : '') + '><label for="' + id + '" title="' + esc(c.label) + '">' + esc(capital(corto)) +
      (c.count > 1 ? ' <span class="rellenar-veces">×' + c.count + '</span>' : '') + '</label>' + control + derivados + '</div>';
  }

  function renderFichasSelect(){
    const sel = $('rellenarFicha');
    const presentes = new Set(estado.campos.map(c => c.label));
    const utiles = estado.fichas.filter(f => Object.keys(f.campos).some(l => presentes.has(l)));
    let ultimo = null;
    try { ultimo = JSON.parse(localStorage.getItem(ULTIMO_KEY) || 'null'); } catch (err) { ultimo = null; }
    const ultimoUtil = ultimo && Object.keys(ultimo).some(l => presentes.has(l) && ultimo[l]);
    sel.innerHTML = '<option value="">Una ficha guardada…</option>' +
      (ultimoUtil ? '<option value="__ultimo__">Datos del último documento rellenado</option>' : '') +
      utiles.map((f, i) => '<option value="' + estado.fichas.indexOf(f) + '">' + esc(f.nombre) + '</option>').join('');
    sel.disabled = !utiles.length && !ultimoUtil;
    estado.ultimo = ultimoUtil ? ultimo : null;
  }

  async function abrirRellenar(){
    const campos = ed.campos();
    if (!campos.length) {
      await ui.showNotice('Este documento no tiene campos. Coloca el cursor en el texto y pulsa "+ Campo", o usa un modelo que ya los tenga.', 'Rellenar campos');
      return;
    }
    const labels = new Set(campos.map(c => c.label));
    const derivados = new Map();
    campos.forEach(c => { const d = derivadoDe(c.label); if (d) derivados.set(c.label, d); });
    // Cada derivado se sustituye en el formulario por su campo de origen
    // (el del documento o uno "virtual" que solo existe en el formulario).
    const visibles = [];
    const virtuales = [];
    campos.forEach(c => {
      const d = derivados.get(c.label);
      if (!d) { if (!visibles.includes(c)) visibles.push(c); return; }
      if (labels.has(d.fuente) || virtuales.some(v => v.label === d.fuente)) return;
      const v = { label: d.fuente, value: valorDesdeDerivado(d, c.value), count: 0, virtual: true };
      virtuales.push(v);
      visibles.push(v);
    });
    // Agrupar por persona o cosa
    const porGrupo = new Map();
    visibles.forEach(c => {
      const g = grupoDe(c.label);
      if (!porGrupo.has(g)) porGrupo.set(g, []);
      porGrupo.get(g).push(c);
    });
    const grupos = [];
    const otros = [];
    porGrupo.forEach((lista, g) => { if (g && lista.length > 1) grupos.push({ nombre: g, campos: lista }); else otros.push(...lista); });
    if (otros.length) grupos.push({ nombre: '', campos: otros });
    const grupoDeCampo = new Map();
    grupos.forEach(g => g.campos.forEach(c => grupoDeCampo.set(c.label, g.nombre)));
    // La moneda propuesta: la de algún monto ya escrito.
    const conMoneda = campos.find(c => esMonto(c.label) && monedaDe(c.value));
    $('rellenarMoneda').value = conMoneda ? monedaDe(conMoneda.value) : 'RD$';
    estado = { campos: campos.concat(virtuales), derivados, grupos, grupoDeCampo, fichas: [] };
    $('rellenarSub').textContent = campos.length + (campos.length === 1 ? ' campo' : ' campos') + (derivados.size ? ' (' + derivados.size + ' se calculan solos)' : '') + '.';
    $('rellenarGrupos').innerHTML = grupos.map((g, i) =>
      '<fieldset class="rellenar-grupo"><legend>' + esc(g.nombre ? capital(g.nombre) : (grupos.length > 1 ? 'Otros datos' : 'Datos')) +
      (g.nombre ? ' <button type="button" class="link-btn" data-guardar-ficha="' + i + '" title="Guardar estos datos para usarlos en otros documentos">Guardar como ficha…</button>' : '') +
      '</legend><div class="form-grid">' + g.campos.map(controlHtml).join('') + '</div></fieldset>').join('');
    renderFichasSelect();
    actualizarDerivados();
    overlay.classList.add('show');
    const primero = overlay.querySelector('[data-campo]');
    if (primero) setTimeout(() => primero.focus(), 30);
    estado.fichas = await leerFichas();
    if (estado) renderFichasSelect();
  }

  function aplicarValores(valores){
    let n = 0;
    Object.keys(valores).forEach(label => {
      const i = inputDe(label);
      const v = valores[label];
      if (!i || v == null || v === '') return;
      i.value = i.type === 'date' ? (parseFecha(v) || '') : v;
      n++;
    });
    actualizarDerivados();
    return n;
  }

  $('rellenarFicha').addEventListener('change', () => {
    const v = $('rellenarFicha').value;
    if (!v || !estado) return;
    const valores = v === '__ultimo__' ? estado.ultimo : (estado.fichas[Number(v)] || {}).campos;
    const n = aplicarValores(valores || {});
    $('rellenarSub').textContent = 'Se completaron ' + n + (n === 1 ? ' campo' : ' campos') + ' con "' + $('rellenarFicha').selectedOptions[0].textContent + '".';
    $('rellenarFicha').value = '';
  });
  $('rellenarMoneda').addEventListener('change', actualizarDerivados);
  overlay.addEventListener('input', (e) => { if (e.target.matches('[data-campo]')) actualizarDerivados(); });
  $('rellenarCancelar').addEventListener('click', () => { overlay.classList.remove('show'); estado = null; });

  overlay.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-guardar-ficha]');
    if (!b || !estado) return;
    if (!(await pedirCarpeta())) return;
    const g = estado.grupos[Number(b.dataset.guardarFicha)];
    const campos = {};
    g.campos.forEach(c => { const v = valorDe(c.label); if (v) campos[c.label] = v; });
    if (!Object.keys(campos).length) { await ui.showNotice('Completa primero los datos de "' + capital(g.nombre) + '".'); return; }
    const partes = [campos['Marca del ' + g.nombre], campos['Modelo del ' + g.nombre], campos['Nombre del ' + g.nombre] || campos['Nombre de la ' + g.nombre]].filter(Boolean);
    const nombre = await pedirTexto('Guardar ficha', 'Nombre de la ficha', { sub: capital(g.nombre) + ': ' + Object.keys(campos).length + ' datos. Podrás usarlos para rellenar otros documentos.', valor: capital(g.nombre) + (partes.length ? ' - ' + partes.join(' ') : '') });
    if (!nombre || !safeFileName(nombre)) return;
    const archivo = safeFileName(nombre) + '.json';
    if (!(await escribirArchivo('ficha', archivo, JSON.stringify({ nombre, campos }, null, 2), 'una ficha llamada'))) return;
    estado.fichas = await leerFichas();
    renderFichasSelect();
    $('rellenarSub').textContent = 'Ficha "' + nombre + '" guardada en la carpeta Fichas.';
  });

  $('rellenarForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!estado) return;
    const moneda = $('rellenarMoneda').value;
    const valores = {};
    estado.campos.forEach(c => { if (!estado.derivados.has(c.label)) valores[c.label] = valorDe(c.label); });
    estado.derivados.forEach((d, label) => {
      const v = calcularDerivado(d, valores[d.fuente], moneda);
      // Si no se puede calcular (p. ej. el monto no es un número), se deja lo que tenía.
      const actual = estado.campos.find(c => c.label === label);
      valores[label] = v || (valores[d.fuente] ? (actual ? actual.value : '') : '');
    });
    const n = ed.rellenarCampos(valores);
    try {
      let ultimo = JSON.parse(localStorage.getItem(ULTIMO_KEY) || '{}') || {};
      Object.keys(valores).forEach(l => { if (valores[l]) ultimo[l] = valores[l]; });
      const claves = Object.keys(ultimo);
      if (claves.length > 300) claves.slice(0, claves.length - 300).forEach(k => delete ultimo[k]);
      localStorage.setItem(ULTIMO_KEY, JSON.stringify(ultimo));
    } catch (err) { /* sin almacenamiento: no pasa nada */ }
    overlay.classList.remove('show');
    estado = null;
    ed.setStatus(n ? 'Se rellenaron ' + n + (n === 1 ? ' campo.' : ' campos.') : 'Sin cambios en los campos.');
  });
  $('btnRellenarCampos').addEventListener('click', abrirRellenar);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('show') && !promptOverlay.classList.contains('show')) { overlay.classList.remove('show'); estado = null; }
  });

  // ---------- Cláusulas ----------
  const listaCl = $('clausulasLista');
  let clausulas = [];
  async function cargarClausulas(){
    if (!carpetaLista()) { clausulas = []; renderClausulas(); return; }
    const r = await files.list();
    clausulas = r.ok ? (r.clausulas || []).map(c => ({ archivo: c.name, nombre: c.name.replace(/\.html$/i, '') })).sort((a, b) => a.nombre.localeCompare(b.nombre)) : [];
    renderClausulas();
  }
  function renderClausulas(){
    $('libCountClausulas').textContent = clausulas.length ? String(clausulas.length) : '';
    $('clausulasSummary').textContent = clausulas.length ? clausulas.length + (clausulas.length === 1 ? ' cláusula' : ' cláusulas') : 'Cláusulas';
    if (!carpetaLista()) { listaCl.innerHTML = '<div class="lib-empty">Elige primero tu carpeta de trabajo: las cláusulas se guardan en su subcarpeta "Cláusulas".</div>'; return; }
    const q = $('clausulasBuscar').value.trim().toLowerCase();
    const lista = clausulas.filter(c => !q || c.nombre.toLowerCase().includes(q));
    listaCl.innerHTML = lista.length ? lista.map(c =>
      '<div class="lib-item"><span class="lib-icon lib-icon-modelo" aria-hidden="true">§</span><div class="lib-main"><span class="lib-name" title="' + esc(c.nombre) + '">' + esc(c.nombre) + '</span></div>' +
      '<div class="lib-actions"><button type="button" class="btn-panel" data-cl="insertar" data-name="' + esc(c.archivo) + '" title="Insertar donde está el cursor">Insertar</button>' +
      '<button type="button" class="btn-panel lib-del" data-cl="borrar" data-name="' + esc(c.archivo) + '" title="Mover a la papelera" aria-label="Eliminar cláusula">✕</button></div></div>').join('')
      : '<div class="lib-empty">' + (q ? 'Ninguna cláusula coincide con "' + esc(q) + '".' : '<strong>Todavía no hay cláusulas</strong>Selecciona en el documento el texto de una cláusula y pulsa "+ Guardar selección".') + '</div>';
  }
  document.addEventListener('rc-clausulas', cargarClausulas);
  $('clausulasBuscar').addEventListener('input', renderClausulas);
  window.addEventListener('focus', () => { if (!document.querySelector('[data-rd-panel="clausulas"]').hidden) cargarClausulas(); });
  // Que el clic no quite la selección del documento.
  $('btnGuardarClausula').addEventListener('mousedown', (e) => e.preventDefault());
  $('btnGuardarClausula').addEventListener('click', async () => {
    const html = ed.seleccionHtml();
    if (!html.trim()) { await ui.showNotice('Selecciona en el documento el texto de la cláusula y pulsa de nuevo "+ Guardar selección".', 'Guardar cláusula'); return; }
    if (!(await pedirCarpeta())) return;
    const nombre = await pedirTexto('Guardar cláusula', 'Nombre de la cláusula', { placeholder: 'Ej: Cláusula penal', sub: 'Se guarda en la carpeta Cláusulas, con sus campos y su formato.' });
    if (!nombre || !safeFileName(nombre)) return;
    if (await escribirArchivo('clausula', safeFileName(nombre) + '.html', archivoHtml(nombre, html, 'cláusula'), 'una cláusula llamada')) {
      ed.setStatus('Cláusula "' + nombre + '" guardada.');
      await cargarClausulas();
    }
  });
  listaCl.addEventListener('mousedown', (e) => { if (e.target.closest('[data-cl="insertar"]')) e.preventDefault(); });
  listaCl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cl]');
    if (!b) return;
    const archivo = b.dataset.name;
    if (b.dataset.cl === 'insertar') {
      const r = await files.read('clausula', archivo);
      if (!r.ok) { await ui.showNotice('No se pudo abrir la cláusula: ' + r.error); return; }
      ed.insertHtml(cuerpoDe(r.text));
      ed.setStatus('Cláusula "' + archivo.replace(/\.html$/i, '') + '" insertada.');
    } else if (b.dataset.cl === 'borrar') {
      if (!(await ui.showConfirmDialog('¿Eliminar la cláusula "' + archivo.replace(/\.html$/i, '') + '"? Se moverá a la papelera de reciclaje.', 'Eliminar cláusula'))) return;
      const r = await files.trash('clausula', archivo);
      if (!r.ok) await ui.showNotice('No se pudo eliminar: ' + r.error);
      await cargarClausulas();
    }
  });

  // ---------- Buscar y reemplazar ----------
  const barra = document.createElement('div');
  barra.className = 'rd-buscar';
  barra.id = 'rdBuscar';
  barra.hidden = true;
  barra.innerHTML = '<input type="search" id="buscarTexto" placeholder="Buscar" autocomplete="off" aria-label="Buscar">' +
    '<span class="rd-buscar-cuenta" id="buscarCuenta"></span>' +
    '<button type="button" class="btn-panel icon-btn" id="buscarAnterior" title="Anterior (Shift+Enter)" aria-label="Anterior">↑</button>' +
    '<button type="button" class="btn-panel icon-btn" id="buscarSiguiente" title="Siguiente (Enter)" aria-label="Siguiente">↓</button>' +
    '<input type="text" id="reemplazarTexto" placeholder="Reemplazar por" autocomplete="off" aria-label="Reemplazar por">' +
    '<button type="button" class="btn-panel" id="reemplazarUno">Reemplazar</button>' +
    '<button type="button" class="btn-panel" id="reemplazarTodo">Todos</button>' +
    '<button type="button" class="icon-x" id="buscarCerrar" title="Cerrar (Esc)" aria-label="Cerrar">✕</button>';
  const desk = $('rdDesk');
  desk.parentNode.insertBefore(barra, desk);
  let coincidencias = [];
  let actual = -1;
  const hayHighlights = !!(window.CSS && CSS.highlights && window.Highlight);

  function buscar(mantener){
    const q = $('buscarTexto').value;
    const antes = actual;
    coincidencias = [];
    if (q && ed.hasContent()) {
      const ql = q.toLowerCase();
      const walker = document.createTreeWalker(ed.el, NodeFilter.SHOW_TEXT, {
        acceptNode(n){
          const x = n.parentElement && n.parentElement.closest('.campo, .img-wrap, [contenteditable="false"]');
          return x && ed.el.contains(x) && x !== ed.el ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }
      });
      let n;
      while ((n = walker.nextNode())) {
        const t = n.data.toLowerCase();
        let i = t.indexOf(ql);
        while (i >= 0) {
          const r = document.createRange();
          r.setStart(n, i); r.setEnd(n, i + q.length);
          coincidencias.push(r);
          i = t.indexOf(ql, i + ql.length);
        }
      }
    }
    actual = coincidencias.length ? (mantener ? Math.min(Math.max(antes, 0), coincidencias.length - 1) : 0) : -1;
    pintar(!mantener);
  }
  function pintar(desplazar){
    $('buscarCuenta').textContent = !$('buscarTexto').value ? '' : coincidencias.length ? (actual + 1) + ' de ' + coincidencias.length : 'Sin resultados';
    if (hayHighlights) {
      CSS.highlights.set('rc-buscar', new Highlight(...coincidencias));
      if (actual >= 0) CSS.highlights.set('rc-buscar-actual', new Highlight(coincidencias[actual]));
      else CSS.highlights.delete('rc-buscar-actual');
    }
    if (desplazar && actual >= 0) {
      const el = coincidencias[actual].startContainer.parentElement;
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
  function mover(paso){
    if (!coincidencias.length) return;
    actual = (actual + paso + coincidencias.length) % coincidencias.length;
    pintar(true);
  }
  function reemplazarRango(r, por){
    const sel = window.getSelection();
    ed.el.focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(r);
    // Con execCommand el cambio se puede deshacer con Ctrl+Z.
    const ok = por ? document.execCommand('insertText', false, por) : document.execCommand('delete');
    if (!ok) { r.deleteContents(); if (por) r.insertNode(document.createTextNode(por)); }
  }
  $('reemplazarUno').addEventListener('click', () => {
    if (actual < 0) return;
    reemplazarRango(coincidencias[actual], $('reemplazarTexto').value);
    ed.markDirty();
    clearTimeout(buscarTimer);
    buscar(true);
    $('reemplazarTexto').focus();
    pintar(true);
  });
  $('reemplazarTodo').addEventListener('click', () => {
    if (!coincidencias.length) return;
    const total = coincidencias.length;
    const por = $('reemplazarTexto').value;
    // De atrás hacia delante, para que los rangos que faltan sigan siendo válidos.
    coincidencias.slice().reverse().forEach(r => reemplazarRango(r, por));
    ed.markDirty();
    clearTimeout(buscarTimer);
    buscar(false);
    $('buscarCuenta').textContent = total + (total === 1 ? ' reemplazo' : ' reemplazos');
    $('reemplazarTexto').focus();
  });
  function abrirBuscar(reemplazar){
    if (!ed.hasContent()) return;
    barra.hidden = false;
    barra.classList.toggle('con-reemplazo', !!reemplazar || !!$('reemplazarTexto').value);
    const sel = window.getSelection();
    const elegido = sel.rangeCount && !sel.isCollapsed && ed.el.contains(sel.anchorNode) ? sel.toString() : '';
    if (elegido && elegido.length < 80 && !elegido.includes('\n')) $('buscarTexto').value = elegido;
    (reemplazar && $('buscarTexto').value ? $('reemplazarTexto') : $('buscarTexto')).focus();
    $('buscarTexto').select();
    buscar(false);
  }
  function cerrarBuscar(){
    barra.hidden = true;
    coincidencias = [];
    actual = -1;
    if (hayHighlights) { CSS.highlights.delete('rc-buscar'); CSS.highlights.delete('rc-buscar-actual'); }
  }
  let buscarTimer = null;
  $('buscarTexto').addEventListener('input', () => { clearTimeout(buscarTimer); buscarTimer = setTimeout(() => buscar(false), 120); });
  barra.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarBuscar(); ed.el.focus(); }
    else if (e.key === 'Enter' && e.target.id === 'buscarTexto') { e.preventDefault(); mover(e.shiftKey ? -1 : 1); }
    else if (e.key === 'Enter' && e.target.id === 'reemplazarTexto') { e.preventDefault(); $('reemplazarUno').click(); }
  });
  $('buscarAnterior').addEventListener('click', () => mover(-1));
  $('buscarSiguiente').addEventListener('click', () => mover(1));
  $('buscarCerrar').addEventListener('click', cerrarBuscar);
  $('btnBuscarTexto').addEventListener('click', () => (barra.hidden ? abrirBuscar(true) : cerrarBuscar()));
  // Si el texto cambia mientras la barra está abierta, se vuelve a buscar.
  ed.el.addEventListener('input', () => { if (!barra.hidden) { clearTimeout(buscarTimer); buscarTimer = setTimeout(() => buscar(true), 250); } });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || document.body.dataset.activeView !== 'redactor' || document.querySelector('.overlay.show')) return;
    const k = e.key.toLowerCase();
    if (k === 'f' || k === 'h') { e.preventDefault(); abrirBuscar(k === 'h'); }
  });

  // ---------- Modelos de ejemplo ----------
  let campoN = 0;
  const C = (label) => '<span class="campo empty-field" contenteditable="false" id="campo-pq-' + Date.now() + '-' + (campoN++) + '" data-label="' + esc(label) + '" data-value="">[' + esc(label) + ']</span>';
  const P = (html, alin) => '<p style="text-align:' + (alin || 'justify') + '">' + html + '</p>';
  const T = (html) => '<p style="text-align:center"><b>' + html + '</b></p>';
  const firma = (nombre, rol) => '<p style="text-align:center"><br>______________________________________<br>' + C(nombre) + '<br><b>' + rol + '</b></p>';
  const VENDEDOR = () => C('Nombre del vendedor') + ', titular de la cédula de identidad y electoral o RNC No. ' + C('Documento del vendedor') + ', con domicilio en ' + C('Domicilio del vendedor') + ', teléfono ' + C('Teléfono del vendedor');
  const COMPRADOR = () => C('Nombre del comprador') + ', de nacionalidad ' + C('Nacionalidad del comprador') + ', mayor de edad, ' + C('Estado civil del comprador') + ', ' + C('Ocupación del comprador') +
    ', titular de la cédula de identidad y electoral No. ' + C('Documento del comprador') + ', con domicilio en ' + C('Domicilio del comprador') + ', teléfono ' + C('Teléfono del comprador');
  const VEHICULO = () => 'un vehículo de motor tipo ' + C('Tipo del vehículo') + ', marca ' + C('Marca del vehículo') + ', modelo ' + C('Modelo del vehículo') + ', año ' + C('Año del vehículo') +
    ', color ' + C('Color del vehículo') + ', chasis No. ' + C('Chasis del vehículo') + ', motor No. ' + C('Motor del vehículo') + ', cilindraje ' + C('Cilindraje del vehículo') +
    ', placa No. ' + C('Placa del vehículo') + ', amparado por el certificado de propiedad (matrícula) No. ' + C('Matrícula del vehículo');
  // Legalización de firmas por notario, al pie de los actos bajo firma privada.
  const NOTARIO = (firmantes) => P('Yo, ' + C('Nombre del notario') + ', Abogado Notario Público de los del número para el municipio de ' + C('Municipio del notario') + ', matrícula del Colegio Dominicano de Notarios No. ' + C('Matrícula del notario') +
    ', <b>CERTIFICO Y DOY FE</b> de que la(s) firma(s) que antecede(n) fue(ron) puesta(s) libre y voluntariamente en mi presencia por ' + firmantes +
    ', de generales que constan, quien(es) me declaró (declararon) que esa(s) es (son) la(s) firma(s) que acostumbra(n) usar en todos los actos de su vida pública y privada. En la ciudad de ' + C('Ciudad') + ', República Dominicana, ' + C('Fecha de hoy en letras') + '.') +
    firma('Nombre del notario', 'NOTARIO PÚBLICO');
  const CIERRE = (originales) => P('Hecho y firmado en ' + originales + ' originales de un mismo tenor y efecto, uno para cada una de las partes, en la ciudad de ' + C('Ciudad') + ', República Dominicana, ' + C('Fecha del documento en letras') + '.');

  const PAQUETES = [{
    id: 'motores',
    titulo: 'Venta de motores',
    descripcion: 'Para negocios que venden motocicletas u otros vehículos de motor, al contado o a plazos.',
    modelos: [
      { nombre: 'Motores - Contrato de venta al contado', html: () =>
        T('CONTRATO DE VENTA DE VEHÍCULO DE MOTOR') +
        P('<b>ENTRE:</b> De una parte, ' + VENDEDOR() + ', quien en lo adelante se denominará <b>EL VENDEDOR</b>; y de la otra parte, ' + COMPRADOR() + ', quien en lo adelante se denominará <b>EL COMPRADOR</b>.') +
        P('<b>SE HA CONVENIDO Y PACTADO LO SIGUIENTE:</b>') +
        P('<b>PRIMERO (OBJETO):</b> EL VENDEDOR vende, cede y transfiere, con todas las garantías de derecho, a favor de EL COMPRADOR, quien acepta, ' + VEHICULO() + '.') +
        P('<b>SEGUNDO (PRECIO):</b> El precio convenido es la suma de ' + C('Precio de venta en letras') + ', que EL COMPRADOR paga en este acto, por lo que EL VENDEDOR le otorga formal recibo de descargo y finiquito legal por dicha suma.') +
        P('<b>TERCERO (ENTREGA):</b> EL VENDEDOR entrega en este acto el vehículo, sus llaves y sus documentos, y EL COMPRADOR declara recibirlo a su entera satisfacción, en el estado en que se encuentra, después de haberlo examinado.') +
        P('<b>CUARTO (GARANTÍA):</b> EL VENDEDOR garantiza que el vehículo es de su exclusiva propiedad y que está libre de gravámenes, oposiciones, multas e impuestos pendientes a la fecha, y responde por cualquier reclamación anterior a este acto.') +
        P('<b>QUINTO (RESPONSABILIDAD):</b> A partir de la entrega, EL COMPRADOR asume toda responsabilidad civil, penal y administrativa derivada del uso del vehículo, así como el pago del marbete, del seguro y de los impuestos que se generen.') +
        P('<b>SEXTO (TRASPASO):</b> Las partes se obligan a firmar los documentos necesarios para el traspaso del vehículo ante la Dirección General de Impuestos Internos (DGII). Los gastos del traspaso son por cuenta de EL COMPRADOR.') +
        P('<b>SÉPTIMO (DERECHO COMÚN):</b> Para lo no previsto en este contrato, las partes se remiten al derecho común.') +
        CIERRE('dos (2)') + firma('Nombre del vendedor', 'EL VENDEDOR') + firma('Nombre del comprador', 'EL COMPRADOR') },

      { nombre: 'Motores - Contrato de venta a plazos', html: () =>
        T('CONTRATO DE VENTA A PLAZOS DE VEHÍCULO DE MOTOR CON RESERVA DE PROPIEDAD') +
        P('<b>ENTRE:</b> De una parte, ' + VENDEDOR() + ', quien en lo adelante se denominará <b>EL VENDEDOR</b>; de otra parte, ' + COMPRADOR() + ', quien en lo adelante se denominará <b>EL COMPRADOR</b>; y de la otra parte, ' +
          C('Nombre del fiador') + ', mayor de edad, titular de la cédula de identidad y electoral No. ' + C('Documento del fiador') + ', con domicilio en ' + C('Domicilio del fiador') + ', teléfono ' + C('Teléfono del fiador') + ', quien en lo adelante se denominará <b>EL FIADOR SOLIDARIO</b>.') +
        P('<b>SE HA CONVENIDO Y PACTADO LO SIGUIENTE:</b>') +
        P('<b>PRIMERO (OBJETO):</b> EL VENDEDOR vende a plazos, con reserva de propiedad, a favor de EL COMPRADOR, quien acepta, ' + VEHICULO() + '.') +
        P('<b>SEGUNDO (PRECIO Y FORMA DE PAGO):</b> El precio convenido es la suma de ' + C('Precio de venta en letras') + ', que EL COMPRADOR pagará de la siguiente manera: a) un inicial de ' + C('Inicial en letras') +
          ', que EL VENDEDOR declara haber recibido en este acto; y b) el saldo de ' + C('Saldo a financiar en letras') + ', en ' + C('Cantidad de cuotas en letras') + ' cuotas ' + C('Frecuencia de pago') + ' de ' + C('Monto de la cuota en letras') +
          ' cada una, a partir del ' + C('Fecha del primer pago') + '.') +
        P('<b>TERCERO (RESERVA DE PROPIEDAD):</b> El vehículo seguirá siendo propiedad de EL VENDEDOR hasta el pago total del precio. Mientras tanto, EL COMPRADOR lo recibe en calidad de depositario y no podrá venderlo, traspasarlo, darlo en garantía, alquilarlo ni sacarlo del país sin la autorización escrita de EL VENDEDOR. El certificado de propiedad (matrícula) permanecerá en poder de EL VENDEDOR hasta que el precio sea saldado.') +
        P('<b>CUARTO (ATRASOS):</b> El atraso en el pago de cualquier cuota generará un recargo de ' + C('Recargo por atraso') + ' sobre la cuota vencida. La falta de pago de ' + C('Cuotas de atraso para el vencimiento') +
          ' cuotas consecutivas hará exigible de pleno derecho la totalidad del saldo pendiente y facultará a EL VENDEDOR a resolver este contrato y a recuperar el vehículo por las vías legales, imputándose las sumas pagadas, en la medida que permita la ley, a la compensación por el uso y la depreciación del vehículo.') +
        P('<b>QUINTO (RIESGOS Y CUIDADO):</b> Desde la entrega, EL COMPRADOR asume los riesgos de pérdida, robo o daño del vehículo; se obliga a mantenerlo en buen estado y con seguro vigente, y responde de toda consecuencia civil, penal y administrativa derivada de su uso.') +
        P('<b>SEXTO (FIADOR SOLIDARIO):</b> EL FIADOR SOLIDARIO se obliga solidariamente con EL COMPRADOR al pago de todas las sumas adeudadas en virtud de este contrato, y renuncia a los beneficios de excusión y división.') +
        P('<b>SÉPTIMO (PAGARÉ):</b> En garantía del saldo, EL COMPRADOR y EL FIADOR SOLIDARIO suscriben en esta misma fecha un pagaré a favor de EL VENDEDOR por la suma de ' + C('Saldo a financiar en letras') + '.') +
        P('<b>OCTAVO (TRASPASO):</b> Una vez saldado el precio, EL VENDEDOR entregará a EL COMPRADOR la carta de saldo y los documentos necesarios para el traspaso del vehículo, cuyos gastos son por cuenta de EL COMPRADOR.') +
        P('<b>NOVENO (DOMICILIO Y DERECHO COMÚN):</b> Para la ejecución de este contrato, las partes hacen elección de domicilio en las direcciones indicadas al inicio. Para lo no previsto, se remiten al derecho común.') +
        CIERRE('tres (3)') + firma('Nombre del vendedor', 'EL VENDEDOR') + firma('Nombre del comprador', 'EL COMPRADOR') + firma('Nombre del fiador', 'EL FIADOR SOLIDARIO') },

      { nombre: 'Motores - Pagaré', html: () =>
        T('PAGARÉ') +
        P('<b>Por la suma de:</b> ' + C('Saldo a financiar'), 'right') +
        P('Yo, ' + COMPRADOR() + ', <b>DEBO Y PAGARÉ</b> incondicionalmente a la orden de ' + C('Nombre del vendedor') + ', titular de la cédula de identidad y electoral o RNC No. ' + C('Documento del vendedor') + ', la suma de ' + C('Saldo a financiar en letras') +
          ', por concepto del saldo del precio de un vehículo de motor marca ' + C('Marca del vehículo') + ', modelo ' + C('Modelo del vehículo') + ', chasis No. ' + C('Chasis del vehículo') + ', que me ha sido entregado.') +
        P('Esta suma será pagada en ' + C('Cantidad de cuotas en letras') + ' cuotas ' + C('Frecuencia de pago') + ' de ' + C('Monto de la cuota en letras') + ' cada una, a partir del ' + C('Fecha del primer pago') +
          '. El atraso en el pago de cualquier cuota generará un recargo de ' + C('Recargo por atraso') + ' sobre la cuota vencida, y la falta de pago de ' + C('Cuotas de atraso para el vencimiento') + ' cuotas consecutivas hará exigible la totalidad de lo adeudado, sin necesidad de puesta en mora.') +
        P('<b>FIADOR SOLIDARIO:</b> ' + C('Nombre del fiador') + ', titular de la cédula de identidad y electoral No. ' + C('Documento del fiador') + ', con domicilio en ' + C('Domicilio del fiador') +
          ', se obliga solidariamente con el deudor al pago de esta suma, y renuncia a los beneficios de excusión y división.') +
        P('En la ciudad de ' + C('Ciudad') + ', República Dominicana, ' + C('Fecha del documento en letras') + '.') +
        firma('Nombre del comprador', 'DEUDOR') + firma('Nombre del fiador', 'FIADOR SOLIDARIO') },

      { nombre: 'Motores - Recibo de pago', html: () =>
        T('RECIBO DE PAGO No. ' + C('Número de recibo')) +
        P('<b>' + C('Monto recibido') + '</b>', 'right') +
        P('Hemos recibido de ' + C('Nombre del comprador') + ', titular de la cédula de identidad y electoral No. ' + C('Documento del comprador') + ', la suma de ' + C('Monto recibido en letras') +
          ', por concepto de ' + C('Concepto del pago') + ', correspondiente al vehículo de motor marca ' + C('Marca del vehículo') + ', modelo ' + C('Modelo del vehículo') + ', chasis No. ' + C('Chasis del vehículo') + '.') +
        P('<b>Saldo pendiente:</b> ' + C('Saldo pendiente') + '.') +
        P('En ' + C('Ciudad') + ', el ' + C('Fecha del documento') + '.', 'left') +
        firma('Nombre del vendedor', 'RECIBIDO POR') },

      { nombre: 'Motores - Carta de saldo', html: () =>
        P(C('Ciudad') + ', ' + C('Fecha del documento'), 'right') +
        T('CARTA DE SALDO Y AUTORIZACIÓN DE TRASPASO') +
        P('<b>A QUIEN PUEDA INTERESAR:</b>', 'left') +
        P('Por medio de la presente, ' + C('Nombre del vendedor') + ', titular de la cédula de identidad y electoral o RNC No. ' + C('Documento del vendedor') + ', hace constar que ' + C('Nombre del comprador') +
          ', titular de la cédula de identidad y electoral No. ' + C('Documento del comprador') + ', ha saldado la totalidad del precio de venta de ' + VEHICULO() + ', y no tiene deuda pendiente alguna por este concepto.') +
        P('En consecuencia, se le otorga formal descargo y finiquito, se levanta la reserva de propiedad pactada y se le autoriza a realizar el traspaso del vehículo a su nombre ante la Dirección General de Impuestos Internos (DGII) y cualquier otra institución pública o privada.') +
        P('Atentamente,', 'left') + firma('Nombre del vendedor', 'EL VENDEDOR') },

      { nombre: 'Motores - Acto de venta para traspaso', html: () =>
        T('ACTO DE VENTA DE VEHÍCULO DE MOTOR') +
        P('<b>ENTRE:</b> De una parte, ' + VENDEDOR() + ', quien en lo adelante se denominará <b>EL VENDEDOR</b>; y de la otra parte, ' + COMPRADOR() + ', quien en lo adelante se denominará <b>EL COMPRADOR</b>.') +
        P('<b>SE HA CONVENIDO Y PACTADO LO SIGUIENTE:</b>') +
        P('<b>PRIMERO:</b> EL VENDEDOR vende, cede y transfiere, con todas las garantías de derecho, a favor de EL COMPRADOR, quien acepta, ' + VEHICULO() + '.') +
        P('<b>SEGUNDO:</b> El precio de la presente venta es la suma de ' + C('Precio de venta en letras') + ', que EL VENDEDOR declara haber recibido de manos de EL COMPRADOR a su entera satisfacción, por lo que le otorga formal recibo de descargo y finiquito legal.') +
        P('<b>TERCERO:</b> EL VENDEDOR garantiza que el vehículo es de su exclusiva propiedad y que está libre de cargas, gravámenes y oposiciones.') +
        P('<b>CUARTO:</b> EL COMPRADOR queda autorizado a realizar el traspaso del vehículo a su nombre ante la Dirección General de Impuestos Internos (DGII), y asume desde esta fecha toda responsabilidad derivada de su uso.') +
        P('<b>QUINTO:</b> Para lo no previsto en el presente acto, las partes se remiten al derecho común.') +
        CIERRE('tres (3)') + firma('Nombre del vendedor', 'EL VENDEDOR') + firma('Nombre del comprador', 'EL COMPRADOR') +
        P('Yo, ' + C('Nombre del notario') + ', Abogado Notario Público de los del número para el municipio de ' + C('Municipio del notario') + ', matrícula del Colegio Dominicano de Notarios No. ' + C('Matrícula del notario') +
          ', <b>CERTIFICO Y DOY FE</b> de que las firmas que anteceden fueron puestas libre y voluntariamente en mi presencia por ' + C('Nombre del vendedor') + ' y ' + C('Nombre del comprador') +
          ', de generales que constan, quienes me declararon que esas son las firmas que acostumbran usar en todos los actos de su vida pública y privada. En la ciudad de ' + C('Ciudad') + ', República Dominicana, ' + C('Fecha del documento en letras') + '.') +
        firma('Nombre del notario', 'NOTARIO PÚBLICO') }
    ]
  }, {
    id: 'viajes',
    titulo: 'Viajes y visados',
    descripcion: 'Documentos que acompañan las solicitudes de visa y los trámites para viajar (los procesos de Visados en Casos los recomiendan y rellenan).',
    modelos: [
      { nombre: 'Viajes - Autorización de viaje de menor', html: () =>
        T('AUTORIZACIÓN DE VIAJE DE MENOR DE EDAD') +
        P('Quien(es) suscribe(n), ' + C('Generales del cliente') + ', ' + C('Generales del otro progenitor') + ', en su calidad de ' + C('Calidad de quienes autorizan') + ' de ' + C('Persona que viaja en mayúsculas') +
          ', nacido(a) el ' + C('Fecha de nacimiento del menor') + ', según consta en el acta de nacimiento registrada con el No. ' + C('Número del acta de nacimiento') + ', libro ' + C('Libro del acta') + ', folio ' + C('Folio del acta') +
          ', año ' + C('Año del acta') + ', de la Oficialía del Estado Civil de ' + C('Oficialía del Estado Civil') + ', portador(a) del pasaporte No. ' + C('Pasaporte de la persona que viaja') + '; por medio del presente documento:') +
        P('<b>PRIMERO:</b> <b>AUTORIZA(N)</b> a dicho(a) menor de edad a salir del territorio de la República Dominicana con destino a ' + C('Destino del viaje') + ', el día ' + C('Fecha del viaje') +
          ', y a regresar al país el día ' + C('Fecha de regreso') + ', en compañía de ' + C('Acompañante del menor') + ', portador(a) de la cédula de identidad y electoral o pasaporte No. ' + C('Documento del acompañante') + ', en calidad de ' + C('Relación del acompañante con el menor') + '.') +
        P('<b>SEGUNDO:</b> Durante el viaje, el (la) acompañante queda autorizado(a) a velar por la seguridad, el cuidado y la atención médica que el (la) menor necesite, y a representarlo(a) ante las autoridades de migración, aduanas y transporte.') +
        P('<b>TERCERO:</b> La presente autorización se otorga conforme a la Ley 136-03, Código para el Sistema de Protección y los Derechos Fundamentales de Niños, Niñas y Adolescentes, para ser presentada ante la Dirección General de Migración y las demás autoridades que correspondan, y es válida únicamente para el viaje y las fechas indicadas.') +
        CIERRE('tres (3)') + firma('Nombre del cliente', 'AUTORIZA') + firma('Nombre del otro progenitor', 'AUTORIZA') + NOTARIO('de los señores ' + C('Nombre del cliente') + ' y ' + C('Nombre del otro progenitor')) },

      { nombre: 'Viajes - Declaración jurada de patrocinio económico', html: () =>
        T('DECLARACIÓN JURADA DE PATROCINIO ECONÓMICO') +
        P('Yo, ' + C('Generales del cliente') + ', <b>DECLARO BAJO LA FE DEL JURAMENTO</b> lo siguiente:') +
        P('<b>PRIMERO:</b> Que asumo de manera voluntaria todos los gastos de transporte, alojamiento, alimentación, seguro médico, ' + C('Otros gastos que cubre') + ' y regreso de ' + C('Persona que viaja') + ', portador(a) del pasaporte No. ' + C('Pasaporte de la persona que viaja') +
          ', quien es mi ' + C('Relación con la persona que viaja') + ', durante su ' + C('Motivo del viaje') + ' en ' + C('Destino del viaje') + ', desde el ' + C('Fecha del viaje') + ' hasta el ' + C('Fecha de regreso') + '.') +
        P('<b>SEGUNDO:</b> Que mis ingresos provienen de ' + C('Fuente de los ingresos') + ', y ascienden a la suma mensual de ' + C('Ingresos mensuales en letras') + ', según los documentos que anexo (certificación laboral, estados de cuenta bancarios y/o declaraciones de impuestos).') +
        P('<b>TERCERO:</b> Que cuento con los medios económicos suficientes para cumplir con este compromiso, y que la información aquí contenida es verdadera, sabiendo que las declaraciones falsas están sancionadas por la ley.') +
        P('Hecho y firmado en la ciudad de ' + C('Ciudad') + ', República Dominicana, ' + C('Fecha de hoy en letras') + '.') +
        firma('Nombre del cliente', 'DECLARANTE') + NOTARIO(C('Nombre del cliente')) },

      { nombre: 'Viajes - Certificación laboral', html: () =>
        P(C('Ciudad') + ', ' + C('Fecha de hoy'), 'right') +
        T('CERTIFICACIÓN LABORAL') +
        P('<b>A QUIEN PUEDA INTERESAR:</b>', 'left') +
        P('Por medio de la presente, ' + C('Nombre de la empresa') + ', RNC No. ' + C('RNC de la empresa') + ', con domicilio en ' + C('Domicilio de la empresa') + ', certifica que ' + C('Persona que viaja en mayúsculas') +
          ', titular de la cédula de identidad y electoral No. ' + C('Cédula del empleado') + ', labora en esta empresa desde el ' + C('Fecha de ingreso') + ', ocupando actualmente el cargo de ' + C('Cargo del empleado') +
          ', con un salario mensual de ' + C('Salario mensual en letras') + '.') +
        P('Se le han concedido ' + C('Tipo de permiso (vacaciones, licencia)') + ' desde el ' + C('Fecha del viaje') + ' hasta el ' + C('Fecha de regreso') + ', y debe reintegrarse a sus labores el ' + C('Fecha de reintegro') + '.') +
        P('Esta certificación se expide a solicitud de la parte interesada, para los fines que estime convenientes. Para cualquier verificación, puede comunicarse al teléfono ' + C('Teléfono de la empresa') + ' o al correo ' + C('Correo de la empresa') + '.') +
        P('Atentamente,', 'left') + firma('Nombre de quien firma por la empresa', C('Cargo de quien firma')) },

      { nombre: 'Viajes - Poder especial para trámites', html: () =>
        T('PODER ESPECIAL') +
        P('Yo, ' + C('Generales del cliente') + ', por medio del presente documento otorgo <b>PODER ESPECIAL</b>, amplio y suficiente, a ' + C('Generales del apoderado') + ', para que en mi nombre y representación realice los trámites siguientes: ' +
          C('Trámites autorizados') + '.') +
        P('En consecuencia, el (la) apoderado(a) queda facultado(a) para solicitar, depositar, firmar, pagar tasas y retirar documentos ante la Junta Central Electoral, la Procuraduría General de la República, el Ministerio de Relaciones Exteriores, la Dirección General de Pasaportes, el Ministerio de Educación, el Ministerio de Educación Superior, Ciencia y Tecnología y cualquier otra institución pública o privada que sea necesaria para esos fines.') +
        P('Este poder es válido hasta el ' + C('Vigencia del poder') + ' o hasta que concluyan los trámites indicados, lo que ocurra primero.') +
        P('Hecho y firmado en la ciudad de ' + C('Ciudad') + ', República Dominicana, ' + C('Fecha de hoy en letras') + '.') +
        firma('Nombre del cliente', 'PODERDANTE') + NOTARIO(C('Nombre del cliente')) }
    ]
  }];

  const paqOverlay = document.createElement('div');
  paqOverlay.className = 'overlay';
  paqOverlay.id = 'paquetesOverlay';
  paqOverlay.innerHTML = '<div class="modal"><h3>Modelos de ejemplo</h3><div class="modal-sub">Se agregan a tu carpeta Modelos; puedes cambiarlos como cualquier otro modelo.</div>' +
    '<div id="paquetesLista"></div><div class="modal-actions"><button type="button" class="btn-text" id="paquetesCerrar">Cerrar</button></div></div>';
  document.body.appendChild(paqOverlay);
  $('paquetesCerrar').addEventListener('click', () => paqOverlay.classList.remove('show'));
  $('paquetesLista').innerHTML = PAQUETES.map(pq => '<div class="paquete"><div class="paquete-cab"><strong>' + esc(pq.titulo) + '</strong>' +
    '<button type="button" class="btn-brass" data-paquete="' + pq.id + '">Agregar ' + pq.modelos.length + ' modelos</button></div>' +
    '<div class="field-help">' + esc(pq.descripcion) + '</div><ul class="paquete-lista">' + pq.modelos.map(m => '<li>' + esc(m.nombre.replace(/^[^-]+ - /, '')) + '</li>').join('') + '</ul></div>').join('');

  async function instalarPaquete(id){
    const pq = PAQUETES.find(x => x.id === id);
    if (!pq || !(await pedirCarpeta())) return;
    let nuevos = 0, existentes = 0;
    for (const m of pq.modelos) {
      const r = await files.write('modelo', safeFileName(m.nombre) + '.html', archivoHtml(m.nombre, m.html(), 'modelo de contrato'), false);
      if (r.ok) nuevos++;
      else if (r.error === 'existe') existentes++;
      else { await ui.showNotice('No se pudo guardar "' + m.nombre + '": ' + r.error); return; }
    }
    paqOverlay.classList.remove('show');
    await ed.refreshLibrary();
    ed.showLibrary('modelos');
    await ui.showNotice((nuevos ? 'Se agregaron ' + nuevos + (nuevos === 1 ? ' modelo' : ' modelos') + ' de "' + pq.titulo + '".' : 'Los modelos de "' + pq.titulo + '" ya estaban en tu carpeta.') +
      (existentes && nuevos ? ' ' + existentes + ' ya existían y no se cambiaron.' : '') +
      ' Ábrelos con "Usar" y completa sus datos con "Rellenar…" en la pestaña Campos.', 'Modelos de ejemplo');
  }
  paqOverlay.addEventListener('click', (e) => { const b = e.target.closest('[data-paquete]'); if (b) instalarPaquete(b.dataset.paquete); });
  $('folderFilesList').addEventListener('click', (e) => { if (e.target.closest('[data-lib="paquetes"]')) paqOverlay.classList.add('show'); });

  // Nombres de campo de los modelos de ejemplo, como sugerencias al insertar un campo.
  const sugerencias = $('fieldLabelSuggestions');
  if (sugerencias) {
    const tmp = document.createElement('div');
    tmp.innerHTML = PAQUETES.map(pq => pq.modelos.map(m => m.html()).join('')).join('');
    const existentes = new Set([...sugerencias.options].map(o => o.value));
    [...new Set([...tmp.querySelectorAll('.campo')].map(s => s.getAttribute('data-label')))].forEach(l => {
      if (existentes.has(l)) return;
      const o = document.createElement('option');
      o.value = l;
      sugerencias.appendChild(o);
    });
  }

  window.rcDocumentos = { abrirRellenar, abrirBuscar, instalarPaquete, fechaEnLetras, parseFecha };
})();
