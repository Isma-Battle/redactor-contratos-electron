// ---------------------------------------------------------------
// Conversión entre el HTML del redactor y Word (.docx).
//
// window.rcDocx.htmlADocx(bodyHtml, { anchoPx }) -> Promise<{ cuerpo, imagenes }>
//   Toma el HTML ya exportado (campos resueltos a su texto) y lo mide con
//   los mismos estilos que la hoja impresa, así cada párrafo y cada trozo
//   de texto se pasan a Word con su fuente, tamaño, negrita, alineación,
//   sangrías e interlineado reales. main.js (docx-zip.js) arma el .docx.
// window.rcDocx.docxAHtml({ document, styles, numbering, rels, media }) -> html
//   Lee el XML de un .docx y devuelve HTML para el editor: párrafos con su
//   alineación, sangría y espaciado, títulos, negrita/cursiva/subrayado,
//   fuente, tamaño y color, listas, tablas, imágenes y saltos de página.
// window.rcDocx.textoAHtml(texto) -> html (un .txt, un párrafo por línea)
// ---------------------------------------------------------------
(function(){
  'use strict';

  const SALTO_HTML = '<div class="salto-pagina" contenteditable="false" style="page-break-after:always"></div>';
  const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const escXml = (s) => escHtml(String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''));

  // ================= HTML -> Word =================
  const BLOQUES = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|UL|OL|TABLE|SECTION|ARTICLE|HEADER|FOOTER|PRE|CENTER)$/;
  const esBloque = (n) => n.nodeType === 1 && (BLOQUES.test(n.tagName) || n.classList.contains('salto-pagina'));
  const tieneBloques = (n) => [...n.children].some(esBloque);
  const tw = (px) => Math.round((parseFloat(px) || 0) * 15);   // 1 px = 0,75 pt = 15 twips
  const FUENTE_DOCUMENTO = 'Georgia';                           // la del redactor (Source Serif 4) no suele estar en Word

  function fuenteDe(cs){
    const primera = String(cs.fontFamily || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
    if (!primera || /^(serif|sans-serif|monospace|Source Serif 4)$/i.test(primera)) return '';
    return primera;
  }
  function colorHex(c){
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(c || '');
    if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return '';
    const hex = [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
    return hex === '1A1A1A' || hex === '000000' ? '' : hex;
  }

  async function htmlADocx(bodyHtml, opts){
    opts = opts || {};
    const caja = document.createElement('div');
    caja.className = 'docx-medir';
    caja.style.cssText = 'position:absolute;left:-100000px;top:0;visibility:hidden;width:' + (opts.anchoPx || 650) + 'px;';
    caja.innerHTML = '<style>' +
      '.docx-medir{font-family:"Source Serif 4",Georgia,serif;font-size:12pt;line-height:1.6;color:#1a1a1a;text-align:left;letter-spacing:normal;}' +
      '.docx-medir p{margin:0 0 12pt;}' +
      '.docx-medir h1,.docx-medir h2,.docx-medir h3{font-family:inherit;color:inherit;letter-spacing:normal;text-transform:none;font-weight:700;}' +
      '.docx-medir h1{font-size:20pt;line-height:1.3;margin:0 0 12pt;}' +
      '.docx-medir h2{font-size:16pt;line-height:1.3;margin:14pt 0 8pt;}' +
      '.docx-medir h3{font-size:13pt;line-height:1.3;margin:12pt 0 6pt;}' +
      '</style><div class="docx-cuerpo">' + bodyHtml + '</div>';
    document.body.appendChild(caja);
    try {
      const cuerpo = caja.querySelector('.docx-cuerpo');
      await Promise.all([...cuerpo.querySelectorAll('img')].map(img => img.decode ? img.decode().catch(() => {}) : null));
      const imagenes = [];
      const anchoMax = opts.anchoPx || 650;

      function imagen(img){
        let src = img.getAttribute('src') || '';
        let m = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(src);
        if (!m && img.naturalWidth) {
          // Otros formatos (webp, bmp...) se pasan a PNG.
          try {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth; c.height = img.naturalHeight;
            c.getContext('2d').drawImage(img, 0, 0);
            m = /^data:image\/(png);base64,(.+)$/.exec(c.toDataURL('image/png'));
          } catch (err) { m = null; }
        }
        if (!m) return '';
        const n = imagenes.length + 1;
        const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
        imagenes.push({ id: 'rIdImg' + n, nombre: 'image' + n + '.' + ext, base64: m[2] });
        const r = img.getBoundingClientRect();
        let w = r.width || img.naturalWidth || 200, h = r.height || img.naturalHeight || 200;
        if (w > anchoMax) { h = h * anchoMax / w; w = anchoMax; }
        const cx = Math.round(w * 9525), cy = Math.round(h * 9525);
        return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
          '<wp:docPr id="' + n + '" name="Imagen ' + n + '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:pic><pic:nvPicPr><pic:cNvPr id="' + n + '" name="image' + n + '.' + ext + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
          '<pic:blipFill><a:blip r:embed="rIdImg' + n + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
          '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
          '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
      }

      function run(el, deco, contenido){
        const cs = getComputedStyle(el);
        let r = '';
        const fuente = fuenteDe(cs);
        if (fuente) r += '<w:rFonts w:ascii="' + escXml(fuente) + '" w:hAnsi="' + escXml(fuente) + '" w:cs="' + escXml(fuente) + '"/>';
        if (parseInt(cs.fontWeight, 10) >= 600) r += '<w:b/><w:bCs/>';
        if (cs.fontStyle === 'italic') r += '<w:i/><w:iCs/>';
        if (cs.textTransform === 'uppercase') r += '<w:caps/>';
        if (deco.s) r += '<w:strike/>';
        const color = colorHex(cs.color);
        if (color) r += '<w:color w:val="' + color + '"/>';
        const medio = Math.round(parseFloat(cs.fontSize) * 1.5);
        if (medio && medio !== 24) r += '<w:sz w:val="' + medio + '"/><w:szCs w:val="' + medio + '"/>';
        if (deco.u) r += '<w:u w:val="single"/>';
        if (deco.sup) r += '<w:vertAlign w:val="superscript"/>';
        else if (deco.sub) r += '<w:vertAlign w:val="subscript"/>';
        return '<w:r>' + (r ? '<w:rPr>' + r + '</w:rPr>' : '') + contenido + '</w:r>';
      }

      function runs(nodos, deco, estado){
        let xml = '';
        for (const n of nodos) {
          if (n.nodeType === 3) {
            let t = n.data;
            if (!/pre/.test(getComputedStyle(n.parentElement).whiteSpace)) t = t.replace(/[\t\n\r ]+/g, ' ');
            if (estado.inicio) t = t.replace(/^ +/, '');
            if (!t) continue;
            estado.inicio = false;
            const partes = t.split('\n');
            xml += partes.map((parte, i) => (i ? '<w:r><w:br/></w:r>' : '') + (parte ? run(n.parentElement, deco, '<w:t xml:space="preserve">' + escXml(parte) + '</w:t>') : '')).join('');
          } else if (n.nodeType === 1) {
            const t = n.tagName;
            if (getComputedStyle(n).display === 'none') continue;
            if (t === 'BR') { xml += '<w:r><w:br/></w:r>'; estado.inicio = true; }
            else if (t === 'IMG') { xml += imagen(n); estado.inicio = false; }
            else {
              const dec = String(n.style.textDecoration || n.style.textDecorationLine || '');
              xml += runs([...n.childNodes], {
                u: deco.u || t === 'U' || t === 'INS' || /underline/.test(dec),
                s: deco.s || t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/.test(dec),
                sup: deco.sup || t === 'SUP', sub: deco.sub || t === 'SUB'
              }, estado);
            }
          }
        }
        return xml;
      }

      function parrafo(el, nodos, ctx){
        ctx = ctx || {};
        if (!ctx.prefijo && !nodos.some(n => n.nodeType === 1 || /\S/.test(n.data))) return '';
        const cs = getComputedStyle(el);
        let ppr = '';
        if (/^H[1-3]$/.test(el.tagName)) ppr += '<w:pStyle w:val="Heading' + el.tagName[1] + '"/>';
        const antes = tw(cs.marginTop), despues = tw(cs.marginBottom);
        const alto = parseFloat(cs.lineHeight), letra = parseFloat(cs.fontSize);
        const linea = alto && letra ? Math.round(alto / letra * 240) : 0;
        ppr += '<w:spacing w:before="' + antes + '" w:after="' + despues + '"' + (linea ? ' w:line="' + linea + '" w:lineRule="auto"' : '') + '/>';
        const izq = tw(cs.marginLeft) + tw(cs.paddingLeft) + (ctx.izq || 0);
        const sangria = ctx.colgante ? -ctx.colgante : tw(cs.textIndent);
        if (izq || sangria) ppr += '<w:ind w:left="' + Math.max(0, izq) + '"' + (sangria > 0 ? ' w:firstLine="' + sangria + '"' : sangria < 0 ? ' w:hanging="' + (-sangria) + '"' : '') + '/>';
        const jc = { center: 'center', right: 'right', end: 'right', justify: 'both', '-webkit-center': 'center' }[cs.textAlign];
        if (jc) ppr += '<w:jc w:val="' + jc + '"/>';
        let contenido = ctx.prefijo ? run(el, {}, '<w:t xml:space="preserve">' + escXml(ctx.prefijo) + '</w:t><w:tab/>') : '';
        contenido += runs(nodos, {}, { inicio: true });
        return '<w:p><w:pPr>' + ppr + '</w:pPr>' + contenido + '</w:p>';
      }

      function lista(el, nivel){
        let xml = '';
        let numero = Number(el.getAttribute('start')) || 1;
        for (const li of el.children) {
          if (li.tagName !== 'LI') { xml += bloques(li); continue; }
          const sub = [...li.childNodes].filter(n => n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL'));
          const resto = [...li.childNodes].filter(n => !sub.includes(n));
          const prefijo = el.tagName === 'OL' ? (numero++) + '.' : ['•', '◦', '▪'][nivel % 3];
          xml += parrafo(li, resto, { prefijo, izq: 720 * (nivel + 1) - tw(getComputedStyle(li).marginLeft) - tw(getComputedStyle(li).paddingLeft), colgante: 360 });
          sub.forEach(s => { xml += lista(s, nivel + 1); });
        }
        return xml;
      }

      function tabla(el){
        const filas = [...el.rows];
        if (!filas.length) return '';
        const conBorde = el.getAttribute('border') > 0 || [...el.querySelectorAll('td,th')].some(c => parseFloat(getComputedStyle(c).borderTopWidth) > 0);
        const cols = Math.max(1, ...filas.map(r => [...r.cells].reduce((s, c) => s + (c.colSpan || 1), 0)));
        let xml = '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>' +
          (conBorde ? '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => '<w:' + b + ' w:val="single" w:sz="4" w:space="0" w:color="000000"/>').join('') + '</w:tblBorders>' : '') +
          '<w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>' + Array(cols).fill('<w:gridCol w:w="' + Math.round(9000 / cols) + '"/>').join('') + '</w:tblGrid>';
        for (const fila of filas) {
          xml += '<w:tr>';
          for (const celda of fila.cells) {
            const span = celda.colSpan || 1;
            let dentro = bloques(celda);
            if (!/<w:p[ >\/]/.test(dentro) || /<\/w:tbl>$/.test(dentro)) dentro += '<w:p/>';
            xml += '<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>' + (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') + '</w:tcPr>' + dentro + '</w:tc>';
          }
          xml += '</w:tr>';
        }
        return xml + '</w:tbl>';
      }

      function bloques(padre){
        let xml = '';
        let sueltos = [];
        const vaciar = () => { if (sueltos.length) { xml += parrafo(padre, sueltos); sueltos = []; } };
        for (const n of padre.childNodes) {
          if (n.nodeType === 1 && n.classList.contains('salto-pagina')) { vaciar(); xml += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; continue; }
          if (n.nodeType === 1 && n.tagName === 'STYLE') continue;
          if (!esBloque(n)) { sueltos.push(n); continue; }
          vaciar();
          if (getComputedStyle(n).display === 'none') continue;
          if (n.tagName === 'UL' || n.tagName === 'OL') xml += lista(n, 0);
          else if (n.tagName === 'TABLE') xml += tabla(n);
          else if (tieneBloques(n)) xml += bloques(n);
          else {
            const p = parrafo(n, [...n.childNodes]);
            // Un párrafo vacío (<p><br></p>) también ocupa su línea en Word.
            xml += p || '<w:p><w:pPr><w:spacing w:before="' + tw(getComputedStyle(n).marginTop) + '" w:after="' + tw(getComputedStyle(n).marginBottom) + '"/></w:pPr></w:p>';
          }
        }
        vaciar();
        return xml;
      }

      return { cuerpo: bloques(cuerpo), imagenes };
    } finally {
      caja.remove();
    }
  }

  // ================= Word -> HTML =================
  const hijos = (el, nombre) => el ? [...el.children].filter(c => c.localName === nombre) : [];
  const hijo = (el, nombre) => hijos(el, nombre)[0] || null;
  const val = (el, nombre) => el ? (el.getAttribute('w:' + (nombre || 'val')) || '') : '';
  const activo = (el) => !!el && !/^(0|false|off|none)$/i.test(val(el));
  const pt = (twips) => (Math.round(Number(twips) / 20 * 100) / 100) + 'pt';

  function romano(n){
    const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let s = '';
    for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
    return s;
  }
  function numeroConFormato(n, fmt){
    if (fmt === 'lowerLetter') return String.fromCharCode(96 + ((n - 1) % 26) + 1);
    if (fmt === 'upperLetter') return String.fromCharCode(64 + ((n - 1) % 26) + 1);
    if (fmt === 'lowerRoman') return romano(n).toLowerCase();
    if (fmt === 'upperRoman') return romano(n);
    return String(n);
  }

  function docxAHtml(partes){
    const parser = new DOMParser();
    const xml = (texto) => texto ? parser.parseFromString(texto, 'application/xml') : null;
    const doc = xml(partes.document);
    const body = doc && doc.getElementsByTagNameNS('*', 'body')[0];
    if (!body) throw new Error('No se pudo leer el contenido del documento de Word.');
    const media = partes.media || {};

    const rels = {};
    const relDoc = xml(partes.rels);
    if (relDoc) for (const r of relDoc.getElementsByTagName('Relationship')) rels[r.getAttribute('Id')] = String(r.getAttribute('Target') || '').replace(/^(\.\.\/|\/?word\/)/, '');

    // Estilos: nombre de cada estilo (para reconocer los títulos) y el
    // espaciado por defecto de los párrafos.
    const nombresEstilo = {};
    let espaciadoBase = {};
    const estilos = xml(partes.styles);
    if (estilos) {
      const leerEspaciado = (pPr) => {
        const sp = hijo(pPr, 'spacing');
        if (!sp) return {};
        const r = {};
        ['before', 'after', 'line', 'lineRule'].forEach(k => { if (sp.getAttribute('w:' + k)) r[k] = sp.getAttribute('w:' + k); });
        return r;
      };
      const def = estilos.getElementsByTagNameNS('*', 'pPrDefault')[0];
      if (def) espaciadoBase = leerEspaciado(hijo(def, 'pPr'));
      for (const st of estilos.getElementsByTagNameNS('*', 'style')) {
        const id = st.getAttribute('w:styleId');
        nombresEstilo[id] = val(hijo(st, 'name')).toLowerCase();
        if (st.getAttribute('w:type') === 'paragraph' && st.getAttribute('w:default') === '1') Object.assign(espaciadoBase, leerEspaciado(hijo(st, 'pPr')));
      }
    }

    // Listas: numId -> niveles { formato, texto, inicio, izquierda, colgante }
    const listas = {};
    const numeracion = xml(partes.numbering);
    if (numeracion) {
      const abstractos = {};
      for (const a of numeracion.getElementsByTagNameNS('*', 'abstractNum')) {
        const niveles = {};
        hijos(a, 'lvl').forEach(l => {
          const ind = hijo(hijo(l, 'pPr'), 'ind');
          niveles[l.getAttribute('w:ilvl')] = {
            formato: val(hijo(l, 'numFmt')) || 'decimal', texto: val(hijo(l, 'lvlText')), inicio: Number(val(hijo(l, 'start'))) || 1,
            izquierda: ind ? (ind.getAttribute('w:left') || ind.getAttribute('w:start')) : null, colgante: ind ? ind.getAttribute('w:hanging') : null
          };
        });
        abstractos[a.getAttribute('w:abstractNumId')] = niveles;
      }
      for (const n of numeracion.getElementsByTagNameNS('*', 'num')) {
        const abs = hijo(n, 'abstractNumId');
        if (abs) listas[n.getAttribute('w:numId')] = abstractos[val(abs)] || {};
      }
    }
    const contadores = {};
    function prefijoLista(numId, ilvl){
      const niveles = listas[numId];
      if (!niveles || numId === '0') return null;
      const lvl = niveles[ilvl] || niveles['0'];
      if (!lvl) return null;
      const c = contadores[numId] = contadores[numId] || {};
      const nivel = Number(ilvl);
      c[nivel] = (c[nivel] === undefined ? lvl.inicio : c[nivel] + 1);
      Object.keys(c).forEach(k => { if (Number(k) > nivel) delete c[k]; });
      let texto;
      if (lvl.formato === 'bullet') texto = ['•', '◦', '▪'][nivel % 3];
      else if (lvl.formato === 'none') texto = '';
      else texto = lvl.texto.replace(/%(\d)/g, (m, k) => {
        const i = Number(k) - 1;
        const nl = niveles[String(i)] || lvl;
        return numeroConFormato(c[i] !== undefined ? c[i] : nl.inicio, nl.formato);
      });
      return { texto, izquierda: lvl.izquierda, colgante: lvl.colgante };
    }

    function imagenHtml(nodo){
      const blip = nodo.getElementsByTagNameNS('*', 'blip')[0] || nodo.getElementsByTagNameNS('*', 'imagedata')[0];
      if (!blip) return '';
      const id = blip.getAttribute('r:embed') || blip.getAttribute('r:id');
      const src = media[rels[id]];
      if (!src) return '';
      const ext = nodo.getElementsByTagNameNS('*', 'extent')[0];
      const estilo = ext ? 'width:' + Math.round(Number(ext.getAttribute('cx')) / 9525) + 'px;height:' + Math.round(Number(ext.getAttribute('cy')) / 9525) + 'px;' : '';
      return '<img src="' + src + '"' + (estilo ? ' style="' + estilo + '"' : '') + '>';
    }

    const SALTO = '\u0000SALTO\u0000';
    function runHtml(r){
      const pr = hijo(r, 'rPr');
      let texto = '';
      for (const c of r.children) {
        const n = c.localName;
        if (n === 't') texto += escHtml(c.textContent);
        else if (n === 'tab') texto += '&nbsp;&nbsp;&nbsp;&nbsp;';
        else if (n === 'br') texto += c.getAttribute('w:type') === 'page' ? SALTO : '<br>';
        else if (n === 'cr') texto += '<br>';
        else if (n === 'noBreakHyphen') texto += '-';
        else if (n === 'drawing' || n === 'pict' || n === 'object') texto += imagenHtml(c);
      }
      if (!texto || !pr) return texto;
      const estilo = [];
      const fuente = hijo(pr, 'rFonts');
      const nombreFuente = fuente && (fuente.getAttribute('w:ascii') || fuente.getAttribute('w:hAnsi'));
      if (nombreFuente) estilo.push("font-family:'" + nombreFuente.replace(/['"<>]/g, '') + "'");
      const sz = hijo(pr, 'sz');
      if (sz && val(sz)) estilo.push('font-size:' + (Number(val(sz)) / 2) + 'pt');
      const color = val(hijo(pr, 'color'));
      if (color && color !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(color)) estilo.push('color:#' + color);
      if (activo(hijo(pr, 'caps'))) estilo.push('text-transform:uppercase');
      if (estilo.length) texto = '<span style="' + estilo.join(';') + '">' + texto + '</span>';
      if (activo(hijo(pr, 'b'))) texto = '<b>' + texto + '</b>';
      if (activo(hijo(pr, 'i'))) texto = '<i>' + texto + '</i>';
      const u = hijo(pr, 'u');
      if (u && val(u) && val(u) !== 'none') texto = '<u>' + texto + '</u>';
      if (activo(hijo(pr, 'strike')) || activo(hijo(pr, 'dstrike'))) texto = '<s>' + texto + '</s>';
      const va = val(hijo(pr, 'vertAlign'));
      if (va === 'superscript') texto = '<sup>' + texto + '</sup>';
      else if (va === 'subscript') texto = '<sub>' + texto + '</sub>';
      return texto;
    }
    function runsHtml(el){
      let html = '';
      for (const c of el.children) {
        const n = c.localName;
        if (n === 'r') html += runHtml(c);
        else if (n === 'hyperlink' || n === 'ins' || n === 'smartTag' || n === 'fldSimple' || n === 'customXml' || n === 'moveTo') html += runsHtml(c);
        else if (n === 'sdt') html += runsHtml(hijo(c, 'sdtContent') || c);
      }
      return html;
    }

    function parrafoHtml(p){
      const pPr = hijo(p, 'pPr');
      let tag = 'p';
      const estilo = [];
      let prefijo = '';
      let saltoAntes = false;
      const sp = Object.assign({}, espaciadoBase);
      if (pPr) {
        const nombre = (nombresEstilo[val(hijo(pPr, 'pStyle'))] || val(hijo(pPr, 'pStyle'))).toLowerCase();
        const m = /^(?:heading|t[ií]tulo|ttulo|encabezado)\s*([1-3])$/.exec(nombre);
        if (m) tag = 'h' + m[1];
        else if (/^(title|t[ií]tulo)$/.test(nombre)) tag = 'h1';
        const jc = val(hijo(pPr, 'jc'));
        const alin = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[jc];
        if (alin) estilo.push('text-align:' + alin);
        const s = hijo(pPr, 'spacing');
        if (s) ['before', 'after', 'line', 'lineRule'].forEach(k => { if (s.getAttribute('w:' + k)) sp[k] = s.getAttribute('w:' + k); });
        let izquierda = null, colgante = null, primera = null;
        const numPr = hijo(pPr, 'numPr');
        if (numPr) {
          const lista = prefijoLista(val(hijo(numPr, 'numId')), val(hijo(numPr, 'ilvl')) || '0');
          if (lista) { prefijo = lista.texto ? escHtml(lista.texto) + '&nbsp;&nbsp;' : ''; izquierda = lista.izquierda; colgante = lista.colgante; }
        }
        const ind = hijo(pPr, 'ind');
        if (ind) {
          izquierda = ind.getAttribute('w:left') || ind.getAttribute('w:start') || izquierda;
          colgante = ind.getAttribute('w:hanging') || colgante;
          primera = ind.getAttribute('w:firstLine');
        }
        if (Number(izquierda)) estilo.push('margin-left:' + pt(izquierda));
        if (Number(colgante)) estilo.push('text-indent:-' + pt(colgante));
        else if (Number(primera)) estilo.push('text-indent:' + pt(primera));
        saltoAntes = activo(hijo(pPr, 'pageBreakBefore'));
      }
      if (tag === 'p') {
        if (sp.before !== undefined) estilo.push('margin-top:' + pt(sp.before));
        if (sp.after !== undefined) estilo.push('margin-bottom:' + pt(sp.after));
        if (sp.line && (!sp.lineRule || sp.lineRule === 'auto')) estilo.push('line-height:' + Math.round(Number(sp.line) / 240 * 100) / 100);
        else if (sp.line) estilo.push('line-height:' + pt(sp.line));
      }
      const abre = '<' + tag + (estilo.length ? ' style="' + estilo.join(';') + '"' : '') + '>';
      const trozos = (prefijo + runsHtml(p)).split(SALTO);
      let html = saltoAntes ? SALTO_HTML : '';
      trozos.forEach((t, i) => {
        if (i) html += SALTO_HTML;
        if (t || trozos.length === 1) html += abre + (t || '<br>') + '</' + tag + '>';
      });
      return html;
    }

    function tablaHtml(tbl){
      const pr = hijo(tbl, 'tblPr');
      const bordes = hijo(pr, 'tblBorders');
      const nombreEstilo = (nombresEstilo[val(hijo(pr, 'tblStyle'))] || '').toLowerCase();
      const conBorde = (bordes && [...bordes.children].some(b => !/^(none|nil)$/.test(val(b)))) || /grid|cuadr/.test(nombreEstilo);
      const filas = hijos(tbl, 'tr').map(tr => hijos(tr, 'tc').map(tc => {
        const tcPr = hijo(tc, 'tcPr');
        const vm = hijo(tcPr, 'vMerge');
        return { tc, span: Number(val(hijo(tcPr, 'gridSpan'))) || 1, vm: vm ? (val(vm) === 'restart' ? 'inicio' : 'sigue') : null };
      }));
      filas.forEach(f => { let c = 0; f.forEach(x => { x.col = c; c += x.span; }); });
      filas.forEach((f, i) => f.forEach(x => {
        if (x.vm !== 'inicio') return;
        let n = 1;
        for (let j = i + 1; j < filas.length; j++) {
          const y = filas[j].find(z => z.col === x.col);
          if (y && y.vm === 'sigue') n++; else break;
        }
        x.filas = n;
      }));
      const borde = conBorde ? 'border:1px solid #000;' : '';
      return '<table style="border-collapse:collapse;width:100%">' + filas.map(f => '<tr>' + f.filter(x => x.vm !== 'sigue').map(x =>
        '<td style="' + borde + 'padding:4px 6px;vertical-align:top"' + (x.span > 1 ? ' colspan="' + x.span + '"' : '') + (x.filas > 1 ? ' rowspan="' + x.filas + '"' : '') + '>' +
        bloquesHtml(x.tc) + '</td>').join('') + '</tr>').join('') + '</table>';
    }

    function bloquesHtml(contenedor){
      let html = '';
      for (const c of contenedor.children) {
        const n = c.localName;
        if (n === 'p') html += parrafoHtml(c);
        else if (n === 'tbl') html += tablaHtml(c);
        else if (n === 'sdt') html += bloquesHtml(hijo(c, 'sdtContent') || c);
        else if (n === 'customXml' || n === 'ins') html += bloquesHtml(c);
      }
      return html;
    }

    return bloquesHtml(body);
  }

  function textoAHtml(texto){
    return String(texto || '').replace(/^﻿/, '').split(/\r?\n/).map(l => '<p>' + (l.trim() ? escHtml(l) : '<br>') + '</p>').join('');
  }

  window.rcDocx = { htmlADocx, docxAHtml, textoAHtml };
})();
