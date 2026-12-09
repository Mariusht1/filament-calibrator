/*
 * Modo plantilla para Prusa: lee un .gcode de TEXTO laminado en PrusaSlicer, comprueba que el
 * intérprete reproduce su inicio y su fin, y genera la placa con ese inicio, ese fin y esa
 * configuración.
 *
 * Todo lo que se emite sale de un archivo real de XL (docs/PENDIENTE.md §2): marcas ;LAYER_CHANGE,
 * ;Z:, ;HEIGHT:, ;TYPE:, ;WIDTH:, «M572 S» para el pressure advance, «M204 P» para la aceleración,
 * «M73 P/R» y «M73 Q/S» para el progreso. SIN PROBAR en impresora.
 * Una sola herramienta; el .bgcode binario no se lee.
 * El JSON de 3.0 (prusaslicer_json_config) se ignora y se quita; la configuración sale del bloque INI.
 */
import type { CalibInput, FlavorId, GenerateResult, MaterialDef, PrinterDef, Rect, Warning } from './types.ts';
import { coolingOf, hms, PROGRESS_MARK, stampProgress } from './bambu/assemble.ts';
import { bool, dbl, expandTemplate, int, parseConfigScalar, vec, type Context } from './bambu/template.ts';
import { FLAVORS, inheritedWarnings, RRF_TWO_SLOPE_PA, unsupportedMachine } from './flavor.ts';
import { BODY_START, countLayers, generateFromPlan, versionTag, SAFE_Z, type Dialect } from './generate.ts';
import { filamentArea, isAxisRect, maxOffset, num, round } from './geom.ts';
import { plateFootprint, resolvePlan } from './plan.ts';
import { validateGcode, type ValidationResult } from './validate.ts';

export class PrusaError extends Error {}

/** Ventana de temperaturas alrededor de la del perfil: PrusaSlicer no guarda un rango por filamento. */
const TEMP_WINDOW = 20;
/** Tipo de trazo de cada elemento, con los nombres vistos en el archivo real. */
const TYPES: Record<string, string> = { flow: 'Solid infill', vol: 'Solid infill', tower: 'Perimeter' };
const TAIL_MARK = ';@TAIL@';

const isProgress = (l: string) => /^M73 [PQ]/.test(l);
const isMove = (l: string) => /^\s*G[0-3]\b/.test(l);
const unquote = (s: string) => s.replace(/^"(.*)"$/s, '$1');
const split = (s: string) => s.split('\n');

/**
 * Dialecto de un .gcode de PrusaSlicer, de su `gcode_flavor` (vista en un .gcode real de PrusaSlicer, docs/PENDIENTE.md §2; la lectura del código de PrusaSlicer está solo en la rama docs-analisis, SIN VERIFICAR aquí).
 * Un firmware ignora en silencio una orden que no conoce y la prueba de K saldría igual en todas las filas, así que
 * lo que no se sabe fijar se rechaza.
 */
function flavorOf(config: Map<string, string>): FlavorId {
  const key = unquote(config.get('gcode_flavor') ?? '').trim();
  if (key === '') throw new PrusaError('El archivo no trae "gcode_flavor": no sé qué firmware lo imprime, así que no sé cómo fijar K ni la aceleración.');
  switch (key) {
    case 'prusabuddy':
      return 'prusa';
    case 'marlin2': {
      // Antes de existir prusabuddy, las Prusa con Buddy (XL, MK4, MK3.5, MK3.9, MINI, CORE One) usaban marlin2, y
      // PrusaSlicer les escribe «M572 S» si el fabricante es Prusa (GCodeWriter.cpp set_pressure_advance). El archivo
      // no guarda el fabricante; se reconoce por printer_model, que viaja siempre en el archivo (PrusaResearch.ini de
      // 2.9.7: 159 de 159 perfiles Prusa con marlin2, 0 falsos entre los 137 de otras marcas), o por la palabra clave
      // de printer_notes. No por el texto de las plantillas: PrusaSlicer las guarda sin expandir.
      const model = unquote(config.get('printer_model') ?? '').trim();
      const notes = config.get('printer_notes') ?? '';
      return /^(MINI|XL|MK4|MK3\.[59]|COREONE)/.test(model) || /PRINTER_VENDOR_PRUSA3D/.test(notes) ? 'prusa' : 'marlin2';
    }
    case 'marlin':
      return 'marlin';
    case 'klipper':
      return 'klipper';
    case 'reprapfirmware':
      return 'rrf';
    default:
      throw new PrusaError(
        `El archivo es de una impresora con gcode_flavor «${key}»: todavía no se admite (no sé cómo fijar K ni la aceleración en ese firmware). Se admiten prusabuddy, marlin, marlin2, klipper y reprapfirmware.`,
      );
  }
}

