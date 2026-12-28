import {
  FLAVORS,
  iconSvg,
  legendMarkdown,
  renderSvg,
  flowLimit,
  retractLimit,
  TESTS,
  TOWER_W,
  type BambuOptions,
  type TestId,
} from '../../core/src/index.ts';
import { qrMatrix, qrSvg } from '../../core/src/qr.ts';
import type { Info, Result } from './engine.ts';
import { work } from './work.ts';
import { VERSION } from './version.ts';
import { shareSvg, toPng, type ShareColors } from './share.ts';
import { applyLang, label, langFromPath, prominentCodes, t, warningText, type Brand, type Lang } from './i18n.ts';
import { coreDetail, explain, groupIssues, issueMarks } from './errors.ts';
import { chipFor, matches, samePlate, type Chip } from './chips.ts';
import { createStage, errorItems } from './stage.ts';
import { downloadAllowed, parseList, pickOne, sentences, sniff } from './parse.ts';
import { forgetFile, loadFile, saveFile } from './persist.ts';
import { codeOf, fromHash, linkLast, linkOf, printerOf, sameSource, shareNames } from './link.ts';
import { cleanStore, MARGIN, plateSig, recommend, refine, restorePicks, type Key, type Last, type Picks, type Store } from './read.ts';
import { edges, fitLimits, keysOf, refineOne, SINGLE, testsOf, type Refined } from './read.ts';
import { earlier, findByNumber, fromLink, known, picksOf, remember, tellApart, typedNumber, withPicks, type Known } from './history.ts';
import { copyAll, unchanged, valueItems, type Item, type ValueId } from './values.ts';
import { stepStates } from './steps.ts';
import { setupTaller } from './taller.ts';
import { clearSheet, fillSheet } from './sheet.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const FIELDS = ['temps', 'flow', 'pa', 'vol', 'retract'] as const;
type Field = (typeof FIELDS)[number];
const OPTION: Record<Field, keyof BambuOptions> = { temps: 'temps', flow: 'flowMults', pa: 'paValues', vol: 'volFlows', retract: 'retractLens' };
const STORE = 'bfc:v1';
/** Tope de tamaño: por encima, ni se lee (un vídeo soltado por error colgaría la pestaña). */
const MAX_BYTES = 300e6;
// Avisos que ya están dichos en «Cómo enviarlo» (los que el usuario debe ver siempre, en prominentCodes).
const IN_STEPS = new Set(['no-timelapse', 'disable-flow-cali', 'prusa-untested']);

/** La plantilla vive en el worker (work.ts); aquí, lo que se enseña de ella. */
type Template = Info;
let tpl: Template | null = null;
let result: Result | null = null;
/** Se han tocado los campos del paso 2 desde la última generación: la placa mostrada no los refleja. Solo se limpia al leerlos para generar. */
let dirty = false;
/** Generaciones pedidas al worker que aún no han vuelto: mientras haya alguna, la placa mostrada tampoco es la de los campos. */
let busy = 0;
const behind = () => dirty || busy > 0;
/** K con el que se imprime lo que no es la prueba de K: el elegido al preparar el afinado; sin él, el del perfil. */
let printK: number | undefined;
/** Número (4 cifras) de la placa de una versión anterior que se está rehaciendo (saldrá con otro); null si no es el caso. */
let oldCode: string | null = null;
/** Número de la placa abierta a propósito que el archivo soltado no reproduce: sigue en el paso 4 y se avisa; null si no es el caso. */
let otherCode: string | null = null;
/** Se ha descargado la placa mostrada (paso 3 hecho en la barra de pasos); vuelve a false con cada placa nueva. */
let downloaded = false;
/** Afinado dentro de los topes de la impresora de `tp` (los que el plan rechazaría). */
const fitTo = (r: Refined, tp: Template) => fitLimits(r, tp.printer.maxNozzleTemp ?? tp.material.tempMax, retractLimit(tp.printer, tp.nozzle), flowLimit(tp.material));

/** Lo guardado en esta pestaña: si el almacenamiento está bloqueado o lleno, el paso 4 sigue funcionando con esto. */
let mem: Store = {};
function load(): Store {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw === null) return { ...mem };
    let v: unknown = null;
    try {
      v = JSON.parse(raw);
    } catch {
      /* dañado: se queda en null y se borra abajo */
    }
    // Lo mal formado se ignora y se borra, para no arrastrarlo en cada visita.
    const s = cleanStore(v);
    const clean = JSON.stringify(s);
    if (clean !== raw)
      try {
        localStorage.setItem(STORE, clean);
      } catch {
        /* sin almacenamiento: lo limpio vale igual en esta visita */
      }
    return { ...s, ...mem };
  } catch {
    return { ...mem };
  }
}
function save(patch: Store): void {
  mem = { ...mem, ...patch };
  try {
    localStorage.setItem(STORE, JSON.stringify(load()));
    mem = {}; // ya escrito: si quedara, taparía para siempre lo que guarde otra pestaña
  } catch {
    $('store-warn').hidden = false; // sin almacenamiento: los valores siguen en memoria
  }
}

let lang: Lang = langFromPath(location.pathname) ?? load().lang ?? (navigator.languages.some((l) => l.startsWith('es')) ? 'es' : 'en');
/** Laminador del archivo cargado; sin archivo, Bambu. */
const brand = (): Brand => tpl?.brand ?? 'bambu';
const nf = (digits = 0) => new Intl.NumberFormat(lang, { maximumFractionDigits: digits, minimumFractionDigits: digits });
/** Cede el hilo para que el navegador pinte el estado antes de un cálculo largo. */
const paint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r)));

function setLang(l: Lang): void {
  lang = l;
  applyLang(l, brand());
  const b = $<HTMLButtonElement>('lang');
  b.textContent = t(l, 'other');
  b.setAttribute('aria-label', t(l, 'switchLang'));
  b.lang = l === 'es' ? 'en' : 'es'; // el nombre del botón está en el otro idioma
  save({ lang: l });
  showName();
  findClear();
  if (tpl) showSummary(tpl);
  if (result) showResult(result);
  showRead();
}

const show = (el: HTMLElement, text: string | null) => {
  el.hidden = text === null;
  el.textContent = text ?? '';
};
/** Como `show`, con el mensaje del núcleo (`core`, en español) marcado con lang="es" dentro del texto inglés. */
function showError(el: HTMLElement, text: string, core: string | null): void {
  show(el, text);
  const at = core ? text.indexOf(core) : -1;
  if (at >= 0) el.replaceChildren(text.slice(0, at), Object.assign(document.createElement('span'), { lang: 'es', textContent: core }), text.slice(at + core!.length));
}
const li = (text: string) => Object.assign(document.createElement('li'), { textContent: text });

