import type { CalibInput, GenerateResult, MaterialDef, Plan, PrinterDef, Rect, Warning } from '../types.ts';
import { BODY_START, countLayers, generateFromPlan, versionTag, plateHeight, SAFE_Z, type Dialect } from '../generate.ts';
import { inheritedWarnings, unsupportedMachine } from '../flavor.ts';
import { isAxisRect, maxOffset, num, round } from '../geom.ts';
import { plateFootprint, resolvePlan } from '../plan.ts';
import { validateGcode, type Segment, type ValidationResult } from '../validate.ts';
import {
  checkMd5,
  checkStructure,
  type Entries,
  GCODE_PATH,
  Gcode3mfError,
  MODEL_SETTINGS_PATH,
  packEntries,
  PLATE_JSON_PATH,
  PROJECT_SETTINGS_PATH,
  readEntries,
  SLICE_INFO_PATH,
  strToU8,
  text,
} from './gcode3mf.ts';
import { renderThumbnail } from './png.ts';
import { FLOAT_OPTIONS } from './optionTypes.ts';
import { bool, contextFromConfig, dbl, expandTemplate, int, type Context, type Scalar, TemplateError, type Value, vec } from './template.ts';

/* printer_model_id (slice_info.config) -> datos de impresora. Fuente: docs/INVESTIGACION.md §5.1 */
/*
 * Lo único que NO viene en el archivo: los máximos de la máquina según su ficha oficial
 * (docs/INVESTIGACION.md §5.4) o, donde se indica, según los datos del propio Bambu Studio, por printer_model_id (o por
 * printer_model en la ruta de texto). Sin entrada, el límite queda sin verificar
 * y el validador lo avisa.
 */
const OFFICIAL_LIMITS: Record<string, Pick<PrinterDef, 'maxNozzleTemp' | 'maxBedTemp' | 'maxVolumetric'>> = {
  // Cama: la ficha da 110 °C a 220 V y 120 °C a 110 V; el archivo no dice el voltaje, así que vale el menor.
  'BL-P001': { maxNozzleTemp: 300, maxBedTemp: 110, maxVolumetric: 32 },
  N1: { maxNozzleTemp: 300, maxBedTemp: 80, maxVolumetric: 28 },
  N2S: { maxNozzleTemp: 300, maxBedTemp: 100, maxVolumetric: 28 },
  O1D: { maxNozzleTemp: 350, maxBedTemp: 120, maxVolumetric: 40 },
  // X1E: dato del programa Bambu Studio (resources/printers/C13.json), no de la ficha; caudal sin fuente.
  C13: { maxNozzleTemp: 320, maxBedTemp: 110, maxVolumetric: null },
  // Dato del programa Bambu Studio (resources/printers/<id>.json, docs/FUENTES.md), no de la ficha; caudal sin fuente.
  // Cama del X1: SIN VERIFICAR, su archivo no la da; 110 °C es la del X1 Carbon a 220 V, por prudencia (docs/FUENTES.md).
  C12: { maxNozzleTemp: 300, maxBedTemp: 100, maxVolumetric: null },
  C11: { maxNozzleTemp: 300, maxBedTemp: 100, maxVolumetric: null },
  'BL-P002': { maxNozzleTemp: 300, maxBedTemp: 110, maxVolumetric: null },
  N11: { maxNozzleTemp: 300, maxBedTemp: 110, maxVolumetric: null },
  N7: { maxNozzleTemp: 300, maxBedTemp: 110, maxVolumetric: null },
  N6: { maxNozzleTemp: 300, maxBedTemp: 120, maxVolumetric: null },
};
/** Caudal con la boquilla «High Flow» (nozzle_volume_type), solo donde lo da la ficha oficial (docs/FUENTES.md); los demás tipos, el estándar. */
const HIGH_FLOW: Record<string, number> = { O1D: 65 };
/* printer_model de fábrica -> printer_model_id, para la ruta de texto, que no trae slice_info.config (docs/FUENTES.md). */
const MODEL_IDS: Record<string, string> = {
  'Bambu Lab X1 Carbon': 'BL-P001',
  'Bambu Lab A1 mini': 'N1',
  'Bambu Lab A1': 'N2S',
  'Bambu Lab H2D': 'O1D',
  'Bambu Lab X1E': 'C13',
  'Bambu Lab P1S': 'C12',
  'Bambu Lab P1P': 'C11',
  'Bambu Lab X1': 'BL-P002',
  'Bambu Lab P3C': 'N11',
  'Bambu Lab P2S': 'N7',
  'Bambu Lab X2D': 'N6',
};
const limitsOf = (id: string) => (Object.hasOwn(OFFICIAL_LIMITS, id) ? OFFICIAL_LIMITS[id] : null);

