import { TESTS, type CalibInput, type Layout, type MaterialDef, type Plan, type PrinterDef, type Rect, type Speeds, type TestId, type Warning } from './types.ts';
import { inflate, rectContains, rectsOverlap, round } from './geom.ts';
import { chevronSpan, DIGIT_GAP, textWidth } from './elements.ts';
import { encodeLink, linkUrl, plateNumber } from './link.ts';
import { bandLayersOf, bandsThatFit, BASE_BRIM, TOWER_D, TOWER_MAX_H, TOWER_W } from './tower.ts';

/* Medidas fijas de la placa, mm (docs/DISEÑO_PLACA.md). */
export const LANE_W = 16;
export const LABEL_H = 5;
/** Franja delantera con las siglas de cada bloque (t, FL, PA, CA). */
export const HEADER_H = 5;
/** Hueco entre filas, sin contar las etiquetas (LABEL_H): entre una temperatura y la siguiente quedan LABEL_H + ROW_GAP = 14 mm (decisión del usuario, elegida con una comparación de 10, 12 y 14 mm; antes 10). */
export const ROW_GAP = 9;
export const PATCH_W = 13;
export const PATCH_GAP = 3;
export const GROUP_GAP = 5;
export const BAR_W = 4;
/** El encargo pedía 2,5; con 3,5 las etiquetas de dos cifras no se tocan. */
export const BAR_GAP = 3.5;
export const CHEVRON_GAP = 2;
export const TOWER_GAP = 8;
/* Bloque de la torre, de delante atrás: rótulos (LABEL_H), carril de purga, hueco y base con los pilares. El carril va
 * delante y no al lado para que la torre quepa a la derecha de las filas (con el carril al lado, en la P1S no cabía). */
export const TOWER_LANE_H = 16;
export const TOWER_LANE_GAP = 2;
export const TOWER_BLOCK_W = TOWER_W + 2 * BASE_BRIM;
export const TOWER_BLOCK_D = LABEL_H + TOWER_LANE_H + TOWER_LANE_GAP + TOWER_D + 2 * BASE_BRIM;
export const ELEM_H_MIN = 16;
export const ELEM_H_MAX = 30;
export const FLOW_LAYERS = 5;
export const PA_LAYERS = 4;
export const VOL_LAYERS = 4;
/** Ancho de las líneas de la prueba de caudal, en diámetros de boquilla. */
export const VOL_LINE_FACTOR = 1.25;
/** Fracción mínima de cada línea de caudal que debe ir a velocidad de crucero. */
export const MIN_CRUISE = 0.5;

/**
 * Ancho real de las líneas de caudal: el más cercano a 1,25 × boquilla que llena la barra
 * con un número entero de líneas. La velocidad de cada barra se calcula con este ancho.
 */
export function barLineWidth(nozzle: number): number {
  return BAR_W / Math.max(1, Math.round(BAR_W / (VOL_LINE_FACTOR * nozzle)));
}

const MIN_PA = 6;
const MIN_FLOW = 3;
const MIN_VOL = 3;

export class PlanError extends Error {}

/** Cifras del número de placa (link.ts: plateNumber). */
const NUMBER_DIGITS = 8;
/** Aire mínimo entre el número de placa y una sigla, mm: más que entre dos cifras, para que no se lean juntos. */
export const NUMBER_GAP = 3;
/** Entre dos cifras del número, mm entre ejes: con líneas anchas (boquilla 0,6 y 0,8) 1 mm las dejaría casi pegadas. */
export const numberDigitGap = (lineW: number): number => round(Math.max(DIGIT_GAP, lineW + 0.55), 3);

