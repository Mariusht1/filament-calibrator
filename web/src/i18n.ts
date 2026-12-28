export type Lang = 'es' | 'en';

// El español es el texto del HTML; aquí solo va lo que cambia de idioma o se genera en tiempo de ejecución.
const en: Record<string, string> = {
  skip: 'Skip to content',
  title: 'Filament calibrator',
  lede: 'One print. Five settings for your filament.',
  sub: 'Drop a sliced file and get a calibration plate made for your printer. Nothing to fill in: the printer, the nozzle and the filament are read from the file.',
  disclaimer: 'Experimental tool. Check the preview in your slicer and watch the first print: wrong G-code can damage the printer.',
  s1: 'Your Sliced File',
  dropTitle: 'Drop your sliced file here',
  working: 'Processing your file…',
  formats: 'Accepts .gcode.3mf and text .gcode (not .bgcode)',
  pick: 'Choose a File',
  repick: 'Use Another File',
  private: 'It is not sent anywhere: it is processed in your browser.',
  noJs: 'This site needs JavaScript: without it, choosing a file does nothing.',
  howTitle: 'How to get the file',
  how1: 'Pick the printer, the plate and the filament in your slicer.',
  how2: 'Slice a small part and export it: .gcode.3mf or text .gcode, no binary G-code.',
  how3: 'Drop it here: the start, the end and your settings come from it.',
  testsTitle: 'What the plate measures',
  tTemp: 'Temperature',
  tFlow: 'Flow',
  tK: 'K (pressure advance)',
  tVol: 'Max volumetric flow',
  tRetract: 'Retraction',
  detected: 'Read from your file',
  s2: 'What Gets Tested',
  s2help: 'Values proposed from your filament profile. Change them only if you want another range.',
  temps: 'Temperatures in °C: one row per value',
  what: 'What to print',
  towerTemp: 'Tower temperature',
  flow: 'Flow multipliers',
  pa: 'K values (pressure advance)',
  vol: 'Volumetric flows in mm³/s',
  retract: 'Tower retractions in mm, bottom to top',
  generate: 'Generate Again',
  s3: 'Your Plate',
  download: 'Download .gcode.3mf',
  legend: 'Download Reading Sheet (Spanish)',
  sendtitle: 'How to Send It',
  send1: 'Open the file in Bambu Studio and check the preview.',
  send2: 'Press “Print plate” with “Flow Dynamics Calibration” unticked and timelapse off.',
  send3: 'Stay by the printer during the start and the first layers.',
  footer: 'Free software (AGPL-3.0). No accounts, no server.',
  independent: 'Independent project, not affiliated with Bambu Lab or Prusa Research. Brand names only indicate compatibility.',
  remember: 'Your whole file and your choices are remembered only in this browser. The file expires after 30 days; your choices, your marks and the plate history do not expire by themselves, unless the browser deletes them (Safari does after 7 days of use without visiting this site). They are not sent anywhere. If this is not your computer, press “Forget my data”.',
  forget: 'Forget my data',
  s4: 'Read the Result',
  pTemps: 'The row that came out best',
  hTemps: 'The one with the best surface and layer bonding, with no stringing. Each row has its temperature labelled on the left.',
  pFlow: 'The best flow patch',
  hFlow: 'The one with the smoothest top surface to the touch: no gaps between lines (too little) and no rough ridges (too much). The label is the value ×100.',
  pPa: 'The best K chevron',
  hPa: 'The one with the sharpest corner and fewest defects: no bulge and no gap at the tip. Labels are K ×1000.',
  pVol: 'The last good flow bar',
  hVol: 'From left to right, the last one with an even surface, before gaps or matte areas show up. If any flow has decimals, the label is the value ×10.',
  pRetract: 'The best retraction band on the tower',
  hRetract: 'A single tower with one band per retraction, bottom to top, separated by a groove: look for the band with the least stringing between the two pillars. The height of each band is on the full-size sheet.',
  skTemp1: 'poor bonding',
  skOk: 'good',
  skTemp2: 'stringing',
  skFlow1: 'gaps: too little',
  skFlowOk: 'smooth',
  skFlow2: 'ridges: too much',
  skPa1: 'bulge',
  skPaOk: 'sharp',
  skPa2: 'gap',
  skVol1: 'even',
  skVolOk: 'the last good one',
  skVol2: 'gaps or matte',
  skTower1: 'stringing',
  skTowerOk: 'clean',
  valuesTitle: 'Values for Your Filament Profile',
  valuesStart: 'Each test starts with one option already selected. If you have not chosen one yourself for a test, its value is only a starting point, not a result.',
  where:
    'They go in the filament settings of Bambu Studio or OrcaSlicer; the internal setting name is under each value. In Bambu Studio, K is entered on the printer, in the flow dynamics profile of the slot. Values not yet checked against a real print.',
  refine: 'Prepare a Fine-Tuning Plate',
  // --- Afinado de un ensayo e historial (paso 4) ---
  refineOnly: 'What to fine-tune',
  refineAll: 'All the tests on the plate',
  refineFlow: 'Flow only, at the chosen temperature',
  refinePa: 'K only, at the chosen temperature',
  refineVol: 'Max volumetric flow only, at the chosen temperature',
  refineRetract: 'Retraction only, at the chosen temperature',
  histPick: 'Compare with an earlier plate of this filament',
  // Número de placa y QR de la pantalla
  qrCaption: 'Scan it with your phone to open this plate on it.',
  qrNumber: 'The plate has this number printed on it: type it under “I have a printed plate” to come back to it in this browser.',
  findTitle: 'I have a printed plate',
  findLabel: 'Its number (4 or 8 digits). Only the last 20 plates of this browser.',
  findGo: 'Open plate',
  platesTitle: 'History: open another plate',
  // Bandas de la torre en el dibujo de la portada
  plBand1: '0.2',
  plBand2: '0.8',
  plBand3: '1.6',
};