function showSummary(tp: Template): void {
  const dl = $('summary');
  const m = tp.material;
  // «; generated by OrcaSlicer 2.3.2 on 2026-…» → «OrcaSlicer 2.3.2»
  const slicer = tp.check.producer.replace(/^;\s*/, '').replace(/^generated by\s*/i, '').replace(/\s+on\s.*$/, '').replace('BambuStudio', 'Bambu Studio');
  // El rango de temperaturas solo es un dato del perfil en Bambu; en Prusa lo ponemos nosotros.
  const range = tp.brand !== 'prusa' ?` · ${t(lang, 'range', { a: m.tempMin, b: m.tempMax })}` : '';
  const rows: [string, string][] = [
    [t(lang, 'slicer'), slicer],
    [t(lang, 'printer'), tp.printer.name],
    [t(lang, 'nozzle'), `${nf(1).format(tp.nozzle)} mm`],
    [t(lang, 'filament'), m.name],
    [t(lang, 'profTemp'), `${m.nozzleTemp} °C${range}`],
    [t(lang, 'profVol'), `${plain(m.maxVolumetric)} mm³/s`],
    [t(lang, 'check'), t(lang, 'checkOk', { s: tp.check.startLines, e: tp.check.endLines })],
  ];
  dl.replaceChildren(
    ...rows.flatMap(([k, v], i) => {
      const dd = Object.assign(document.createElement('dd'), { textContent: v });
      if (i < 4) dd.translate = false; // nombres propios: que el traductor del navegador no los toque
      return [Object.assign(document.createElement('dt'), { textContent: k }), dd];
    }),
  );
  $('detected').hidden = false;
}

function showResult(r: Result, focusErrors = false): void {
  const v = r.validation;
  const rows = r.legend.rows.length;
  const preview = $('preview');
  const groups = groupIssues(v.errors);
  const marks = issueMarks(groups, v.segments);
  const svg = renderSvg(v.segments, r.plan.printer, {
    title: '',
    towers: r.legend.towers.map((w) => ({ x0: w.x, x1: w.x + TOWER_W, bands: w.bands })),
    labels: { side: t(lang, 'side'), zoom: t(lang, 'zoom'), purge: t(lang, 'purge'), label: t(lang, 'label'), flow: t(lang, 'flowL'), vol: t(lang, 'volL'), tower: t(lang, 'tower') },
    marks,
  });
  stage.show(svg, r, { stage: t(lang, 'pvStage'), zin: t(lang, 'pvIn'), zout: t(lang, 'pvOut'), layerZ: (z) => t(lang, 'pvZ', { z: nf(2).format(z) }) });
  preview.setAttribute('aria-label', t(lang, rows ? 'previewAlt' : 'previewAltTower', { rows }));
  const tiles: [string, string][] = [
    ...(rows ? [[String(rows), 'stRows'] as [string, string]] : []),
    [nf(1).format(v.stats.filamentMm / 1000), 'stFil'],
    [nf().format(v.stats.timeS / 60), 'stTime'],
    [nf(1).format(v.stats.maxZ), 'stZ'],
  ];
  $('stats').replaceChildren(
    ...tiles.map(([n, k]) => {
      const div = document.createElement('div');
      div.append(Object.assign(document.createElement('dt'), { textContent: t(lang, k) }), Object.assign(document.createElement('dd'), { textContent: n }));
      return div;
    }),
  );
  // Si los campos se han tocado desde que se generó, la placa ya no es la de la pantalla: sin descarga ni hoja de lectura.
  // Va aquí dentro (y no en un manejador aparte) porque setLang vuelve a llamar a showResult. Un fallo del validador manda sobre el aviso.
  const stale = behind() && v.ok;
  const status = $('status');
  status.textContent = t(lang, !v.ok ? 'blocked' : stale ? 'stale' : 'ok');
  status.className = `msg ${v.ok && !stale ? 'ok' : 'error'}`;

  const errs = $('errors');
  // El núcleo escribe sus mensajes en español: en inglés, cada error lleva su código y el mensaje del núcleo, y los
  // avisos destacados un texto general por código (sin repetir).
  // Agrupados por regla, todos; los que tienen posición se resaltan en la vista previa al pasar o enfocar.
  errs.replaceChildren(...errorItems(groups, lang === 'es', t(lang, 'line'), t(lang, 'pvMarked'), new Set(marks.map((m) => m.id))));
  errs.hidden = v.ok;

  // Los pasos de «Cómo enviarlo» de Bambu ya dicen esos avisos; los de texto no, así que ahí se enseñan.
  const inSteps = brand() === 'text' ? new Set(['prusa-untested']) : IN_STEPS;
  const all = [...r.warnings, ...v.warnings.filter((w) => !r.warnings.some((x) => x.code === w.code))].filter((w) => !inSteps.has(w.code));
  const prominent = prominentCodes(brand());
  const notes = all.filter((w) => prominent.has(w.code)).map((w) => warningText(lang, w));
  // El núcleo ya lo detecta (check.md5Ok); la placa generada lleva su propio MD5, pero el archivo de partida puede estar dañado.
  if (tpl?.md5Bad) notes.unshift(t(lang, 'md5Bad'));
  if (otherCode && !oldCode) notes.unshift(t(lang, 'otherFile', { old: otherCode, code: r.plan.code }));
  if (oldCode) notes.unshift(t(lang, 'newNumber', { old: oldCode, code: r.plan.code }));
  $('notes').replaceChildren(...[...new Set(notes)].map(li));
  const tech = all.filter((w) => !prominent.has(w.code));
  $('warnings').replaceChildren(...tech.map((w) => li(w.message)));
  $('tech').hidden = tech.length === 0;
  $('tech-summary').textContent = t(lang, 'tech', { n: tech.length });

  // QR de la placa, para abrirla con el móvil sin imprimir. Lo dibuja el núcleo a partir del enlace (sin estilos en línea).
  const link = r.plan.link;
  $('qr-box').hidden = !link || !r.file; // sin archivo (validación fallida) no hay placa que abrir
  if (link) {
    $('qr-img').innerHTML = qrSvg(qrMatrix(link.slice(link.indexOf('#') + 1)), t(lang, 'qrAlt', { code: r.plan.code }));
    $('qr-code').textContent = t(lang, 'plateNo', { code: r.plan.code });
  }

  $<HTMLButtonElement>('download').disabled = !downloadAllowed(r.file, behind());
  $<HTMLButtonElement>('legend').disabled = !downloadAllowed(r.file, behind());
  $<HTMLButtonElement>('print-sheet').disabled = !downloadAllowed(r.file, behind());
  $('result').hidden = false;
  // Lista de envío con lo que se lee del archivo: la placa de cama elegida al laminar (si el laminador la guarda) y el filamento.
  const bed = tpl?.profile.bed;
  $('send-bed').hidden = !bed;
  $('send-bed-text').textContent = bed ? t(lang, 'sendBed', { bed }) : '';
  $('send-fil-text').textContent = t(lang, 'sendFil', { name: tpl?.material.name ?? r.plan.material.name });
  showSteps();
  if (focusErrors && !v.ok) errs.focus(); // solo tras un envío del usuario: no al abrir un archivo ni al cambiar de idioma
}