/**
 * Franja delantera de las filas: dónde empieza cada sigla (FL, PA, CA) y el número de placa, en mm desde el borde
 * izquierdo. El número va alineado a la derecha del primer bloque; si no caben los dos, la sigla se corre a la izquierda y
 * el número a la derecha, aunque sobresalga del bloque. Nunca se recorta ni se omite nada: `end` ensancha la placa.
 * `shift` es cuánto hay que correr cada bloque (y los siguientes) para que su sigla no se salga de él: sobre otro bloque se
 * leería como suya. Con un `L` ya corrido vale cero.
 */
export function headerStrip(L: Pick<Layout, 'flowX' | 'paX' | 'barsX'>, paSpan: number, lineW: number): { signs: { text: string; x: number }[]; codeX: number; end: number; shift: Record<'FL' | 'PA' | 'CA', number> } {
  const codeW = textWidth('0'.repeat(NUMBER_DIGITS), numberDigitGap(lineW));
  const blocks = ([['FL', L.flowX, PATCH_W], ['PA', L.paX, paSpan], ['CA', L.barsX, BAR_W]] as const).filter(([, xs]) => xs.length > 0);
  const signs: { text: string; x: number }[] = [];
  let codeX = 0;
  let end = 0;
  let moved = 0;
  const shift = { FL: 0, PA: 0, CA: 0 };
  blocks.forEach(([text, xs, w], i) => {
    const width = xs[xs.length - 1] + w - xs[0];
    const signW = textWidth(text);
    let x = xs[0] + (width - signW) / 2;
    if (i === 0) {
      codeX = xs[0] + width - codeW;
      x = Math.max(xs[0], Math.min(x, codeX - NUMBER_GAP - signW));
      codeX = Math.max(codeX, x + signW + NUMBER_GAP);
      end = codeX + codeW;
    } else {
      const free = x + moved;
      x = Math.max(free, end + NUMBER_GAP);
      moved += Math.max(0, x - free - Math.max(0, width - signW) / 2);
      end = x + signW;
    }
    shift[text] = moved;
    signs.push({ text, x });
  });
  return { signs, codeX, end, shift };
}

/** Caja de todo lo que se imprime, para la zona de nivelado y la caja de la pieza. */
export function plateFootprint(plan: Plan): Rect {
  const L = plan.layout;
  return { x0: L.origin.x, y0: L.origin.y, x1: L.origin.x + L.width, y1: L.origin.y + L.depth };
}

export function defaultTemps(m: MaterialDef, n = 5, step = 5): number[] {
  let hi = m.nozzleTemp + step * Math.floor(n / 2);
  hi = Math.min(hi, m.tempMax);
  let lo = hi - step * (n - 1);
  if (lo < m.tempMin) {
    lo = m.tempMin;
    hi = Math.min(m.tempMax, lo + step * (n - 1));
  }
  const out: number[] = [];
  for (let t = hi; t >= lo - 1e-9; t -= step) out.push(t);
  return out;
}

/** Reparte `n` valores equiespaciados entre el primero y el último de `v`. */
function resample(v: number[], n: number, decimals: number): number[] {
  if (n >= v.length) return v;
  if (n === 1) return [v[Math.floor(v.length / 2)]];
  const a = v[0];
  const b = v[v.length - 1];
  return Array.from({ length: n }, (_, i) => round(a + ((b - a) * i) / (n - 1), decimals));
}

/** Quita valores por los extremos manteniendo el centro. */
function trimEnds(v: number[], n: number): number[] {
  let out = v;
  let left = false;
  while (out.length > n) {
    out = left ? out.slice(1) : out.slice(0, -1);
    left = !left;
  }
  return out;
}

const hasRows = (tests: TestId[]) => tests.some((t) => t !== 'retract');

