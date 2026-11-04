// ---------------------------------------------------------------
// Guías de visados y trámites para viajar (solo datos).
//
// Cada proceso se suma a los de Casos (gestion.js) y trae, además de sus
// etapas y requisitos, la ayuda para el abogado: qué hacer en cada etapa,
// cómo se consigue cada documento en la República Dominicana, consejos,
// enlaces oficiales y los modelos del Redactor que sirven para el caso.
//
// Los requisitos y tarifas de los consulados cambian a menudo: estas guías
// son orientativas y cada una enlaza a la fuente oficial para confirmarlos.
// Al revisarlas, actualiza REVISADA.
// ---------------------------------------------------------------
(function(){
  'use strict';
  const REVISADA = 'noviembre de 2026';

  const R = (texto, ayuda) => ({ texto, ayuda: ayuda || '' });
  const RES_VISA = [['aprobada', 'Visa aprobada'], ['221g', 'Procesamiento administrativo (221(g))'], ['negada', 'Negada'], ['desistido', 'Desistido'], ['otro', 'Otro']];
  const RES_TRAMITE = [['completado', 'Trámite completado'], ['rechazado', 'Rechazado'], ['desistido', 'Desistido'], ['otro', 'Otro']];
  const CAMPOS_VIAJE = ['beneficiario', 'destino', 'fechaViaje', 'fechaRegreso', 'pasaporte', 'pasaporteVence'];

  // Enlaces oficiales que se repiten.
  const L = {
    embajada: { label: 'Embajada de EE. UU. en Santo Domingo: visas', url: 'https://do.usembassy.gov/es/visas-es/' },
    ds160: { label: 'Formulario DS-160 (CEAC)', url: 'https://ceac.state.gov/genniv/' },
    estado: { label: 'Estado de la solicitud de visa (CEAC)', url: 'https://ceac.state.gov/ceac/' },
    visitante: { label: 'Visa de visitante (travel.state.gov)', url: 'https://travel.state.gov/content/travel/en/us-visas/tourism-visit/visitor.html' },
    estudiante: { label: 'Visa de estudiante (travel.state.gov)', url: 'https://travel.state.gov/content/travel/en/us-visas/study/student-visa.html' },
    studyStates: { label: 'Study in the States (escuelas SEVP)', url: 'https://studyinthestates.dhs.gov/' },
    sevis: { label: 'Pago de la tarifa SEVIS I-901', url: 'https://www.fmjfee.com/' },
    i130: { label: 'Formulario I-130 (USCIS)', url: 'https://www.uscis.gov/i-130' },
    uscisEstado: { label: 'Estado del caso en USCIS', url: 'https://egov.uscis.gov/' },
    nvc: { label: 'Centro Nacional de Visas (CEAC de inmigrante)', url: 'https://ceac.state.gov/IV/' },
    boletin: { label: 'Boletín de Visas', url: 'https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html' },
    reciprocidad: { label: 'Documentos civiles de la República Dominicana (tabla de reciprocidad)', url: 'https://travel.state.gov/content/travel/en/us-visas/Visa-Reciprocity-and-Civil-Documents-by-Country/DominicanRepublic.html' },
    pasaportes: { label: 'Dirección General de Pasaportes', url: 'https://pasaportes.gob.do/' },
    mirex: { label: 'Ministerio de Relaciones Exteriores (MIREX)', url: 'https://mirex.gob.do/' },
    jce: { label: 'Junta Central Electoral (actas)', url: 'https://jce.gob.do/' },
    pgr: { label: 'Procuraduría General de la República', url: 'https://pgr.gob.do/' },
    mescyt: { label: 'MESCyT (títulos universitarios)', url: 'https://mescyt.gob.do/' },
    migracion: { label: 'Dirección General de Migración', url: 'https://migracion.gob.do/' },
    conani: { label: 'CONANI', url: 'https://conani.gob.do/' },
    haya: { label: 'Países del Convenio de la Apostilla (HCCH)', url: 'https://www.hcch.net/es/instruments/conventions/status-table/?cid=41' }
  };

  // Pasos comunes de las visas de no inmigrante de EE. UU.
  const DS160 = [
    'Llenar el DS-160 en línea junto con el solicitante: las respuestas deben ser verdaderas y coincidir con lo que dirá en la entrevista.',
    'Guardar el número de solicitud (empieza por AA) y la pregunta de seguridad: sin ellos no se puede recuperar el formulario.',
    'Subir la foto e imprimir la hoja de confirmación con código de barras.'
  ];
  const CONSEJO_DS160 = 'Una declaración falsa en el DS-160 o en la entrevista puede causar una inadmisibilidad permanente por fraude. No se deben inventar viajes, empleos ni parientes.';
  const PAGO_CITA = [
    'Crear la cuenta en el sistema de citas de la Embajada y generar el recibo de la tarifa de la visa (MRV).',
    'Pagar por el medio que indique el sistema. Confirmar el monto vigente en la página de la Embajada: lo fija el Departamento de Estado y cambia.',
    'Agendar las dos citas: la del Centro de Atención al Solicitante (CAS), para huellas y foto, y la entrevista en la Embajada.',
    'Algunas renovaciones pueden quedar exentas de entrevista: el sistema lo indica al agendar.'
  ];
  const RESULTADO_NO_INMIGRANTE = [
    'Aprobada: el pasaporte con la visa llega por el servicio de entrega elegido al agendar. Revisar que el nombre, el tipo de visa y las fechas estén bien.',
    'Procesamiento administrativo (221(g)): el oficial entrega una hoja con lo que falta. Enviar lo pedido y seguir el caso en el CEAC con el número AA.',
    'Negada (214(b)): no tiene apelación. Se puede volver a solicitar cuando cambien las circunstancias (nuevo empleo, más arraigo), con un DS-160 y un pago nuevos.'
  ];

  const procesos = [
    // ===================== Estados Unidos =====================
    {
      value: 'visa-b1b2', grupo: 'Visados · Estados Unidos', label: 'Visa de turista o negocios (B1/B2)',
      parte: 'cliente', campos: CAMPOS_VIAJE, oficina: 'Consulado', numero: 'Número del DS-160 (AA...)', resultados: RES_VISA,
      guia: {
        resumen: 'Visa de no inmigrante para turismo, visitas a familiares, tratamiento médico o negocios cortos. La decide un oficial consular en la entrevista: la ley de EE. UU. presume que todo solicitante quiere quedarse (sección 214(b) de la Ley de Inmigración y Nacionalidad), y el solicitante debe demostrar que tiene arraigo en la República Dominicana y que regresará.',
        consejos: [
          'Lo que más pesa es el arraigo: trabajo estable, familia, bienes, negocio y viajes anteriores con regreso a tiempo.',
          'Si el viaje lo paga un familiar en EE. UU., llevar su carta y prueba de su estatus, pero el arraigo propio sigue siendo lo principal.',
          'La visa no garantiza la entrada: el oficial de Aduanas y Protección Fronteriza (CBP) decide en el aeropuerto cuánto tiempo puede quedarse.',
          'Quedarse más tiempo del autorizado anula la visa y puede impedir volver por años.'
        ],
        enlaces: [L.embajada, L.ds160, L.estado, L.visitante],
        modelos: ['Viajes - Certificación laboral', 'Viajes - Declaración jurada de patrocinio económico']
      },
      etapas: [
        { key: 'vb-documentos', label: 'Preparar documentos', pasos: [
          'Revisar que el pasaporte esté vigente al menos 6 meses más allá de la estadía. Si vence antes, renovarlo primero (proceso "Pasaporte dominicano").',
          'Reunir las pruebas de arraigo: carta de trabajo con cargo, salario y antigüedad; estados de cuenta recientes; títulos de propiedad o matrícula de vehículo; RNC y declaraciones de la DGII si tiene negocio; actas de matrimonio y de nacimiento de los hijos.',
          'Si viajó antes a EE. UU., anotar las fechas de entrada y salida y guardar los pasaportes con visas anteriores.',
          'Foto digital reciente a color, fondo blanco, 5 x 5 cm (2 x 2 pulgadas), sin lentes.'
        ] },
        { key: 'vb-ds160', label: 'Formulario DS-160', pasos: DS160, consejo: CONSEJO_DS160 },
        { key: 'vb-cita', label: 'Pago y citas', evento: 'cita', pasos: PAGO_CITA },
        { key: 'vb-entrevista', label: 'Entrevista consular', evento: 'audiencia', pasos: [
          'Preparar al cliente: respuestas cortas, claras y verdaderas sobre el motivo del viaje, quién lo paga, cuánto tiempo estará y a qué regresa.',
          'Llevar el pasaporte, la confirmación del DS-160, el recibo de pago, la carta de cita y los documentos de arraigo organizados, aunque el oficial puede no pedirlos.',
          'Confirmar en la página de la Embajada los objetos que no se permiten (celulares, bultos, aparatos electrónicos).'
        ], consejo: 'El abogado no entra a la entrevista: su trabajo es preparar al solicitante y sus documentos.' },
        { key: 'vb-resultado', label: 'Resultado', pasos: RESULTADO_NO_INMIGRANTE }
      ],
      requisitos: [
        R('Pasaporte vigente (6 meses más allá de la estadía)', 'Se renueva en la Dirección General de Pasaportes. Llevar también los pasaportes anteriores con visas.'),
        R('Confirmación del DS-160', 'Hoja con código de barras que se imprime al terminar el formulario en ceac.state.gov.'),
        R('Recibo de pago de la tarifa de la visa (MRV)'),
        R('Cartas de cita (CAS y Embajada)'),
        R('Foto 5 x 5 cm, fondo blanco', 'Reciente (de los últimos 6 meses), sin lentes. Se sube con el DS-160.'),
        R('Carta de trabajo (cargo, salario, antigüedad y vacaciones)', 'En papel timbrado de la empresa, firmada y sellada. Modelo del Redactor: "Viajes - Certificación laboral". Si es independiente: RNC, registro mercantil y declaraciones IR-1 o IR-2 de la DGII.'),
        R('Estados de cuenta bancarios recientes', 'De los últimos 3 a 6 meses, sellados por el banco. Los depósitos grandes y recientes deben poder explicarse.'),
        R('Pruebas de bienes o negocio', 'Certificado de título, matrícula del vehículo, registro mercantil o constancia de la DGII.'),
        R('Actas del estado civil (matrimonio, nacimiento de los hijos)', 'Se piden en la Junta Central Electoral. Prueban los lazos familiares en la República Dominicana.')
      ]
    },
    {
      value: 'visa-f1', grupo: 'Visados · Estados Unidos', label: 'Visa de estudiante (F-1)',
      parte: 'cliente', campos: CAMPOS_VIAJE, oficina: 'Consulado', numero: 'Número SEVIS (N...) o DS-160', resultados: RES_VISA,
      guia: {
        resumen: 'Para estudiar a tiempo completo en una universidad, colegio o escuela de idiomas de EE. UU. aprobada por el programa SEVP. Primero se obtiene la admisión y el formulario I-20 de la escuela; después se paga la tarifa SEVIS y se tramita la visa con el DS-160 y la entrevista.',
        consejos: [
          'El dinero debe estar disponible y justificado: depósitos grandes y recientes sin explicación generan dudas.',
          'Si paga un patrocinador, su relación con el estudiante y sus ingresos deben quedar claros (declaración jurada y estados de cuenta).',
          'El estudiante debe poder explicar por qué eligió esa escuela y esa carrera y qué hará al volver a la República Dominicana.',
          'Con la F-1 solo se puede trabajar en el campus o con autorización (CPT u OPT). Trabajar sin permiso hace perder el estatus.'
        ],
        enlaces: [L.studyStates, L.sevis, L.ds160, L.embajada, L.estudiante, L.mescyt],
        modelos: ['Viajes - Declaración jurada de patrocinio económico']
      },
      etapas: [
        { key: 'vf-admision', label: 'Admisión y documentos académicos', pasos: [
          'Elegir una escuela certificada por SEVP (buscador "School Search" de Study in the States).',
          'Pedir el récord de notas y el título. Legalizarlos (bachillerato en el MINERD, universidad en el MESCyT) y apostillarlos en el MIREX si la escuela lo exige.',
          'Traducirlos al inglés por intérprete judicial si la escuela lo pide; algunas exigen una evaluación de créditos.',
          'Presentar el examen de inglés que pida la escuela (TOEFL, IELTS, Duolingo...).'
        ] },
        { key: 'vf-i20', label: 'Formulario I-20', pasos: [
          'Enviar a la escuela la prueba de fondos para la matrícula y la manutención del primer año (estados bancarios, carta y declaración del patrocinador, beca).',
          'Recibir el I-20, revisar nombre, fecha de nacimiento y fechas del programa, y firmarlo.',
          'Anotar el número SEVIS (empieza por N) en este caso.'
        ] },
        { key: 'vf-sevis', label: 'Pago SEVIS (I-901)', pasos: [
          'Pagar la tarifa I-901 en fmjfee.com con el número SEVIS y los datos exactos del I-20.',
          'Imprimir el comprobante: se presenta en la entrevista.'
        ] },
        { key: 'vf-ds160', label: 'DS-160, pago y citas', evento: 'cita', pasos: DS160.concat(PAGO_CITA.slice(0, 3), [
          'La visa F-1 se puede emitir hasta 365 días antes del inicio del programa, pero solo se puede entrar a EE. UU. hasta 30 días antes.'
        ]), consejo: CONSEJO_DS160 },
        { key: 'vf-entrevista', label: 'Entrevista consular', evento: 'audiencia', pasos: [
          'Preparar al estudiante: por qué esa escuela y esa carrera, cómo se pagan los estudios y qué hará al regresar.',
          'Llevar: pasaporte, I-20 firmado, comprobante SEVIS, confirmación del DS-160, recibo de pago, récord académico, resultado del examen de inglés y prueba de fondos.'
        ] },
        { key: 'vf-resultado', label: 'Resultado y viaje', pasos: [
          'Aprobada: revisar que la visa diga F-1 y el nombre correcto de la escuela. Viajar con el I-20 en la mano, no en la maleta.',
          'Al llegar, presentarse a la escuela dentro del plazo y mantener el estatus (carga académica completa).',
          RESULTADO_NO_INMIGRANTE[1], RESULTADO_NO_INMIGRANTE[2]
        ] }
      ],
      requisitos: [
        R('Pasaporte vigente'),
        R('Carta de admisión de la escuela'),
        R('Formulario I-20 firmado'),
        R('Comprobante de pago SEVIS (I-901)', 'Se paga en fmjfee.com con el número SEVIS del I-20.'),
        R('Confirmación del DS-160'),
        R('Recibo de pago de la tarifa de la visa (MRV)'),
        R('Récord de notas y título legalizados', 'Bachillerato: legalización en el MINERD. Universidad: certificación de la universidad y legalización en el MESCyT. Después, apostilla en el MIREX si se pide.'),
        R('Traducción al inglés (si la piden)', 'Por intérprete judicial. Algunas escuelas exigen una evaluación de créditos (WES, ECE).'),
        R('Resultado del examen de inglés'),
        R('Prueba de fondos', 'Debe cubrir al menos lo que indica el I-20 para el primer año. Si paga un familiar: su declaración jurada de patrocinio (modelo "Viajes - Declaración jurada de patrocinio económico") con sus estados de cuenta y carta de trabajo.')
      ]
    },
    {
      value: 'visa-familiar', grupo: 'Visados · Estados Unidos', label: 'Residencia por petición familiar (visa de inmigrante)',
      parte: 'cliente', campos: CAMPOS_VIAJE, oficina: 'Consulado', numero: 'Recibo de USCIS o caso del NVC (SDO...)', contraparte: true, contraparteLabel: 'Peticionario en EE. UU.', resultados: RES_VISA,
      guia: {
        resumen: 'Un ciudadano o residente permanente de EE. UU. (el peticionario) pide a su familiar. Si el familiar vive en la República Dominicana, el caso pasa por USCIS (aprobación de la petición I-130), por el Centro Nacional de Visas (NVC) y termina con la entrevista en la Embajada en Santo Domingo. Los familiares inmediatos de ciudadanos (cónyuge, hijos solteros menores de 21 años y padres de ciudadanos mayores de 21) no esperan turno; las demás categorías (F1 a F4) esperan según su fecha de prioridad en el Boletín de Visas.',
        consejos: [
          'La fecha de prioridad es la fecha en que USCIS recibió el I-130: guárdala, porque decide el turno en las categorías F1 a F4.',
          'Revisar las actas antes de enviarlas: un error de nombre o un matrimonio anterior sin disolver retrasa o impide el caso.',
          'Si el peticionario residente se hace ciudadano, la categoría puede mejorar (un hijo soltero mayor de 21 pasa de F2B a F1; un cónyuge o hijo menor de 21 pasa a familiar inmediato).',
          'Si el hijo cumple 21 años durante el proceso, revisar la protección de la Ley de Protección del Estatus del Menor (CSPA) antes de dar el caso por perdido.'
        ],
        enlaces: [L.i130, L.uscisEstado, L.nvc, L.boletin, L.reciprocidad, L.embajada],
        modelos: ['Viajes - Poder especial para trámites']
      },
      etapas: [
        { key: 'vi-peticion', label: 'Petición I-130 (USCIS)', pasos: [
          'El peticionario presenta el formulario I-130 ante USCIS, con prueba de su ciudadanía o residencia y del parentesco (actas de nacimiento o de matrimonio).',
          'Para cónyuges: pruebas de que el matrimonio es real (fotos, comunicaciones, hijos en común, viajes).',
          'Guardar el número de recibo (tres letras y diez números) y la fecha de prioridad del aviso I-797C.'
        ] },
        { key: 'vi-aprobacion', label: 'Aprobación y turno', pasos: [
          'Seguir el caso con el número de recibo en el portal de USCIS.',
          'Si la categoría es F1, F2A, F2B, F3 o F4, revisar cada mes el Boletín de Visas (columna "All Chargeability", salvo que la República Dominicana tenga columna propia) hasta que la fecha de prioridad esté vigente.'
        ] },
        { key: 'vi-nvc', label: 'Centro Nacional de Visas (NVC)', pasos: [
          'Con la carta de bienvenida del NVC (número de caso e Invoice ID), entrar al CEAC de inmigrante.',
          'Pagar las dos tarifas: la de la declaración de patrocinio (Affidavit of Support) y la de la visa de inmigrante.',
          'Llenar el formulario DS-260 de cada solicitante (también de los derivados: cónyuge e hijos).',
          'El peticionario llena el I-864 con sus declaraciones de impuestos. Si sus ingresos no alcanzan el mínimo, se agrega un co-patrocinador.'
        ] },
        { key: 'vi-documentos', label: 'Documentos civiles', pasos: [
          'Subir al CEAC los documentos que pide la tabla de reciprocidad para la República Dominicana: actas inextensas de nacimiento y de matrimonio de la JCE, certificado de no antecedentes penales de la Procuraduría (mayores de 16 años) y sentencias de divorcio o actas de defunción de matrimonios anteriores.',
          'Escanear los originales completos y legibles. Los documentos en español no necesitan traducción si la entrevista es en Santo Domingo.',
          'Esperar el estado "Documentarily Qualified" y después la carta de cita.'
        ] },
        { key: 'vi-medico', label: 'Examen médico', evento: 'cita', pasos: [
          'Hacer el examen con uno de los médicos autorizados por la Embajada, después de recibir la cita de la entrevista.',
          'Llevar el récord de vacunas: el médico indica las que falten.',
          'Los resultados los envía el médico a la Embajada.'
        ] },
        { key: 'vi-entrevista', label: 'Entrevista de inmigrante', evento: 'audiencia', pasos: [
          'Llevar los originales de todos los documentos subidos al CEAC, el pasaporte, las fotos y la carta de cita.',
          'Preparar al solicitante con preguntas sobre su relación con el peticionario y sus planes en EE. UU.'
        ] },
        { key: 'vi-ingreso', label: 'Visa, pago a USCIS y viaje', pasos: [
          'Antes de viajar, pagar en línea la tarifa de inmigrante de USCIS, para que se emita la tarjeta de residente.',
          'Entrar a EE. UU. antes de que venza la visa (anotar su vencimiento en "Fecha del viaje").',
          'La tarjeta de residente llega por correo a la dirección en EE. UU. indicada en el DS-260.'
        ] }
      ],
      requisitos: [
        R('Aviso de aprobación del I-130 (I-797)'),
        R('Carta de bienvenida del NVC'),
        R('Pago de las tarifas del NVC'),
        R('DS-260 de cada solicitante'),
        R('I-864 del peticionario con sus impuestos', 'Declaraciones de impuestos del último año (o transcripciones del IRS), prueba de empleo y, si no alcanza, el I-864 de un co-patrocinador.'),
        R('Acta inextensa de nacimiento (JCE)', 'Se pide en la Junta Central Electoral. Para el NVC debe ser la inextensa (completa), no el extracto.'),
        R('Acta inextensa de matrimonio (si aplica)'),
        R('Certificado de no antecedentes penales', 'Lo expide la Procuraduría General de la República. Para todos los solicitantes de 16 años o más.'),
        R('Divorcios o defunciones de matrimonios anteriores (si aplica)', 'Sentencia de divorcio con su acta de pronunciamiento, o acta de defunción del cónyuge anterior.'),
        R('Pasaporte vigente'),
        R('Examen médico'),
        R('Fotos 5 x 5 cm')
      ]
    },

    // ===================== Trámites dominicanos =====================
    {
      value: 'pasaporte', grupo: 'Trámites para viajar', label: 'Pasaporte dominicano',
      parte: 'cliente', campos: ['beneficiario', 'pasaporte', 'pasaporteVence', 'fechaViaje'], oficina: 'Oficina de Pasaportes', numero: 'Número de solicitud', resultados: RES_TRAMITE,
      guia: {
        resumen: 'Lo expide la Dirección General de Pasaportes (DGP). Se solicita y se paga la tasa, y el solicitante va en persona para la foto, las huellas y la firma. Para menores de edad se necesita el consentimiento de ambos padres.',
        consejos: [
          'Renovar con tiempo: muchos países exigen que el pasaporte venza al menos 6 meses después del viaje.',
          'Revisar el nombre y la fecha de nacimiento antes de salir de la oficina: corregirlos después es otro trámite.'
        ],
        enlaces: [L.pasaportes],
        modelos: ['Viajes - Poder especial para trámites']
      },
      etapas: [
        { key: 'vp-solicitud', label: 'Solicitud y pago', pasos: [
          'Hacer la solicitud en el portal de la DGP y elegir la oficina.',
          'Elegir el servicio (ordinario o rápido) y pagar la tasa vigente.'
        ] },
        { key: 'vp-captura', label: 'Captura de datos', evento: 'cita', pasos: [
          'El solicitante va en persona con su cédula (y el pasaporte anterior si es renovación) para la foto, las huellas y la firma.',
          'Menores de edad: con su acta de nacimiento y ambos padres con sus cédulas. Si uno no puede ir, su autorización por acto notarial legalizado en la Procuraduría General de la República.'
        ] },
        { key: 'vp-entrega', label: 'Entrega', pasos: [
          'Retirar el pasaporte con el recibo, o recibirlo por el medio de entrega elegido.',
          'Anotar en este caso el número y la fecha de vencimiento: la Agenda avisará cuando se acerque.'
        ] }
      ],
      requisitos: [
        R('Cédula de identidad y electoral vigente'),
        R('Pasaporte anterior (si es renovación)'),
        R('Recibo de pago de la tasa'),
        R('Menores: acta de nacimiento', 'Original expedida por la Junta Central Electoral.'),
        R('Menores: cédulas de ambos padres o autorización del que no asiste', 'Acto notarial de autorización, legalizado en la Procuraduría General de la República.')
      ]
    },
    {
      value: 'apostilla', grupo: 'Trámites para viajar', label: 'Apostilla y legalización de documentos',
      parte: 'cliente', campos: ['beneficiario', 'destino'], destinoLabel: 'País donde se usará', oficina: 'Oficina', numero: 'Número de solicitud', resultados: RES_TRAMITE,
      guia: {
        resumen: 'La República Dominicana es parte del Convenio de La Haya que suprime la legalización de documentos públicos extranjeros (Convenio de la Apostilla). Un documento dominicano apostillado por el Ministerio de Relaciones Exteriores (MIREX) vale en los demás países del Convenio sin otra legalización. Para un país que no es parte, se legaliza en el MIREX y después en el consulado de ese país. Antes de ir al MIREX, el documento debe estar legalizado por la institución que lo emite.',
        consejos: [
          'Pedir las actas y certificados poco antes de usarlos: muchos países y consulados solo aceptan documentos recientes (a menudo de 3 a 6 meses).',
          'La apostilla no se separa del documento: no desgrapar ni volver a grapar.',
          'Confirmar en la lista de la HCCH si el país de destino es parte del Convenio.'
        ],
        enlaces: [L.mirex, L.jce, L.pgr, L.mescyt, L.haya],
        modelos: ['Viajes - Poder especial para trámites']
      },
      etapas: [
        { key: 'va-origen', label: 'Legalización de origen', pasos: [
          'Actas del estado civil: pedir el acta en la JCE, indicando que es para uso en el exterior, con su legalización de la JCE.',
          'Actos notariales (poderes, declaraciones juradas, autorizaciones de viaje): legalizar la firma del notario en la Procuraduría General de la República.',
          'Títulos y récords: bachillerato en el MINERD; títulos universitarios en el MESCyT, después de la certificación de la universidad.',
          'Certificado de no antecedentes penales: tal como lo expide la Procuraduría.'
        ] },
        { key: 'va-solicitud', label: 'Solicitud en el MIREX', pasos: [
          'Solicitar la apostilla en el MIREX (en línea o en ventanilla), indicando el país donde se usará el documento.',
          'Pagar la tasa por cada documento.'
        ] },
        { key: 'va-traduccion', label: 'Traducción (si se necesita)', pasos: [
          'Si el país de destino no habla español, traducir el documento y su apostilla por intérprete judicial.',
          'Según el país, la traducción también debe legalizarse y apostillarse.'
        ] },
        { key: 'va-entrega', label: 'Entrega', pasos: [
          'Retirar los documentos apostillados o descargarlos si la apostilla es electrónica.',
          'Revisar que el nombre y el país sean correctos.'
        ] }
      ],
      requisitos: [
        R('Documento original legalizado por la institución que lo emite', 'JCE para actas, Procuraduría para actos notariales, MINERD o MESCyT para estudios.'),
        R('Cédula del solicitante o poder de quien lo tramita', 'Modelo del Redactor: "Viajes - Poder especial para trámites", legalizado en la Procuraduría.'),
        R('Pago de la tasa por documento'),
        R('Traducción por intérprete judicial (si aplica)')
      ]
    },
    {
      value: 'salida-menor', grupo: 'Trámites para viajar', label: 'Permiso de salida de menores',
      parte: 'cliente', campos: CAMPOS_VIAJE, beneficiarioLabel: 'Menor que viaja', contraparte: true, contraparteLabel: 'Acompañante del menor', oficina: 'Oficina', numero: 'Número del permiso', resultados: RES_TRAMITE,
      guia: {
        resumen: 'Cuando un niño, niña o adolescente sale del país sin uno de sus padres o sin ambos, necesita la autorización de quien no viaja, conforme a la Ley 136-03 (Código para el Sistema de Protección y los Derechos Fundamentales de Niños, Niñas y Adolescentes). Con el acto notarial de autorización se tramita el permiso de salida ante la Dirección General de Migración, que lo revisa en el aeropuerto. Si uno de los padres se niega o no puede ser localizado, la autorización la da el Tribunal de Niños, Niñas y Adolescentes.',
        consejos: [
          'El acto debe indicar el destino, las fechas de salida y regreso y el nombre del acompañante: si cambian, hay que hacer otro.',
          'Si el menor viaja con ambos padres, normalmente no necesita permiso, pero conviene llevar su acta de nacimiento.',
          'Si el país de destino pide la autorización, apostillarla también en el MIREX (proceso "Apostilla").',
          'Confirmar con Migración o con el CONANI la oficina y los requisitos vigentes antes de la fecha del viaje.'
        ],
        enlaces: [L.migracion, L.conani, L.pgr, L.jce],
        modelos: ['Viajes - Autorización de viaje de menor']
      },
      etapas: [
        { key: 'vm-acto', label: 'Acto notarial de autorización', pasos: [
          'Redactar el acto en que el padre, la madre o ambos (los que no viajan) autorizan la salida, con destino, fechas y acompañante. Modelo: "Viajes - Autorización de viaje de menor" (botón "Redactar documento").',
          'Firmarlo ante notario con las cédulas originales de quienes autorizan.',
          'Legalizar la firma del notario en la Procuraduría General de la República.'
        ] },
        { key: 'vm-solicitud', label: 'Solicitud del permiso', pasos: [
          'Presentar ante la Dirección General de Migración el acto legalizado, el acta de nacimiento del menor, su pasaporte, las cédulas de los padres y del acompañante, y el boleto o itinerario.',
          'Pagar la tasa del permiso.'
        ] },
        { key: 'vm-judicial', label: 'Autorización judicial (si falta un padre)', evento: 'audiencia', pasos: [
          'Si uno de los padres se niega o no aparece, solicitar la autorización al Tribunal de Niños, Niñas y Adolescentes del domicilio del menor.',
          'Si falleció, llevar el acta de defunción; si el otro tiene la guarda o la autoridad parental exclusiva, la sentencia.',
          'Si no hace falta, pasar directamente a la etapa siguiente.'
        ] },
        { key: 'vm-viaje', label: 'Permiso emitido y viaje', pasos: [
          'Llevar el permiso original al aeropuerto junto con el pasaporte del menor: Migración lo revisa a la salida.',
          'Guardar una copia del permiso y del acto en el expediente.'
        ] }
      ],
      requisitos: [
        R('Acto notarial de autorización, legalizado en la Procuraduría', 'Modelo del Redactor: "Viajes - Autorización de viaje de menor".'),
        R('Acta de nacimiento del menor (JCE)'),
        R('Pasaporte vigente del menor'),
        R('Cédulas de los padres'),
        R('Cédula o pasaporte del acompañante'),
        R('Boleto o itinerario del viaje'),
        R('Acta de defunción o sentencia de guarda (si aplica)')
      ]
    },
    {
      value: 'antecedentes', grupo: 'Trámites para viajar', label: 'Certificado de no antecedentes penales',
      parte: 'cliente', campos: ['beneficiario', 'destino'], destinoLabel: 'Para usarse en', oficina: 'Oficina', numero: 'Número del certificado', resultados: RES_TRAMITE,
      guia: {
        resumen: 'Lo expide la Procuraduría General de la República. Se pide para visas de inmigrante, residencias, empleos y estudios en el exterior. Para usarlo en otro país, normalmente se apostilla en el MIREX.',
        consejos: [
          'Tiene una vigencia corta para la mayoría de los trámites: pedirlo cuando ya se conozca la fecha en que se presentará.',
          'Si aparece un registro que no corresponde (homónimo o caso archivado), pedir la corrección con los documentos del caso antes de usarlo.'
        ],
        enlaces: [L.pgr, L.mirex],
        modelos: ['Viajes - Poder especial para trámites']
      },
      etapas: [
        { key: 'vc-solicitud', label: 'Solicitud', pasos: [
          'Solicitarlo en el portal de servicios de la Procuraduría o en sus oficinas, con la cédula del solicitante.',
          'Indicar si es para uso en el exterior.'
        ] },
        { key: 'vc-emision', label: 'Emisión', pasos: [
          'Descargar o retirar el certificado y revisar nombre y cédula.'
        ] },
        { key: 'vc-apostilla', label: 'Apostilla (si es para el exterior)', pasos: [
          'Apostillarlo en el MIREX para el país donde se usará (proceso "Apostilla").',
          'Si es para la visa de inmigrante de EE. UU., subirlo al CEAC como indica la tabla de reciprocidad.'
        ] }
      ],
      requisitos: [
        R('Cédula del solicitante'),
        R('Poder especial (si lo tramita otra persona)', 'Modelo del Redactor: "Viajes - Poder especial para trámites", legalizado en la Procuraduría.'),
        R('Pago de la tasa (si aplica)')
      ]
    }
  ];

  window.rcGuiasVisado = { procesos, revisada: REVISADA };
})();