const runtime: Record<Lang, Record<string, string>> = {
  es: {
    slicer: 'Laminador',
    printer: 'Impresora',
    nozzle: 'Boquilla',
    filament: 'Filamento',
    profTemp: 'Temperatura del perfil',
    range: 'rango {a}–{b} °C',
    profVol: 'Caudal máximo del perfil',
    check: 'Comprobación',
    checkOk: 'El inicio ({s} líneas) y el final ({e}) de tu impresora se reproducen exactamente.',
    reading: 'Leyendo el archivo…',
    generating: 'Generando…',
    ok: 'Validación de seguridad correcta. Sin probar aún en impresora.',
    blocked: 'La validación de seguridad ha fallado y la descarga está bloqueada. Si los errores de abajo vienen de tus valores, cámbialos y genera de nuevo; si no, este perfil todavía no se admite.',
    stale: 'Has cambiado los valores y esta placa ya no los refleja: la descarga está bloqueada. Pulsa «Generar de nuevo» para obtener la placa nueva.',
    oneFile: 'Suelta un solo archivo. No se ha abierto ninguno.',
    stRows: 'filas',
    stFil: 'm de filamento',
    stTime: 'min de movimiento, sin calentamientos',
    stZ: 'mm de alto',
    badList: 'Separa los valores con coma y espacio (o con punto y coma), por ejemplo: {example}',
    unknown: 'No reconozco este archivo. Admite el archivo de placa laminada (.gcode.3mf) o el G-code de texto (.gcode, no .bgcode) que exporta tu laminador.',
    md5Bad: 'La suma MD5 que guarda tu archivo no coincide con su G-code: puede estar dañado o editado a mano. Vuelve a exportarlo desde el laminador.',
    tooBig: 'El archivo pasa de 300 MB y no se lee. Lamina una pieza pequeña: solo hacen falta el inicio, el final y los ajustes.',
    tplHelp: 'Lamina una pieza pequeña en tu laminador con tu impresora y exporta de nuevo el archivo laminado.',
    tplHelpPrusa: 'Lamina una sola pieza pequeña en PrusaSlicer, sin falda ni borde, y exporta el G-code como texto (.gcode).',
    tplHelpText: 'Lamina una sola pieza pequeña con un solo filamento en tu laminador, y exporta el G-code como texto (.gcode), no el binario.',
    line: 'línea',
    tech: 'Detalles técnicos ({n})',
    previewAlt: 'Vista superior de la placa de calibración sobre la cama, con {rows} filas, y vista lateral. La fila 1 es la del frente.',
    previewAltTower: 'Vista superior de la torre de retracción sobre la cama y vista lateral con sus bandas.',
    noTests: 'Marca al menos una cosa que imprimir.',
    towerAt: 'Torre impresa a {temp} °C',
    otherFile: 'Este archivo no da la placa nº {old}, la que tienes abierta: esta es la nº {code}. El paso 4 sigue con la nº {old} hasta que descargues esta o generes otra.',
    newNumber: 'La placa nº {old} es de una versión anterior. Esta es nueva, con el nº {code}. El paso 4 sigue con la nº {old} hasta que descargues esta.',
    side: 'Vista lateral, altura máxima',
    zoom: 'escala vertical ×',
    purge: 'purga',
    label: 'etiquetas',
    flowL: 'flujo',
    volL: 'caudal',
    tower: 'torre',
    switchLang: 'Switch to English',
    other: 'EN',
    readFor: '{printer}, {material}. Cuando la tengas impresa, marca lo que mejor ha salido.',
    vTemp: 'Temperatura de boquilla',
    vFlow: 'Flow ratio',
    vK: 'K (pressure advance)',
    vVol: 'Caudal máximo',
    vVolNote: 'última barra buena menos un {pct} %',
    vRetract: 'Retracción',
    restored: 'recuperado de tu navegador',
    forgetAsk: 'Se borrarán de este navegador el archivo guardado, lo que has elegido y marcado, y el historial de placas. No se puede deshacer. ¿Borrar?',
    refineReady: 'Valores de afinado cargados en el paso 2. Revisa la vista previa y descarga.',
    noStorage: 'Tu navegador no deja guardar datos: los resultados valen mientras no cierres ni recargues esta pestaña.',
    refineLater: 'Valores de afinado guardados en este navegador. Suelta aquí tu archivo y se cargarán solos; en otro equipo hay que marcar las fichas otra vez.',
    doc: 'Calibrador de filamento',
    // --- Extremos e historial (paso 4) ---
    edge: 'Has marcado un extremo de la placa en: {tests}. El óptimo puede estar fuera del rango probado; la placa de afinado se desplaza hacia ese lado.',
    edgeVol: 'La última barra buena es la más alta: tu caudal máximo puede estar por encima. El afinado sube hasta un 30 % más, sin pasar del tope del hotend.',
    histNone: 'Elige una placa…',
    histLabel: 'Nº {code} · {date} · {a}–{b} °C',
    findBad: 'Escribe las 4 u 8 cifras que lleva la placa.',
    findNone: 'La placa nº {code} no está en este navegador: solo se guardan aquí las últimas 20 generadas en él. Si la generaste en otro equipo o navegador, búscala allí.',
    findMany: 'Hay {n} placas con el nº {code}. Elige la tuya:',
    // Número de placa y QR
    plateNo: 'Placa nº {code}',
    whereLink: 'Van en los ajustes del filamento de tu laminador; el enlace no dice cuál, así que los nombres de cada ajuste se ven al soltar aquí el archivo laminado de la placa. Valores sin contrastar aún con una impresión real.',
    readLink: 'Placa nº {code}, abierta desde su enlace. Marca lo que mejor ha salido; para preparar la placa de afinado, pulsa el botón de abajo y suelta aquí el archivo laminado con el que la hiciste. Lo marcado se guarda solo en este navegador.',
    qrAlt: 'Código QR con el enlace a la placa nº {code}',
  },
  en: {
    slicer: 'Slicer',
    printer: 'Printer',
    nozzle: 'Nozzle',
    filament: 'Filament',
    profTemp: 'Profile temperature',
    range: 'range {a}–{b} °C',
    profVol: 'Profile max volumetric flow',
    check: 'Check',
    checkOk: 'Your printer’s start ({s} lines) and end ({e}) are reproduced exactly.',
    reading: 'Reading the file…',
    generating: 'Generating…',
    ok: 'Safety validation passed. Not yet tested on a printer.',
    blocked: 'Safety validation failed and the download is blocked. If the errors below come from your values, change them and generate again; if not, this profile is not supported yet.',
    stale: 'You changed the values and this plate no longer reflects them: the download is blocked. Press “Generate Again” to get the new plate.',
    oneFile: 'Drop a single file. None was opened.',
    'err-plan': 'The plate could not be planned with these settings and this printer’s limits, so nothing was generated.',
    'err-prusa': 'The PrusaSlicer .gcode could not be used as a base, so nothing was generated.',
    'err-template': 'The start or the end of your file could not be reproduced exactly, so nothing was generated.',
    'err-3mf': 'The .gcode.3mf could not be used as a base, so nothing was generated.',
    'err-orca': 'The text .gcode could not be used as a base, so nothing was generated.',
    errDetail: 'Detail (the core writes it in Spanish): {msg}',
    forgetAsk: 'The saved file, your choices and marks, and the plate history will be deleted from this browser. This cannot be undone. Delete?',
    stRows: 'rows',
    stFil: 'm of filament',
    stTime: 'min of motion, heating not included',
    stZ: 'mm tall',
    badList: 'Separate the values with a comma and a space (or with a semicolon), for example: {example}',
    unknown: 'This file is not recognised. This tool accepts the plate sliced file (.gcode.3mf) or the text G-code (.gcode, not .bgcode) exported by your slicer.',
    md5Bad: 'The MD5 checksum stored in your file does not match its G-code: it may be damaged or edited by hand. Export it again from the slicer.',
    tooBig: 'The file is over 300 MB and is not read. Slice a small part: only the start, the end and the settings are needed.',
    tplHelp: 'Slice a small part in your slicer for your printer and export the sliced file again.',
    tplHelpPrusa: 'Slice a single small part in PrusaSlicer, with no skirt and no brim, and export the G-code as text (.gcode).',
    tplHelpText: 'Slice a single small part with a single filament in your slicer, and export the G-code as text (.gcode), not the binary one.',
    line: 'line',
    tech: 'Technical Details ({n})',
    previewAlt: 'Top view of the calibration plate on the bed, with {rows} rows, and side view. Row 1 is the front one.',
    previewAltTower: 'Top view of the retraction tower on the bed and side view with its bands.',
    noTests: 'Tick at least one thing to print.',
    towerAt: 'Tower printed at {temp} °C',
    otherFile: 'This file does not produce plate no. {old}, the one you have open: this is no. {code}. Step 4 stays on no. {old} until you download this one or generate another.',
    newNumber: 'Plate no. {old} is from an earlier version. This one is new, with no. {code}. Step 4 stays on no. {old} until you download this one.',
    side: 'Side view, maximum height',
    zoom: 'vertical scale ×',
    purge: 'purge',
    label: 'labels',
    flowL: 'flow',
    volL: 'vol. flow',
    tower: 'tower',
    switchLang: 'Cambiar a español',
    other: 'ES',
    readFor: '{printer}, {material}. Once it is printed, mark what came out best.',
    vTemp: 'Nozzle temperature',
    vFlow: 'Flow ratio',
    vK: 'K (pressure advance)',
    vVol: 'Maximum volumetric flow',
    vVolNote: 'last good bar minus {pct}%',
    vRetract: 'Retraction',
    restored: 'restored from your browser',
    refineReady: 'Fine-tuning values loaded in step 2. Check the preview and download.',
    noStorage: 'Your browser will not store data: results last only until you close or reload this tab.',
    refineLater: 'Fine-tuning values saved in this browser. Drop your file here and they will load by themselves; on another computer you have to mark the chips again.',
    doc: 'Filament calibrator',
    // --- Extremos e historial (paso 4) ---
    edge: 'You marked an end of the plate in: {tests}. The best value may be outside the tested range; the fine-tuning plate shifts towards that side.',
    edgeVol: 'The last good bar is the highest one: your maximum volumetric flow may be above it. Fine-tuning goes up to 30% higher, without passing the hotend limit.',
    histNone: 'Choose a plate…',
    histLabel: 'No. {code} · {date} · {a}–{b} °C',
    findBad: 'Type the 4 or 8 digits printed on the plate.',
    findNone: 'Plate no. {code} is not in this browser: only the last 20 plates generated here are kept. If you generated it on another computer or browser, look for it there.',
    findMany: 'There are {n} plates with no. {code}. Choose yours:',
    plateNo: 'Plate no. {code}',
    whereLink: 'They go in the filament settings of your slicer; the link does not say which one, so the name of each setting shows once you drop the plate’s sliced file here. Values not yet checked against a real print.',
    readLink: 'Plate no. {code}, opened from its link. Mark what came out best; to prepare the fine-tuning plate, press the button below and drop here the sliced file you made it with. Your marks are saved only in this browser.',
    qrAlt: 'QR code with the link to plate no. {code}',
    'w-qr-no-link': 'Some value has too many decimals for the link: there is no QR code on screen or on the sheet (the plate number is printed).',
    // Avisos destacados del núcleo, por código (ver prominentCodes). El detalle va en la hoja de lectura, en español.
    'w-trimmed': 'The matrix did not fit on the bed and was trimmed: check the preview.',
    'w-tower-behind': 'The tower did not fit to the right of the rows and was placed behind them.',
    'w-retract-trimmed': 'The tower has a height limit, so some retraction bands were dropped.',
    'w-tower-cooling-unread': 'The profile slows short layers down, but its minimum speed cannot be read: the tower prints without slowing. Watch the pillars.',
    'w-temp-out-of-range': 'Some temperatures are outside the range of the filament profile.',
    'w-temp-over-printer': 'Some temperatures exceed the printer maximum.',
    'w-bed-over-printer': 'The filament asks for a bed temperature above the printer maximum: the download will be blocked.',
    'w-needs-hardened': 'This filament asks for a hardened nozzle.',
    'w-aux-fan': 'Your profile uses the auxiliary fan and the plate does not turn it on (its settings cannot be reproduced): you calibrate with less cooling than you print with.',
    'w-no-timelapse': 'The file has no timelapse G-code: start it with timelapse turned off.',
    'w-disable-flow-cali': 'Start it with “Flow Dynamics Calibration” unticked, so the printer does not replace the K values of the test.',
    'w-no-cruise': 'The highest volumetric flows do not reach cruise speed: read those bars as a rough guide.',
  },
};