export interface PrusaTemplate {
  /** Ajustes del bloque prusaslicer_config, tal como vienen. */
  config: Map<string, string>;
  printer: PrinterDef;
  material: MaterialDef;
  nozzle: number;
  /** Contexto con todo lo que no depende de nuestra geometría. */
  baseCtx: Context;
  /** Hasta el «;TYPE:Custom» del inicio, sin miniaturas ni etiquetas de objeto. */
  head: string[];
  /** Entre el inicio de máquina y la primera capa (G-code de inicio del filamento incluido). */
  postStart: string[];
  /** Metadatos finales y bloque de configuración. */
  tail: string[];
  /** Dialecto del firmware, de `gcode_flavor`: decide la orden de K, la de aceleración y la del ventilador. */
  flavor: FlavorId;
  /** Orden de K de OTRO firmware que lleva el inicio del filamento (no se toma como K del perfil), si la hay. */
  otherK: string | null;
  /** K del perfil (la orden de K de su dialecto en el G-code de inicio del filamento), si lo trae. */
  profileK: number | null;
  /** Resultado de la autocomprobación del intérprete contra el propio archivo. */
  check: { startLines: number; endLines: number; layerChangeLines: number; producer: string };
}

function bbox(pts: number[][]): Rect {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
const pairs = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => [Number(m[1]), Number(m[2])]);

function geometryCtx(base: Context, print: Rect, topZ: number, totalLayers: number): Context {
  const ctx: Context = new Map(base);
  ctx.set('first_layer_print_min', vec([dbl(print.x0), dbl(print.y0)]));
  ctx.set('first_layer_print_max', vec([dbl(print.x1), dbl(print.y1)]));
  ctx.set('first_layer_print_size', vec([dbl(print.x1 - print.x0), dbl(print.y1 - print.y0)]));
  ctx.set('layer_z', dbl(topZ));
  ctx.set('max_layer_z', dbl(topZ));
  // Número de capas de la impresión (GCode.cpp:1199-1200): la de la pieza en la autocomprobación, la nuestra al generar.
  ctx.set('total_layer_count', int(totalLayers));
  return ctx;
}

/**
 * Variables que el laminador fija al empezar, para una sola herramienta y sin torre de purga: la cama, la herramienta
 * inicial y el vector `is_extruder_used` (de `usedLen` elementos: 255 en PrusaSlicer, 64 en OrcaSlicer).
 */
export function singleToolVars(ctx: Context, bed: Rect, usedLen: number): void {
  ctx.set('print_bed_min', vec([dbl(bed.x0), dbl(bed.y0)]));
  ctx.set('print_bed_max', vec([dbl(bed.x1), dbl(bed.y1)]));
  ctx.set('print_bed_size', vec([dbl(bed.x1 - bed.x0), dbl(bed.y1 - bed.y0)]));
  for (const k of ['initial_tool', 'filament_extruder_id', 'initial_extruder', 'current_extruder', 'total_toolchanges']) ctx.set(k, int(0));
  for (const k of ['has_wipe_tower', 'has_single_extruder_multi_material_priming']) ctx.set(k, bool(false));
  ctx.set('is_extruder_used', vec(Array.from({ length: usedLen }, (_, i) => bool(i === 0))));
}

