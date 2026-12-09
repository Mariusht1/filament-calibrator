import { plateSig, type Key, type Last } from './read.ts';

/**
 * Enlace entre las fichas del paso 4 y la vista previa. Los elementos de la vista previa llevan en data-el los
 * identificadores que el generador escribe en `;ELEM`: `r{fila}-purge`, `r{fila}-labels`, `r{fila}-flow{i}`,
 * `r{fila}-pa{i}`, `r{fila}-vol{i}`, y de la única torre `t0`, `t0-label`, `t0-purge` y las bandas de la vista lateral
 * `t0-b{j}`. La fila `i` es la de la temperatura `i`.
 */
export type Chip = { field: Key; i: number };

/** ¿Pertenece el identificador `id` (uno de los de data-el) a lo que señala la ficha? */
export function matches(id: string, c: Chip): boolean {
  if (c.field === 'temps') return id.startsWith(`r${c.i}-`);
  if (c.field === 'retract') return id === 't0' || id === 't0-label' || id === `t0-b${c.i}`;
  return new RegExp(`^r\\d+-${c.field}${c.i}$`).test(id);
}

/** La ficha que marca un toque en la vista previa, o null si no hay una sola: la torre vista desde arriba no dice qué banda. */
export function chipFor(dataEl: string): Chip | null {
  const ids = dataEl.split(' ').filter(Boolean);
  if (ids.length !== 1) return null;
  let m = /^r(\d+)-(flow|pa|vol)(\d+)$/.exec(ids[0]);
  if (m) return { field: m[2] as 'flow' | 'pa' | 'vol', i: Number(m[3]) };
  if ((m = /^r(\d+)-(purge|labels)$/.exec(ids[0]))) return { field: 'temps', i: Number(m[1]) };
  if ((m = /^t0-b(\d+)$/.exec(ids[0]))) return { field: 'retract', i: Number(m[1]) };
  return null;
}

/** Lo que hace falta del plan para saber si la vista previa es la placa que describe el paso 4. */
export interface PlanLike {
  printer: { name: string };
  material: { name: string };
  temps: number[];
  flowMults: number[];
  paValues: number[];
  volFlows: number[];
  retractLens: number[];
  tests?: Last['tests'];
  towerTemp?: number | null;
  code?: string;
}

/** El enlace solo vale si la vista previa muestra exactamente la placa de las fichas. */
export const samePlate = (p: PlanLike, last: Last): boolean =>
  last.code ? p.code === last.code : plateSig({ printer: p.printer.name, material: p.material.name, temps: p.temps, flow: p.flowMults, pa: p.paValues, vol: p.volFlows, retract: p.retractLens, ...(last.tests ? { tests: p.tests, towerTemp: p.towerTemp ?? undefined } : {}) } as Last) === plateSig(last);