// --- Paso 2: qué imprimir y temperatura de la torre ---
const testBoxes = () => [...$('what').querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
const checkedTests = (): TestId[] => testBoxes().filter((b) => b.checked).map((b) => b.value as TestId);
/** Los campos de una prueba sin marcar se ocultan. */
function syncTests(): void {
  for (const b of testBoxes()) $(`opt-${b.value}`).hidden = !b.checked;
}
function setTests(tests: readonly TestId[]): void {
  for (const b of testBoxes()) b.checked = tests.includes(b.value as TestId);
  syncTests();
}
/** La temperatura de la torre elegida a mano; sin ella (o si ya no está en la lista), la primera. */
let towerPick: number | undefined;
function fillTower(): void {
  const temps = parseList($<HTMLInputElement>('temps').value, true) ?? result?.plan.temps ?? [];
  const sel = $<HTMLSelectElement>('tower-temp');
  sel.replaceChildren(...[...new Set(temps)].map((v) => new Option(`${v} °C`, String(v))));
  if (towerPick !== undefined && temps.includes(towerPick)) sel.value = String(towerPick);
}
/** Lo que se pide al núcleo según las casillas y el selector. */
function chosenTests(): Pick<BambuOptions, 'tests' | 'towerTemp'> {
  const tests = checkedTests();
  const temp = $<HTMLSelectElement>('tower-temp').value;
  return { tests, ...(tests.includes('retract') && temp ? { towerTemp: Number(temp) } : {}) };
}
/** Aviso bajo las casillas cuando no queda ninguna. */
function noTests(): void {
  fieldError(null, null);
  $('what').after($('settings-error'));
  show($('settings-error'), t(lang, 'noTests'));
}

/** Marca el campo que falla, pone el mensaje justo debajo y le da el foco. */
function fieldError(input: HTMLInputElement | null, text: string | null): void {
  const err = $('settings-error');
  for (const f of FIELDS) {
    $(f).removeAttribute('aria-invalid');
    $(f).removeAttribute('aria-describedby');
  }
  show(err, text);
  if (!input || text === null) return;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', 'settings-error');
  input.closest('.field')!.after(err);
  input.focus();
}

/** `keep`: número de la placa abierta a propósito; si la generada sale con otro, no pasa al paso 4 (allí sigue la abierta). */
async function generate(opts: BambuOptions, focusErrors = false, keep?: string): Promise<boolean> {
  if (!tpl) return false;
  const btn = $<HTMLButtonElement>('generate');
  // Deshabilitado, un segundo clic no puede capturar «Generando…» como etiqueta; y la etiqueta se repone por clave, no de lo leído.
  btn.disabled = true;
  btn.textContent = t(lang, 'generating');
  // En el worker la generación ya no es instantánea: si mientras tanto se abre otro archivo, este resultado se descarta.
  const seq = openSeq;
  busy++;
  try {
    // El fabricante elegido decide con qué se leyó la plantilla; aquí se sigue el tipo de la plantilla (lo decide el worker).
    const r = await paint()
      .then(() => work({ op: 'run', opts: { ...opts, defaultPA: opts.defaultPA ?? printK, version: VERSION } }, () => t(lang, 'workerFail')))
      .finally(() => busy--);
    if (seq !== openSeq) return false;
    result = r;
    otherCode = keep !== undefined && keep !== r.plan.code ? keep : null;
    downloaded = false;
    for (const c of $('send-list').querySelectorAll('input')) c.checked = false; // placa nueva: la lista de envío empieza de cero
    fieldError(null, null);
    showResult(result, focusErrors);
    // Rehaciendo una placa anterior, el paso 4 sigue con la impresa hasta que se descargue la nueva.
    if (!oldCode && !otherCode) record();
    showRead();
    return true;
  } catch (e) {
    if (seq !== openSeq) return false;
    result = null;
    $('result').hidden = true;
    // Un error de campo anterior pudo dejar el mensaje dentro de una prueba que ahora está oculta.
    $('generate').before($('settings-error'));
    showError($('settings-error'), explain(e, lang), coreDetail(e, lang));
    showSteps();
    return false;
  } finally {
    if (!busy) {
      btn.disabled = false;
      btn.textContent = label(lang, brand(), 'generate');
    }
  }
}

/** La placa mostrada pasa a ser la que se lee en el paso 4. */
function record(): void {
  if (!result?.file) return;
  const p = result.plan;
  const last: Last = { printer: p.printer.name, material: p.material.name, brand: brand(), paHint: FLAVORS[p.flavor].paHint, temps: p.temps, flow: p.flowMults, pa: p.paValues, vol: p.volFlows, retract: p.retractLens, tests: p.tests, ...(p.towerTemp === null ? {} : { towerTemp: p.towerTemp }), ...(printK === undefined ? {} : { k: printK }), code: p.code, nozzle: p.nozzle, ...(p.head === undefined ? {} : { head: p.head }) };
  const s = load();
  // La placa de un enlace reproducida con su archivo (el mismo número): lo marcado en ella pasa a esta, que tiene otra firma.
  const kept = linkOf(s.last) && codeOf(s.last!) === p.code ? restorePicks(s.last!, s.picks) : null;
  const history = remember(s.history, last, Date.now());
  save({ last, history: kept ? withPicks(history, last, kept) : history, ...(kept && { picks: { sig: plateSig(last), picks: kept } }), opened: undefined });
}

/** Cuenta las aperturas: si mientras se lee una el usuario suelta otro archivo, la anterior se abandona. */
let openSeq = 0;
/** Nombre del archivo y si se recuperó: se recompone al cambiar de idioma. */
let shown: { name: string; restored: boolean } | null = null;
function showName(): void {
  $('file-name').textContent = shown ? (shown.restored ? `${shown.name} · ${t(lang, 'restored')}` : shown.name) : '';
}

/** Cuánto dura como mínimo la animación de «procesando»: las piezas de la placa caen una a una (el cálculo en sí es casi instantáneo). */
const WORK_MS = 1700;
let workSeq = 0;
/**
 * Abre un archivo con la animación de «procesando» (las piezas caen sobre la cama). Sin animación ni espera si el archivo se
 * recupera al recargar o si el usuario tiene activado «reducir movimiento».
 */
async function openFile(src: File | { name: string; bytes: Uint8Array }, restored = false): Promise<void> {
  const mine = ++workSeq;
  const animate = !restored && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (animate) document.body.dataset.working = '1';
  const minWait = animate ? new Promise<void>((r) => setTimeout(r, WORK_MS)) : Promise.resolve();
  try {
    await openFileNow(src, restored, minWait);
  } finally {
    if (mine === workSeq) delete document.body.dataset.working; // si ya se soltó otro archivo, esa apertura lo quitará
  }
}

/** `src`: un archivo soltado, o los bytes recuperados del navegador (sin copiarlos a un File). */
async function openFileNow(src: File | { name: string; bytes: Uint8Array }, restored: boolean, minWait: Promise<void>): Promise<void> {
  const my = ++openSeq;
  const name = $('file-name');
  show($('template-error'), null);
  for (const id of ['detected', 'settings', 'result']) $(id).hidden = true;
  result = null;
  tpl = null; // el worker pasa a leer otro archivo: la plantilla anterior ya no sirve para generar
  dirty = false;
  shown = null;
  downloaded = false;
  oldCode = null;
  showSteps();
  // Sin plantilla, el paso 4 pierde el «antes» del archivo anterior (si este se rechaza, no debe quedar a la vista).
  const shownLast = load().last;
  if (shownLast && $('read').dataset.sig === plateSig(shownLast)) showValues(shownLast);
  name.textContent = t(lang, 'reading');
  await paint();
  if (my !== openSeq) return;
  let help = 'tplHelp';
  let bytes: Uint8Array | null = null;
  const file = { name: src.name };
  let info: Template | null = null;
  try {
    if ((src instanceof File ? src.size : src.bytes.length) > MAX_BYTES) throw new Error(t(lang, 'tooBig'));
    bytes = src instanceof File ? new Uint8Array(await src.arrayBuffer()) : src.bytes;
    if (my !== openSeq) return;
    const kind = sniff(bytes);
    if (!kind) throw new Error(t(lang, 'unknown'));
    if (kind !== 'bambu') help = kind === 'orca' ? 'tplHelpText' : 'tplHelpPrusa';
    // Lectura y autocomprobación, en el worker; la respuesta de una apertura ya abandonada no se aplica.
    info = await work({ op: 'open', bytes, kind }, () => t(lang, 'workerFail'));
  } catch (e) {
    if (my !== openSeq) return;
    tpl = null;
    document.body.dataset.state = 'empty';
    applyLang(lang, 'bambu');
    const msg = explain(e, lang);
    // Si no arranca el proceso de cálculo, el archivo no tiene la culpa: ni se olvida ni se pide laminarlo de nuevo.
    const browser = msg === t(lang, 'workerFail');
    if (!browser) void forgetFile(); // lo recordado debe coincidir con lo que se ve: un archivo rechazado no deja al anterior para la próxima recarga
    shown = { name: file.name, restored: false };
    showName();
    showReject(browser || msg === t(lang, 'unknown') || msg === t(lang, 'tooBig') ? msg : sentences(msg, t(lang, help)), coreDetail(e, lang));
    return;
  }
  // Se deja terminar la animación antes de enseñar el resultado (un archivo rechazado, en cambio, se dice enseguida).
  await minWait;
  if (my !== openSeq || !info) return;
  // La plantilla se da por cargada solo ahora: un «Preparar afinado» durante la animación queda pendiente y se aplica abajo.
  tpl = info;
  shown = { name: file.name, restored };
  showName();
  document.body.dataset.state = 'ready';
  applyLang(lang, brand());
  showSummary(tpl);
  $('settings').hidden = false;
  scrollTo(0, 0);
  // Se recuerda en este navegador (y solo en él) para que recargar no obligue a soltarlo otra vez. Al recuperarlo no se
  // vuelve a guardar: así los 30 días cuentan desde que lo soltó, no desde la última recarga.
  if (bytes && !restored) void saveFile(file.name, bytes);
  // Primera generación: los valores de afinado pendientes o, si no hay, los por defecto de este filamento. Rellenan los campos.
  // Solo si es la misma impresora y el mismo filamento de la placa que se afinó: si no, se quedan guardados.
  const s = load();
  const pending = s.refine && sameSource(s.refine.from ?? s.last, tpl) ? fitTo(s.refine, tpl) : undefined;
  if (pending) save({ refine: undefined });
  // También se reproduce una placa abierta a propósito (enlace, número o historial): si no, saldría la de por defecto en su lugar.
  const opened = !!linkOf(s.last) || (!!s.last && s.opened === plateSig(s.last));
  const again = restored || opened;
  printK = pending ? pending.k : again && sameSource(s.last, tpl) ? s.last?.k : undefined;
  let first: BambuOptions = pending ? asOptions(pending) : { tests: s.tests };
  // Al recuperar la sesión tras recargar, sin afinado pendiente: los valores de la última placa generada (la misma placa,
  // para que sus marcas sigan valiendo). Solo si es la misma impresora y el mismo filamento.
  const l = s.last;
  // Una placa abierta desde un enlace se reproduce también con un archivo recién soltado: así se comprueba su número.
  if (again && !pending && l && sameSource(l, tpl)) {
    first = { temps: l.temps, flowMults: l.flow, paValues: l.pa, volFlows: l.vol, retractLens: l.retract, tests: l.tests, towerTemp: l.towerTemp };
    // De una versión anterior (número de 4 cifras): la placa que sale ahora es otra.
    if (codeOf(l).length === 4) oldCode = codeOf(l);
  }
  setTests(first.tests ?? TESTS);
  towerPick = first.towerTemp;
  // Si este archivo no da la placa abierta a propósito, el paso 4 sigue con ella (el afinado, en cambio, es una placa nueva).
  const done = await generate(first, false, opened && !pending && l ? codeOf(l) : undefined);
  if (my !== openSeq) return;
  if (done && result) {
    // Con otra generación ya en vuelo («Preparar afinado» pulsado mientras tanto), los campos ya son los de esa.
    if (busy) return;
    const p = (result as Result).plan;
    fillFields({ temps: p.temps, flow: p.flowMults, pa: p.paValues, vol: p.volFlows, retract: p.retractLens });
    // Los campos de texto se acaban de reponer; las casillas y la temperatura de la torre tocadas durante la generación, no.
    const now = chosenTests();
    dirty = now.tests!.join() !== p.tests.join() || (now.towerTemp ?? null) !== p.towerTemp;
    if (result) showResult(result); // por si el usuario tocó un campo durante la generación
  } else if (pending) {
    // El afinado no se pudo generar: sus valores quedan en los campos, junto al error, para corregirlos (ya no están guardados).
    fillFields(pending);
  }
}

/** El rechazo de un archivo, a la vista: con la página bajada (paso 2 o 3) quedaría arriba, fuera de la pantalla. */
function showReject(msg: string, core: string | null = null): void {
  showError($('template-error'), msg, core);
  $('template-error').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function fillFields(values: Record<Field, number[]>): void {
  for (const f of FIELDS) $<HTMLInputElement>(f).value = values[f].join(', ');
  fillTower();
}
const asOptions = (r: Refined): BambuOptions => ({ temps: r.temps, flowMults: r.flow, paValues: r.pa, volFlows: r.vol, retractLens: r.retract, tests: r.tests, towerTemp: r.towerTemp });

$<HTMLInputElement>('file').addEventListener('change', (ev) => {
  const file = (ev.target as HTMLInputElement).files?.[0];
  if (file) void openFile(file);
  (ev.target as HTMLInputElement).value = ''; // si no, elegir otra vez la misma ruta (con otro contenido) no dispara «change»
});
// Se puede soltar el archivo en cualquier punto de la página.
addEventListener('dragover', (ev) => {
  if (!ev.dataTransfer?.types.includes('Files')) return; // arrastrar texto o un enlace no es soltar un archivo
  ev.preventDefault();
  document.body.classList.add('dragging');
});
addEventListener('dragleave', (ev) => ev.relatedTarget === null && document.body.classList.remove('dragging'));
addEventListener('drop', (ev) => {
  ev.preventDefault();
  document.body.classList.remove('dragging');
  const file = ev.dataTransfer ? pickOne(ev.dataTransfer.files) : null;
  // Varios archivos: no se abre ninguno (no se adivina cuál) y lo ya abierto se queda como está.
  if (file === 'many') showReject(t(lang, 'oneFile'));
  else if (file) void openFile(file);
});

$<HTMLFormElement>('settings').addEventListener('input', (ev) => {
  if (ev.target === $('temps')) fillTower();
  if (ev.target === $('tower-temp')) towerPick = Number($<HTMLSelectElement>('tower-temp').value);
  if (testBoxes().includes(ev.target as HTMLInputElement)) {
    syncTests();
    const tests = checkedTests();
    if (tests.length) {
      save({ tests });
      fieldError(null, null);
    } else noTests();
  }
  if (dirty) return;
  dirty = true;
  if (result) showResult(result);
});
$<HTMLFormElement>('settings').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const was = dirty;
  dirty = false; // antes de leer los campos: lo que se edite durante la espera lo vuelve a poner
  const opts: BambuOptions = chosenTests();
  if (!opts.tests?.length) {
    dirty = was;
    noTests();
    testBoxes()[0].focus();
    return;
  }
  for (const f of FIELDS) {
    if (f !== 'temps' && !opts.tests.includes(f)) continue; // oculto: ni se lee ni cuenta
    const input = $<HTMLInputElement>(f);
    const v = parseList(input.value, f === 'temps');
    if (v === null) {
      dirty = was; // no se generó: la placa sigue desfasada
      fieldError(input, t(lang, 'badList', { example: input.placeholder.replace('…', '') }));
      return;
    }
    if (v) (opts as Record<string, unknown>)[OPTION[f]] = v;
  }
  oldCode = null; // generar a mano ya es una placa nueva a propósito
  if (await generate(opts, true)) $('h-result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

function download(data: Uint8Array | string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // revocar al instante puede cortar la descarga
}

// --- Paso 4: leer el resultado ---
const UNIT: Record<Key, string> = { temps: ' °C', flow: '', pa: '', vol: ' mm³/s', retract: ' mm' };
/** Número sin ceros de relleno, en el formato del idioma. */
const plain = (v: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 4 }).format(v);
const radios = (f: Field) => [...$(`pick-${f}`).querySelectorAll<HTMLInputElement>('input')];
const checkedAt = (r: HTMLInputElement[]) => Math.max(0, r.findIndex((x) => x.checked));
const picks = (): Picks => ({
  temps: checkedAt(radios('temps')),
  flow: checkedAt(radios('flow')),
  pa: checkedAt(radios('pa')),
  vol: checkedAt(radios('vol')),
  retract: checkedAt(radios('retract')),
});

function showRead(): void {
  const last = load().last;
  $('read').hidden = !last;
  if (!last) return showSteps();
  $('read-for').textContent = t(lang, 'readFor', { printer: last.printer, material: last.material });
  $('read-link').textContent = t(lang, linkOf(last) ? 'readLink' : 'plateNo', { code: codeOf(last) });
  $('read-for').hidden = !!linkOf(last); // con un enlace no hay nombres de perfil, solo códigos internos: lo dice read-link
  // Lo marcado se conserva solo si la placa es EXACTAMENTE la misma (cambiar de idioma, recargar); una placa nueva, por
  // afinada que sea, empieza por el valor central. Tras una recarga se recupera lo guardado de esta placa.
  const box = $('read');
  const sig = plateSig(last);
  // Lo marcado: lo que hay en pantalla, lo guardado de esta placa o lo que quedó en su entrada del historial.
  const inHist = picksOf(load().history, last);
  const kept = box.dataset.sig === sig ? picks() : (restorePicks(last, load().picks) ?? restorePicks(last, inHist && { sig, picks: inHist }));
  box.dataset.sig = sig;
  const keys = keysOf(last);
  for (const f of FIELDS) {
    const keep = kept ? kept[f] : Math.floor(last[f].length / 2);
    $(`pick-${f}`).closest('fieldset')!.hidden = !keys.includes(f); // solo lo que la placa lleva
    $(`pick-${f}`).replaceChildren(
      ...last[f].map((v, i) => {
        const lab = document.createElement('label');
        lab.append(Object.assign(document.createElement('input'), { type: 'radio', name: `pick-${f}`, checked: i === keep }), plain(v) + UNIT[f]);
        return lab;
      }),
    );
  }
  show($('retract-at'), keys.includes('retract') && last.towerTemp !== undefined ? t(lang, 'towerAt', { temp: last.towerTemp }) : null);
  // «Qué afinar» casa con las pruebas de la placa (disabled además de hidden: Safari no oculta opciones).
  const only = $<HTMLSelectElement>('refine-only');
  for (const o of only.options) o.disabled = o.hidden = o.value !== '' && !testsOf(last).includes(o.value as TestId);
  if (only.selectedOptions[0]?.disabled) only.value = '';
  showValues(last);
  showHistory(last);
  showSteps();
}

const V_LABEL: Record<ValueId, string> = { temp: 'vTemp', flow: 'vFlow', k: 'vK', vol: 'vVol', retract: 'vRetract' };
const fmtValue = (id: ValueId, v: number) => (id === 'temp' ? `${v} °C` : id === 'vol' ? `${nf(1).format(v)} mm³/s` : id === 'retract' ? `${plain(v)} mm` : plain(v));
/** [nombre, valor] de lo que la placa lleva: historial e imagen para compartir. */
const recRows = (l: Last, p: Picks): [string, string][] => valueItems(recommend(l, p), false, undefined, undefined, keysOf(l)).map((i) => [t(lang, V_LABEL[i.id]), fmtValue(i.id, i.value)]);

function showValues(last: Last): void {
  const r = recommend(last, picks());
  showEdges(last);
  // Dónde van los valores depende de con qué se generó la placa, no del fabricante elegido ahora. El enlace no lo lleva:
  // abierta desde él, ni laminador ni nombres de ajuste.
  const linked = !!linkOf(last);
  document.querySelector('[data-i18n="where"]')!.textContent = linked ? t(lang, 'whereLink') : label(lang, last.brand ?? 'bambu', 'where');
  // Nombres de ajuste de PrusaSlicer, leídos de la configuración de un .gcode real.
  const key: Record<ValueId, string> = last.brand === 'prusa'
    ? { temp: 'temperature', flow: 'extrusion_multiplier', k: `${last.paHint ?? 'M572 S'} (start_filament_gcode)`, vol: 'filament_max_volumetric_speed', retract: 'filament_retract_length' }
    : { temp: 'nozzle_temperature', flow: 'filament_flow_ratio', k: 'pressure_advance (OrcaSlicer)', vol: 'filament_max_volumetric_speed', retract: 'filament_retraction_length' };
  // «Antes»: el perfil del archivo cargado, solo si es de la impresora y el filamento de esta placa (sin archivo, no hay).
  const items = valueItems(r, last.brand === 'prusa', last.paHint, tpl && sameSource(last, tpl) ? tpl.profile : undefined, keysOf(last));
  shownItems = items;
  shownNames = linked ? (Object.fromEntries(items.map((i) => [i.id, t(lang, V_LABEL[i.id])])) as Record<ValueId, string>) : undefined;
  $('values').replaceChildren(
    ...items.flatMap((i) => {
      const k = t(lang, V_LABEL[i.id]);
      const dd = document.createElement('dd');
      if (i.before !== undefined) dd.append(Object.assign(document.createElement('span'), { className: 'was', textContent: t(lang, 'was', { v: fmtValue(i.id, i.before) }) }), ' ');
      dd.append(fmtValue(i.id, i.value));
      if (unchanged(i)) dd.append(' ', Object.assign(document.createElement('span'), { className: 'same', textContent: t(lang, 'same') }));
      const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet copy', textContent: t(lang, 'copy') });
      btn.setAttribute('aria-label', t(lang, 'copyOne', { what: k }));
      btn.addEventListener('click', () => void copyText(i.copy, t(lang, 'copied', { what: k })));
      const volNote = t(lang, 'vVolNote', { pct: MARGIN * 100 });
      const note = linked ? (i.id === 'vol' ? volNote : null) : i.id === 'vol' ? `${key.vol} · ${volNote}` : key[i.id];
      dd.append(btn);
      if (note) dd.append(Object.assign(document.createElement('small'), { textContent: note, translate: false }));
      return [Object.assign(document.createElement('dt'), { textContent: k }), dd];
    }),
  );
}

// --- Paso 4: copiar valores (values.ts) ---
let shownItems: Item[] = [];
/** Nombres para «Copiar todo» sin laminador conocido (placa abierta desde su enlace). */
let shownNames: Record<ValueId, string> | undefined;
async function copyText(text: string, done: string): Promise<void> {
  const note = $('copy-note');
  try {
    await navigator.clipboard.writeText(text); // sin contexto seguro no existe: lo recoge el catch
    note.className = 'msg ok';
    note.textContent = done;
  } catch {
    note.className = 'msg error';
    note.textContent = t(lang, 'copyFail');
  }
  note.hidden = false;
}
$('copy-all').addEventListener('click', () => void copyText(copyAll(shownItems, shownNames), t(lang, 'copiedAll')));

/**
 * La placa guardada, si es la que MUESTRA el paso 4: lo marcado vale para ella. Si otra pestaña guardó otra entre medias,
 * no se mezclan: se vuelve a pintar con la guardada y null.
 */
function readLast(): Last | null {
  const last = load().last;
  if (!last) return null;
  if (plateSig(last) === $('read').dataset.sig) return last;
  showRead();
  return null;
}

for (const f of FIELDS)
  $(`pick-${f}`).addEventListener('change', () => {
    const last = readLast();
    if (!last) return;
    // Un afinado de esta placa guardado a la espera del archivo se hizo con las marcas de antes: se descarta (hay que volver a pulsarlo).
    const r = load().refine;
    if (r && plateSig(r.from ?? last) === plateSig(last)) {
      save({ refine: undefined });
      $('refine-note').hidden = true;
    }
    save({ picks: { sig: plateSig(last), picks: picks() }, history: withPicks(load().history, last, picks()) }); // para recuperarlo si recarga la página
    showValues(last);
  });

$('refine').addEventListener('click', async () => {
  const last = readLast();
  if (!last) return;
  const only = $<HTMLSelectElement>('refine-only').value as (typeof SINGLE)[number] | '';
  const raw = only ? refineOne(last, picks(), only) : refine(last, picks());
  const note = $('refine-note');
  note.className = 'msg ok';
  if (!tpl || !sameSource(last, tpl)) {
    // Sin plantilla cargada (se ha vuelto horas después) o de otra impresora o filamento: se guardan y se aplican al subir la de la placa.
    save({ refine: { ...raw, from: last } }); // los topes de la impresora se aplican al soltar el archivo
    show(note, t(lang, 'refineLater'));
    return;
  }
  const r = fitTo(raw, tpl);
  printK = r.k;
  oldCode = null;
  setTests(r.tests ?? TESTS);
  towerPick = r.towerTemp;
  fillFields(r);
  dirty = false; // los campos acaban de rellenarse con lo que se va a generar
  if (await generate(asOptions(r), true)) show(note, t(lang, 'refineReady'));
});

// --- Paso 4: extremos e historial ---
const TEST_KEY: Record<Key, string> = { temps: 'tTemp', flow: 'tFlow', pa: 'tK', vol: 'tVol', retract: 'tRetract' };
function showEdges(last: Last): void {
  const e = edges(last, picks());
  const others = e.filter((x) => x.key !== 'vol').map((x) => label(lang, 'bambu', TEST_KEY[x.key]));
  const parts = [...(others.length ? [t(lang, 'edge', { tests: others.join(', ') })] : []), ...(e.some((x) => x.key === 'vol') ? [t(lang, 'edgeVol')] : [])];
  show($('edge-note'), parts.length ? parts.join(' ') : null);
}
/** Una placa en una línea: número, fecha, impresora, filamento y pruebas; si otra comparte número, también sus valores. */
function plateLine(e: Known, twins: Known[]): string {
  const date = e.at === undefined ? '' : new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short' }).format(e.at);
  const tests = testsOf(e.last).map((x) => label(lang, 'bambu', TEST_KEY[x])).join(', ');
  const values = twins.length < 2 ? [] : tellApart(twins).map((k) => `${label(lang, 'bambu', TEST_KEY[k])}: ${e.last[k].map(plain).join(' / ')}`);
  if (twins.length > 1 && e.last.towerTemp !== undefined) values.push(t(lang, 'towerAt', { temp: e.last.towerTemp }));
  return [t(lang, 'plateNo', { code: codeOf(e.last) }), date, printerOf(e.last), e.last.material, tests, ...values].filter(Boolean).join(' · ');
}
/** Un botón por placa, para abrirla en el paso 4. */
function plateButtons(list: HTMLElement, plates: Known[]): void {
  const open = $('read').dataset.sig;
  list.replaceChildren(
    ...plates.map((e) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: plateLine(e, plates.filter((x) => codeOf(x.last) === codeOf(e.last))) });
      if (plateSig(e.last) === open) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => openPlate(e.last));
      const item = document.createElement('li');
      item.append(b);
      return item;
    }),
  );
}
/** Abre en el paso 4 una placa que este navegador recuerda; el afinado sigue pidiendo su archivo. */
function openPlate(last: Last): void {
  findClear();
  save({ last, refine: undefined, opened: plateSig(last) });
  if (otherCode) {
    otherCode = null; // el aviso nombra la placa que estaba abierta antes
    if (result) showResult(result);
  }
  for (const id of ['refine-note', 'copy-note']) $(id).hidden = true;
  showRead();
  $('read').scrollIntoView();
  $('h-read').focus({ preventScroll: true });
}

