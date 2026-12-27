import { TESTS, type TestId } from '../../core/src/types.ts';
import type { Lang } from './i18n.ts';

/** Valores de la última placa generada; se guardan para leer el resultado horas después. */
export interface Last {
  printer: string;
  material: string;
  /** Fabricante con el que se generó; sin él, Bambu (placas guardadas antes de existir el selector). */
  brand?: 'bambu' | 'prusa' | 'text';
  /** Orden con la que el firmware de la impresora fija K (M900 K, M572 S…); sin ella, la de Prusa de antes. */
  paHint?: string;
  temps: number[];
  flow: number[];
  pa: number[];
  vol: number[];
  retract: number[];
  /** Pruebas de la placa; sin ellas, una placa anterior (las cuatro y una torre por temperatura). */
  tests?: TestId[];
  /** Temperatura de la torre; sin ella, ninguna o placa anterior. */
  towerTemp?: number;
  /** K con el que se imprimió todo lo que no es la prueba de K (el elegido en la placa anterior); sin él, el del perfil. */
  k?: number;
  /** Número de 8 cifras rotulado en la placa; sin él, una placa anterior, con 4 (link.ts: codeOf). */
  code?: string;
  nozzle?: number;
  /** Boquilla que imprimió (desde 1), solo en impresoras de varias. */
  head?: number;
}

export type Key = 'temps' | 'flow' | 'pa' | 'vol' | 'retract';
/** Índice elegido en cada lista (la retracción, la banda de la torre). */
export type Picks = Record<Key, number>;

/** Pruebas de la placa; una guardada antes de poder elegirlas llevaba las cuatro. */
export const testsOf = (l: Last): readonly TestId[] => l.tests ?? TESTS;
/** ¿Hay filas por temperatura? Solo con alguna prueba que no sea la torre. */
const hasRows = (l: Last): boolean => testsOf(l).some((x) => x !== 'retract');
/** Lo que se puede leer en esta placa. */
export const keysOf = (l: Last): Key[] => [...(hasRows(l) ? (['temps'] as const) : []), ...testsOf(l)];

/** Lo marcado en el paso 4, con la huella de la placa a la que corresponde. */
export interface SavedPicks {
  sig: string;
  picks: Picks;
}

/**
 * Huella de una placa: si cambia, lo marcado ya no vale. Con número de 8 cifras, él ya resume todo lo impreso (boquilla y K
 * incluidos, y no las listas sin marcar); sin él, los valores guardados, como siempre (las marcas guardadas siguen valiendo).
 */
export const plateSig = (l: Last): string =>
  JSON.stringify(l.code ? [l.code, l.printer, l.material] : [l.printer, l.material, l.temps, l.flow, l.pa, l.vol, l.retract, ...(l.tests ? [l.tests, l.towerTemp ?? null] : [])]);

/**
 * Lo marcado guardado, solo si es de ESTA placa y todos los índices caben en sus listas (lo guardado puede venir de otra
 * versión o estar manipulado); si no, null y se empieza por el valor central.
 */
export function restorePicks(l: Last, s: SavedPicks | undefined): Picks | null {
  const p = s?.picks;
  if (!s || !p || s.sig !== plateSig(l)) return null;
  const ok = (i: unknown, n: number) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;
  if (!(['temps', 'flow', 'pa', 'vol', 'retract'] as const).every((k) => ok(p[k], l[k].length))) return null;
  return { temps: p.temps, flow: p.flow, pa: p.pa, vol: p.vol, retract: p.retract };
}

/** Margen bajo la última barra buena (OrcaSlicer recomienda 10-20 %). */
export const MARGIN = 0.15;

const round = (v: number, d: number) => Number(v.toFixed(d));

export function recommend(l: Last, p: Picks) {
  return {
    temp: l.temps[p.temps],
    flowRatio: l.flow[p.flow],
    k: l.pa[p.pa],
    maxVol: round(l.vol[p.vol] * (1 - MARGIN), 1),
    retract: l.retract[p.retract],
  };
}

