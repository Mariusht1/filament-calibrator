import type { LegendTower, Plan, Rect } from './types.ts';
import type { GcodeBuilder, LineStyle } from './builder.ts';
import { rectFill } from './elements.ts';
import { round } from './geom.ts';

export const PILLAR = 8;
export const PILLAR_GAP = 16;
export const TOWER_W = PILLAR * 2 + PILLAR_GAP;
export const TOWER_D = PILLAR;
/** Cuánto sobresale la base de los pilares por cada lado, mm: une los dos pilares y agarra a la cama. */
export const BASE_BRIM = 2;
export const BASE_H = 1;
/** Altura de cada banda, mm: unos 20 cruces del hueco a capa 0,2 y una franja que se ve a simple vista (elegida; SIN VERIFICAR en impresora). */
export const BAND_H = 4;
/** Alto de la ranura que marca el inicio de cada banda, mm. */
export const MARK_H = 0.6;
/** Tope de altura de la torre, mm (elegido para que dos pilares de 8 mm no se muevan; SIN VERIFICAR). */
export const TOWER_MAX_H = 60;

export const baseLayers = (layerH: number): number => Math.max(2, Math.round(BASE_H / layerH));
export const bandLayersOf = (layerH: number): number => Math.max(3, Math.round(BAND_H / layerH));
export const towerLayerCount = (p: Pick<Plan, 'layerH'>, nBands: number): number => baseLayers(p.layerH) + nBands * bandLayersOf(p.layerH);
/** Altura de la torre, en mm. */
export const towerHeight = (p: Pick<Plan, 'firstLayerH' | 'layerH'>, nBands: number): number =>
  round(p.firstLayerH + (towerLayerCount(p, nBands) - 1) * p.layerH, 3);
/** Bandas que caben en una torre de como mucho `maxHeight` mm. */
export const bandsThatFit = (p: Pick<Plan, 'firstLayerH' | 'layerH'>, maxHeight: number): number => {
  let n = 0;
  while (n < 1000 && towerHeight(p, n + 1) <= maxHeight + 1e-9) n++;
  return n;
};

const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });

export interface TowerHooks {
  /** Empieza una capa: fija Z y emite el cambio de capa de la máquina. */
  beginLayer(z: number, h: number, layer: number): void;
  fan(pct: number): string;
  /** En la primera capa, antes de la base: aparcar, esperar temperatura, purgar y rotular. */
  prepare(): void;
}

/**
 * Velocidad de una capa que extruye `length` mm: si a `speed` durase menos que el tiempo mínimo del perfil, se frena
 * hasta él sin bajar de la velocidad mínima, como el laminador (docs/FUENTES.md).
 */
export function cooledSpeed(speed: number, length: number, cooling: Plan['material']['cooling']): number {
  if (!cooling || length / speed >= cooling.layerTime) return speed;
  return Math.max(Math.min(speed, cooling.minSpeed), length / cooling.layerTime);
}

/**
 * La torre de retracción, a una sola temperatura (`Plan.towerTemp`). Es lo último que se imprime: puede ser más alta que
 * el cabezal porque después no se imprime nada a su lado. Base maciza que une los dos pilares; encima, una banda por
 * retracción, con una ranura en sus primeras capas. En cada capa se cruza el hueco una vez, sin salto en Z y con la
 * retracción de la banda. Nada tapa el hueco por arriba.
 */
export function generateTower(b: GcodeBuilder, plan: Plan, hooks: TowerHooks): LegendTower {
  const { x, y } = plan.layout.towers[0];
  const temp = plan.towerTemp!;
  const A: Rect = { x0: x, y0: y, x1: x + PILLAR, y1: y + PILLAR };
  const B: Rect = { x0: x + PILLAR + PILLAR_GAP, y0: y, x1: x + TOWER_W, y1: y + PILLAR };
  const base: Rect = inset({ x0: x, y0: y, x1: x + TOWER_W, y1: y + PILLAR }, -BASE_BRIM);
  const nBase = baseLayers(plan.layerH);
  const perBand = bandLayersOf(plan.layerH);
  // Hacia arriba: a capa de 0,4, redondear (1,4999…) dejaba la ranura en una sola capa.
  const markLayers = Math.ceil(MARK_H / plan.layerH - 1e-9);
  // Ranura: media línea por lado, para que la capa de encima aún apoye.
  const groove = plan.lineW / 2;

  let layer = 0;
  let startA = true;
  let fanState = -1;
  const zOf = (i: number) => round(plan.firstLayerH + i * plan.layerH, 3);
  const bottomOf = (i: number) => (i === 0 ? 0 : zOf(i - 1));

  /** Una capa con esos rectángulos, entrando en cada uno con la misma retracción. */
  const print = (rects: Rect[], retractLen: number) => {
    const first = layer === 0;
    const h = first ? plan.firstLayerH : plan.layerH;
    hooks.beginLayer(zOf(layer), h, layer);
    if (first) {
      hooks.prepare();
      b.element('tower', 't0');
      // Llegada desde la purga: desplazamiento normal, pasando por encima de lo impreso.
      b.travel(rects[0].x0 + plan.lineW / 2, rects[0].y0 + plan.lineW / 2);
    }
    const fan = first ? 0 : plan.material.fan;
    if (fan !== fanState) {
      b.raw(hooks.fan(fan));
      fanState = fan;
    }
    const length = rects.reduce((a, r) => a + ((r.x1 - r.x0) * (r.y1 - r.y0)) / plan.lineW, 0);
    const speed = first ? plan.speeds.firstLayer : cooledSpeed(plan.speeds.normal, length, plan.material.cooling);
    const s: LineStyle = { w: plan.lineW, h, flow: 1, speed };
    for (const r of rects) rectFill(b, r, s, { perimeters: 1, alongX: layer % 2 === 0, entry: { flat: true, retractLen } });
    layer++;
  };

  b.comment(`TOWER 0 temp=${temp}`);
  while (layer < nBase) print([base], plan.retractLen);

  const bands = plan.retractLens.map((retract) => {
    const start = layer;
    b.comment(`TOWER 0 band retract=${retract}`);
    for (let i = 0; i < perBand; i++) {
      const d = i < markLayers ? groove : 0;
      const pair = [inset(A, d), inset(B, d)];
      print(startA ? pair : pair.reverse(), retract);
      startA = !startA;
    }
    return { retract, zFrom: bottomOf(start), zTo: zOf(layer - 1) };
  });
  return { temp, x, y, zFrom: 0, zTo: zOf(layer - 1), base: { zFrom: 0, zTo: zOf(nBase - 1) }, bands };
}