// --- Portada: «Tengo una placa impresa» (history.ts) ---
function findClear(): void {
  $('find-note').hidden = $('find-list').hidden = true;
}
$('find-no').addEventListener('input', () => {
  findClear();
  $('find-no').removeAttribute('aria-invalid');
});
$('find').addEventListener('submit', (ev) => {
  ev.preventDefault();
  findClear();
  const input = $<HTMLInputElement>('find-no');
  const n = typedNumber(input.value);
  const s = load();
  const found = n ? findByNumber(known(s.history, s.last), n) : [];
  if (n) input.removeAttribute('aria-invalid');
  else input.setAttribute('aria-invalid', 'true'); // toggleAttribute lo deja vacío, que ARIA y el CSS leen como «false»
  if (found.length === 1) return openPlate(found[0].last);
  const note = $('find-note');
  note.className = `msg ${found.length ? 'ok' : 'error'}`;
  show(note, t(lang, !n ? 'findBad' : found.length ? 'findMany' : 'findNone', { code: n ?? '', n: found.length }));
  if (!found.length) return input.focus();
  plateButtons($('find-list'), found);
  $('find-list').hidden = false;
});

function showHistory(last: Last): void {
  const all = load().history ?? [];
  $('plates-box').hidden = all.length === 0;
  plateButtons($('plates'), all);
  const list = earlier(all, last);
  const sel = $<HTMLSelectElement>('hist-pick');
  const was = sel.value;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short' });
  sel.replaceChildren(
    new Option(t(lang, 'histNone'), ''),
    ...list.map((h) => {
      // Sin filas, la única temperatura impresa es la de la torre.
      const temps = keysOf(h.last).includes('temps') ? h.last.temps : [h.last.towerTemp ?? h.last.temps[0]];
      return new Option(t(lang, 'histLabel', { code: codeOf(h.last), date: date.format(h.at), a: Math.max(...temps), b: Math.min(...temps) }), String(h.at));
    }),
  );
  sel.value = list.some((h) => String(h.at) === was) ? was : '';
  $('hist').hidden = list.length === 0;
  // Los valores que dio aquella placa, para compararlos con los de arriba (para marcarla, se abre desde el historial).
  const h = list.find((x) => String(x.at) === sel.value);
  const rows = h?.picks ? recRows(h.last, h.picks) : [];
  $('hist-values').replaceChildren(...rows.flatMap(([k, v]) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })]));
}
$('hist-pick').addEventListener('change', () => {
  const last = load().last;
  if (last) showHistory(last);
});