/** Caja de un polígono dado como ["0x0", "256x0", …] o "0x0,256x0,…". */
function bbox(points: string[]): Rect | null {
  const xy = points.map((p) => p.split('x').map((v) => (v.trim() === '' ? NaN : Number(v)))).filter((p) => p.length === 2 && p.every(Number.isFinite));
  if (xy.length < 3) return null;
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * La impresora, leída de la configuración del propio archivo: así sirve cualquier modelo, y con
 * los valores del perfil del usuario en vez de una tabla nuestra.
 */
export function printerFromConfig(c: Config, modelId: string, nozzle: number, f: number): PrinterDef {
  const whole = bbox(arr(c, 'printable_area') ?? []);
  if (!whole) throw new Gcode3mfError('La plantilla no trae un "printable_area" válido.');
  if (!isAxisRect((arr(c, 'printable_area') ?? []).map((p) => p.split('x').map(Number))))
    throw new Gcode3mfError('La cama de la plantilla (printable_area) no es un rectángulo: todavía no se admite (circular, con esquinas recortadas o con puntos intermedios).');
  const why = unsupportedMachine({ names: [String(c.printer_model ?? ''), String(c.printer_settings_id ?? '')], notes: String(c.printer_notes ?? ''), belt: c.belt_printer, pellet: c.pellet_modded_printer });
  if (why) throw new Gcode3mfError(`Impresora no admitida: ${why}`);
  // Sin la clave se sigue: el defecto de Bambu Studio es extrusión relativa (archivos reales sin ella no se han visto).
  if (String(c.use_relative_e_distances ?? '1').trim() === '0')
    throw new Gcode3mfError('La plantilla no usa extrusión relativa (use_relative_e_distances = 0): la placa solo emite M83 y no se admite.');
  // Sin la clave se sigue: Bambu Studio no la define como opción y su plantilla ve 0 (GCode.cpp:3108, BS-2273). Un valor ilegible se rechaza.
  if (c.z_offset !== undefined && numAt(c, 'z_offset') !== 0)
    throw new Gcode3mfError('El perfil desplaza la Z (z_offset distinto de 0): la placa no lo aplica y no se genera.');
  const offsets = arr(c, 'extruder_offset');
  const offset = offsets === null ? 0 : maxOffset(offsets);
  if (offset === null) throw new Gcode3mfError('No se puede leer "extruder_offset" de la plantilla: no se sabe cuánto se desplaza la placa al imprimir.');
  // Doble boquilla: la zona común a todos los extrusores, para no depender de cuál imprime.
  const perExtruder = (arr(c, 'extruder_printable_area') ?? []).map((s) => bbox(s.split(','))).filter((r): r is Rect => r !== null);
  const bed = perExtruder.reduce(
    (a, r) => ({ x0: Math.max(a.x0, r.x0), y0: Math.max(a.y0, r.y0), x1: Math.min(a.x1, r.x1), y1: Math.min(a.y1, r.y1) }),
    whole,
  );
  const heights = [need(c, 'printable_height'), ...(arr(c, 'extruder_printable_height') ?? []).map(Number)].filter(Number.isFinite);
  const exclude = bbox(arr(c, 'bed_exclude_area') ?? []);
  const retraction = overridable(c, 'retraction_length', f);
  // Velocidades como Extruder.cpp:206-215: enteras, y desretracción 0 = la de retracción.
  const retractSpeed = Math.round(overridable(c, 'retraction_speed', f));
  if (!(retractSpeed > 0)) throw new Gcode3mfError('La velocidad de retracción de la plantilla no es mayor que 0.');
  const deretractSpeed = Math.round(overridable(c, 'deretraction_speed', f)) || retractSpeed;
  // La placa devuelve exactamente lo retraído: un extra al desretraer no se sabe aplicar y no se ignora.
  if (overridable(c, 'retract_restart_extra', f, 0) !== 0)
    throw new Gcode3mfError('El perfil empuja filamento de más al desretraer (retract_restart_extra distinto de 0): la placa no lo aplica y no se genera.');
  const clearance = [numAt(c, 'extruder_clearance_radius'), numAt(c, 'extruder_clearance_max_radius')].filter((x): x is number => x !== null);
  if (clearance.length === 0) throw new Gcode3mfError('La plantilla no trae la holgura del cabezal (extruder_clearance_*).');
  // Sin id conocido (la ruta de texto pasa el nombre), por el nombre de fábrica de printer_model.
  const model = String(c.printer_model);
  const limitId = !limitsOf(modelId) && Object.hasOwn(MODEL_IDS, model) ? MODEL_IDS[model] : modelId;
  const highFlow = arr(c, 'nozzle_volume_type')?.[0] === 'High Flow' && Object.hasOwn(HIGH_FLOW, limitId);
  return {
    id: modelId.toLowerCase(),
    name: String(c.printer_model ?? modelId),
    bed,
    maxZ: Math.min(...heights),
    exclude: exclude ? [exclude] : [],
    extruderOffset: offset,
    maxSpeedXY: Math.min(need(c, 'machine_max_speed_x'), need(c, 'machine_max_speed_y')),
    maxSpeedZ: need(c, 'machine_max_speed_z'),
    accel: Math.min(need(c, 'default_acceleration'), numAt(c, 'machine_max_acceleration_extruding') ?? Infinity),
    nozzleHeight: need(c, 'nozzle_height'),
    clearanceRadius: Math.max(...clearance),
    ...(limitsOf(limitId) ?? { maxNozzleTemp: null, maxBedTemp: null, maxVolumetric: null }),
    ...(highFlow && { maxVolumetric: HIGH_FLOW[limitId] }),
    extruder: arr(c, 'extruder_type')?.[0] === 'Bowden' ? 'bowden' : 'direct',
    retraction: { [String(nozzle)]: retraction },
    retractSpeed,
    deretractSpeed,
    zHop: overridable(c, 'z_hop', f),
    source: 'project_settings.config de la plantilla',
  };
}

/* curr_bed_type -> clave de temperatura. Fuente: PrintConfig.hpp get_bed_temp_key (docs/INVESTIGACION.md §10.2) */
export const BED_KEYS: Record<string, string> = {
  'Cool Plate': 'cool_plate_temp',
  'Engineering Plate': 'eng_plate_temp',
  'High Temp Plate': 'hot_plate_temp',
  'Textured PEI Plate': 'textured_plate_temp',
  'Supertack Plate': 'supertack_plate_temp',
  // OrcaSlicer PrintConfig.hpp:764-785 (get_bed_temp_key), d2f99d0; Bambu Studio no la tiene.
  'Textured Cool Plate': 'textured_cool_plate_temp',
  '3D Effect Plate': 'effect_plate_temp',
};

export const FEATURES: Record<string, string> = { flow: 'Internal solid infill', vol: 'Internal solid infill', tower: 'Inner wall' };

/** Margen que se añade a la caja de la matriz para la zona de nivelado, mm. */
export const MESH_MARGIN = 2;
export const PROGRESS_MARK = ';@M73@';
export const isProgress = (l: string) => /^M73 P\d+ R\d+$/.test(l);

export type Config = Record<string, unknown>;

export interface BambuTemplate {
  entries: Entries;
  config: Config;
  printer: PrinterDef;
  printerModelId: string;
  nozzle: number;
  /** Boquilla que imprime (desde 1), si hay varias y el archivo la declara. */
  head?: number;
  material: MaterialDef;
  /** Índice del filamento con el que se imprime. */
  filament: number;
  /** Contexto con todo lo que no depende de nuestra geometría. */
  baseCtx: Context;
  headerLines: string[];
  configBlock: string[];
  preStart: string[];
  postStart: string[];
  preEnd: string[];
  postEnd: string[];
  initialAccel: number | null;
  /** Resultado de la autocomprobación del intérprete contra el propio archivo. */
  check: { startLines: number; endLines: number; layerChangeLines: number; md5Ok: boolean; producer: string };
}

export const arr = (c: Config, k: string): string[] | null => {
  const v = c[k];
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string') return [v];
  return null;
};
export const numAt = (c: Config, k: string, i = 0): number | null => {
  const a = arr(c, k);
  if (!a || a.length === 0) return null;
  const t = a[i] ?? a[0];
  if (t.trim() === '') return null; // Number('') es 0: un valor vacío no es un cero
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
export const need = (c: Config, k: string, i = 0): number => {
  const n = numAt(c, k, i);
  if (n === null) throw new Gcode3mfError(`La plantilla no trae "${k}" en project_settings.config.`);
  return n;
};
/**
 * Ajuste de impresora que el filamento puede anular con «filament_<clave>»; nil = no anula (PrintConfig.cpp:77-97,
 * Config.hpp:773-812). `c` ya trae el vector del filamento por variante y el de impresora de la boquilla que imprime.
 * Un valor que no se sabe leer se rechaza: no se toma por «no anula».
 */
function overridable(c: Config, key: string, f: number, missing?: number): number {
  const k = `filament_${key}`;
  const a = arr(c, k);
  if (a?.length) {
    // Con otra longitud, la posición `f` no es la de este filamento: solo vale si todos dicen lo mismo.
    if (a.length !== (arr(c, 'filament_type')?.length ?? 1) && new Set(a).size > 1) throw new Gcode3mfError(`No se sabe qué valor de "${k}" corresponde al filamento que imprime.`);
    if ((a[f] ?? a[0]).trim() !== 'nil') return need(c, k, f);
  }
  return missing !== undefined && c[key] === undefined ? missing : need(c, key);
}
/** Tope de capas que se recorren al comprobar la plantilla: evita colgar el hilo con valores absurdos. */
const MAX_LAYERS = 20000;
const numScalar = (n: number): Scalar => (Number.isInteger(n) ? int(n) : dbl(n));

/**
 * Bambu Studio 02.09 guarda los ajustes de filamento una vez por variante de extrusor
 * (p. ej. «Direct Drive Standard» y «Direct Drive High Flow»): los vectores tienen más elementos
 * que filamentos, y `filament_self_index` dice a qué filamento pertenece cada uno.
 * Antes de expandir, el laminador se queda con la variante en uso; aquí se hace lo mismo.
 * Comprobado con un archivo real de H2D (nozzle_temperature de 11 elementos para 5 filamentos).
 */
const VARIANT_KEYS = new Set(['nozzle_temperature', 'nozzle_temperature_initial_layer', 'long_retractions_when_ec', 'retraction_distances_when_ec', 'slow_down_min_speed']);

export function collapseVariants(c: Config, mustMatch?: number): Config {
  const self = arr(c, 'filament_self_index');
  const variants = arr(c, 'filament_extruder_variant');
  const nFil = arr(c, 'filament_type')?.length ?? 0;
  // Cada filamento, con la variante de SU boquilla (Print.cpp:3263-3284; docs/INVESTIGACION.md §13 ter).
  const ofExtruder = (k: string, e: number) => arr(c, k)?.[e] ?? arr(c, k)?.[0];
  const wantOf = (i: number) => {
    const e = Number(arr(c, 'filament_map')?.[i] ?? 1) - 1;
    return `${ofExtruder('extruder_type', e) ?? 'Direct Drive'} ${ofExtruder('nozzle_volume_type', e) ?? 'Standard'}`;
  };
  // `mustMatch` (dos boquillas): el filamento que imprime no puede quedarse con los ajustes de otra variante.
  const reject = (): never => {
    throw new Gcode3mfError(`La plantilla no trae los ajustes del filamento para la variante «${wantOf(mustMatch!)}» de la boquilla que lo imprime.`);
  };
  if (!self || !variants || self.length !== variants.length || self.length === nFil || nFil === 0) {
    // Sin colapsar, los valores se leen por posición: esa posición tiene que ser la de su variante. Sin listas, solo Standard.
    if (
      mustMatch !== undefined &&
      (variants
        ? variants.length !== nFil || variants[mustMatch] !== wantOf(mustMatch) || (self !== null && Number(self[mustMatch]) !== mustMatch + 1)
        : !wantOf(mustMatch).endsWith(' Standard'))
    )
      reject();
    return c;
  }
  const pick: number[] = [];
  for (let i = 0; i < nFil; i++) {
    const idxs = self.map((s, j) => (Number(s) === i + 1 ? j : -1)).filter((j) => j >= 0);
    const want = wantOf(i);
    const found = idxs.find((j) => variants[j] === want);
    if (i === mustMatch && found === undefined) reject();
    if (idxs.length === 0) {
      // Un filamento sin entradas deja todo sin colapsar y las posiciones no son las de cada filamento.
      if (mustMatch !== undefined) throw new Gcode3mfError('No se pueden separar los ajustes del filamento por variante: a alguno de los filamentos le faltan.');
      return c;
    }
    pick.push(found ?? idxs[0]);
  }
  const out: Config = { ...c };
  // Solo ajustes de filamento: un vector de impresora puede tener por casualidad la misma longitud.
  const perVariant = (k: string) => k.startsWith('filament_') || VARIANT_KEYS.has(k);
  for (const [k, v] of Object.entries(c)) if (perVariant(k) && Array.isArray(v) && v.length === self.length) out[k] = pick.map((j) => v[j]);
  return out;
}

/* NozzleVolumeType (PrintConfig.hpp:383-391): número que guarda filament_volume_map. */
const VOLUME_TYPES: Record<string, string> = { Standard: '0', 'High Flow': '1', 'TPU High Flow': '3', 'E3D High Flow': '5' };

/**
 * Reparto de boquillas con el que se laminó (impresoras de varias boquillas). En los modos automáticos, el `filament_map`
 * de project_settings.config es el del proyecto y no el que se usó: el bueno es el del CONFIG_BLOCK, que el laminador
 * escribe después de repartir, y debe coincidir con slice_info y model_settings (docs/INVESTIGACION.md §13 ter).
 * Lo copia en `c`. Devuelve el extrusor (desde 0) que imprime el filamento `f` y el id de su boquilla en slice_info;
 * null lo que el archivo no declare.
 */
function slicedNozzle(c: Config, entries: Entries, configBlock: string[], sliceInfo: string, f: number): { extruder: number | null; nozzleId: number | null } {
  const bad = (why: string): never => {
    throw new Gcode3mfError(`No se sabe con qué boquilla se laminó: ${why}. Vuelve a laminar y exportar el archivo.`);
  };
  const cb = (k: string): string | null => {
    const hits = new Set(configBlock.filter((l) => l.startsWith(`; ${k} =`)).map((l) => l.slice(k.length + 4).trim()));
    if (hits.size > 1) bad(`el G-code repite "${k}" con valores distintos`);
    return [...hits][0] ?? null;
  };
  // Antes del reparto: no dependen de él.
  const volumes = arr(c, 'nozzle_volume_type');
  const cbVolumes = cb('nozzle_volume_type');
  if (cbVolumes !== null && cbVolumes !== volumes?.join(',')) bad('"nozzle_volume_type" del G-code y de project_settings no coinciden');
  const diameters = arr(c, 'nozzle_diameter')!.map(Number);
  const cbDiameters = cb('nozzle_diameter');
  if (cbDiameters !== null && cbDiameters.split(',').map(Number).join() !== diameters.join()) bad('"nozzle_diameter" del G-code y de project_settings no coinciden');
  const ownPlate = text(entries, MODEL_SETTINGS_PATH).split('</plate>').find((p) => p.includes(`value="${GCODE_PATH}"`)) ?? '';
  const others = [sliceInfo, ownPlate].map((x) => /key="filament_maps" value="([^"]*)"/.exec(x)?.[1].trim().split(/\s+/).join(','));
  const map = cb('filament_map')?.split(',').map((x) => x.trim());
  if (!map) {
    if (others.some((x) => x !== undefined)) bad('el G-code no trae "filament_map" y los metadatos sí');
    return { extruder: null, nozzleId: null };
  }
  const n = arr(c, 'nozzle_diameter')!.length;
  if (map.length !== arr(c, 'filament_type')?.length || !map.every((x) => /^\d+$/.test(x) && Number(x) >= 1 && Number(x) <= n))
    bad(`"filament_map" = «${map.join(',')}» no da una boquilla de 1 a ${n} para cada filamento`);
  if (others.some((x) => x !== undefined && x !== map.join(','))) bad('el reparto del G-code y el de slice_info o model_settings no coinciden');
  if (cb('enable_filament_dynamic_map') === '1' || /key="enable_filament_dynamic_map" value="true"/.test(sliceInfo))
    bad('el archivo usa reparto dinámico (un filamento puede cambiar de boquilla entre capas), que no se admite');
  if (f >= map.length) bad('plate_1.json señala un filamento que no existe');
  const extruder = Number(map[f]) - 1;

  const cbVolumeMap = cb('filament_volume_map');
  if (cbVolumeMap !== null && cbVolumeMap.split(',')[f]?.trim() !== VOLUME_TYPES[volumes?.[extruder] ?? 'Standard'])
    bad('el tipo de boquilla del filamento ("filament_volume_map") no es el de su boquilla, o es un tipo que no se admite');

  const group = new RegExp(`<filament id="${f + 1}"[^>]*\\bgroup_id="([^"]*)"`).exec(sliceInfo)?.[1];
  if (group !== undefined && (!/^\d+$/.test(group) || !new RegExp(`<nozzle id="${group}" extruder_id="${extruder + 1}"`).test(sliceInfo)))
    bad(`slice_info no pone el filamento en la boquilla ${extruder + 1}, que es la de "filament_map"`);

  // Diámetro y tipo de cada <nozzle> de slice_info (MultiNozzleUtils.cpp:1160-1167) frente al proyecto.
  for (const [tag] of sliceInfo.matchAll(new RegExp(`<nozzle [^>]*\\bextruder_id="${extruder + 1}"[^>]*>`, 'g'))) {
    const type = /\bvolume_type="([^"]*)"/.exec(tag)?.[1];
    const d = /\bnozzle_diameter="([^"]*)"/.exec(tag)?.[1];
    if ((type !== undefined && type !== (volumes?.[extruder] ?? 'Standard')) || (d !== undefined && Number(d) !== diameters[extruder]))
      bad('el tipo o el diámetro de la boquilla en slice_info no son los de project_settings');
  }

  c.filament_map = map;
  // Del mismo bloque, para que una plantilla no lea los del proyecto.
  for (const k of ['filament_nozzle_map', 'filament_volume_map']) {
    const v = cb(k);
    if (v === null) delete c[k];
    else c[k] = v.split(',');
  }
  return { extruder, nozzleId: group === undefined ? null : Number(group) };
}