/** Lee un .gcode de PrusaSlicer laminado por el usuario y lo prepara como plantilla. */
export function loadPrusaTemplate(text: string): PrusaTemplate {
  const g = text.split(/\r?\n/);
  const cb = g.indexOf('; prusaslicer_config = begin');
  const ce = g.indexOf('; prusaslicer_config = end');
  if (!/^; generated by PrusaSlicer/.test(g[0] ?? '') || cb < 0 || ce < cb)
    throw new PrusaError('No es un .gcode de texto de PrusaSlicer. Si es un .bgcode, desactiva el G-code binario en las preferencias y exporta de nuevo.');
  if (g.includes(BODY_START)) throw new PrusaError('Este archivo ya es una placa generada por esta herramienta: lamina una pieza de verdad.');

  const config = new Map<string, string>();
  for (const l of g.slice(cb + 1, ce)) {
    const m = /^; (\w+) = ?(.*)$/.exec(l);
    if (m) config.set(m[1], m[2]);
  }
  const numOf = (k: string): number | null => {
    const v = config.get(k);
    const n = v === undefined || v === '' ? NaN : Number(v.split(',')[0]);
    return Number.isFinite(n) ? n : null;
  };
  const need = (k: string): number => {
    const n = numOf(k);
    if (n === null) throw new PrusaError(`El archivo no trae "${k}" en su configuración.`);
    return n;
  };
  const template = (k: string) => unquote(config.get(k) ?? '').replace(/\\n/g, '\n').replace(/\\"/g, '"');

  if ((config.get('nozzle_diameter') ?? '').includes(',')) throw new PrusaError('El archivo es de una impresora con varias herramientas: todavía no se admite.');
  const why = unsupportedMachine({
    names: [unquote(config.get('printer_model') ?? ''), unquote(config.get('printer_settings_id') ?? '')],
    notes: config.get('printer_notes'),
    belt: config.get('belt_printer'),
    pellet: config.get('pellet_modded_printer'),
  });
  if (why) throw new PrusaError(`Impresora no admitida: ${why}`);
  // generate.ts fuerza M83 y el validador prohíbe M82: con extrusión absoluta el inicio y el fin no se reproducirían bien.
  // PrusaSlicer vuelca toda la configuración: sin la clave no se sabe, y se rechaza.
  if (unquote(config.get('use_relative_e_distances') ?? '').trim() !== '1')
    throw new PrusaError('El archivo no usa extrusión relativa (use_relative_e_distances distinto de 1 o ausente): la placa solo emite M83 y no se admite.');
  // Con 1, PrusaSlicer escribe la E en mm³ y pide M200 D en el inicio (PrintConfig.cpp:3809-3817 de 2.9.7); la placa la escribe en mm.
  if (unquote(config.get('use_volumetric_e') ?? '').trim() !== '0')
    throw new PrusaError('El archivo usa extrusión volumétrica (use_volumetric_e distinto de 0 o ausente): la placa escribe la E en mm de filamento y no se admite.');
  if (need('z_offset') !== 0 || Number(config.get('z_offset')) !== 0) throw new PrusaError('El perfil desplaza la Z (z_offset distinto de 0): la placa no lo aplica y no se genera.');
  const offset = maxOffset((config.get('extruder_offset') ?? '').split(','));
  if (offset === null) throw new PrusaError('No se puede leer "extruder_offset" del archivo: no se sabe cuánto se desplaza la placa al imprimir.');
  const flavor = flavorOf(config);

  const baseCtx: Context = new Map();
  for (const [k, v] of config) {
    const s = unquote(v);
    baseCtx.set(k, /^-?[\d.]+(,-?[\d.]+)+$/.test(s) ? vec(s.split(',').map(parseConfigScalar)) : parseConfigScalar(s));
  }
  // Tope antes de la expresión, que es cuadrática con una cadena larga sin «x».
  if ((config.get('bed_shape') ?? '').length > 500) throw new PrusaError('El "bed_shape" del archivo tiene más de 500 caracteres: no se admite.');
  const bedPts = pairs(config.get('bed_shape') ?? '', /(-?[\d.]+)x(-?[\d.]+)/g);
  if (bedPts.length < 3) throw new PrusaError('El archivo no trae un "bed_shape" válido.');
  if (!isAxisRect(bedPts)) throw new PrusaError('La cama del archivo (bed_shape) no es un rectángulo: todavía no se admite (circular, con esquinas recortadas o con puntos intermedios).');
  const bed = bbox(bedPts);
  // Lo que PrusaSlicer fija al empezar (GCode.cpp:1195-1239 y :208-209 de 3.0.0-alpha15): si el archivo original no cuadra
  // con estos valores, la autocomprobación lo rechaza.
  singleToolVars(baseCtx, bed, 255);
  // Peso y volumen extruidos hasta ese momento. En 3.0.0-alpha15 el intérprete los deja a 0 y solo actualiza la copia de
  // salida: una plantilla siempre los lee como 0 (GCode.cpp:208-209, 264-265). En PrusaSlicer 2.9.x NO: la variable es el
  // acumulado vivo (GCode.cpp:224-228 y :277 de 2.9.7). Solo se da por 0 en la versión donde se leyó así; en las demás
  // se deja sin definir y una plantilla que los use (las de MK4, MK3.5, MK3.9 y MINI, en before_layer_gcode) se rechaza.
  if (/^; generated by PrusaSlicer 3\.0\.0-alpha15\b/.test(g[0] ?? '')) {
    baseCtx.set('extruded_weight_total', dbl(0));
    baseCtx.set('extruded_volume_total', dbl(0));
  }

  // --- Autocomprobación: el inicio y el fin del archivo, con la geometría de SU pieza ---
  const es = g.indexOf(';TYPE:Custom');
  const lc = g.indexOf(';LAYER_CHANGE');
  const ee = g.lastIndexOf(';TYPE:Custom');
  const meta = g.findIndex((l, i) => i > ee && /^; (prusaslicer_json_config = begin|objects_info|filament used)/.test(l));
  if (es < 0 || lc < es || ee <= lc || meta < 0) throw new PrusaError('No se reconoce la estructura del archivo (faltan ;TYPE:Custom, ;LAYER_CHANGE o los metadatos finales).');
  // PrusaSlicer 3.0 escribe, tras el fin, un JSON comentado (GCode.cpp:1495-1497) y luego objects_info y las estadísticas.
  // Solo se admite en ese sitio (justo tras el fin), con marcas únicas y todo en comentarios; se ignora y se quita.
  const jb = g.indexOf('; prusaslicer_json_config = begin'), je = g.indexOf('; prusaslicer_json_config = end');
  if (jb >= 0 || je >= 0) {
    const ok = jb === meta && je > jb && je < cb && g.indexOf('; prusaslicer_json_config = begin', jb + 1) < 0
      && g.indexOf('; prusaslicer_json_config = end', je + 1) < 0 && g.slice(jb, je + 1).every((l) => l.startsWith(';'));
    if (!ok) throw new PrusaError('El bloque prusaslicer_json_config no tiene la forma que escribe PrusaSlicer 3.0 (falta una marca, está repetido, desordenado, fuera de su sitio o trae líneas que no son comentarios): no se admite. Exporta de nuevo sin editar el archivo.');
  }
  const objPts = pairs(g.find((l) => l.startsWith('; objects_info')) ?? '', /\[(-?[\d.]+),(-?[\d.]+)\]/g);
  const zs = g.filter((l) => l.startsWith(';Z:')).map((l) => Number(l.slice(3)));
  if (objPts.length < 3 || zs.length === 0) throw new PrusaError('El archivo no trae el contorno de la pieza (objects_info) o las alturas de capa (;Z:).');
  const own = geometryCtx(baseCtx, bbox(objPts), zs[zs.length - 1], g.filter((l) => l === ';LAYER_CHANGE').length);

  const mismatch = (what: string, i: number, want: string | undefined, got: string | undefined) =>
    new PrusaError(
      `No se puede reproducir ${what} de este archivo (línea ${i + 1}: el laminador escribió "${want ?? '(nada)'}" y sale "${got ?? '(nada)'}"). ` +
        'Lamina una sola pieza, sin falda ni borde, y vuelve a exportar.',
    );
  const startRegion = g.slice(es + 1, lc).filter((l) => !isProgress(l));
  const start = split(expandTemplate(template('start_gcode'), own));
  start.forEach((l, i) => {
    if (startRegion[i] !== l) throw mismatch('el inicio', i, startRegion[i], l);
  });
  const endRegion = g.slice(ee + 1, meta).filter((l) => !isProgress(l));
  const end = [...split(expandTemplate(template('end_filament_gcode'), own)), ...split(expandTemplate(template('end_gcode'), own))];
  for (let i = 0; i < Math.max(end.length, endRegion.length); i++) if (endRegion[i] !== end[i]) throw mismatch('el fin', i, endRegion[i], end[i]);

  // Cambio de capa: se contrasta con la segunda capa (la primera no lleva estas plantillas).
  let layerChangeLines = 0;
  const l2 = g.indexOf(';LAYER_CHANGE', lc + 1);
  if (l2 > 0) {
    const c: Context = new Map(own);
    c.set('layer_z', parseConfigScalar(g[l2 + 1].slice(3)));
    const before = split(expandTemplate(template('before_layer_gcode'), c));
    before.forEach((l, i) => {
      if (g[l2 + 3 + i] !== l) throw mismatch('el cambio de capa', i, g[l2 + 3 + i], l);
    });
    const after = split(expandTemplate(template('layer_gcode'), c));
    const at = g.indexOf(after[0], l2 + 3 + before.length);
    after.forEach((l, i) => {
      if (at < 0 || g[at + i] !== l) throw mismatch('el cambio de capa', i, g[at + i], l);
    });
    layerChangeLines = before.length + after.length;
  } else if ((template('before_layer_gcode') + template('layer_gcode')).trim()) {
    // Con una sola capa no hay con qué contrastar esas plantillas, y se copiarían sin comprobar a todas las capas de la placa.
    throw new PrusaError('El archivo tiene una sola capa y no se puede comprobar su cambio de capa: lamina una pieza de al menos dos capas.');
  }

  const nozzle = need('nozzle_diameter');
  const temp = need('temperature');
  const maxVol = need('filament_max_volumetric_speed');
  if (!(maxVol > 0)) throw new PrusaError('El perfil del filamento no limita el caudal (filament_max_volumetric_speed = 0): pon un valor y lamina de nuevo.');
  const accels = [numOf('default_acceleration'), numOf('machine_max_acceleration_extruding')].filter((a): a is number => a !== null && a > 0);
  if (accels.length === 0) throw new PrusaError('El archivo no trae la aceleración (default_acceleration, machine_max_acceleration_extruding).');
  const type = unquote(config.get('filament_type') ?? 'desconocido');
  const postStart = startRegion.slice(start.length).filter((l) => !isMove(l));
  if (flavor === 'rrf' && startRegion.some((l) => RRF_TWO_SLOPE_PA.test(l))) throw new PrusaError('El inicio fija una K de dos pendientes de RepRapFirmware (M572 … S a:b): la placa la sustituiría por una sola, así que no se admite.');
  // Solo vale la orden de K de SU dialecto: la de otro firmware no la entendería y no fijaría nada.
  const k = postStart.map((l) => FLAVORS[flavor].readPA(l)).find((v) => v !== null) ?? null;
  // Una orden de K de otro firmware en el inicio (p. ej. «M900 K» en una Buddy): no es la K de este perfil (otra escala).
  const otherK = k !== null ? null : (Object.values(FLAVORS).find((f) => f.id !== flavor && postStart.some((l) => f.readPA(l) !== null))?.paHint ?? null);
  // Los chevrons llegan al doble de la K del perfil y el tope es 2: una K mayor que 1 es otra escala (p. ej. Linear Advance 1.0 de las Prusa de 8 bits).
  if (k !== null && k > 1) throw new PrusaError(`El perfil fija K = ${k}: los chevrons llegarían a ${round(2 * k, 3)}, por encima del tope de 2. Puede ser otra escala (p. ej. Linear Advance 1.0 en Prusa de 8 bits): todavía no se admite.`);
  // El filamento anula a la impresora salvo con nil (PrintApply.cpp, print_config_diffs; docs/INVESTIGACION.md).
  const over = (printer: string, filament = `filament_${printer}`): number => {
    const v = config.get(filament)?.split(',')[0].trim();
    return need(v === undefined || v === 'nil' ? printer : filament);
  };
  // Velocidades como Extruder.cpp: enteras, y desretracción 0 = la de retracción.
  const retractSpeed = Math.round(over('retract_speed'));
  if (!(retractSpeed > 0)) throw new PrusaError('La velocidad de retracción del archivo no es mayor que 0.');
  const deretractSpeed = Math.round(over('deretract_speed')) || retractSpeed;
  if ((config.has('retract_restart_extra') || config.has('filament_retract_restart_extra')) && over('retract_restart_extra') !== 0)
    throw new PrusaError('El perfil empuja filamento de más al desretraer (retract_restart_extra distinto de 0): la placa no lo aplica y no se genera.');
  let inThumb = false;

  return {
    config,
    printer: {
      id: unquote(config.get('printer_model') ?? 'prusa').toLowerCase(),
      name: unquote(config.get('printer_settings_id') ?? config.get('printer_model') ?? 'Prusa'),
      bed,
      maxZ: need('max_print_height'),
      // bed_exclude_area no se lee: SIN VERIFICAR si PrusaSlicer 2.9.7 la vuelca (el clon de 3.0-alpha15 no la define).
      exclude: [],
      extruderOffset: offset,
      maxSpeedXY: Math.min(need('machine_max_feedrate_x'), need('machine_max_feedrate_y')),
      maxSpeedZ: need('machine_max_feedrate_z'),
      accel: Math.min(...accels),
      // Holgura del cabezal para impresión secuencial; se usa como en Bambu (semántica SIN VERIFICAR).
      nozzleHeight: need('extruder_clearance_height'),
      clearanceRadius: need('extruder_clearance_radius'),
      maxNozzleTemp: null,
      maxBedTemp: null,
      maxVolumetric: null,
      // Solo decide el rango de K por defecto cuando el perfil no trae «M572 S».
      extruder: 'direct',
      retraction: { [String(nozzle)]: over('retract_length') },
      retractSpeed,
      deretractSpeed,
      // Con salto en rampa la altura es travel_max_lift, no retract_lift (GCode/Travels.cpp; docs/INVESTIGACION.md §13 quater).
      zHop: over(config.has('travel_ramping_lift') && over('travel_ramping_lift') === 1 ? 'travel_max_lift' : 'retract_lift'),
      source: 'configuración del .gcode de PrusaSlicer',
    },
    material: {
      id: type.toLowerCase(),
      name: unquote(config.get('filament_settings_id') ?? type),
      nozzleTemp: temp,
      tempMin: temp - TEMP_WINDOW,
      tempMax: temp + TEMP_WINDOW,
      bedTemp: need('first_layer_bed_temperature'),
      maxVolumetric: maxVol,
      fan: need('max_fan_speed'),
      needsHardened: numOf('filament_abrasive') === 1,
      filamentDiameter: need('filament_diameter'),
      ...coolingOf(numOf('cooling'), numOf('slowdown_below_layer_time'), numOf('min_print_speed')),
      source: 'configuración del .gcode de PrusaSlicer',
    },
    nozzle,
    baseCtx,
    head: g.slice(0, es + 1).filter((l) => {
      if (/^; thumbnail\w* begin/.test(l)) inThumb = true;
      const drop = inThumb || /^M486/.test(l);
      if (/^; thumbnail\w* end/.test(l)) inThumb = false;
      return !drop;
    }),
    postStart,
    tail: g.slice(jb >= 0 ? je + 1 : meta),
    flavor,
    otherK,
    profileK: k,
    check: { startLines: start.length, endLines: end.length, layerChangeLines, producer: g[0].replace(/^; /, '').slice(0, 200) },
  };
}

export interface PrusaResult extends GenerateResult {
  validation: ValidationResult;
  /** El .gcode de texto; null si la validación ha fallado. */
  file: string | null;
}

export type PrusaOptions = Omit<CalibInput, 'printer' | 'material' | 'nozzle' | 'flavor'>;

/** Genera la placa de calibración con el inicio, el fin y la configuración del archivo de Prusa. */
export function generatePrusa(tpl: PrusaTemplate, opts: PrusaOptions = {}): PrusaResult {
  const k = tpl.profileK;
  // Con K en el perfil, los chevrons van de 0 al doble de ese valor: no depende del tipo de extrusor.
  const paValues = opts.paValues ?? (k !== null && k > 0 ? Array.from({ length: 11 }, (_, i) => round((i * k) / 5, 4)) : undefined);
  const plan = resolvePlan({ ...opts, paValues, defaultPA: opts.defaultPA ?? k ?? undefined, printer: tpl.printer, material: tpl.material, nozzle: tpl.nozzle, flavor: tpl.flavor });
  const flavor = FLAVORS[tpl.flavor];
  const warnings: Warning[] = plan.warnings;
  if (tpl.otherK)
    warnings.push({ code: 'k-other-command', message: `El inicio del filamento fija K con «${tpl.otherK}», una orden de otro firmware y otra escala: no se toma como K del perfil y la placa usa un rango por defecto.` });
  if (tpl.flavor === 'marlin' || tpl.flavor === 'marlin2')
    warnings.push({ code: 'marlin-la', message: 'El K se fija con M900, que solo funciona si el firmware se compiló con Linear Advance; el archivo no lo dice. Si tu firmware no lo trae, la torre de K saldrá igual en todas las filas (SIN VERIFICAR en tu impresora).' });
  if (k === null && opts.defaultPA === undefined && !tpl.otherK)
    warnings.push({ code: 'default-k', message: `El perfil no fija K: parches, barras y torre se imprimen con K = ${plan.defaultPA}, un valor por defecto (SIN VERIFICAR su efecto en la lectura).` });
  warnings.push({ code: 'prusa-untested', message: 'Salida para Prusa SIN PROBAR en impresora: revisa la vista previa en PrusaSlicer y vigila el inicio y la primera fila.' });
  warnings.push({ code: 'temp-window', message: `PrusaSlicer no guarda un rango de temperaturas por filamento: se admite ${tpl.material.tempMin}-${tpl.material.tempMax} °C, ±${TEMP_WINDOW} °C sobre la del perfil.` });

  const F = plateFootprint(plan);
  const print: Rect = { x0: round(F.x0, 3), y0: round(F.y0, 3), x1: round(F.x1, 3), y1: round(F.y1, 3) };
  const tplOf = (key: string) => unquote(tpl.config.get(key) ?? '').replace(/\\n/g, '\n').replace(/\\"/g, '"');
  const h1 = plan.firstLayerH;
  const totalLayers = countLayers(plan);
  const startCtx = geometryCtx(tpl.baseCtx, print, h1, totalLayers);
  warnings.push(...inheritedWarnings([...split(expandTemplate(tplOf('start_gcode'), startCtx)), ...tpl.postStart]));
  const accelOf = (key: string) => Number((tpl.config.get(key) ?? '').split(',')[0]);

  const dialect: Dialect = {
    header: [
      ...tpl.head.map((l) => l.replace(/^(M73 [PQ]0 [RS])\d+$/, '$1@@MIN@@')),
      '; cuerpo sustituido por bambu-filament-calibrator (placa de calibración en matriz); inicio, fin y configuración del archivo original' + versionTag(opts.version),
      // El inicio no usa la altura final; se pasa la de la primera capa.
      ...split(expandTemplate(tplOf('start_gcode'), startCtx)),
      ...tpl.postStart,
    ],
    layerChange: (index, z, h) => {
      const c: Context = new Map(tpl.baseCtx);
      c.set('layer_z', dbl(z));
      c.set('layer_num', int(index));
      c.set('total_layer_count', int(totalLayers));
      const own = index === 0 ? [] : [...split(expandTemplate(tplOf('before_layer_gcode'), c)), ...split(expandTemplate(tplOf('layer_gcode'), c))];
      return [';LAYER_CHANGE', `;Z:${num(z)}`, `;HEIGHT:${num(h)}`, ...own, PROGRESS_MARK];
    },
    fan: flavor.fan,
    accel: (first) => {
      const a = first ? accelOf('first_layer_acceleration') : accelOf('default_acceleration');
      return a > 0 ? flavor.accel(a) : null;
    },
    feature: (type) => [`;TYPE:${TYPES[type] ?? 'External perimeter'}`, `;WIDTH:${num(plan.lineW)}`],
    finalLift: false,
    footer: (top) => {
      const c = geometryCtx(tpl.baseCtx, print, top, totalLayers);
      return [
        // El fin de Prusa no retrae: lo hace el laminador justo antes, como aquí.
        `G1 E-${num(plan.retractLen, 5)} F${Math.round(tpl.printer.retractSpeed * 60)}`,
        'M107',
        ';TYPE:Custom',
        ...split(expandTemplate(tplOf('end_filament_gcode'), c)),
        ...split(expandTemplate(tplOf('end_gcode'), c)),
        'M73 P100 R0',
        'M73 Q100 S0',
        TAIL_MARK,
      ];
    },
  };

  const res = generateFromPlan(plan, dialect);
  const vctx = { printer: tpl.printer, material: tpl.material, firstLayerH: h1, safeStartZ: SAFE_Z };
  const timing = validateGcode(res.gcode, vctx);
  const { lines, totalS, firstLayerS } = stampProgress(res.gcode, timing.segments, (pct, min) => `M73 P${pct} R${min}\nM73 Q${pct} S${min}`);

  const mm = timing.stats.filamentMm;
  const cm3 = (mm * filamentArea(tpl.material.filamentDiameter)) / 1000;
  // Sin densidad legible no se inventa un peso: se quitan las líneas de gramos.
  const dv = (tpl.config.get('filament_density') ?? '').split(',')[0].trim();
  const grams = dv !== '' && Number.isFinite(Number(dv)) ? cm3 * Number(dv) : null;
  const cfg = tpl.tail.indexOf('; prusaslicer_config = begin');
  const tail = [
    ...tpl.tail
      .slice(0, cfg)
      .filter((l) => !/ cost = /.test(l) && !(grams === null && /^; (total )?filament used \[g\]/.test(l)))
      .map((l) => {
        if (l.startsWith('; objects_info'))
          return `; objects_info = {"objects":[{"name":"placa de calibracion","polygon":[[${print.x1},${print.y1}],[${print.x0},${print.y1}],[${print.x0},${print.y0}],[${print.x1},${print.y0}]]}]}`;
        if (/^; filament used \[mm\]/.test(l)) return `; filament used [mm] = ${mm.toFixed(2)}`;
        if (/^; filament used \[cm3\]/.test(l)) return `; filament used [cm3] = ${cm3.toFixed(2)}`;
        if (/^; (total )?filament used \[g\]/.test(l)) return l.replace(/= .*$/, `= ${grams!.toFixed(2)}`);
        if (/^; estimated first layer printing time/.test(l)) return l.replace(/= .*$/, `= ${hms(firstLayerS)}`);
        if (/^; estimated printing time/.test(l)) return l.replace(/= .*$/, `= ${hms(totalS)}`);
        return l;
      }),
    ...tpl.tail.slice(cfg),
  ];
  const gcode = lines.flatMap((l) => (l === TAIL_MARK ? tail : [l.replace('@@MIN@@', String(Math.ceil(totalS / 60)))])).join('\n');
  const validation = validateGcode(gcode, vctx);
  return { ...res, gcode, warnings, validation, file: validation.ok ? gcode : null };
}
