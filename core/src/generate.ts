import type { CalibInput, GenerateResult, Legend, LegendRow, LegendTower, Plan, Rect, TestId } from './types.ts';
import { GcodeBuilder, type LineStyle } from './builder.ts';
import { chevron, chevronSpan, DIGIT_GAP, label, labelCentered, purge, purgeStart, rectFill, textWidth } from './elements.ts';
import { cmd, FLAVORS } from './flavor.ts';
import { num, round } from './geom.ts';
import { BAR_GAP, BAR_W, barLineWidth, CHEVRON_GAP, FLOW_LAYERS, HEADER_H, headerStrip, LABEL_H, LANE_W, numberDigitGap, PA_LAYERS, PATCH_W, resolvePlan, TOWER_LANE_GAP, TOWER_LANE_H, VOL_LAYERS } from './plan.ts';
import { BASE_BRIM, generateTower, TOWER_W, towerHeight, towerLayerCount } from './tower.ts';

export const BODY_START = '; CALIB_BODY_START';
export const BODY_END = '; CALIB_BODY_END';
/** Z a la que se hace el primer desplazamiento y a la que se aparca la boquilla para esperar temperatura. */
export const SAFE_Z = 3;
/** Capas de una fila: las del bloque marcado más alto; 0 si no hay filas (solo retracción). */
export const rowLayers = (plan: Plan): number =>
  Math.max(0, plan.tests.includes('flow') ? FLOW_LAYERS : 0, plan.tests.includes('pa') ? PA_LAYERS : 0, plan.tests.includes('vol') ? VOL_LAYERS : 0);

/** Número total de «capas» del archivo: las de cada fila más las de la torre. */
export const countLayers = (plan: Plan): number =>
  plan.temps.length * rowLayers(plan) + (plan.tests.includes('retract') ? towerLayerCount(plan, plan.retractLens.length) : 0);

/** « · versión abc1234» para el comentario de cabecera; nada si no hay versión o no es un identificador simple (un salto de línea metería órdenes en el G-code). */
export const versionTag = (v?: string): string => (v && /^[\w.-]{1,40}$/.test(v) ? ` · versión ${v}` : '');

/** Altura de lo más alto de la placa: la torre o una fila, la que sea mayor. */
export const plateHeight = (plan: Plan): number => {
  const rows = rowLayers(plan);
  const row = rows ? plan.firstLayerH + (rows - 1) * plan.layerH : 0;
  return round(Math.max(row, plan.tests.includes('retract') ? towerHeight(plan, plan.retractLens.length) : 0), 3);
};

/**
 * Lo que cambia entre un G-code genérico y uno para una máquina concreta:
 * cabecera con el inicio, cambio de capa, ventilador, aceleración y final.
 */
export interface Dialect {
  /** Todo lo que va antes del cuerpo (incluido el inicio de máquina). */
  header: string[];
  /** Líneas al empezar la capa `index` (base 0, global al archivo). */
  layerChange(index: number, z: number, h: number): string[];
  fan(pct: number): string;
  /** Líneas al empezar un elemento de tipo `type` (purge, label, flow, pa, vol, tower). */
  feature(type: string): string[];
  /** Orden de aceleración para primera capa / resto, o null si no se fija. */
  accel(firstLayer: boolean): string | null;
  /** Aceleración de los chevrons de K fuera de la primera capa, si el laminador usa otra (la de la pared exterior). */
  chevronAccel?(): string | null;
  /** Aceleración de la torre fuera de la primera capa; null o ausente = la general. */
  towerAccel?(): string | null;
  /** Ventilador auxiliar: una orden por ventilador para la capa `layer` (desde 0) de cada fila o torre, y para apagarlos al final. */
  auxFan?: { at(layer: number): string[]; off: string[] };
  /** Retraer y subir tras el cuerpo (el final de Bambu ya lo hace él). */
  finalLift: boolean;
  /** Todo lo que va después del cuerpo. `maxZ` = altura máxima impresa. */
  footer(maxZ: number): string[];
}