/*
 * Ajustes que la herramienta lee y que Bambu Studio guarda una vez por variante de extrusor: [lista de variantes, valores
 * por variante, claves] (PrintConfig.cpp:8804-8955; los de máquina llevan dos: normal y silencioso).
 */
const NOZZLE_VECTORS: [string, number, string[]][] = [
  ['print', 1, ['default_acceleration', 'initial_layer_acceleration', 'inner_wall_acceleration', 'outer_wall_acceleration', 'outer_wall_speed']],
  ['printer', 1, ['retraction_length', 'retraction_speed', 'deretraction_speed', 'retract_restart_extra', 'z_hop', 'long_retractions_when_cut', 'retraction_distances_when_cut']],
  ['printer', 2, ['machine_max_speed_x', 'machine_max_speed_y', 'machine_max_speed_z', 'machine_max_acceleration_extruding']],
];

/**
 * La configuración vista desde el extrusor que imprime: cada ajuste de NOZZLE_VECTORS queda con el valor de su variante,
 * elegida como `get_index_for_extruder` (PrintConfig.cpp:9438-9470). Si no se puede elegir (o no se sabe qué extrusor
 * es) solo se acepta cuando todos los valores son iguales.
 */
function forExtruder(c: Config, extruder: number | null): Config {
  const reject = (k: string): never => {
    throw new Gcode3mfError(`Las boquillas tienen valores distintos de "${k}" y no se sabe cuál corresponde a la que imprime.`);
  };
  const uniform = (a: string[], stride = 1) => a.every((x, i) => x === a[i % stride]);
  if (!uniform(arr(c, 'nozzle_diameter')!)) throw new Gcode3mfError('Las dos boquillas tienen distinto diámetro: todavía no se admite.');
  const out: Config = { ...c };
  const own = (k: string, fallback: string): string => {
    const a = arr(c, k);
    if (!a) return fallback;
    return (extruder === null ? undefined : a[extruder]) ?? (uniform(a) ? a[0] : reject(k));
  };
  const type = own('extruder_type', 'Direct Drive');
  // En Bowden, las calibraciones de Bambu Studio fijan K con otra orden («M901 P0.75 K», GCodeWriter.cpp:343-344).
  if (type === 'Bowden') throw new Gcode3mfError('El filamento va a una boquilla Bowden: la placa solo sabe fijar K en extrusión directa y todavía no se admite.');
  const volume = own('nozzle_volume_type', 'Standard');
  const variant = `${type} ${volume}`;
  if (c.extruder_type !== undefined) out.extruder_type = [type];
  if (c.nozzle_volume_type !== undefined) out.nozzle_volume_type = [volume];
  for (const [list, stride, keys] of NOZZLE_VECTORS) {
    const ids = arr(c, `${list}_extruder_id`);
    const variants = arr(c, `${list}_extruder_variant`);
    const j = extruder !== null && ids && variants?.length === ids.length ? ids.findIndex((id, i) => Number(id) === extruder + 1 && variants[i] === variant) : -1;
    for (const k of keys) {
      const a = arr(c, k);
      if (!a) continue;
      if (j >= 0 && a.length === ids!.length * stride) out[k] = a.slice(j * stride, (j + 1) * stride);
      else out[k] = uniform(a, stride) ? a.slice(0, stride) : reject(k);
    }
  }
  return out;
}

/**
 * Variables que el laminador calcula y no están en la configuración.
 * Las reglas salen de GCode.cpp (docs/INVESTIGACION.md §10.3); las de «flush» se dedujeron de un
 * archivo real. Ninguna se da por buena sin la autocomprobación de `loadTemplate`.
 */
/**
 * `f` = índice del filamento con el que se imprime (plate_1.json → first_extruder).
 * `used` = filamentos usados en la placa (slice_info.config): un proyecto puede llevar cargados otros que no imprimen.
 */