// --- Vista previa interactiva (zoom, capas, enlace con el paso 4) y errores agrupados ---
Object.assign(en, {
  pvFit: 'Fit',
  pvLayer: 'Layers',
  pvHint: 'Ctrl/⌘ + wheel or pinch to zoom, drag to move; with the keyboard, + − 0 and the arrows. Tap a part to mark it in step 4.',
});
Object.assign(runtime.es, {
  pvStage: 'Vista previa: + y − acercan, las flechas mueven, 0 la ajusta',
  pvIn: 'Acercar',
  pvOut: 'Alejar',
  pvZ: 'hasta Z = {z} mm',
  pvMarked: 'marcado en la vista previa',
});
Object.assign(runtime.en, {
  pvStage: 'Preview: + and − zoom, the arrows move, 0 fits it',
  pvIn: 'Zoom in',
  pvOut: 'Zoom out',
  pvZ: 'up to Z = {z} mm',
  pvMarked: 'marked on the preview',
});

// --- Hoja de lectura para imprimir a tamaño real (web/src/sheet.ts) ---
Object.assign(en, {
  printSheet: 'Print Full-Size Sheet',
  shTitle: 'Reading Sheet',
  shHow: 'Tick the box of whatever came out best.',
  shHowRows: 'In brackets, the label printed on the plate. Row 1 is the closest to the front of the bed; within each row, from left to right: the purge and the tests in column order.',
  shRow: 'Row',
  shTemp: 'Temperature',
  shFlow: 'Flow',
  shK: 'K',
  shVol: 'Volumetric flow (mm³/s)',
  shRetract: 'Retraction, bottom to top',
  shRuler: 'This ruler must measure 50 mm on paper. If it does not, print again at 100% (no “Fit to page”).',
});
Object.assign(runtime.es, { shTile: 'Hoja {i} de {n} de la placa nº {code}, a tamaño real. Recorta por la línea de puntos y une por las flechas.' });
Object.assign(runtime.en, { shTile: 'Sheet {i} of {n} of plate no. {code}, full size. Cut along the dotted line and join at the arrows.' });