export function genericDialect(plan: Plan): Dialect {
  return {
    header: [
      '; bambu-filament-calibrator — placa de calibración en matriz',
      `; impresora=${plan.printer.id} boquilla=${num(plan.nozzle)} material=${plan.material.id} firmware=${plan.flavor}`,
      '; AVISO: inicio y fin GENÉRICOS. NO imprimir este archivo en una impresora Bambu Lab.',
      '; --- INICIO GENÉRICO. NO es el inicio oficial de Bambu Lab. ---',
      'G90',
      'M83',
      cmd.bedNoWait(plan.material.bedTemp),
      cmd.nozzleNoWait(rowLayers(plan) ? plan.temps[0] : plan.towerTemp!),
      'G28',
      cmd.bedWait(plan.material.bedTemp),
    ],
    layerChange: (index, z) => [`; LAYER ${index} z=${z}`],
    fan: FLAVORS[plan.flavor].fan,
    feature: () => [],
    accel: () => null,
    finalLift: true,
    footer: () => ['; --- FIN GENÉRICO ---', 'M104 S0', 'M140 S0', 'M107', 'M84'],
  };
}

const flowLabel = (m: number) => String(Math.round(m * 100));
const paLabel = (k: number) => String(Math.round(k * 1000));
/** Caudal: entero si todos lo son; si no, décimas (×10). */
const volLabeler = (flows: number[]) => {
  const tenths = flows.some((q) => Math.abs(q - Math.round(q)) > 1e-9);
  return { tenths, fn: (q: number) => String(Math.round(tenths ? q * 10 : q)) };
};

/** Cada cuántos chevrons cabe una etiqueta sin pisarse. */
export function paLabelStep(plan: Plan): number {
  const pitch = plan.paWalls * plan.lineW * Math.SQRT2 + CHEVRON_GAP;
  const widest = Math.max(...plan.paValues.map((k) => textWidth(paLabel(k))));
  return Math.max(1, Math.ceil((widest + DIGIT_GAP) / pitch));
}

/** Lo mismo para las barras de caudal: con dos cifras caben todas; con tres (décimas), una de cada dos. */
export function volLabelStep(plan: Plan): number {
  const vol = volLabeler(plan.volFlows);
  const widest = Math.max(...plan.volFlows.map((q) => textWidth(vol.fn(q))));
  return Math.max(1, Math.ceil((widest + DIGIT_GAP) / (BAR_W + BAR_GAP)));
}