export function derivedStatic(c: Config, ctx: Context, f: number, used: number[], f32: (x: number) => number = Math.fround): void {
  const ofUsed = (a: string[]): string[] => used.map((i) => a[i]).filter((x) => x !== undefined);
  const set = (k: string, v: Value) => ctx.set(k, v);
  const bedType = String(c.curr_bed_type ?? '');
  const bedKey = BED_KEYS[bedType];
  if (bedKey) {
    const first = arr(c, `${bedKey}_initial_layer`);
    const other = arr(c, bedKey);
    if (first) {
      set('bed_temperature_initial_layer', vec(first.map((x) => numScalar(Number(x)))));
      // Con un solo filamento en la primera capa, «by_first_filament» y «by_highest_temp» dan lo mismo.
      set('bed_temperature_initial_layer_single', numScalar(Number(first[f] ?? first[0])));
    }
    if (other) set('bed_temperature', vec(other.map((x) => numScalar(Number(x)))));
  }
  // Solo cuentan los filamentos usados (GCode.cpp#L3076-L3081 y #L3111-L3114). Si el vector no tiene ninguno
  // de ellos, la variable queda sin definir (la plantilla que la use se rechaza): nunca un 0 o un Infinity inventado.
  const overUsed = (k: string, a: string[] | null, f: (xs: string[]) => Value) => {
    const xs = a ? ofUsed(a) : [];
    if (xs.length > 0) set(k, f(xs));
    else if (a) ctx.delete(k);
  };
  overUsed('overall_chamber_temperature', arr(c, 'chamber_temperatures') ?? arr(c, 'chamber_temperature'), (xs) => numScalar(Math.max(0, ...xs.map(Number))));
  overUsed('min_vitrification_temperature', arr(c, 'temperature_vitrification'), (xs) => numScalar(Math.min(...xs.map(Number))));
  overUsed('is_all_bbl_filament', arr(c, 'filament_vendor'), (xs) => bool(xs.every((v) => v === 'Bambu Lab')));
  // max_additional_fan = el mayor de additional_cooling_fan_speed y optional_cooling_fan_speed de los filamentos usados
  // (ToolOrdering.cpp:1522-1536), real (ConfigOptionFloat). Los perfiles P2S y X2D lo usan en el cambio de capa.
  const extraFan = [arr(c, 'additional_cooling_fan_speed'), arr(c, 'optional_cooling_fan_speed')];
  if (extraFan.every((a) => a !== null && ofUsed(a).length > 0))
    set('max_additional_fan', dbl(Math.max(...extraFan.flatMap((a) => ofUsed(a!).map(Number)))));
  const ftype = arr(c, 'filament_type');
  if (ftype) set('has_tpu_in_first_layer', bool((ftype[f] ?? ftype[0]) === 'TPU'));

  const fallback = (primary: string, secondary: string, mk: (n: number) => Scalar): Scalar[] | null => {
    const b = arr(c, secondary);
    if (!b) return null;
    const a = arr(c, primary);
    return b.map((x, i) => {
      const p = a ? Number(a[i] ?? a[0]) : 0;
      return mk(p !== 0 && Number.isFinite(p) ? p : Number(x));
    });
  };
  const ft = fallback('filament_flush_temp', 'nozzle_temperature_range_high', numScalar);
  if (ft) set('flush_temperatures', vec(ft));
  // flush_volumetric_speeds es coFloats en el laminador (GCode.cpp:8532): real aunque valga «21».
  const fv = fallback('filament_flush_volumetric_speed', 'filament_max_volumetric_speed', dbl);
  if (fv) set('flush_volumetric_speeds', vec(fv));

  for (const [single, plural] of [
    ['long_retraction_when_ec', 'long_retractions_when_ec'],
    ['retraction_distance_when_ec', 'retraction_distances_when_ec'],
    ['long_retraction_when_cut', 'long_retractions_when_cut'],
    ['retraction_distance_when_cut', 'retraction_distances_when_cut'],
  ] as const) {
    const n = numAt(c, plural, f);
    if (n !== null) set(single, single.startsWith('retraction_distance') ? dbl(n) : numScalar(n)); // las distancias son coFloats
  }

  // Un solo filamento: el que usó la pieza de la plantilla.
  for (const k of ['initial_extruder', 'initial_no_support_extruder', 'initial_filament_id', 'initial_no_support_filament_id', 'current_extruder', 'current_filament_id'])
    set(k, int(f));
  const nd0 = arr(c, 'nozzle_diameter');
  if (nd0) set('nozzle_diameter_at_nozzle_id', vec(nd0.map((x) => dbl(Number(x))))); // coFloats: 0.4 y también «1» o «2»

  // outer_wall_volumetric_speed = velocidad de pared exterior × sección (Flow::mm3_per_mm), limitada por el filamento.
  const speed = numAt(c, 'outer_wall_speed');
  void f;
  const lh = numAt(c, 'layer_height');
  const nd = numAt(c, 'nozzle_diameter');
  const fmax = numAt(c, 'filament_max_volumetric_speed', f);
  let w = numAt(c, 'outer_wall_line_width');
  if (w === null || w === 0) w = numAt(c, 'line_width');
  if (speed !== null && lh !== null && nd !== null && fmax !== null && w !== null && w > 0) {
    // Bambu Studio lo calcula en float de 32 bits y redondea en cada paso (GCode.cpp:532-551, Flow.cpp:235-246).
    const section = f32(f32(lh) * (f32(w) - f32(lh) * (1 - Math.PI / 4)));
    set('outer_wall_volumetric_speed', dbl(Math.min(f32(f32(speed) * section), f32(fmax))));
  }
}

/**
 * Otros valores posibles de las variables que deduce `derivedStatic` (solo de las que ha deducido), para el
 * diagnóstico cuando el archivo no se reproduce. Los valores salen de la propia configuración.
 */
function derivedGuesses(c: Config, ctx: Context): [string, Scalar][] {
  const out: [string, Scalar][] = [];
  for (const k of ['is_all_bbl_filament', 'has_tpu_in_first_layer']) {
    const cur = ctx.get(k);
    if (cur?.k === 'b') out.push([k, bool(!cur.v)]);
  }
  const bedKey = BED_KEYS[String(c.curr_bed_type ?? '')];
  for (const [k, from] of [
    ['overall_chamber_temperature', ['0', ...(arr(c, 'chamber_temperatures') ?? arr(c, 'chamber_temperature') ?? [])]],
    ['min_vitrification_temperature', arr(c, 'temperature_vitrification') ?? []],
    ['bed_temperature_initial_layer_single', (bedKey && arr(c, `${bedKey}_initial_layer`)) || []],
  ] as const) {
    const cur = ctx.get(k);
    if (!cur || cur.k === 'v') continue;
    for (const x of new Set(from.map(Number))) if (Number.isFinite(x) && cur.v !== x) out.push([k, numScalar(x)]);
  }
  return out;
}

export interface Geometry {
  printMin: [number, number];
  printSize: [number, number];
  maxZ: number;
  totalLayers: number;
  /** Altura de la primera capa (initial_layer_print_height); sin ella no se decide hold_chamber_temp_for_flat_print. */
  firstLayerH?: number;
}

/** Lo que depende de qué boquilla imprime; se deduce probando contra el archivo. */
export interface Assignment {
  firstFilaments: number[];
  nozzleId: number;
  hotend: number;
}

export function assignmentCtx(ctx: Context, a: Assignment): void {
  ctx.set('first_filaments', vec(a.firstFilaments.map(int)));
  ctx.set('first_non_support_filaments', vec(a.firstFilaments.map(int)));
  for (const k of ['initial_nozzle_id', 'initial_no_support_nozzle_id']) ctx.set(k, int(a.nozzleId));
  for (const k of ['initial_no_support_hotend', 'first_non_support_hotend', 'current_hotend']) ctx.set(k, int(a.hotend));
  // Boquilla con la que se imprime la capa (la plantilla del cambio de capa de P2S y X2D la usa: GCode.cpp:5122).
  ctx.set('current_nozzle_id', int(a.nozzleId));
}

/* Ajustes de cada ventilador auxiliar: velocidad, capas cerradas, capa de velocidad plena y velocidad en las cerradas. */
const AUX = ['additional_cooling_fan_speed', 'close_additional_fan_first_x_layers', 'additional_fan_full_speed_layer', 'first_x_layer_fan_speed'];
const OPTIONAL_AUX = ['optional_cooling_fan_speed', 'close_optional_fan_first_x_layers', 'optional_fan_full_speed_layer', 'first_x_layer_optional_fan_speed'];

/**
 * Ventiladores auxiliares que gobierna Bambu Studio (collect_aux_fan_slots, PrintConfig.cpp:8587-8607), con sus ajustes
 * para el filamento `f`: P2 siempre; P10 con los suyos (`aux_fan_independent_control`) o copiando a P2 (`sync_…`).
 * Vacío si la máquina no tiene o si el cambio de capa los gobierna él mismo (`;not reset fan`, P2S y X2D).
 */
function auxSlots(config: Config, f: number, layerTpl: string) {
  if (numAt(config, 'auxiliary_fan') !== 1 || layerTpl.includes(';not reset fan')) return [];
  const slots: [number, string[]][] = [[2, AUX]];
  if (numAt(config, 'aux_fan_independent_control') === 1) slots.push([10, OPTIONAL_AUX]);
  else if (numAt(config, 'sync_auxiliary_fan_to_second_fan') === 1) slots.push([10, AUX]);
  return slots.map(([p, keys]) => {
    const [speed, closed, ramp, firstLayer] = keys.map((k) => numAt(config, k, f));
    return { p, speed, closed, ramp, firstLayer };
  });
}

/**
 * Ventiladores auxiliares como los gobierna Bambu Studio capa a capa (calc_aux_fan_speed, GCode/GCodeEditor.cpp:360-375;
 * :470-503; GCodeWriter.cpp:1023-1027): en las capas por debajo de `close_…_first_x_layers`, a la velocidad de esas capas,
 * y luego a la suya, truncada a entero. Solo se emite lo que se reproduce exacto: velocidad 0 en las capas cerradas y la
 * rampa sin efecto (capa de velocidad plena <= cerradas + 1, :369). Si alguno no cuadra, no se emite nada y
 * `auxFanIgnored` lo avisa.
 */
export function auxFanOf(config: Config, f: number, layerTpl: string): { at(layer: number): string[]; off: string[] } | undefined {
  const slots = auxSlots(config, f, layerTpl);
  const exact = (s: (typeof slots)[number]) =>
    s.speed !== null && s.speed > 0 && Number.isInteger(s.closed) && s.closed! >= 0 && Number.isInteger(s.ramp) && s.ramp! <= s.closed! + 1 && (s.firstLayer ?? 0) === 0;
  const known = slots.every((s) => s.speed === 0 || exact(s));
  const used = slots.filter((s) => (s.speed ?? 0) > 0);
  if (!known || used.length === 0) return undefined;
  const line = (p: number, pct: number) => `M106 P${p} S${Math.trunc((255 * pct) / 100)}`;
  return { at: (layer) => used.map((s) => line(s.p, layer < s.closed! ? 0 : s.speed!)), off: used.map((s) => line(s.p, 0)) };
}

/** El perfil enciende algún ventilador auxiliar y la placa no lo va a hacer. */
export const auxFanIgnored = (config: Config, f: number, layerTpl: string): boolean =>
  !auxFanOf(config, f, layerTpl) && auxSlots(config, f, layerTpl).some((s) => (s.speed ?? 0) > 0);

export function geometryCtx(base: Context, g: Geometry): Context {
  const ctx: Context = new Map(base);
  ctx.set('first_layer_print_min', vec(g.printMin.map(dbl)));
  ctx.set('first_layer_print_size', vec(g.printSize.map(dbl)));
  ctx.set('first_layer_center_no_wipe_tower', vec([dbl(g.printMin[0] + g.printSize[0] / 2), dbl(g.printMin[1] + g.printSize[1] / 2)]));
  ctx.set('max_layer_z', dbl(g.maxZ));
  ctx.set('max_print_z', int(Math.ceil(g.maxZ)));
  ctx.set('total_layer_count', int(g.totalLayers));
  // Sin torre de purga (la placa nunca la lleva): falso, y la pieza original con torre dejará de reproducirse (GCode.cpp:3116-3137).
  ctx.set('wipe_tower_center_pos_valid', bool(false));
  // Solo es verdadero si TODA la pieza mide menos que la primera capa y su área pasa un umbral (GCode.cpp:3158-3206). Si es
  // más alta, es falso sin necesidad de calcular áreas. Con una pieza de una sola capa no se puede saber (depende del
  // área de la primera capa con faldas y soportes): se deja sin definir y la plantilla que la use se rechaza.
  if (g.firstLayerH !== undefined && g.maxZ > g.firstLayerH + 1e-4) ctx.set('hold_chamber_temp_for_flat_print', bool(false));
  return ctx;
}