// Imagen para compartir (share.ts): PNG si el navegador deja leer el lienzo, si no SVG; se comparte si se puede, si no se descarga.
$('share').addEventListener('click', async () => {
  const last = readLast();
  if (!last) return;
  const p = picks();
  const keys = keysOf(last);
  const n = (k: Key) => (keys.includes(k) ? last[k].length : 0);
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(`--${name}`).trim();
  const colors: ShareColors = { bg: v('bg'), surface: v('surface'), ink: v('ink'), muted: v('muted'), line: v('line'), accent: v('accent'), ok: v('ok'), flow: v('c-flow'), pa: v('c-pa'), vol: v('c-vol'), tower: v('c-tower'), font: v('sans') };
  const svg = shareSvg({
    title: t(lang, 'shareTitle'), ...shareNames(last, tpl), footer: `filament-calibrator.pages.dev · ${VERSION}`,
    rows: recRows(last, p),
    temps: n('temps'), flow: n('flow'), pa: n('pa'), vol: n('vol'), retract: n('retract'), pick: p,
  }, colors);
  const png = await toPng(svg).catch(() => null);
  const file = png ? new File([png], `${t(lang, 'shareFile')}.png`, { type: 'image/png' }) : new File([svg], `${t(lang, 'shareFile')}.svg`, { type: 'image/svg+xml' });
  if (navigator.canShare?.({ files: [file] }))
    try {
      return await navigator.share({ files: [file], title: t(lang, 'shareTitle') });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // el usuario cerró el diálogo de compartir
    }
  download(new Uint8Array(await file.arrayBuffer()), file.name, file.type);
});

