// ---------------------------------------------------------------
// Archivos de Word (.docx) sin dependencias.
//
// Un .docx es un ZIP con XML. Aquí solo se abre y se arma el ZIP: la
// conversión entre el XML de Word y el HTML del redactor se hace en el
// renderer (renderer/docx.js), que tiene DOMParser y los estilos reales.
//
// leerDocx(buffer) -> { document, styles, numbering, rels, media }
//   media: { 'media/image1.png': 'data:image/png;base64,...' }
// construirDocx({ cuerpo, imagenes, pageSize, landscape, margen }) -> Buffer
//   cuerpo: el XML de <w:body> sin <w:sectPr> (lo pone esta función)
//   imagenes: [{ id: 'rIdImg1', nombre: 'image1.png', base64 }]
// ---------------------------------------------------------------

const zlib = require('zlib');
const { zipStore } = require('./xlsx-writer');

function leerZip(buf) {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('El archivo no es un documento de Word (.docx) válido.');
  const total = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const archivos = new Map();
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10);
    const tamano = buf.readUInt32LE(p + 20);
    const largoNombre = buf.readUInt16LE(p + 28);
    const largoExtra = buf.readUInt16LE(p + 30);
    const largoComentario = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + largoNombre);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const datos = buf.subarray(inicio, inicio + tamano);
    if (metodo === 0) archivos.set(nombre, Buffer.from(datos));
    else if (metodo === 8) archivos.set(nombre, zlib.inflateRawSync(datos));
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return archivos;
}

const TIPOS_IMAGEN = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };

function leerDocx(buf) {
  const zip = leerZip(buf);
  const texto = (nombre) => zip.has(nombre) ? zip.get(nombre).toString('utf8') : '';
  if (!zip.has('word/document.xml')) throw new Error('El archivo no es un documento de Word (.docx) válido.');
  const media = {};
  for (const [nombre, datos] of zip) {
    const m = /^word\/(media\/[^/]+)\.(\w+)$/i.exec(nombre);
    const tipo = m && TIPOS_IMAGEN[m[2].toLowerCase()];
    if (tipo && datos.length < 15 * 1024 * 1024) media[m[1] + '.' + m[2]] = 'data:' + tipo + ';base64,' + datos.toString('base64');
  }
  return {
    document: texto('word/document.xml'),
    styles: texto('word/styles.xml'),
    numbering: texto('word/numbering.xml'),
    rels: texto('word/_rels/document.xml.rels'),
    media
  };
}

// Tamaño de la hoja en twips (1/20 de punto), vertical.
const PAPELES_TWIPS = { Letter: [12240, 15840], A4: [11906, 16838], Legal: [12240, 20160], A3: [16838, 23811], A5: [8391, 11906], Tabloid: [15840, 24480] };

function construirDocx({ cuerpo, imagenes, pageSize, landscape, margen }) {
  const [w, h] = PAPELES_TWIPS[pageSize] || PAPELES_TWIPS.Letter;
  const [ancho, alto] = landscape ? [h, w] : [w, h];
  const cm = parseFloat(margen) || 2;
  const m = Math.round(cm * 567);
  const sectPr = '<w:sectPr><w:pgSz w:w="' + ancho + '" w:h="' + alto + '"' + (landscape ? ' w:orient="landscape"' : '') + '/>' +
    '<w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const documento = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ' + NS + '><w:body>' + (cuerpo || '<w:p/>') + sectPr + '</w:body></w:document>';
  const estilos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia" w:eastAsia="Georgia"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="es-DO"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="240" w:line="384" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    [1, 2, 3].map(n => '<w:style w:type="paragraph" w:styleId="Heading' + n + '"><w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
      '<w:pPr><w:keepNext/><w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>').join('') +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    '</w:styles>';
  const imgs = imagenes || [];
  const extensiones = [...new Set(imgs.map(i => i.nombre.split('.').pop().toLowerCase()))];
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    extensiones.map(e => '<Default Extension="' + e + '" ContentType="' + (TIPOS_IMAGEN[e] || 'image/' + e) + '"/>').join('') +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';
  const relsRaiz = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const relsDoc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdEstilos" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    imgs.map(i => '<Relationship Id="' + i.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + i.nombre + '"/>').join('') +
    '</Relationships>';
  return zipStore([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: relsRaiz },
    { name: 'word/document.xml', data: documento },
    { name: 'word/styles.xml', data: estilos },
    { name: 'word/_rels/document.xml.rels', data: relsDoc },
    ...imgs.map(i => ({ name: 'word/media/' + i.nombre, data: Buffer.from(i.base64, 'base64') }))
  ]);
}

module.exports = { leerDocx, construirDocx };