/** Paso entre valores vecinos de la lista, alrededor del elegido. */
function stepAt(v: number[], i: number, fallback: number): number {
  const a = v[Math.max(0, i - 1)];
  const b = v[Math.min(v.length - 1, i + 1)];
  const n = Math.min(v.length - 1, i + 1) - Math.max(0, i - 1);
  return n > 0 && a !== b ? Math.abs(b - a) / n : fallback;
}

/**
 * `n` valores alrededor de `c`, sin negativos ni repetidos. Con `toward` (+1 hacia valores mayores, −1 hacia menores), el
 * elegido queda segundo y el resto sigue hacia ese lado: un elegido en el extremo dice que el óptimo puede estar más allá.
 */
function around(c: number, step: number, n: number, d: number, toward = 0): number[] {
  const off = toward * ((n - 1) / 2 - 1);
  const out = Array.from({ length: n }, (_, i) => round(c + (i - (n - 1) / 2 + off) * step, d)).filter((x) => x >= 0);
  return [...new Set(out)];
}

/** Hacia dónde queda «más allá» si el elegido `i` es el primero o el último de `v` (+1 mayores, −1 menores); 0 si no es extremo. */
function towardOf(v: number[], i: number): number {
  if (v.length < 2) return 0;
  if (i === 0) return Math.sign(v[0] - v[1]);
  if (i === v.length - 1) return Math.sign(v[i] - v[i - 1]);
  return 0;
}

/** Topes duros de cada ensayo (los mismos que impone el plan): más allá no tiene sentido desplazar ni avisar. */
const HARD: Partial<Record<Key, [number, number]>> = { flow: [0.5, 1.5], pa: [0, 2] };

/** Valores de afinado; `k` es el K elegido, con el que se imprime todo lo que no es la prueba de K. */
export type Refined = Record<Key, number[]> & { k?: number; tests?: TestId[]; towerTemp?: number };

/**
 * Ensayos cuyo valor elegido es el primero o el último de la placa: el óptimo puede estar fuera del rango. `toward` como en
 * `around`. Del caudal solo cuenta la barra más alta (si la buena es la primera, el límite está entre ella y la siguiente).
 * No se avisa en un tope duro (K = 0, flujo 0,5 o 1,5, retracción 0): más allá no hay nada que probar.
 */
export function edges(l: Last, p: Picks): { key: Key; toward: number }[] {
  return keysOf(l).flatMap((key) => {
    const v = l[key];
    const toward = towardOf(v, p[key]);
    const [lo, hi] = HARD[key] ?? [0, Infinity];
    const x = v[p[key]];
    if (toward === 0 || (key === 'vol' && toward < 0) || (toward < 0 && x <= lo) || (toward > 0 && x >= hi)) return [];
    return [{ key, toward }];
  });
}

/** La temperatura a la que se afina: la fila elegida o, sin filas, la de la torre. */
const chosenTemp = (l: Last, p: Picks): number => (hasRows(l) ? l.temps[p.temps] : (l.towerTemp ?? l.temps[0]));
/** El K con el que se imprime el afinado: el elegido; sin prueba de K, el de la placa anterior (o el del perfil). */
const chosenK = (l: Last, p: Picks): { k?: number } => {
  const k = testsOf(l).includes('pa') ? l.pa[p.pa] : l.k;
  return k === undefined ? {} : { k };
};

/**
 * Segunda placa: las mismas pruebas, alrededor de lo elegido y con pasos más finos. Si lo elegido es un extremo de la placa,
 * el rango se desplaza hacia ese lado en vez de centrarse. Lo que la placa no lleva se queda como estaba.
 */