const baseName = () => `calibracion-${result!.plan.printer.id}-${result!.plan.material.id}`;
$('download').addEventListener('click', () => {
  const file = result?.file;
  if (!file || !downloadAllowed(file, behind())) return;
  if (typeof file === 'string') download(file, `${baseName()}.gcode`, 'text/plain');
  else download(file, `${baseName()}.gcode.3mf`, 'application/octet-stream');
  downloaded = true;
  // Lo descargado es lo que se va a imprimir: pasa a ser la placa del paso 4 (también si se había abierto otra) y queda
  // la primera del historial.
  const redone = oldCode !== null || otherCode !== null;
  oldCode = otherCode = null;
  record();
  if (redone) showResult(result!); // el aviso de que el paso 4 sigue con otra placa deja de ser cierto
  showRead();
  showSteps();
});
$('legend').addEventListener('click', () => result && downloadAllowed(result.file, behind()) && download(legendMarkdown(result.legend, result.plan, VERSION),`${baseName()}.md`, 'text/markdown'));
$('print-sheet').addEventListener('click', () => {
  if (!result || !downloadAllowed(result.file, behind())) return;
  fillSheet(result, lang, VERSION, plain);
  window.print();
});
addEventListener('afterprint', clearSheet); // sin hoja, Ctrl+P vuelve a imprimir la página
$('lang').addEventListener('click', () => {
  // /en/ trae el inglés en el HTML y applyLang toma el español del HTML: el español se carga de la raíz (el archivo se recupera solo).
  if (langFromPath(location.pathname)) {
    save({ lang: 'es' });
    location.href = '../';
  } else setLang(lang === 'es' ? 'en' : 'es');
});