/** De qué laminador viene el archivo; se detecta al leerlo. */
export type Brand = 'bambu' | 'prusa' | 'text';

// Lo que cambia cuando el archivo es de PrusaSlicer; el resto de textos sirve para los dos.
const prusa: Record<Lang, Record<string, string>> = {
  es: {
    disclaimer:
      'Herramienta experimental. La salida para Prusa no se ha probado en ninguna impresora. Revisa la vista previa en PrusaSlicer y vigila la primera impresión: un G-code incorrecto puede dañar la impresora.',
    download: 'Descargar .gcode',
    send1: 'Abre el archivo en el visor de G-code de PrusaSlicer y comprueba la vista previa.',
    send2: 'Pásalo a la impresora como cualquier otro G-code.',
    where:
      'Van en los ajustes del filamento de PrusaSlicer; bajo cada valor está el nombre interno del ajuste. El K va en el G-code de inicio del filamento, con la orden de K de tu firmware (se indica bajo el valor). Valores sin contrastar aún con una impresión real.',
  },
  en: {
    disclaimer:
      'Experimental tool. The Prusa output has not been tested on any printer. Check the preview in PrusaSlicer and watch the first print: wrong G-code can damage the printer.',
    download: 'Download .gcode',
    send1: 'Open the file in the PrusaSlicer G-code viewer and check the preview.',
    send2: 'Send it to the printer like any other G-code.',
    where:
      'They go in the filament settings of PrusaSlicer; the internal setting name is under each value. K goes in the filament start G-code, with the K command of your firmware (shown under the value). Values not yet checked against a real print.',
  },
};