export function refine(l: Last, p: Picks): Refined {
  const v = l.vol[p.vol];
  // El caudal se afina entre la última barra buena y la siguiente, que ya fallaba. Si la buena es la más alta no hay
  // siguiente: se sube hasta un 30 % más (cifra propia, SIN VERIFICAR; el plan recorta al tope del hotend y lo avisa).
  const next = l.vol[p.vol + 1] ?? round(v * 1.3, 1);
  const to = Object.fromEntries(edges(l, p).map((e) => [e.key, e.toward])) as Partial<Record<Key, number>>;
  const inHard = (k: Key) => (x: number) => !HARD[k] || (x >= HARD[k]![0] && x <= HARD[k]![1]);
  const tests = [...testsOf(l)];
  const keys = keysOf(l);
  const fine = (key: Key, f: () => number[]) => (keys.includes(key) ? f() : l[key]);
  return {
    temps: fine('temps', () => around(l.temps[p.temps], Math.max(1, Math.round(stepAt(l.temps, p.temps, 5) / 2)), 5, 0, to.temps).reverse()),
    flow: fine('flow', () => around(l.flow[p.flow], stepAt(l.flow, p.flow, 0.04) / 4, 5, 3, to.flow).filter(inHard('flow'))),
    pa: fine('pa', () => around(l.pa[p.pa], stepAt(l.pa, p.pa, 0.005) / 5, 9, 4, to.pa).filter(inHard('pa'))),
    vol: fine('vol', () => [...new Set(Array.from({ length: 5 }, (_, i) => round(v + ((next - v) * i) / 4, 1)))]),
    // Pasos de 0,1 mm [ELLIS-RETR, docs/INVESTIGACION.md §9.3; la fuente habla de extrusión directa].
    retract: fine('retract', () => around(l.retract[p.retract], 0.1, 5, 2, to.retract)),
    tests,
    ...(tests.includes('retract') ? { towerTemp: chosenTemp(l, p) } : {}),
    ...chosenK(l, p),
  };
}

/** Las pruebas que se pueden afinar solas (la temperatura se fija en la elegida). */
export const SINGLE = ['flow', 'pa', 'vol', 'retract'] as const;

/**
 * Placa de afinado de UNA prueba, a la temperatura elegida: solo ella, con los valores de `refine`. Las demás listas siguen
 * enteras, para que al volver a marcarlas no salgan con un solo valor. Sin filas que leer, la lista de temperaturas se conserva.
 */
export function refineOne(l: Last, p: Picks, key: (typeof SINGLE)[number]): Refined {
  const r = refine(l, p);
  const temp = chosenTemp(l, p);
  return {
    temps: hasRows(l) ? [temp] : l.temps,
    flow: l.flow,
    pa: l.pa,
    vol: l.vol,
    retract: l.retract,
    [key]: r[key],
    tests: [key],
    ...(key === 'retract' ? { towerTemp: temp } : {}),
    ...(r.k === undefined ? {} : { k: r.k }),
  };
}

/**
 * Quita lo que pasa de los topes de la impresora que el plan rechazaría (temperatura sin máximo oficial por encima de la del
 * filamento, retracción de más de 4 veces la del perfil, caudal de más del doble del máximo del filamento). Nunca deja una lista vacía: entonces la deja como estaba y el plan decide.
 */
export function fitLimits(r: Refined, maxTemp: number, maxRetract: number, maxFlow: number): Refined {
  const cap = (v: number[], max: number) => (v.some((x) => x <= max) ? v.filter((x) => x <= max) : v);
  const temps = cap(r.temps, maxTemp);
  // El núcleo rechaza una torre a una temperatura que no esté en la lista.
  const tower = r.towerTemp === undefined || temps.includes(r.towerTemp) ? {} : { towerTemp: temps[0] };
  return { ...r, ...tower, temps, retract: cap(r.retract, maxRetract), vol: cap(r.vol, maxFlow) };
}

const isK = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 2;
const numList = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
const testList = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && v.every((x) => (TESTS as readonly unknown[]).includes(x));
const optTower = (v: unknown): boolean => v === undefined || (typeof v === 'number' && Number.isFinite(v));

/** ¿Tiene `v` la forma de una `Last`? Lo guardado puede venir de otra versión o estar dañado: si no, se ignora. */
export function isLast(v: unknown): v is Last {
  const l = v as Partial<Record<keyof Last, unknown>> | null;
  return (
    typeof l === 'object' &&
    l !== null &&
    typeof l.printer === 'string' &&
    typeof l.material === 'string' &&
    numList(l.temps) &&
    numList(l.flow) &&
    numList(l.pa) &&
    numList(l.vol) &&
    numList(l.retract) &&
    (l.tests === undefined || testList(l.tests)) &&
    optTower(l.towerTemp) &&
    (l.k === undefined || isK(l.k)) &&
    (l.code === undefined || (typeof l.code === 'string' && /^\d{8}$/.test(l.code))) &&
    (l.nozzle === undefined || (typeof l.nozzle === 'number' && l.nozzle > 0)) &&
    (l.head === undefined || (Number.isInteger(l.head) && (l.head as number) > 0))
  );
}