/** Medidas y posiciones relativas a la esquina de la placa. `place` solo importa si hay filas y torre. */
function measure(p: Plan, place: 'right' | 'behind'): Layout {
  const elemH = p.layout.elemH;
  const on = (t: TestId) => p.tests.includes(t);
  const nF = on('flow') ? p.flowMults.length : 0;
  const nP = on('pa') ? p.paValues.length : 0;
  const nV = on('vol') ? p.volFlows.length : 0;
  const flowX = Array.from({ length: nF }, (_, i) => LANE_W + PATCH_GAP + i * (PATCH_W + PATCH_GAP));
  // Fin de lo ya colocado: cada bloque marcado va tras el anterior, sin hueco por los que faltan.
  let end = nF ? flowX[nF - 1] + PATCH_W : LANE_W;
  const gap = () => (end === LANE_W ? PATCH_GAP : GROUP_GAP);
  const paPitch = p.paWalls * p.lineW * Math.SQRT2 + CHEVRON_GAP;
  const paX0 = end + gap() + p.lineW / 2;
  const paX = Array.from({ length: nP }, (_, i) => paX0 + i * paPitch);
  if (nP) end = paX0 + (nP - 1) * paPitch + chevronSpan(elemH, p.paWalls, p.lineW) + p.lineW / 2;
  const barX0 = end + gap();
  const barsX = Array.from({ length: nV }, (_, i) => barX0 + i * (BAR_W + BAR_GAP));
  if (nV) end = barX0 + nV * BAR_W + (nV - 1) * BAR_GAP;

  const rows = hasRows(p.tests);
  let rowWidth = 0;
  if (rows) {
    const strip = headerStrip({ flowX, paX, barsX }, chevronSpan(elemH, p.paWalls, p.lineW), p.lineW);
    paX.forEach((_, i) => (paX[i] += strip.shift.PA));
    barsX.forEach((_, i) => (barsX[i] += strip.shift.CA));
    rowWidth = Math.max(end + Math.max(strip.shift.PA, strip.shift.CA), strip.end);
  }
  const n = rows ? p.temps.length : 0;
  const rowPitch = LABEL_H + elemH + ROW_GAP;
  const rowsDepth = rows ? HEADER_H + n * (LABEL_H + elemH) + (n - 1) * ROW_GAP : 0;

  let width = rowWidth;
  let depth = rowsDepth;
  const towers: Layout['towers'] = [];
  if (on('retract')) {
    // Esquina del bloque de la torre: a la derecha de las filas y centrado en Y, o detrás de ellas. Sin filas, delante
    // queda la franja del número de placa.
    let bx = 0;
    let by = HEADER_H;
    if (rows && place === 'right') {
      bx = rowWidth + TOWER_GAP;
      by = Math.max(0, (rowsDepth - TOWER_BLOCK_D) / 2);
    } else if (rows) by = rowsDepth + TOWER_GAP;
    width = Math.max(width, bx + TOWER_BLOCK_W);
    depth = Math.max(depth, by + TOWER_BLOCK_D);
    towers.push({ x: bx + BASE_BRIM, y: by + LABEL_H + TOWER_LANE_H + TOWER_LANE_GAP + BASE_BRIM });
  }
  return { origin: { x: 0, y: 0 }, width, depth, rowWidth, elemH, rowPitch, purgeX: 0, flowX, paX, barsX, towerPlace: rows ? place : 'right', towers };
}

/** Busca dónde colocar un rectángulo w×d: centrado si se puede; si no, lo más cerca del centro. */
export function findPosition(bed: Rect, exclude: Rect[], margin: number, w: number, d: number, clearance = 2): { x: number; y: number } | null {
  const area: Rect = { x0: bed.x0 + margin, y0: bed.y0 + margin, x1: bed.x1 - margin, y1: bed.y1 - margin };
  if (w > area.x1 - area.x0 + 1e-9 || d > area.y1 - area.y0 + 1e-9) return null;
  const ok = (x: number, y: number) => {
    const r: Rect = { x0: x, y0: y, x1: x + w, y1: y + d };
    return rectContains(area, r) && !exclude.some((e) => rectsOverlap(r, inflate(e, clearance)));
  };
  const cx = round((bed.x0 + bed.x1) / 2 - w / 2, 3);
  const cy = round((bed.y0 + bed.y1) / 2 - d / 2, 3);
  if (ok(cx, cy)) return { x: cx, y: cy };
  let best: { x: number; y: number } | null = null;
  let bestDist = Infinity;
  const step = 1;
  for (let y = area.y0; y <= area.y1 - d + 1e-9; y += step) {
    for (let x = area.x0; x <= area.x1 - w + 1e-9; x += step) {
      if (!ok(x, y)) continue;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: round(x, 3), y: round(y, 3) };
      }
    }
  }
  return best;
}