export const lines = (s: string): string[] => {
  const l = s.split(/\r?\n/);
  if (l[l.length - 1] === '') l.pop();
  return l;
};

/**
 * Busca `block` dentro de `hay[lo..hi)`. El laminador intercala líneas de progreso «M73 P.. R..»
 * al posprocesar: se saltan las que sobran, pero no las que pertenecen a la propia plantilla
 * (el final de la H2D lleva su «M73 P100 R0»). Devuelve la primera y la última línea del tramo,
 * o la diferencia de la coincidencia que más lejos llegó.
 */
export function findBlock(block: string[], hay: string[], lo: number, hi: number): { at: number; last: number } | { diff: string; line: number } {
  const anchor = block.findIndex((l) => l.trim() !== '');
  if (anchor < 0) return { diff: 'la plantilla está vacía', line: 0 };
  let from = lo;
  let diff = `no aparece la línea "${block[anchor]}"`;
  let line = 0;
  for (;;) {
    let hit = -1;
    for (let k = from; k < hi; k++) {
      if (hay[k] === block[anchor]) {
        hit = k;
        break;
      }
    }
    if (hit < 0) return { diff, line };
    let bad = -1;
    let got = '(fin)';
    let j = hit;
    let last = hit;
    for (let i = anchor; i < block.length; i++) {
      while (j < hi && hay[j] !== block[i] && isProgress(hay[j])) j++;
      if (j >= hi || hay[j] !== block[i]) {
        bad = i;
        got = hay[j] ?? '(fin)';
        break;
      }
      last = j++;
    }
    let at = hit;
    if (bad < 0) {
      let jb = hit - 1;
      for (let i = anchor - 1; i >= 0; i--) {
        while (jb >= lo && hay[jb] !== block[i] && isProgress(hay[jb])) jb--;
        if (jb < lo || hay[jb] !== block[i]) {
          bad = i;
          got = hay[jb] ?? '(inicio)';
          break;
        }
        at = jb--;
      }
    }
    if (bad < 0) return { at, last };
    if (bad >= line) {
      line = bad;
      diff = `línea ${bad + 1} de la plantilla expandida: se esperaba "${got}" y sale "${block[bad]}"`;
    }
    from = hit + 1;
  }
}

/** Frenado por enfriamiento del perfil (`MaterialDef.cooling`); nada si el perfil no frena o no lo dice. */
export function coolingOf(enabled: number | null, layerTime: number | null, minSpeed: number | null): Pick<MaterialDef, 'cooling'> {
  if (enabled !== 1 || layerTime === null || !(layerTime > 0)) return {};
  return { cooling: minSpeed !== null && minSpeed >= 0 ? { layerTime, minSpeed } : null };
}

export function materialFromConfig(c: Config, f: number): MaterialDef {
  const type = arr(c, 'filament_type')?.[f] ?? 'desconocido';
  const name = arr(c, 'filament_settings_id')?.[f] ?? type;
  const bedKey = BED_KEYS[String(c.curr_bed_type ?? '')];
  const hrc = numAt(c, 'required_nozzle_HRC', f);
  // Por posición solo se lee lo que tiene un valor por filamento (slow_down_min_speed va por variante hasta colapsarlo).
  const own = (k: string) => (arr(c, k)?.length === arr(c, 'filament_type')?.length ? numAt(c, k, f) : null);
  return {
    ...coolingOf(own('slow_down_for_layer_cooling'), own('slow_down_layer_time'), own('slow_down_min_speed')),
    id: type.toLowerCase(),
    name,
    nozzleTemp: need(c, 'nozzle_temperature', f),
    tempMin: need(c, 'nozzle_temperature_range_low', f),
    tempMax: need(c, 'nozzle_temperature_range_high', f),
    bedTemp: bedKey ? (numAt(c, `${bedKey}_initial_layer`, f) ?? 0) : 0,
    maxVolumetric: need(c, 'filament_max_volumetric_speed', f),
    fan: need(c, 'fan_max_speed', f),
    needsHardened: hrc !== null && hrc > 3,
    filamentDiameter: need(c, 'filament_diameter', f),
    source: 'project_settings.config de la plantilla',
  };
}

/**
 * Lee un .gcode.3mf laminado por el usuario y lo prepara como plantilla.
 *
 * AUTOCOMPROBACIÓN: reexpande las plantillas de inicio, fin y cambio de capa con los datos de la
 * pieza original y exige que el resultado sea, línea a línea, lo que hay en el G-code del archivo.
 * Si no coincide, el archivo se rechaza: no se generaría nada fiable con él.
 */