/** Placas que recuerda el historial. */
export const HIST_MAX = 20;

/** Lo que la web guarda en localStorage. */
export interface Store {
  lang?: Lang;
  /** Última placa generada, para leer el resultado más tarde. */
  last?: Last;
  /** Valores de afinado pendientes de cargar al subir la plantilla, y la placa de la que salen (sin ella, la última). */
  refine?: Refined & { from?: Last };
  /** Lo marcado en el paso 4, con la huella de la placa a la que corresponde. */
  picks?: SavedPicks;
  /** Huella de la placa abierta a propósito (número o historial): al soltar su archivo se reproduce. */
  opened?: string;
  /** Placas leídas, la más reciente primero, con lo marcado en cada una (ver history.ts). */
  history?: Hist[];
  /** Casillas «qué imprimir» del paso 2, para el siguiente archivo. */
  tests?: TestId[];
  /** Tema elegido; sin él, el del sistema. web/public/theme.js lo lee antes de pintar con la misma regla. */
  theme?: 'light' | 'dark';
}

/** Una placa del historial: cuándo se generó, sus valores y lo marcado en ella. */
export interface Hist {
  at: number;
  last: Last;
  picks?: Picks;
}

/** ¿Tiene `v` la forma de una entrada del historial, con lo marcado dentro de sus listas? */
export function isHist(v: unknown): v is Hist {
  // Una fecha que Date no representa (|at| > 8,64e15) rompía el historial al arrancar.
  if (!isObj(v) || typeof v.at !== 'number' || Number.isNaN(new Date(v.at).getTime()) || !isLast(v.last)) return false;
  return v.picks === undefined || (isObj(v.picks) && restorePicks(v.last, { sig: plateSig(v.last), picks: v.picks as Picks }) !== null);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const VALID: Record<keyof Store, (v: unknown) => boolean> = {
  lang: (v) => v === 'es' || v === 'en',
  last: isLast,
  refine: (v) =>
    isObj(v) && (['temps', 'flow', 'pa', 'vol', 'retract'] as const).every((k) => numList(v[k])) && (v.k === undefined || isK(v.k)) && (v.from === undefined || isLast(v.from)) && (v.tests === undefined || testList(v.tests)) && optTower(v.towerTemp),
  tests: testList,
  // Los índices los comprueba restorePicks contra la placa.
  picks: (v) => isObj(v) && typeof v.sig === 'string' && isObj(v.picks),
  // Una entrada mala invalida la lista entera: perderla es seguro, mezclar lo dudoso con lo bueno no.
  history: (v) => Array.isArray(v) && v.length <= HIST_MAX && v.every(isHist),
  theme: (v) => v === 'light' || v === 'dark',
  opened: (v) => typeof v === 'string',
};

/** Antes la retracción se marcaba por temperatura (una lista): se queda la de la temperatura elegida. */
const oldPicks = (p: unknown): unknown => (isObj(p) && Array.isArray(p.retract) ? { ...p, retract: p.retract[p.temps as number] } : p);
function migrate(k: string, x: unknown): unknown {
  if (k === 'picks' && isObj(x)) return { ...x, picks: oldPicks(x.picks) };
  if (k === 'history' && Array.isArray(x)) return x.map((h) => (isObj(h) && h.picks !== undefined ? { ...h, picks: oldPicks(h.picks) } : h));
  return x;
}

/**
 * Lo guardado, solo con los campos que tienen la forma esperada: puede venir de otra versión, estar dañado o manipulado, y un
 * valor raro (un idioma desconocido) dejaría la página en blanco. Conserva el orden para poder ver si algo se ha quitado.
 */
export function cleanStore(v: unknown): Store {
  if (!isObj(v)) return {};
  const entries = Object.entries(v).map(([k, x]) => [k, migrate(k, x)] as const);
  return Object.fromEntries(entries.filter(([k, x]) => Object.hasOwn(VALID, k) && VALID[k as keyof Store](x))) as Store;
}