// Texto .gcode de otro laminador (sin especializar por marca): lo mismo que Prusa, sin nombrar el visor.
const text: Record<Lang, Record<string, string>> = {
  es: {
    disclaimer:
      'Herramienta experimental. La salida en .gcode de texto no se ha probado en ninguna impresora. Revisa la vista previa en tu laminador y vigila la primera impresión: un G-code incorrecto puede dañar la impresora.',
    download: 'Descargar .gcode',
    send1: 'Abre el archivo en tu laminador y comprueba la vista previa.',
    send2: 'Pásalo a la impresora como cualquier otro G-code.',
    where:
      'Van en los ajustes del filamento de tu laminador; bajo cada valor está el nombre interno del ajuste. El K va en el ajuste pressure_advance del filamento; si tu laminador no lo tiene, en el G-code de inicio del filamento, con la orden de K de tu firmware. Valores sin contrastar aún con una impresión real.',
  },
  en: {
    disclaimer:
      'Experimental tool. The text .gcode output has not been tested on any printer. Check the preview in your slicer and watch the first print: wrong G-code can damage the printer.',
    download: 'Download .gcode',
    send1: 'Open the file in your slicer and check the preview.',
    send2: 'Send it to the printer like any other G-code.',
    where:
      'They go in the filament settings of your slicer; the internal setting name is under each value. K goes in the filament pressure_advance setting; if your slicer does not have it, in the filament start G-code, with the K command of your firmware. Values not yet checked against a real print.',
  },
};