export function loadTemplate(bytes: Uint8Array): BambuTemplate {
  const entries = readEntries(bytes);
  // Bambu Studio guarda el G-code de cada placa como plate_<número>.gcode (bbs_3mf.cpp:9435): solo se lee la placa 1, y el
  // G-code de otra placa no pasaría por el validador.
  const other = Object.keys(entries).find((k) => /^Metadata\/plate_\d+\.gcode$/.test(k) && k !== GCODE_PATH);
  if (other)
    throw new Gcode3mfError(`El archivo trae el G-code de otra placa (${other.slice(9)}): exporta una sola placa, con la pieza en la placa 1.`);
  const problems = checkStructure(entries);
  if (problems.length > 0) throw new Gcode3mfError(`El archivo no tiene la estructura de un .gcode.3mf: ${problems.join(' ')}`);
  let config: Config;
  try {
    config = JSON.parse(text(entries, PROJECT_SETTINGS_PATH)) as Config;
  } catch (e) {
    if (e instanceof Gcode3mfError) throw e;
    throw new Gcode3mfError('project_settings.config no es un JSON válido.');
  }
  // La placa fija K con «M900 K» (el dialecto marlin de Bambu). Con otro gcode_flavor (Klipper, RepRapFirmware…) esa
  // orden no se entendería y la prueba de K saldría igual en todas las filas. Sin la clave se sigue (archivos antiguos).
  const flavorKey = String(config.gcode_flavor ?? 'marlin');
  if (flavorKey !== 'marlin')
    throw new Gcode3mfError(`El archivo es de una impresora con gcode_flavor «${flavorKey}»: la ruta de .gcode.3mf solo admite el dialecto marlin de Bambu Lab (K con M900); este otro todavía no se admite.`);
  const sliceInfo = text(entries, SLICE_INFO_PATH);
  const modelId = /key="printer_model_id" value="([^"]*)"/.exec(sliceInfo)?.[1] ?? '';
  if (!modelId) throw new Gcode3mfError('La plantilla no indica el modelo de impresora (printer_model_id).');

  const g = text(entries, GCODE_PATH).split(/\r?\n/);
  if (g.includes(BODY_START)) throw new Gcode3mfError('Este archivo ya es una placa generada por esta herramienta: lamina una pieza de verdad.');
  const idx = (s: string, from = 0) => g.indexOf(s, from);
  const hs = idx('; HEADER_BLOCK_START');
  const he = idx('; HEADER_BLOCK_END');
  const cs = idx('; CONFIG_BLOCK_START');
  const ce = idx('; CONFIG_BLOCK_END');
  const es = idx('; EXECUTABLE_BLOCK_START');
  const ee = idx('; EXECUTABLE_BLOCK_END', es);
  const cl = idx('; CHANGE_LAYER', es);
  if (hs < 0 || he < hs || cs < 0 || ce < cs || es < 0 || ee < es || cl < es)
    throw new Gcode3mfError('El G-code de la plantilla no tiene los bloques HEADER / CONFIG / EXECUTABLE esperados.');

  const header = g.slice(hs + 1, he);
  const maxZ = Number(/^; max_z_height: ([\d.]+)/m.exec(header.join('\n'))?.[1]);
  const totalLayers = Number(/^; total layer number: (\d+)/m.exec(header.join('\n'))?.[1]);
  if (!Number.isFinite(maxZ) || !Number.isFinite(totalLayers)) throw new Gcode3mfError('La cabecera de la plantilla no trae altura máxima o número de capas.');

  for (const k of ['machine_start_gcode', 'machine_end_gcode', 'layer_change_gcode'])
    if (typeof config[k] !== 'string') throw new Gcode3mfError(`La plantilla no trae "${k}".`);
  const startTpl = String(config.machine_start_gcode);
  const endTpl = String(config.machine_end_gcode);
  const layerTpl = String(config.layer_change_gcode);

  // Zona de nivelado de la pieza original, leída de su G-code.
  let printMin: [number, number] = [0, 0];
  let printSize: [number, number] = [0, 0];
  if (startTpl.includes('first_layer_print_min')) {
    const m = g.slice(es, cl).map((l) => /^\s*G29\b[^;]*?X(-?[\d.]+) Y(-?[\d.]+) I([\d.]+) J([\d.]+)/.exec(l)).find((x) => x);
    if (!m) throw new Gcode3mfError('No se encuentra en la plantilla la orden de nivelado (G29 … X Y I J).');
    printMin = [Number(m[1]), Number(m[2])];
    printSize = [Number(m[3]), Number(m[4])];
  }

  // Filamento con el que se imprimió la pieza de la plantilla.
  // generateBambu reescribe plate_1.json: si no se puede leer, se rechaza ya y no al generar.
  let plate: unknown = null;
  try {
    plate = JSON.parse(text(entries, PLATE_JSON_PATH));
  } catch {
    /* se rechaza abajo */
  }
  if (!plate || typeof plate !== 'object' || Array.isArray(plate)) throw new Gcode3mfError(`Falta ${PLATE_JSON_PATH} o no se puede leer: exporta de nuevo el archivo desde el laminador.`);
  let filament = 0;
  const fe = (plate as { first_extruder?: unknown }).first_extruder;
  // Sin first_extruder se supone el primero y la autocomprobación decide.
  if (typeof fe === 'number' && Number.isInteger(fe) && fe >= 0) filament = fe;
  const nExtruders = arr(config, 'nozzle_diameter')?.length ?? 1;
  const sliced = nExtruders >= 2 ? slicedNozzle(config, entries, g.slice(cs, ce + 1), sliceInfo, filament) : { extruder: null, nozzleId: null };
  config = collapseVariants(config, nExtruders >= 2 ? filament : undefined);
  // `machine` es la configuración con los valores de la boquilla que imprime.
  // Con una boquilla y varias variantes, el laminador también elige fila (PrintApply.cpp:1438-1445): el extrusor es el 0.
  const variantRows = (arr(config, 'printer_extruder_variant')?.length ?? 0) > 1;
  const machine = nExtruders >= 2 || variantRows ? forExtruder(config, nExtruders >= 2 ? sliced.extruder : 0) : config;
  // El peso de slice_info sale de la densidad, y quitarlo es SIN VERIFICAR (la nube rechazó un archivo con elementos de menos).
  need(config, 'filament_density', filament);
  // Con una boquilla, las plantillas ven la fila elegida (PrintBase.hpp:388 y PrintApply.cpp:1438-1445, :1668); con varias la herramienta sigue pasando el vector entero (el laminador deja una fila por extrusor, sin cambiar aquí).
  // shortcut: solo las claves de NOZZLE_VECTORS (las que usan las plantillas de fábrica); ampliar la lista si otra plantilla lee más.
  const baseCtx = contextFromConfig(nExtruders >= 2 ? config : machine, FLOAT_OPTIONS);
  // Los anchos de línea valen 0 («automático») en la configuración y el laminador los calcula con la altura de capa
  // (Flow::extrusion_width): una plantilla que los use se rechaza en vez de leer un 0 que no es el valor real.
  for (const k of [...baseCtx.keys()]) if (/line_width$/.test(k)) baseCtx.delete(k);
  const used = [...new Set([filament, ...[...sliceInfo.matchAll(/<filament id="(\d+)"/g)].map((m) => Number(m[1]) - 1)])];
  derivedStatic(machine, baseCtx, filament, used);
  // Lo que ven las plantillas: la retracción del filamento entra solo si el vector resuelto difiere del de partida del
  // laminador, [0,8]; si no, queda la de máquina (PrintApply.cpp:1649-1662, PrintConfig.cpp:5799 y 11075-11079). El
  // cuerpo usa siempre la del filamento (printerFromConfig). Es la regla de un laminador recién arrancado: al relaminar
  // en la misma sesión la plantilla ve otra vez la de máquina (PrintConfig.cpp:11078), y se prueba si la primera no cuadra.
  const machineRetraction = baseCtx.get('retraction_length');
  if (arr(config, 'filament_retraction_length')) {
    const own = overridable(machine, 'retraction_length', filament);
    if (own !== 0.8 || arr(config, 'filament_type')?.length !== 1) {
      const cur = baseCtx.get('retraction_length');
      const all = cur?.k === 'v' ? cur.v : [];
      baseCtx.set('retraction_length', vec(Array.from({ length: Math.max(all.length, filament + 1) }, (_, i) => (i === filament ? dbl(own) : (all[i] ?? all[0] ?? dbl(own))))));
    }
  }
  // Una variable vectorial sin índice ([nozzle_temperature_initial_layer]) toma el valor del filamento en uso.
  const ev = { currentExtruder: filament };

  const origFirstH = numAt(config, 'initial_layer_print_height') ?? undefined;
  // Cabezal de las plantillas: -1 salvo reparto dinámico (GCode.cpp:118), que slice_info declara (bbs_3mf.cpp:9213).
  const dynamic = /key="enable_filament_dynamic_map" value="([^"]*)"/.exec(sliceInfo)?.[1];
  if (dynamic !== undefined && dynamic !== 'false')
    throw new Gcode3mfError('El archivo usa reparto dinámico (un filamento puede cambiar de boquilla entre capas), que no se admite.');
  const hotends = dynamic === 'false' ? [-1] : nExtruders >= 2 ? [-1, 0, 1] : [0]; // sin el dato (otra versión), como antes
  const candidates: Assignment[] = [];
  if (nExtruders >= 2) {
    // first_filaments va por extrusor físico (GCode.cpp:2913-2926). Lo que el archivo declara no se busca a ciegas.
    const physical = arr(config, 'physical_extruder_map')?.map(Number);
    const slot = sliced.extruder !== null && physical && [...physical].sort().join() === '0,1' ? physical[sliced.extruder] : null;
    const slots = slot === null ? [1, 0] : [slot];
    for (const firstFilaments of slots.map((s) => (s === 0 ? [filament, -1] : [-1, filament])))
      for (const nozzleId of sliced.nozzleId === null ? [0, 1] : [sliced.nozzleId]) for (const hotend of hotends) candidates.push({ firstFilaments, nozzleId, hotend });
  } else for (const hotend of hotends) candidates.push({ firstFilaments: [filament], nozzleId: 0, hotend });
  type Found = { ctx: Context; start: { at: number; last: number }; nStart: number; end: { at: number; last: number }; nEnd: number; assignment: Assignment };
  /** Prueba un contexto contra el archivo: lo encontrado o, si no cuadra, por qué (de la candidata que más lejos llegó). */
  // Si el cambio de capa usa current_nozzle_id y el archivo no dice con qué boquilla se imprimió, no se elige una al azar.
  const layerUsesNozzle = /current_nozzle_id/.test(String(config.layer_change_gcode ?? ''));
  const attempt = (base: Context, quiet: boolean): Found | string => {
  let lastDiff = '';
  let bestLine = -1;
  let hit: Found | null = null;
  for (const assignment of candidates) {
    const ctx = geometryCtx(base, { printMin, printSize, maxZ, totalLayers, firstLayerH: origFirstH });
    assignmentCtx(ctx, assignment);
    let s: string[];
    let e: string[];
    try {
      s = lines(expandTemplate(startTpl, ctx, ev));
      e = lines(expandTemplate(endTpl, ctx, ev));
    } catch (err) {
      if (!(err instanceof TemplateError)) throw err;
      if (quiet) return err.message;
      throw new Gcode3mfError(`No se puede interpretar la plantilla de esta impresora: ${err.message}`);
    }
    const a = findBlock(s, g, es + 1, ee);
    if ('diff' in a) {
      // Se informa de la candidata que más lejos llegó.
      if (a.line > bestLine) {
        bestLine = a.line;
        lastDiff = `inicio: ${a.diff}`;
      }
      continue;
    }
    const b = findBlock(e, g, a.last + 1, ee);
    if ('diff' in b) {
      bestLine = Infinity;
      lastDiff = `final: ${b.diff}`;
      continue;
    }
    const found: Found = { ctx, start: a, nStart: s.length, end: b, nEnd: e.length, assignment };
    if (!hit) {
      hit = found;
      if (!layerUsesNozzle) return hit; // sin dependencia de la boquilla, la primera que cuadra basta
      continue;
    }
    // Otra candidata también reproduce el inicio y el final: con otra boquilla, el cambio de capa diría otra cosa.
    if (assignment.nozzleId !== hit.assignment.nozzleId)
      return 'el inicio y el final se reproducen con más de una boquilla y el cambio de capa depende de current_nozzle_id: no se sabe con cuál se imprimió';
  }
  return hit ?? lastDiff;
  };
  let first = attempt(baseCtx, false);
  const freshRetraction = baseCtx.get('retraction_length');
  if (typeof first === 'string' && machineRetraction && freshRetraction && machineRetraction !== freshRetraction) {
    // El que cuadre se queda en baseCtx, que es con lo que se escriben el inicio y el final de la placa.
    baseCtx.set('retraction_length', machineRetraction);
    const again = attempt(baseCtx, true);
    if (typeof again !== 'string') first = again;
    else baseCtx.set('retraction_length', freshRetraction);
  }
  if (typeof first === 'string') {
    // Diagnóstico, sin generar: ¿se reproduce el archivo cambiando UNA variable de las que la herramienta calcula por su
    // cuenta? Si es así, la regla de esa variable está mal para este archivo; se dice cuál para poder corregirla.
    // No se genera con el valor supuesto: la placa podría necesitar otro (depende de cosas que no se ven en la pieza).
    const fixes: string[] = [];
    for (const [name, value] of derivedGuesses(config, baseCtx)) {
      const trial: Context = new Map(baseCtx);
      trial.set(name, value);
      if (typeof attempt(trial, true) !== 'string') fixes.push(`${name} = ${value.v}`);
    }
    const hint = fixes.length === 0 ? '' : fixes.length === 1
      ? ` Diagnóstico: la herramienta calcula mal «${fixes[0].split(' = ')[0]}»; con ${fixes[0]} tu archivo se reproduce. Avisa del caso con este mensaje para corregir la regla.`
      : ` Diagnóstico: tu archivo se reproduce con cualquiera de estos valores, distintos de los que calcula la herramienta: ${fixes.join('; ')}. Avisa del caso con este mensaje para corregir la regla.`;
    throw new Gcode3mfError(`Autocomprobación fallida: al reinterpretar la plantilla no sale el G-code del archivo (${first}). No se puede usar.${hint}`);
  }
  const found: Found = first;

  // Cambio de capa: la primera capa de la pieza original.
  const layerCtx: Context = new Map(found.ctx);
  layerCtx.set('layer_num', int(0));
  const z1 = Number(/^; Z_HEIGHT: ([\d.]+)/.exec(g[cl + 1] ?? '')?.[1]);
  if (Number.isFinite(z1)) layerCtx.set('layer_z', dbl(z1));
  let layerLines: string[];
  try {
    layerLines = lines(expandTemplate(layerTpl, layerCtx, ev));
  } catch (err) {
    if (err instanceof TemplateError) throw new Gcode3mfError(`No se puede interpretar el cambio de capa de la plantilla: ${err.message}`);
    throw err;
  }
  const lc = findBlock(layerLines, g, cl, Math.min(ee, cl + 40));
  if ('diff' in lc) throw new Gcode3mfError(`Autocomprobación fallida en el cambio de capa (${lc.diff}).`);

  const startFirst = found.start.at;
  const startLast = found.start.last;
  const endFirst = found.end.at;
  const endLast = found.end.last;
  // Lo que rodea al inicio y al final se copia tal cual y queda fuera del validador: un movimiento
  // ahí es de la pieza original (visto en una H2D: «G1 Z.6 F30000»), así que no se copia.
  const isMove = (l: string) => /^\s*G[0-3]\b/.test(l);
  const keep = (a: number, b: number) => g.slice(a, b).filter((l) => !isProgress(l) && !isMove(l));
  const preStart = g.slice(es + 1, startFirst).filter((l) => !isMove(l)); // conserva "M73 P0 R.."; se reescribe al ensamblar
  const postStart = keep(startLast + 1, cl);
  let p = endFirst;
  while (p - 1 > cl && !/^(G[0-3]\b|; (SKIPPABLE_END|WIPE_END|CHANGE_LAYER))/.test(g[p - 1])) p--;
  const preEnd = keep(p, endFirst);
  const postEnd = g.slice(endLast + 1, ee).filter((l) => !isMove(l));

  // La placa solo imprime con `filament`: cámara, vitrificación y «todo Bambu» se recalculan con él solo
  // (con PLA no se hereda la cámara de un ASA de la pieza original). El conjunto original solo servía para la autocomprobación.
  derivedStatic(machine, baseCtx, filament, [filament]);
  const onlyOne = ' Lamina la pieza solo con el filamento que vas a calibrar.';
  // Lo copiado tal cual (fuera de las plantillas) no se recalcula: una cámara puesta por otro filamento de la pieza
  // (Orca y Bambu Studio con otras marcas escriben «M191 S..» antes del inicio, GCode.cpp) no puede llegar a la placa.
  if (used.length > 1) {
    const own = Number(baseCtx.get('overall_chamber_temperature')?.v ?? 0);
    for (const l of [...preStart, ...postStart, ...preEnd, ...postEnd]) {
      const s = /^\s*M1[49]1\b[^;]*\bS(\d+(?:\.\d+)?)/.exec(l);
      if (s && Number(s[1]) > 0 && Number(s[1]) !== own)
        throw new Gcode3mfError(`La pieza original pone la cámara a ${s[1]} °C por otro de sus filamentos («${l.trim()}»); la placa no puede heredarlo.${onlyOne}`);
    }
  }
  // Con dos boquillas, lo copiado tal cual no puede cambiar de herramienta ni calentar una boquilla por su número.
  if (nExtruders >= 2) {
    const l = [...preStart, ...postStart, ...preEnd, ...postEnd].find((x) => /^\s*(T\d|M62[01]\b|M10[49]\b[^;]*T)/.test(x));
    if (l !== undefined) throw new Gcode3mfError(`Alrededor del inicio o del final hay una orden que puede actuar sobre la otra boquilla («${l.trim()}»); la placa no puede heredarla.${onlyOne}`);
  }
  // Variables de geometría fuera del contexto base; las de filamento, dentro.
  assignmentCtx(baseCtx, found.assignment);
  // Con los valores nuevos la plantilla puede tomar otra rama: se comprueba aquí que sigue siendo interpretable,
  // el cambio de capa en todas las capas que puede tener una placa (una rama puede abrirse en una capa concreta).
  try {
    const plateCtx = geometryCtx(baseCtx, { printMin, printSize, maxZ, totalLayers, firstLayerH: origFirstH });
    for (const t of [startTpl, endTpl]) expandTemplate(t, plateCtx, ev);
    // Capas de la placa: altura de capa = boquilla/2 (plan.ts), como mucho hasta la altura imprimible.
    const h = need(config, 'nozzle_diameter') / 2;
    if (!(h >= 0.05 && h <= 1)) throw new Gcode3mfError('La plantilla trae un nozzle_diameter fuera de rango (0,1 a 2 mm).');
    const maxLayers = Math.ceil((numAt(config, 'printable_height') ?? 0) / h) + 1;
    if (!(maxLayers <= MAX_LAYERS) || totalLayers > MAX_LAYERS) throw new Gcode3mfError(`La plantilla trae demasiadas capas (más de ${MAX_LAYERS}): revisa printable_height y el número de capas.`);
    for (let n = 0; n < Math.max(totalLayers, maxLayers); n++) {
      plateCtx.set('layer_num', int(n));
      plateCtx.set('layer_z', dbl(round(h + n * h, 3)));
      expandTemplate(layerTpl, plateCtx, ev);
    }
  } catch (err) {
    if (err instanceof TemplateError) throw new Gcode3mfError(`No se puede interpretar la plantilla con solo el filamento de la placa: ${err.message}.${onlyOne}`);
    throw err;
  }

  const nozzle = need(config, 'nozzle_diameter');
  const printer = printerFromConfig(machine, modelId, nozzle, filament);

  return {
    entries,
    config: machine,
    printer,
    printerModelId: modelId,
    nozzle,
    ...(sliced.extruder === null ? {} : { head: sliced.extruder + 1 }),
    material: materialFromConfig(config, filament),
    filament,
    baseCtx,
    headerLines: header,
    configBlock: g.slice(cs, ce + 1),
    preStart,
    postStart,
    preEnd,
    postEnd,
    initialAccel: numAt(machine, 'initial_layer_acceleration'),
    check: {
      startLines: found.nStart,
      endLines: found.nEnd,
      layerChangeLines: layerLines.length,
      md5Ok: checkMd5(entries).ok,
      producer: (header.find((l) => /generated by|BambuStudio|OrcaSlicer/.test(l)) ?? '(desconocido)').slice(0, 200),
    },
  };
}