export function generateFromPlan(plan: Plan, dialect: Dialect = genericDialect(plan)): GenerateResult {
  const flavor = FLAVORS[plan.flavor];
  const L = plan.layout;
  const b = new GcodeBuilder({
    filamentDiameter: plan.material.filamentDiameter,
    retractLen: plan.retractLen,
    retractSpeed: plan.printer.retractSpeed,
    deretractSpeed: plan.printer.deretractSpeed,
    travelSpeed: plan.speeds.travel,
    zSpeed: plan.speeds.z,
    zHop: plan.printer.zHop,
    minRetractTravel: 2,
    // 1 mm sobre lo ya impreso: margen para esquinas que se levantan (ASA, ABS). Con 0,6 iba justo.
    clearance: 1,
    startZ: SAFE_Z,
  });
  b.onElement = dialect.feature;
  const h1 = plan.firstLayerH;
  const zOf = (i: number) => round(h1 + i * plan.layerH, 3);
  const first: LineStyle = { w: plan.lineW, h: h1, flow: 1, speed: plan.speeds.firstLayer };
  const vol = volLabeler(plan.volFlows);
  const volStep = volLabelStep(plan);
  const labelStep = paLabelStep(plan);
  const paSpan = chevronSpan(L.elemH, plan.paWalls, plan.lineW);
  const barLineW = barLineWidth(plan.nozzle);

  let layerIndex = 0;
  const auxState: string[] = [];
  /** Emite cada orden del ventilador auxiliar solo si cambia, como el laminador. */
  const setAux = (want: string[]) =>
    want.forEach((l, i) => {
      if (l !== auxState[i]) b.raw((auxState[i] = l));
    });
  const beginLayer = (z: number, h: number, layer: number) => {
    const isFirst = layer === 0;
    b.setLayer(z);
    for (const l of dialect.layerChange(layerIndex++, z, h)) b.raw(l);
    // Cada fila y cada torre empiezan en la cama: su capa cuenta desde 0, como layer_id en el laminador.
    if (dialect.auxFan) setAux(dialect.auxFan.at(layer));
    const a = dialect.accel(isFirst);
    if (a) b.raw(a);
  };

  for (const l of dialect.header) b.raw(l);
  b.raw(BODY_START);
  b.raw('G90');
  b.raw('M83');

  const has = (t: TestId) => plan.tests.includes(t);
  const nRowLayers = rowLayers(plan);
  // El K de impresión desde el principio: purga, rótulos y primera capa de la primera fila van antes que el primer chevron.
  for (const l of flavor.setPA(plan.defaultPA)) b.raw(l);

  /** Aparcar sobre el carril, esperar temperatura y purgar. */
  const prime = (lane: Rect, temp: number, id: string) => {
    b.element('purge', id);
    b.raw(dialect.fan(0));
    const style: LineStyle = { w: 2 * plan.nozzle, h: h1, flow: 1, speed: plan.speeds.purge };
    const [px, py] = purgeStart(lane, style);
    b.travel(px, py, { minZ: SAFE_Z });
    b.raw(cmd.nozzleWait(temp, plan.flavor));
    purge(b, lane, style, 4, SAFE_Z);
  };
  /** El número de placa, como elemento propio: es lo que se teclea en la web para volver a ella. */
  const printNumber = (x: number, y: number) => {
    b.element('label', 'plate-no');
    label(b, plan.code, x, y, first, numberDigitGap(plan.lineW));
  };

  const rows: LegendRow[] = [];
  (nRowLayers ? plan.temps : []).forEach((temp, r) => {
    const rowY = L.origin.y + HEADER_H + r * L.rowPitch;
    const elemY = rowY + LABEL_H;
    // Con línea ancha (boquilla 0,8) el rótulo baja lo justo para dejar hasta los chevrons el hueco de la de 0,6 (0,075 mm).
    const labelY = rowY + 0.75 - Math.max(0, plan.lineW - 0.675);
    const ox = L.origin.x;
    const lane: Rect = { x0: ox + L.purgeX, y0: elemY, x1: ox + L.purgeX + LANE_W, y1: elemY + L.elemH };

    b.comment(`ROW ${r} temp=${temp}`);
    for (let layer = 0; layer < nRowLayers; layer++) {
      const z = zOf(layer);
      const isFirst = layer === 0;
      const h = isFirst ? h1 : plan.layerH;
      beginLayer(z, h, layer);
      const speed = isFirst ? plan.speeds.firstLayer : plan.speeds.normal;

      if (isFirst) {
        // 1. Aparcar sobre el carril, esperar temperatura y purgar.
        prime(lane, temp, `r${r}-purge`);

        // 2. Etiquetas de la fila.
        b.element('label', `r${r}-labels`);
        labelCentered(b, String(Math.round(temp)), lane.x0, LANE_W, labelY, first);
        if (has('flow')) plan.flowMults.forEach((m, i) => labelCentered(b, flowLabel(m), ox + L.flowX[i], PATCH_W, labelY, first));
        if (has('pa'))
          plan.paValues.forEach((k, i) => {
            if (i % labelStep === 0) labelCentered(b, paLabel(k), ox + L.paX[i], paSpan, labelY, first);
          });
        if (has('vol'))
          plan.volFlows.forEach((q, i) => {
            if (i % volStep === 0) labelCentered(b, vol.fn(q), ox + L.barsX[i], BAR_W, labelY, first);
          });
        if (r === 0) {
          // Una vez, en la franja delantera: las siglas t(emperatura), FL(ujo), PA, CA(udal) y el número de placa.
          const y = L.origin.y + 0.75;
          labelCentered(b, 't', lane.x0, LANE_W, y, first);
          const strip = headerStrip(L, paSpan, plan.lineW);
          for (const sign of strip.signs) label(b, sign.text, ox + sign.x, y, first);
          printNumber(ox + strip.codeX, y);
        }
      }
      if (layer === 1) b.raw(dialect.fan(plan.material.fan));

      // 3. Elementos, capa a capa a lo largo de toda la fila.
      if (has('flow') && layer < FLOW_LAYERS) {
        plan.flowMults.forEach((m, i) => {
          b.element('flow', `r${r}-flow${i}`);
          const x0 = ox + L.flowX[i];
          rectFill(
            b,
            { x0, y0: elemY, x1: x0 + PATCH_W, y1: elemY + L.elemH },
            { w: plan.lineW, h, flow: m, speed },
            { perimeters: 1, alongX: layer % 2 === 0 },
          );
        });
      }

      if (has('pa') && layer < PA_LAYERS) {
        // Los chevrons son pared exterior: el laminador les da su aceleración, no la general (solo fuera de la primera capa).
        const chevAccel = isFirst ? null : (dialect.chevronAccel?.() ?? null);
        if (chevAccel) b.raw(chevAccel);
        plan.paValues.forEach((k, i) => {
          b.element('pa', `r${r}-pa${i}`);
          for (const l of flavor.setPA(k)) b.raw(l);
          chevron(b, ox + L.paX[i], elemY, L.elemH, plan.paWalls, {
            w: plan.lineW,
            h,
            flow: 1,
            speed: isFirst ? plan.speeds.firstLayer : plan.speeds.pa,
          });
        });
        for (const l of flavor.setPA(plan.defaultPA)) b.raw(l);
        if (chevAccel) {
          const back = dialect.accel(false);
          if (back) b.raw(back); // vuelve a la aceleración general para lo que sigue
        }
      }

      if (has('vol') && layer < VOL_LAYERS) {
        plan.volFlows.forEach((_, i) => {
          b.element('vol', `r${r}-vol${i}`);
          const x0 = ox + L.barsX[i];
          const bar: Rect = { x0, y0: elemY, x1: x0 + BAR_W, y1: elemY + L.elemH };
          const s: LineStyle = isFirst
            ? { w: plan.lineW, h, flow: 1, speed }
            : { w: barLineW, h, flow: 1, speed: plan.volSpeeds[i] };
          rectFill(b, bar, s, { perimeters: 0, alongX: false });
        });
      }
    }

    rows.push({
      index: r,
      temp,
      y: rowY,
      flow: has('flow') ? plan.flowMults.map((m) => ({ value: m, label: flowLabel(m) })) : [],
      pa: has('pa') ? plan.paValues.map((k, i) => ({ value: k, label: i % labelStep === 0 ? paLabel(k) : null })) : [],
      vol: has('vol') ? plan.volFlows.map((q, i) => ({ value: q, speed: plan.volSpeeds[i], label: i % volStep === 0 ? vol.fn(q) : null })) : [],
    });
  });

  // 4. La torre, después de todas las filas: nada se imprime después, así que el cabezal no tiene que esquivarla.
  const towers: LegendTower[] = [];
  if (has('retract')) {
    const t = L.towers[0];
    const temp = plan.towerTemp!;
    const laneX = t.x + (TOWER_W - LANE_W) / 2;
    const laneY = t.y - BASE_BRIM - TOWER_LANE_GAP - TOWER_LANE_H;
    const prepare = () => {
      prime({ x0: laneX, y0: laneY, x1: laneX + LANE_W, y1: laneY + TOWER_LANE_H }, temp, 't0-purge');
      b.element('label', 't0-label');
      const y = laneY - LABEL_H + 0.75;
      labelCentered(b, String(Math.round(temp)), t.x, TOWER_W / 2, y, first);
      labelCentered(b, 'rE', t.x + TOWER_W / 2, TOWER_W / 2, y, first);
      if (!nRowLayers) {
        // Sin filas, el número de placa va delante de la torre.
        printNumber(t.x + (TOWER_W - textWidth(plan.code, numberDigitGap(plan.lineW))) / 2, L.origin.y + 0.75);
      }
    };
    const towerLayer = (z: number, h: number, layer: number) => {
      const isFirst = layer === 0;
      beginLayer(z, h, layer);
      const a = isFirst ? null : dialect.towerAccel?.();
      if (a) b.raw(a);
    };
    towers.push(generateTower(b, plan, { beginLayer: towerLayer, fan: dialect.fan, prepare }));
  }

  // 5. Dejar el estado coherente antes del final.
  for (const l of flavor.setPA(plan.defaultPA)) b.raw(l);
  b.raw(dialect.fan(0));
  if (dialect.auxFan) setAux(dialect.auxFan.off);
  b.raw(BODY_END);
  const top = b.maxTop();
  if (dialect.finalLift) b.liftTo(Math.min(plan.printer.maxZ, top + 10));
  for (const l of dialect.footer(top)) b.raw(l);

  const legend: Legend = {
    printer: plan.printer.name,
    material: plan.material.name,
    nozzle: plan.nozzle,
    tests: plan.tests,
    rows,
    towers,
  };
  return { gcode: b.toString(), plan, legend, warnings: plan.warnings };
}

export function generate(input: CalibInput): GenerateResult {
  return generateFromPlan(resolvePlan(input));
}