const es: Record<string, string> = {};

/** Texto fijo de la página para un idioma y un laminador (tras la primera llamada a applyLang). */
export function label(lang: Lang, brand: Brand, key: string): string {
  return ({ bambu: undefined, prusa: prusa[lang][key], text: text[lang][key] }[brand]) ?? (lang === 'en' ? (en[key] ?? runtime.en[key] ?? es[key]) : es[key]);
}

export function applyLang(lang: Lang, brand: Brand = 'bambu'): void {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n!;
    es[key] ??= el.textContent!.trim().replace(/\s+/g, ' ');
    el.textContent = label(lang, brand, key);
  }
  document.title = runtime[lang].doc;
}

export function t(lang: Lang, key: string, vars: Record<string, string | number> = {}): string {
  return runtime[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k]));
}

// Avisos que el usuario debe ver siempre (el resto va a «Detalles técnicos»). Con un .gcode de texto, «Cómo enviarlo» no
// habla de timelapse ni de Flow Dynamics: esos dos avisos, si el archivo los trae, también van a la vista.
const PROMINENT = ['qr-no-link', 'trimmed', 'tower-behind', 'retract-trimmed', 'tower-cooling-unread', 'temp-out-of-range', 'temp-over-printer', 'bed-over-printer', 'needs-hardened', 'no-cruise', 'aux-fan'];
export const prominentCodes = (brand: Brand): Set<string> => new Set(brand === 'text' ? [...PROMINENT, 'no-timelapse', 'disable-flow-cali'] : PROMINENT);