export const hms = (s: number): string => {
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (h > 0 || m > 0) parts.push(`${m}m`);
  parts.push(`${t % 60}s`);
  return parts.join(' ');
};

/**
 * Tiempo de un movimiento del cuerpo. Fuera del cuerpo (inicio y fin de máquina) las posiciones
 * no se conocen: contarlos daba NaN, que acababa en los metadatos y en las líneas M73.
 */
function segmentTime(s: Segment): number {
  if (!s.inBody || !(s.f > 0)) return 0;
  const v = s.f / 60;
  const d = s.kind === 'retract' || s.kind === 'unretract' ? Math.abs(s.e) : s.kind === 'z' ? Math.abs(s.z1 - s.z0) : Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
  return Number.isFinite(d) ? d / v : 0;
}

/** Sustituye cada marca de progreso por `stamp(porcentaje, minutos restantes)`. */
export function stampProgress(gcode: string, segments: Segment[], stamp: (pct: number, minLeft: number) => string): { lines: string[]; totalS: number; firstLayerS: number } {
  const times = segments.map((s) => ({ line: s.line, t: segmentTime(s) }));
  const totalS = times.reduce((a, s) => a + s.t, 0);
  let acc = 0;
  let k = 0;
  let marks = 0;
  let firstLayerS = 0;
  const lines = gcode.split('\n').map((l, i) => {
    if (l !== PROGRESS_MARK) return l;
    while (k < times.length && times[k].line < i + 1) acc += times[k++].t;
    // La segunda marca es el inicio de la segunda capa: hasta ahí, el tiempo de la primera.
    if (++marks === 2) firstLayerS = acc;
    return stamp(Math.min(99, Math.floor((100 * acc) / Math.max(1, totalS))), Math.ceil((totalS - acc) / 60));
  });
  return { lines, totalS, firstLayerS };
}

export interface BambuResult extends GenerateResult {
  validation: ValidationResult;
  /** El .gcode.3mf; null si la validación ha fallado. */
  file: Uint8Array | null;
  md5: string | null;
}

export type BambuOptions = Omit<CalibInput, 'printer' | 'material' | 'nozzle' | 'head' | 'flavor'>;

