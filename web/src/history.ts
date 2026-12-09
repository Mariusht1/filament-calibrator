import type { PlateLink } from '../../core/src/index.ts';
import { codeOf } from './link.ts';
import { HIST_MAX, keysOf, plateSig, type Hist, type Key, type Last, type Picks } from './read.ts';

/** Apunta una placa generada al principio del historial; si ya estaba (la misma placa otra vez), sube conservando lo marcado. */
export function remember(h: Hist[] = [], last: Last, now: number): Hist[] {
  const sig = plateSig(last);
  const old = h.find((e) => plateSig(e.last) === sig);
  // Una lista sin marcar puede haber cambiado de largo sin cambiar la placa: su marca (que no se enseña) debe seguir dentro,
  // o la entrada dejaría de ser válida y se perdería el historial entero.
  const p = old?.picks;
  const picks = p && (Object.fromEntries((['temps', 'flow', 'pa', 'vol', 'retract'] as const).map((k) => [k, p[k] < last[k].length ? p[k] : 0])) as Picks);
  return [{ at: now, last, ...(picks ? { picks } : {}) }, ...h.filter((e) => e !== old)].slice(0, HIST_MAX);
}

/** Guarda lo marcado en la entrada de esa placa (si no está en el historial, no hace nada). */
export const withPicks = (h: Hist[] = [], last: Last, picks: Picks): Hist[] => h.map((e) => (plateSig(e.last) === plateSig(last) ? { ...e, last, picks } : e));

/** Lo marcado en esa placa según el historial. */
export const picksOf = (h: Hist[] = [], last: Last): Picks | undefined => h.find((e) => plateSig(e.last) === plateSig(last))?.picks;

/** Las placas que este navegador recuerda: el historial y, si no está en él (abierta desde un enlace), la del paso 4. */
export type Known = { at?: number; last: Last };
export const known = (h: Hist[] = [], last?: Last): Known[] => (last && !h.some((e) => plateSig(e.last) === plateSig(last)) ? [{ last }, ...h] : h);

/**
 * La entrada del historial de la placa de un enlace (solo con 8 cifras): mismo número, boquilla y valores impresos. El enlace no
 * lleva nombres de perfil, así que impresora y filamento los cubre el número.
 */
export function fromLink(h: Hist[] = [], l: PlateLink): Hist | undefined {
  const printed = (x: Last | PlateLink, nozzle?: number) => JSON.stringify([nozzle, x.tests, x.towerTemp ?? null, keysOf(x as Last).map((k) => x[k])]);
  return l.code.length === 8 ? h.find((e) => e.last.code === l.code && printed(e.last, e.last.nozzle) === printed(l, l.nozzle)) : undefined;
}

/** El número tecleado (4 u 8 cifras, con o sin espacios); null si no es ninguna de las dos cosas. */
export const typedNumber = (s: string): string | null => {
  const n = s.replace(/\s/g, '');
  return /^(\d{4}|\d{8})$/.test(n) ? n : null;
};

/**
 * Las placas con ese número. Con 4 cifras puede haber varias: elige el usuario. Con 8, la abierta desde su enlace y la del
 * historial son la misma: se queda la del historial.
 */
export const findByNumber = (list: Known[], n: string): Known[] => {
  const all = list.filter((e) => codeOf(e.last) === n);
  const inHist = all.filter((e) => e.at !== undefined);
  return n.length === 8 && inHist.length ? inHist : all;
};

/** Qué listas enseñar para distinguir placas con el mismo número: las temperaturas y las que difieran. */
export const tellApart = (list: Known[]): Key[] => ['temps', ...(['flow', 'pa', 'vol', 'retract'] as const).filter((k) => new Set(list.map((e) => String(e.last[k]))).size > 1)];

/** Placas anteriores del mismo filamento en la misma impresora, ya leídas (con algo marcado), sin la actual. */
export const earlier = (h: Hist[] = [], last: Last): Hist[] =>
  h.filter((e) => e.picks && e.last.printer === last.printer && e.last.material === last.material && plateSig(e.last) !== plateSig(last));