/** Texto de un aviso del núcleo: en inglés, el general de su código; si no lo hay, el del núcleo antes que romper la vista. */
export const warningText = (lang: Lang, w: { code: string; message: string }): string => (lang === 'en' && runtime.en[`w-${w.code}`]) || w.message;

// --- Pie con versión, página en inglés, imagen para compartir y worker (rama g4-producto) ---
Object.assign(en, {
  version: 'Version',
  sourceCode: 'Source code',
  licenses: 'Third-party licenses',
  coffee: 'Buy me a coffee',
  share: 'Image to Share',
});
Object.assign(runtime.es, {
  shareTitle: 'Mi calibración de filamento',
  shareFile: 'calibracion-filamento',
  workerFail: 'El navegador no ha podido arrancar el proceso de cálculo. Recarga la página.',
});
Object.assign(runtime.en, {
  shareTitle: 'My filament calibration',
  shareFile: 'filament-calibration',
  workerFail: 'The browser could not start the calculation process. Reload the page.',
  // Descripción de /en/ para buscadores (la española está en index.html).
  metaDesc: 'Drop a sliced file and get a filament calibration plate made for your printer: temperature, flow, K, max volumetric flow and retraction in a single print.',
});

// --- Copiar, antes → después, lista de envío, modo taller, tema y barra de pasos (rama g4-ux) ---
Object.assign(en, {
  theme: 'Theme',
  themeSystem: 'System',
  themeLight: 'Light',
  themeDark: 'Dark',
  stepsTitle: 'Steps',
  st1: 'File',
  st2: 'Tests',
  st3: 'Plate',
  st4: 'Reading',
  sendCheck: 'Tick each one as you do it; they clear with every new plate.',
  copyAll: 'Copy All',
  tallerOpen: 'Workshop mode: one test at a time',
  tallerClose: 'Close',
  tallerPrev: 'Previous',
  tallerNext: 'Next',
});
Object.assign(runtime.es, {
  stDone: 'hecho',
  stCurrent: 'paso actual',
  stPending: 'pendiente',
  copy: 'Copiar',
  copyOne: 'Copiar {what}',
  copied: 'Copiado: {what}.',
  copiedAll: 'Copiados todos los valores, uno por línea.',
  copyFail: 'El navegador no deja copiar: selecciona el valor y cópialo a mano.',
  was: 'antes {v} →',
  same: 'sin cambio',
  sendBed: 'En la cama, la placa «{bed}», la que elegiste al laminar.',
  sendFil: 'Cargado el filamento del archivo: {name}.',
  tallerPos: 'Prueba {n} de {total}',
});
Object.assign(runtime.en, {
  stDone: 'done',
  stCurrent: 'current step',
  stPending: 'pending',
  copy: 'Copy',
  copyOne: 'Copy {what}',
  copied: 'Copied: {what}.',
  copiedAll: 'All values copied, one per line.',
  copyFail: 'The browser does not allow copying: select the value and copy it by hand.',
  was: 'was {v} →',
  same: 'no change',
  sendBed: 'On the bed, the “{bed}” plate you chose when slicing.',
  sendFil: 'The file’s filament is loaded: {name}.',
  tallerPos: 'Test {n} of {total}',
});

/** Idioma que fija la ruta: /en/ (o /en, /en/index.html, también bajo una subcarpeta) es inglés; si no, ninguno. */
export const langFromPath = (path: string): Lang | null => (/\/en(\/(index\.html)?)?$/.test(path) ? 'en' : null);