/** Retracción del perfil para esta boquilla; sin ella, 0,8 mm escalados por boquilla (SIN VERIFICAR). */
export const profileRetract = (printer: PrinterDef, nozzle: number): number => printer.retraction[String(nozzle)] ?? round(0.8 * (nozzle / 0.4), 2);
/** Tope de retracción contra errores de tecleo: 4 veces la del perfil (cifra sin dato detrás, SIN VERIFICAR). */
export const retractLimit = (printer: PrinterDef, nozzle: number): number => round(4 * profileRetract(printer, nozzle), 2);
/** Tope del caudal contra errores de tecleo: el doble del máximo del filamento (cifra elegida por el usuario, SIN VERIFICAR). */
export const flowLimit = (material: MaterialDef): number => round(2 * material.maxVolumetric, 2);

const BASE_SPEEDS: Speeds = { firstLayer: 40, normal: 80, travel: 250, pa: 120, purge: 20, z: 12 };

function checkList(name: string, v: number[], min: number): void {
  if (v.length < min) throw new PlanError(`"${name}" necesita al menos ${min} valor(es)`);
  if (v.some((x) => !Number.isFinite(x) || x < 0)) throw new PlanError(`"${name}" contiene valores no válidos`);
}

export function resolvePlan(input: CalibInput): Plan {
  const { printer, material, nozzle } = input;
  const warnings: Warning[] = [];
  const warn = (code: string, message: string) => warnings.push({ code, message });

  if (!(nozzle > 0)) throw new PlanError('Diámetro de boquilla no válido');
  const lineW = round(1.125 * nozzle, 3);
  const layerH = round(nozzle / 2, 3);
  const firstLayerH = layerH;

  const retractLen = profileRetract(printer, nozzle);
  if (printer.retraction[String(nozzle)] === undefined) {
    warn('retraction-unverified', `Sin retracción de perfil para boquilla ${nozzle}; se usa ${retractLen} mm (SIN VERIFICAR).`);
  }

  const wanted = input.tests ?? [...TESTS];
  if (wanted.length === 0 || wanted.some((t) => !TESTS.includes(t))) throw new PlanError('Elige al menos una prueba: flujo, K, caudal o retracción.');
  const tests = TESTS.filter((t) => wanted.includes(t));
  const on = (t: TestId) => tests.includes(t);

  const top = printer.maxNozzleTemp ?? Infinity;
  if (!input.temps && material.tempMin > top)
    throw new PlanError(`El mínimo del filamento (${material.tempMin} °C) supera el máximo de ${printer.name} (${top} °C): no hay temperaturas que probar.`);
  // La lista por defecto no pasa del máximo de la impresora.
  const temps = [...(input.temps ?? defaultTemps({ ...material, tempMax: Math.min(material.tempMax, top) }))];
  checkList('temps', temps, 1);
  // La orden redondea a entero y la hoja no: con decimales saldrían filas iguales rotuladas como distintas.
  if (temps.some((t) => !Number.isInteger(t))) throw new PlanError('Las temperaturas deben ser números enteros.');
  const towerTemp = on('retract') ? (input.towerTemp ?? temps[0]) : null;
  if (towerTemp !== null && !temps.includes(towerTemp)) throw new PlanError(`La temperatura de la torre (${towerTemp} °C) no está en la lista de temperaturas.`);
  for (const t of temps) {
    // Sin máximo oficial de la impresora no hay otro tope: un «2600» por «260» saldría tal cual.
    if (printer.maxNozzleTemp === null && t > material.tempMax)
      throw new PlanError(`${t} °C supera el máximo del filamento (${material.tempMax} °C) y no se conoce el máximo de ${printer.name}: no se genera.`);
    if (t < material.tempMin || t > material.tempMax)
      warn('temp-out-of-range', `${t} °C está fuera del rango del material (${material.tempMin}-${material.tempMax} °C).`);
    if (printer.maxNozzleTemp !== null && t > printer.maxNozzleTemp)
      warn('temp-over-printer', `${t} °C supera el máximo de la impresora (${printer.maxNozzleTemp} °C).`);
  }
  if (printer.maxNozzleTemp === null)
    warn('nozzle-limit-unverified', `Temperatura máxima de boquilla de ${printer.name} SIN VERIFICAR: no se puede comprobar ese límite.`);
  if (printer.maxBedTemp === null)
    warn('bed-limit-unverified', `Temperatura máxima de cama de ${printer.name} SIN VERIFICAR: no se puede comprobar ese límite.`);
  if (printer.maxBedTemp !== null && material.bedTemp > printer.maxBedTemp)
    warn('bed-over-printer', `${material.name} pide la cama a ${material.bedTemp} °C y ${printer.name} llega a ${printer.maxBedTemp} °C: el validador bloqueará la descarga.`);
  if (material.needsHardened) warn('needs-hardened', `${material.name} pide boquilla endurecida (required_nozzle_HRC).`);

  let flowMults = [...(input.flowMults ?? [0.92, 0.96, 1.0, 1.04, 1.08])];
  let paValues = [
    ...(input.paValues ??
      Array.from({ length: 11 }, (_, i) => round(i * (printer.extruder === 'bowden' ? 0.05 : 0.005), 4))),
  ];
  const M = material.maxVolumetric;
  let volFlows = [...(input.volFlows ?? [0.5, 0.7, 0.9, 1.1, 1.3].map((k) => round(M * k, M < 10 ? 1 : 0)))];
  // Ocho valores regulares en pasos de un cuarto de la retracción del perfil (0,2-1,6 mm con 0,8; en Bowden, su escala).
  // Se redondea cada valor y no el paso: así el cuarto es exactamente el del perfil.
  const series = () => [...new Set(Array.from({ length: 8 }, (_, i) => round(((i + 1) * retractLen) / 4, 2)))];
  const retractLens = [...(input.retractLens ?? (retractLen > 0 ? series() : [retractLen]))];
  checkList('flowMults', flowMults, 1);
  checkList('paValues', paValues, 1);
  checkList('volFlows', volFlows, 1);
  checkList('retractLens', retractLens, 1);
  if (flowMults.some((f) => f < 0.5 || f > 1.5)) throw new PlanError('Multiplicadores de flujo fuera de 0,5-1,5');
  if (volFlows.some((q) => q <= 0)) throw new PlanError('Los caudales deben ser mayores que 0');
  // Topes contra errores de tecleo («8» de más). Cifras elegidas sin dato detrás (SIN VERIFICAR): la retracción,
  // hasta 4 veces la del perfil; K, hasta 2 (los valores habituales van de 0,02 a 1,5); el caudal,
  // hasta el doble del máximo del filamento: el recorte al hotend solo existe si se conoce su ficha.
  const maxRetract = retractLimit(printer, nozzle);
  if (retractLens.some((r) => r > maxRetract))
    throw new PlanError(`Retracción de más de ${maxRetract} mm (4 veces la del perfil, ${retractLen} mm): revisa el valor; no se genera.`);
  const maxFlow = flowLimit(material);
  if (volFlows.some((q) => q > maxFlow))
    throw new PlanError(`Caudal de más de ${maxFlow} mm³/s (el doble del máximo del filamento, ${M} mm³/s): revisa el valor; no se genera.`);
  if (paValues.some((k) => k > 2)) throw new PlanError('Valores de K mayores que 2: revisa el valor; no se genera.');
  if (input.defaultPA !== undefined && !(input.defaultPA >= 0 && input.defaultPA <= 2)) throw new PlanError('K de impresión fuera de 0-2: revisa el valor; no se genera.');
  const paWalls = input.paWalls ?? 3;
  if (!Number.isInteger(paWalls) || paWalls < 1 || paWalls > 4) throw new PlanError('paWalls debe estar entre 1 y 4');

  // --- Velocidades, limitadas por la máquina y por el caudal del material ---
  const speeds: Speeds = { ...BASE_SPEEDS, ...input.speeds };
  const capXY = printer.maxSpeedXY;
  // El caudal lo limita el menor de los dos máximos: el del filamento y el del hotend, si se conoce.
  const Mcap = Math.min(M, printer.maxVolumetric ?? M);
  // Los parches de flujo m se imprimen a la misma velocidad con m veces el caudal: el tope cuenta el mayor.
  const capVol = Mcap / (lineW * layerH * Math.max(1, ...(on('flow') ? flowMults : [])));
  for (const k of ['firstLayer', 'normal', 'pa', 'travel'] as const) {
    if (speeds[k] > capXY) {
      warn('speed-clamped', `Velocidad "${k}" recortada de ${speeds[k]} a ${capXY} mm/s (máximo del modelo).`);
      speeds[k] = capXY;
    }
  }
  for (const k of ['firstLayer', 'normal', 'pa'] as const) {
    if (speeds[k] > capVol) {
      const v = Math.floor(capVol);
      warn('speed-clamped-flow', `Velocidad "${k}" recortada de ${speeds[k]} a ${v} mm/s para no superar ${Mcap} mm³/s${Mcap < M ? ' del hotend' : ' del material'}.`);
      speeds[k] = v;
    }
  }
  const purgeW = 2 * nozzle;
  speeds.purge = Math.min(speeds.purge, Math.max(1, Math.floor(Mcap / (purgeW * firstLayerH))));
  speeds.z = Math.min(speeds.z, printer.maxSpeedZ);

  // --- Prueba de caudal ---
  if (printer.maxVolumetric !== null && volFlows.some((q) => q > printer.maxVolumetric!)) {
    if (on('vol')) warn('flow-clamped', `Caudales recortados al máximo del hotend (${printer.maxVolumetric} mm³/s).`);
    volFlows = [...new Set(volFlows.map((q) => Math.min(q, printer.maxVolumetric!)))];
  }
  if (printer.maxVolumetric === null)
    warn('flow-limit-unverified', `Caudal máximo del hotend de ${printer.name} SIN VERIFICAR: no se puede comprobar ese límite.`);
  const barW = barLineWidth(nozzle);
  const speedOf = (q: number) => q / (barW * layerH);
  if (volFlows.some((q) => speedOf(q) > capXY)) {
    const qMax = round(capXY * barW * layerH, 1);
    if (on('vol')) warn('flow-speed-clamped', `Caudales recortados a ${qMax} mm³/s: la velocidad necesaria supera ${capXY} mm/s.`);
    volFlows = [...new Set(volFlows.map((q) => Math.min(q, qMax)))];
  }

  const plan: Plan = {
    printer,
    material,
    nozzle,
    ...(input.head === undefined ? {} : { head: input.head }),
    flavor: input.flavor ?? 'marlin',
    tests,
    towerTemp,
    lineW,
    layerH,
    firstLayerH,
    temps,
    flowMults,
    paValues,
    volFlows,
    retractLens,
    bandLayers: 0,
    paWalls,
    defaultPA: input.defaultPA ?? 0.02,
    retractLen,
    // El laminador resta extruder_offset y esta herramienta no: la placa puede moverse hasta ese valor, y el margen lo cubre dos veces.
    margin: Math.max(input.margin ?? 5, 2 * (printer.extruderOffset ?? 0)),
    speeds,
    volSpeeds: [],
    layout: { elemH: ELEM_H_MIN } as Layout,
    code: '',
    link: null,
    warnings,
  };

  // --- Torre de retracción: bandas de altura fija; si no caben bajo el tope, se quitan por los extremos ---
  // Es lo último que se imprime, así que la altura del cabezal no la limita: solo la altura imprimible y TOWER_MAX_H.
  if (on('retract')) {
    const maxH = Math.min(TOWER_MAX_H, printer.maxZ);
    const fit = bandsThatFit(plan, maxH);
    if (fit < 1) throw new PlanError(`La torre de retracción no cabe en la altura imprimible de ${printer.name} (${printer.maxZ} mm).`);
    if (fit < plan.retractLens.length) {
      warn('retract-trimmed', `La torre se limita a ${maxH} mm de altura: se han dejado ${fit} de ${plan.retractLens.length} bandas de retracción.`);
      plan.retractLens = trimEnds(plan.retractLens, fit);
    }
    plan.bandLayers = bandLayersOf(layerH);
    if (material.cooling === null) warn('tower-cooling-unread', 'El perfil frena las capas cortas, pero no se sabe leer su velocidad mínima: la torre se imprime sin frenar. Vigila que los pilares no se deformen.');
  }

  // --- Altura de fila: que las líneas de caudal alcancen velocidad de crucero ---
  const elemHFor = (flows: number[]) => {
    if (!on('vol')) return { need: 0, elemH: ELEM_H_MIN };
    const vMax = Math.max(...flows.map(speedOf));
    const need = vMax ** 2 / (printer.accel * (1 - MIN_CRUISE)) + barW;
    return { need, elemH: Math.min(ELEM_H_MAX, Math.max(ELEM_H_MIN, Math.ceil(need))) };
  };

  // --- Encaje en la cama, reduciendo si hace falta ---
  const trimmed: string[] = [];
  const availW = printer.bed.x1 - printer.bed.x0 - 2 * plan.margin;
  let placed: Layout | null = null;
  for (let guard = 0; guard < 200 && !placed; guard++) {
    plan.layout.elemH = elemHFor(plan.volFlows).elemH;
    for (const place of ['right', 'behind'] as const) {
      const m = measure(plan, place);
      const pos = findPosition(printer.bed, printer.exclude, plan.margin, m.width, m.depth, Math.max(2, printer.extruderOffset ?? 0));
      if (pos) {
        placed = { ...m, origin: pos, towers: m.towers.map((t) => ({ x: pos.x + t.x, y: pos.y + t.y })) };
        break;
      }
    }
    if (placed) break;

    // «Demasiado ancho» son las filas: quitar columnas las estrecha; si es el fondo, se quitan temperaturas.
    const tooWide = measure(plan, 'behind').rowWidth > availW;
    // Columnas que sobran de cada prueba marcada respecto a su mínimo.
    const slack = [
      on('pa') ? plan.paValues.length - MIN_PA : 0,
      on('flow') ? plan.flowMults.length - MIN_FLOW : 0,
      on('vol') ? plan.volFlows.length - MIN_VOL : 0,
    ];
    const canNarrow = slack.some((x) => x > 0);
    // La que se puede quitar: la última temperatura que no sea la de la torre.
    const drop = hasRows(tests) && plan.temps.length > 1 ? plan.temps.reduce((a, t, i) => (t === towerTemp ? a : i), -1) : -1;
    if ((tooWide || drop < 0) && canNarrow) {
      // Se quita de donde más columnas sobran.
      const which = slack.indexOf(Math.max(...slack));
      // A milésimas, un rango estrecho repite valores: dos chevrons iguales no dicen nada.
      if (which === 0) plan.paValues = [...new Set(resample(plan.paValues, plan.paValues.length - 1, 3))];
      else if (which === 1) plan.flowMults = trimEnds(plan.flowMults, plan.flowMults.length - 1);
      else plan.volFlows = resample(plan.volFlows, plan.volFlows.length - 1, 1);
    } else if (drop >= 0) {
      trimmed.push(`temperatura ${plan.temps[drop]} °C`);
      plan.temps = plan.temps.filter((_, i) => i !== drop);
    } else {
      throw new PlanError(`La placa de calibración no cabe en ${printer.name} ni reducida al mínimo.`);
    }
  }
  if (!placed) throw new PlanError('No se ha encontrado colocación para la placa.');
  plan.layout = placed;

  const base = { flow: flowMults.length, pa: paValues.length, vol: volFlows.length };
  if (plan.flowMults.length < base.flow) trimmed.push(`parches de flujo ${base.flow} → ${plan.flowMults.length}`);
  if (plan.paValues.length < base.pa) trimmed.push(`chevrons de K ${base.pa} → ${plan.paValues.length} (K reubicados a milésimas, igual que sus etiquetas)`);
  if (plan.volFlows.length < base.vol) trimmed.push(`barras de caudal ${base.vol} → ${plan.volFlows.length}`);
  if (on('pa') && new Set(plan.paValues.map((k) => Math.round(k * 1000))).size < plan.paValues.length)
    warn('pa-labels-repeated', 'Hay chevrons de K con el mismo rótulo (se rotula en milésimas): distínguelos por su posición; la hoja trae el valor exacto de cada uno.');
  if (trimmed.length > 0) warn('trimmed', `La matriz no cabía y se ha recortado: ${trimmed.join('; ')}.`);
  if (placed.towerPlace === 'behind' && on('retract')) warn('tower-behind', 'La torre no cabía a la derecha de las filas y se ha colocado detrás.');

  plan.volSpeeds = plan.volFlows.map((q) => round(speedOf(q), 2));
  if (on('vol') && plan.volSpeeds.some((v) => v < 1)) throw new PlanError('Algún caudal es tan bajo que su velocidad queda por debajo de 1 mm/s.');
  const { need, elemH } = elemHFor(plan.volFlows);
  if (elemH > ELEM_H_MIN)
    warn('rows-taller', `Filas alargadas a ${elemH} mm para que la prueba de caudal alcance velocidad de crucero (aceleración supuesta ${printer.accel} mm/s²).`);
  if (need > ELEM_H_MAX)
    warn('no-cruise', `Con ${ELEM_H_MAX} mm de barra los caudales más altos no alcanzan velocidad de crucero al ${MIN_CRUISE * 100} %: su lectura es orientativa.`);

  if (hasRows(tests) && FLOW_LAYERS * layerH > printer.nozzleHeight)
    throw new PlanError('Las filas serían más altas que nozzle_height: el cabezal podría chocar al pasar.');

  // Número y enlace, con los valores finales (ya recortado lo que haya hecho falta).
  const values = { temps: plan.temps, flow: plan.flowMults, pa: plan.paValues, vol: plan.volFlows, retract: plan.retractLens, tests: plan.tests };
  const k = plan.defaultPA;
  plan.code = plateNumber({ ...values, printer: printer.name, material: material.name, nozzle, head: input.head, towerTemp: plan.towerTemp, k });
  const fragment = encodeLink({ ...values, code: plan.code, printer: printer.id, material: material.id, nozzle, k, ...(plan.towerTemp === null ? {} : { towerTemp: plan.towerTemp }) });
  plan.link = fragment && linkUrl(fragment);
  if (!fragment) warn('qr-no-link', 'Algún valor tiene demasiados decimales para el enlace: no habrá código QR en la pantalla ni en la hoja (el número de placa sí va rotulado).');

  return plan;
}