/** Genera la placa de calibración con el inicio, el fin y la configuración de la plantilla. */
export function generateBambu(tpl: BambuTemplate, opts: BambuOptions = {}): BambuResult {
  // K fuera de los chevrons: el del filamento si la plantilla lo trae activado; si no, su valor por defecto.
  const kOn = numAt(tpl.config, 'enable_pressure_advance', tpl.filament) === 1;
  const defaultPA = opts.defaultPA ?? numAt(tpl.config, 'pressure_advance', tpl.filament) ?? undefined;
  const plan: Plan = resolvePlan({ ...opts, defaultPA, printer: tpl.printer, material: tpl.material, nozzle: tpl.nozzle, head: tpl.head, flavor: 'bambu' });
  const warnings: Warning[] = plan.warnings;
  if (!kOn && opts.defaultPA === undefined)
    warnings.push({ code: 'default-k', message: `Parches, barras y torre se imprimen con K = ${plan.defaultPA}: es un valor por defecto, no el calibrado para este filamento (SIN VERIFICAR su efecto en la lectura).` });
  warnings.push({ code: 'no-timelapse', message: 'El archivo no incluye el G-code de timelapse: lánzalo con el timelapse desactivado.' });
  warnings.push({ code: 'disable-flow-cali', message: 'Lánzalo con «Flow Dynamics Calibration» desmarcada, para que la impresora no sustituya los valores de K de la prueba.' });

  const F = plateFootprint(plan);
  const bed = tpl.printer.bed;
  const x0 = Math.max(bed.x0, F.x0 - MESH_MARGIN);
  const y0 = Math.max(bed.y0, F.y0 - MESH_MARGIN);
  const x1 = Math.min(bed.x1, F.x1 + MESH_MARGIN);
  const y1 = Math.min(bed.y1, F.y1 + MESH_MARGIN);
  const total = countLayers(plan);
  const h1 = plan.firstLayerH;
  const maxZ = plateHeight(plan);
  const ctx = geometryCtx(tpl.baseCtx, {
    firstLayerH: h1,
    printMin: [round(x0, 3), round(y0, 3)],
    printSize: [round(x1 - x0, 3), round(y1 - y0, 3)],
    maxZ,
    totalLayers: total,
  });

  const ev = { currentExtruder: tpl.filament };
  const startLines = lines(expandTemplate(String(tpl.config.machine_start_gcode), ctx, ev));
  const endLines = lines(expandTemplate(String(tpl.config.machine_end_gcode), ctx, ev));
  const layerTpl = String(tpl.config.layer_change_gcode);
  warnings.push(...inheritedWarnings([...tpl.preStart, ...startLines, ...tpl.postStart]));
  if (auxFanIgnored(tpl.config, tpl.filament, layerTpl))
    warnings.push({ code: 'aux-fan', message: 'Tu perfil usa el ventilador auxiliar y la placa no lo enciende (no sabe reproducir sus ajustes): se calibra con menos refrigeración que al imprimir.' });

  const header = tpl.headerLines
    .filter((l) => !/estimated first layer printing time/.test(l))
    .map((l) => {
      if (/^; model printing time:/.test(l)) return '; model printing time: @@TIME@@; total estimated time: @@TIME@@';
      if (/^; total layer number:/.test(l)) return `; total layer number: ${total}`;
      if (/^; max_z_height:/.test(l)) return `; max_z_height: ${maxZ.toFixed(2)}`;
      return l;
    });

  // Aceleración propia de un tipo de trazo, recortada a la máxima de la máquina (GCodeWriter.cpp:288-295); null si no cambia nada.
  const roleAccel = (key: string): string | null => {
    const own = numAt(tpl.config, key);
    // Sin aceleración por defecto (`default_acceleration` = 0) no habría con qué restaurar la de la placa después.
    if (own === null || own <= 0 || !(tpl.printer.accel > 0)) return null;
    const a = Math.min(own, numAt(tpl.config, 'machine_max_acceleration_extruding') ?? Infinity);
    return a === tpl.printer.accel ? null : `M204 S${Math.round(a)}`;
  };

  const dialect: Dialect = {
    header: [
      '; HEADER_BLOCK_START',
      ...header,
      '; cuerpo sustituido por bambu-filament-calibrator (placa de calibración en matriz); inicio, fin y configuración de la plantilla' + versionTag(opts.version),
      '; HEADER_BLOCK_END',
      '',
      ...tpl.configBlock,
      '',
      '; EXECUTABLE_BLOCK_START',
      ...tpl.preStart.map((l) => (isProgress(l) ? 'M73 P0 R@@MIN@@' : l)),
      ...startLines,
      ...tpl.postStart,
    ],
    layerChange: (index, z, h) => {
      const c: Context = new Map(ctx);
      c.set('layer_num', int(index));
      c.set('layer_z', dbl(z));
      return ['; CHANGE_LAYER', `; Z_HEIGHT: ${num(z)}`, `; LAYER_HEIGHT: ${num(h)}`, ...lines(expandTemplate(layerTpl, c, ev)), PROGRESS_MARK];
    },
    // Ventilador de pieza: "M106 S<0-255>", como en el G-code real de la plantilla.
    fan: (pct) => `M106 S${Math.round((Math.max(0, Math.min(100, pct)) / 100) * 255)}`,
    // Aceleración: "M204 S<mm/s²>", como en el G-code real de la plantilla.
    accel: (first) => {
      // Con initial_layer_acceleration 0, Bambu Studio no fija la de la primera capa y usa la de cada rol o la por defecto
      // (GCode.cpp:5157-5162 y :7540-7562 de BS-2273): aquí, la por defecto.
      const a = first && tpl.initialAccel ? tpl.initialAccel : tpl.printer.accel;
      return a !== null && a > 0 ? `M204 S${Math.round(a)}` : null;
    },
    // Chevrons de K: Bambu Studio les da la aceleración de la pared exterior (GCode.cpp:7550-7554). La K óptima depende de
    // la aceleración con la que se mide.
    chevronAccel: () => roleAccel('outer_wall_acceleration'),
    // La torre se rotula «Inner wall»: fuera de la primera capa lleva su aceleración (GCode.cpp:7557-7558).
    towerAccel: () => roleAccel('inner_wall_acceleration'),
    auxFan: auxFanOf(tpl.config, tpl.filament, layerTpl),
    // Tipo de trazo de cada elemento. Sin estas marcas Bambu Studio lo trata todo como G-code
    // personalizado: lo dibuja plano y lo cuenta como preparación. Nombres vistos en un archivo real.
    feature: (type) => [`; FEATURE: ${FEATURES[type] ?? 'Outer wall'}`, `; LINE_WIDTH: ${num(plan.lineW)}`],
    finalLift: false,
    footer: () => [...tpl.preEnd, ...endLines, ...tpl.postEnd, '; EXECUTABLE_BLOCK_END'],
  };

  const res = generateFromPlan(plan, dialect);
  const vctx = { printer: tpl.printer, material: tpl.material, firstLayerH: h1, safeStartZ: SAFE_Z };

  // Pasada de tiempos: progreso M73 en cada cambio de capa y duración en la cabecera.
  const timing = validateGcode(res.gcode, vctx);
  const { lines: stamped, totalS, firstLayerS } = stampProgress(res.gcode, timing.segments, (pct, min) => `M73 P${pct} R${min}`);
  const gcode = stamped.map((l) => (l.includes('@@') ? l.replace(/@@TIME@@/g, hms(totalS)).replace('@@MIN@@', String(Math.ceil(totalS / 60))) : l)).join('\n');
  const validation = validateGcode(gcode, vctx);

  let file: Uint8Array | null = null;
  let md5: string | null = null;
  if (validation.ok) {
    const entries: Entries = { ...tpl.entries };
    entries[GCODE_PATH] = strToU8(gcode);

    const usedM = validation.stats.filamentMm / 1000;
    const density = need(tpl.config, 'filament_density', tpl.filament);
    const grams = (validation.stats.filamentMm * Math.PI * (tpl.material.filamentDiameter / 2) ** 2 * density) / 1000;
    // Si la pieza original usó las dos boquillas, la placa declara solo la que imprime.
    const group = new RegExp(`<filament id="${tpl.filament + 1}"[^>]*\\bgroup_id="(\\d+)"`).exec(text(tpl.entries, SLICE_INFO_PATH))?.[1];
    entries[SLICE_INFO_PATH] = strToU8(
      text(tpl.entries, SLICE_INFO_PATH)
        .split(/\r?\n/)
        .filter((l) => group === undefined || !/^\s*<nozzle /.test(l) || l.includes(`<nozzle id="${group}"`))
        // Se conservan los mismos elementos que escribe el laminador (un objeto, el tiempo de primera
        // capa): un envío por la nube de Bambu sin ellos fue rechazado con HTTP 400. Causa SIN VERIFICAR.
        .filter((l, i, all) => !/^\s*<warning /.test(l) && (!/^\s*<object /.test(l) || all.findIndex((x) => /^\s*<object /.test(x)) === i))
        // Solo se usa un filamento: si la pieza original usó varios, se queda el que imprime.
        .filter((l, _i, all) => !/^\s*<filament /.test(l) || l.includes(`<filament id="${tpl.filament + 1}"`) || !all.some((x) => x.includes(`<filament id="${tpl.filament + 1}"`)))
        .map((l) =>
          l
            .replace(/^(\s*)<object .*$/, '$1<object identify_id="1" name="placa de calibracion" skipped="false" />')
            .replace(/(key="first_layer_time" value=")[^"]*/, `$1${firstLayerS.toFixed(6)}`)
            .replace(/(key="prediction" value=")[^"]*/, `$1${Math.round(totalS)}`)
            .replace(/(key="weight" value=")[^"]*/, `$1${grams.toFixed(2)}`)
            .replace(/(used_m=")[^"]*/, `$1${usedM.toFixed(2)}`)
            .replace(/(used_g=")[^"]*/, `$1${grams.toFixed(2)}`)
            .replace(/(layer_ranges=")[^"]*/, `$10 ${total - 1}`),
        )
        .join('\n'),
    );

    const plate = JSON.parse(text(tpl.entries, PLATE_JSON_PATH)) as Record<string, unknown>;
    const bbox = [F.x0, F.y0, F.x1, F.y1].map((v) => round(v, 3));
    plate.bbox_all = bbox;
    plate.bbox_objects = [{ area: round((F.x1 - F.x0) * (F.y1 - F.y0), 2), bbox, id: 1, layer_height: plan.layerH, name: 'placa de calibracion' }];
    plate.first_layer_time = round(firstLayerS, 3);
    entries[PLATE_JSON_PATH] = strToU8(JSON.stringify(plate));

    const big = renderThumbnail(validation.segments, tpl.printer, 512);
    const small = renderThumbnail(validation.segments, tpl.printer, 128);
    for (const path of Object.keys(entries)) {
      if (!path.endsWith('.png')) continue;
      if (/pick_\d+\.png$/.test(path)) entries[path] = renderThumbnail([], tpl.printer, 128, true);
      else entries[path] = /_small\.png$/.test(path) ? small : big;
    }

    file = packEntries(entries);
    md5 = checkMd5(readEntries(file)).actual;
  }

  return { ...res, gcode, warnings, validation, file, md5 };
}

/** Comprueba un .gcode.3mf terminado: estructura, MD5 y simulación del G-code. */
export function verifyFile(file: Uint8Array, printer: PrinterDef, material: MaterialDef, firstLayerH: number): { structure: string[]; md5Ok: boolean; validation: ValidationResult } {
  const e = readEntries(file);
  return {
    structure: checkStructure(e),
    md5Ok: checkMd5(e).ok,
    validation: validateGcode(text(e, GCODE_PATH), { printer, material, firstLayerH, safeStartZ: SAFE_Z }),
  };
}