// Borra todo lo que esta web recuerda en el navegador (el archivo, las marcas y la última placa); conserva idioma y tema.
$('forget').addEventListener('click', async () => {
  if (!confirm(t(lang, 'forgetAsk'))) return;
  const { lang: l, theme: th } = load();
  mem = {};
  try {
    localStorage.removeItem(STORE);
  } catch {
    /* sin almacenamiento: nada que borrar */
  }
  if (l || th) save({ lang: l, theme: th });
  // El archivo, con un tope: si IndexedDB no responde, el botón no se queda colgado.
  await Promise.race([forgetFile(), new Promise((r) => setTimeout(r, 2000))]);
  location.reload();
});
// Otra pestaña ha borrado lo recordado: esta no debe volver a escribirlo.
addEventListener('storage', (ev) => ev.key === STORE && ev.newValue === null && location.reload());

// Abierta desde el enlace de una placa (#…): se lee una vez y se quita de la dirección, para que recargar u «Olvidar mis
// datos» no lo vuelvan a aplicar. Lo que no se sabe leer se ignora.
const linked = fromHash(location.hash);
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
/** La placa del enlace pasa al paso 4: su entrada del historial si la tiene (una sola placa, unas solas marcas). */
function openLink(l: NonNullable<typeof linked>): void {
  const e = fromLink(load().history, l);
  save({ last: e?.last ?? linkLast(l), refine: undefined, opened: e && plateSig(e.last) });
}
if (linked) openLink(linked);
addEventListener('hashchange', () => fromHash(location.hash) && location.reload()); // otro enlace de placa en esta pestaña (no «#main»)

// --- Vista previa ↔ paso 4 (y errores): solo si la vista previa es la placa de las fichas ---
const inSync = () => {
  const last = load().last;
  return !!(result && last && samePlate(result.plan, last) && $('read').dataset.sig === plateSig(last));
};
const chipOf = (input: HTMLInputElement): Chip | null => {
  const f = FIELDS.find((x) => radios(x).includes(input));
  return f ? { field: f, i: radios(f).indexOf(input) } : null;
};
const stage = createStage((el) => {
  const c = chipFor(el);
  if (!c || !inSync()) return;
  const input = radios(c.field)[c.i];
  if (!input || input.closest('fieldset')!.hidden) return;
  stage.highlight((id) => matches(id, c)); // la ficha queda fuera de la pantalla: lo marcado se ve en la vista previa
  if (input.checked) return;
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true })); // el manejador de siempre guarda y recalcula
});
const hoverChip = (ev: Event) => {
  const input = (ev.target as Element).closest('label')?.querySelector('input');
  const c = input && inSync() ? chipOf(input) : null;
  stage.highlight(c && ((id) => matches(id, c)));
};
const hoverErr = (ev: Event) => {
  const m = (ev.target as Element).closest<HTMLElement>('[data-mark]')?.dataset.mark;
  stage.highlight(m ? (id) => id === m : null);
};
for (const [id, fn] of [['read', hoverChip], ['errors', hoverErr]] as const) {
  $(id).addEventListener('pointerover', fn);
  $(id).addEventListener('focusin', fn);
  $(id).addEventListener('pointerleave', () => stage.highlight(null));
  $(id).addEventListener('focusout', () => stage.highlight(null));
}

// --- Barra de los cuatro pasos (steps.ts): hecho / actual / pendiente, dicho también en texto y con aria-current ---
function showSteps(): void {
  const states = stepStates({ file: !!tpl, plate: !!result && downloadAllowed(result.file, behind()), downloaded, reading: !!load().last });
  $('steps').querySelectorAll('li').forEach((item, i) => {
    const s = states[i];
    item.dataset.st = s;
    if (s === 'current') item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    item.querySelector('.st-s')!.textContent = `(${t(lang, s === 'done' ? 'stDone' : s === 'current' ? 'stCurrent' : 'stPending')})`;
  });
}

// --- Tema: claro, oscuro o el del sistema. web/public/theme.js ya lo ha puesto antes de pintar, con la misma regla. ---
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const applyTheme = () => (document.documentElement.dataset.theme = load().theme ?? (darkMq.matches ? 'dark' : 'light'));
const themeSel = $<HTMLSelectElement>('theme');
themeSel.value = load().theme ?? '';
themeSel.addEventListener('change', () => {
  const v = themeSel.value;
  save({ theme: v === 'light' || v === 'dark' ? v : undefined });
  applyTheme();
});
darkMq.addEventListener('change', applyTheme);

// --- Iconos de cada prueba (core/src/icons.ts) en las leyendas de las fichas ---
const ICON_OF = { 't-temp': 'temp', 't-flow': 'flow', 't-pa': 'pa', 't-vol': 'vol', 't-tower': 'tower' } as const;
for (const [cls, key] of Object.entries(ICON_OF)) document.querySelector(`.choice.${cls} > legend`)?.insertAdjacentHTML('afterbegin', iconSvg(key));
for (const b of testBoxes()) b.insertAdjacentHTML('afterend', iconSvg(b.value === 'retract' ? 'tower' : (b.value as 'flow' | 'pa' | 'vol')));

// --- Modo taller (taller.ts): el paso 4 a pantalla completa en el móvil, una prueba cada vez ---
setupTaller(
  { dialog: $<HTMLDialogElement>('taller'), open: $('taller-open'), close: $('taller-close'), prev: $('taller-prev'), next: $('taller-next'), body: $('taller-body'), pos: $('taller-pos'), home: document.querySelector<HTMLElement>('#read .picks')! },
  (n, total) => t(lang, 'tallerPos', { n, total }),
);

setLang(lang);
// Tras recargar: el último archivo, si el navegador lo recuerda (caduca a los 30 días). Si mientras tanto el usuario ya ha
// soltado uno, no se pisa.
void loadFile().then(async (f) => {
  if (f && openSeq === 0) await openFile(f, true);
  if (!linked) return;
  // Con el archivo de esa placa, se ha regenerado con sus valores: si el número coincide, es la misma placa. Si no, el paso 4
  // en modo lectura con la placa del enlace, a la espera de que se suelte su archivo.
  if (result?.plan.code !== linked.code) {
    openLink(linked);
    showRead();
  }
  $('read').scrollIntoView();
});
