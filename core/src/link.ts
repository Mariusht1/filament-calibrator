import { md5 } from 'js-md5';
import { TESTS, type TestId } from './types.ts';

/*
 * Enlace a una placa: la configuración va en el fragmento (#), que el navegador no envía a ningún servidor.
 * Solo lleva el modelo de impresora, el tipo de filamento, la boquilla, las cinco listas, qué pruebas lleva y el número;
 * ni nombres de perfil (los escribe el usuario), ni rutas, ni nada más del archivo.
 *
 * Forma (todo en mayúsculas, para que el QR use el modo alfanumérico, más denso):
 *   1.<número>.<impresora>.<filamento>.<boquilla>.<temperaturas>.<flujos>.<K>.<caudales>.<retracciones>
 *   2.<lo mismo>.<K de impresión>   (el K con el que se imprime lo que no es la prueba de K)
 *   3.<lo de la 2>.<pruebas>[.<temperatura de la torre>]
 *   4.<como la 3, con el número de 8 cifras>
 * La 4 es la de las placas de ahora. En la 3 y la 4 (una sola torre), <pruebas> es una máscara de 1 a 15 (flujo 1, K 2, caudal 4,
 * retracción 8) y la temperatura de la torre, una de la lista, va si y solo si hay retracción.
 * Las versiones 1, 2 y 3 se siguen leyendo igual (enlaces ya hechos, con número de 4 cifras; en la 1 y la 2, una torre
 * por temperatura y las cuatro pruebas).
 * Cada lista: una cifra con los decimales d y, en base 36, los valores × 10^d: «A:S:N» si es una progresión
 * (inicio, paso, cuántos) o «A*B*C» si no.
 */
export const LINK_HOST = 'https://filament-calibrator.pages.dev/';
export const LINK_VERSION = '4';
const MAX_ITEMS = 64;
const MAX_LEN = 400;
const MAX_INT = 36 ** 6;

export interface PlateLink {
  /** Número de la placa, el mismo que lleva rotulado: 8 cifras (versión 4) o 4 (las anteriores). */
  code: string;
  /** Modelo de impresora y tipo de filamento, ya normalizados con `linkId`. */
  printer: string;
  material: string;
  nozzle: number;
  temps: number[];
  flow: number[];
  pa: number[];
  vol: number[];
  retract: number[];
  /** K de impresión (`Plan.defaultPA`), 0-2; sin él (enlace de versión 1), el del perfil. */
  k?: number;
  /** Pruebas de la placa (enlace de versión 3); sin ellas, una placa de versión 1 o 2. */
  tests?: TestId[];
  /** Temperatura de la torre (versión 3 con retracción). */
  towerTemp?: number;
}

/** Lo que identifica una placa: los mismos valores que `plateSig` de la web, en el mismo orden. */
export interface PlateKey {
  printer: string;
  material: string;
  temps: number[];
  flow: number[];
  pa: number[];
  vol: number[];
  retract: number[];
  tests?: TestId[];
  towerTemp?: number | null;
}

const maskOf = (tests: TestId[]): number => TESTS.reduce((m, t, i) => (tests.includes(t) ? m | (1 << i) : m), 0);

/**
 * Número de 8 cifras que se rotula en la placa. Sale solo de lo que la cambia: impresora, filamento, boquilla (diámetro y, si hay varias, cuál), pruebas,
 * las listas de las pruebas marcadas, la torre y el K de impresión. Dos configuraciones distintas coinciden con probabilidad 1e-8.
 */
export function plateNumber(k: PlateKey & { nozzle: number; head?: number; tests: TestId[]; k: number }): string {
  const on = (t: TestId, v: unknown) => (k.tests.includes(t) ? v : null);
  const rows = k.tests.some((t) => t !== 'retract'); // sin filas, la lista de temperaturas no se imprime: solo la de la torre
  const h = md5(JSON.stringify([k.printer, k.material, k.nozzle, maskOf(k.tests), rows ? k.temps : null, on('flow', k.flow), on('pa', k.pa), on('vol', k.vol), on('retract', [k.retract, k.towerTemp]), k.k, ...(k.head === undefined ? [] : [k.head])]));
  return String(parseInt(h.slice(0, 12), 16) % 1e8).padStart(8, '0');
}

/** Número de 4 cifras de las placas anteriores al de 8: solo para reconocerlas. No cambiarlo: ya están impresas. */
export function plateCode(k: PlateKey): string {
  // Sin `tests` (placas anteriores) el número sale como antes.
  const h = md5(JSON.stringify([k.printer, k.material, k.temps, k.flow, k.pa, k.vol, k.retract, ...(k.tests ? [maskOf(k.tests), k.towerTemp ?? null] : [])]));
  return String(parseInt(h.slice(0, 8), 16) % 10000).padStart(4, '0');
}

/** Modelo o tipo en el alfabeto del enlace: mayúsculas, cifras y guion, como mucho 24. */
export const linkId = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || '-';

const b36 = (n: number): string => (n < 0 ? '-' + (-n).toString(36) : n.toString(36)).toUpperCase();

function encodeList(v: number[]): string | null {
  if (v.length < 1 || v.length > MAX_ITEMS) return null;
  for (let d = 0; d <= 4; d++) {
    const k = 10 ** d;
    const ints = v.map((x) => Math.round(x * k));
    if (!ints.every((n, i) => Math.abs(n - v[i] * k) < 1e-6 && n >= 0 && n < MAX_INT)) continue;
    const step = ints.length >= 3 ? ints[1] - ints[0] : NaN;
    const prog = ints.length >= 3 && ints.every((n, i) => n === ints[0] + i * step);
    return String(d) + (prog ? `${b36(ints[0])}:${b36(step)}:${b36(ints.length)}` : ints.map(b36).join('*'));
  }
  return null;
}

const INT = /^[0-9A-Z]{1,6}$/;
const toInt = (s: string, signed = false): number | null => {
  const neg = signed && s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  return INT.test(body) ? (neg ? -1 : 1) * parseInt(body, 36) : null;
};

function decodeList(s: string): number[] | null {
  const m = /^([0-4])(.+)$/.exec(s);
  if (!m) return null;
  const k = 10 ** Number(m[1]);
  let ints: number[];
  const p = m[2].split(':');
  if (p.length === 3) {
    const [a, st, n] = [toInt(p[0]), toInt(p[1], true), toInt(p[2])];
    if (a === null || st === null || n === null || n < 3 || n > MAX_ITEMS) return null;
    ints = Array.from({ length: n }, (_, i) => a + i * st);
  } else if (p.length === 1) {
    const parts = m[2].split('*');
    if (parts.length > MAX_ITEMS) return null;
    ints = [];
    for (const x of parts) {
      const n = toInt(x);
      if (n === null) return null;
      ints.push(n);
    }
  } else return null;
  if (ints.some((n) => n < 0 || n >= MAX_INT)) return null;
  return ints.map((n) => Number((n / k).toFixed(4)));
}

/** Listas numéricas del enlace, en su orden, tras versión, número, impresora y filamento. */
const numberLists = (l: PlateLink): number[][] => [
  [l.nozzle],
  l.temps,
  l.flow,
  l.pa,
  l.vol,
  l.retract,
  ...(l.k === undefined ? [] : [[l.k]]),
  ...(l.tests ? [[maskOf(l.tests)]] : []),
  ...(l.towerTemp === undefined ? [] : [[l.towerTemp]]),
];

/** El fragmento (sin «#») de una placa; null si algún valor no se puede escribir exacto (la placa saldría sin enlace). */
export function encodeLink(l: PlateLink): string | null {
  const lists = numberLists(l).map(encodeList);
  if (!/^(\d{4}|\d{8})$/.test(l.code) || lists.some((x) => x === null)) return null;
  const version = l.code.length === 8 ? LINK_VERSION : l.tests ? '3' : l.k === undefined ? '1' : '2';
  const s = [version, l.code, linkId(l.printer), linkId(l.material), ...lists].join('.');
  // Solo se da por bueno si al leerlo vuelve exactamente lo mismo.
  const back = decodeLink(s);
  if (!back || JSON.stringify(numberLists(back)) !== JSON.stringify(numberLists(l))) return null;
  return s;
}

/**
 * Lee un fragmento. Estricto: versión conocida, alfabeto cerrado, tamaños acotados y forma canónica (lo leído, vuelto a
 * escribir, debe dar el mismo texto). Cualquier otra cosa es null.
 */
export function decodeLink(s: string): PlateLink | null {
  if (s.length > MAX_LEN || !/^[0-9A-Z.:*-]+$/.test(s)) return null;
  const f = s.split('.');
  const withTests = (f[0] === '3' || f[0] === LINK_VERSION) && (f.length === 12 || f.length === 13);
  if (!(withTests || (f[0] === '1' && f.length === 10) || (f[0] === '2' && f.length === 11))) return null;
  if (!(f[0] === LINK_VERSION ? /^\d{8}$/ : /^\d{4}$/).test(f[1])) return null;
  if (!/^[A-Z0-9-]{1,24}$/.test(f[2]) || !/^[A-Z0-9-]{1,24}$/.test(f[3])) return null;
  const lists = f.slice(4).map(decodeList);
  if (lists.some((x) => x === null)) return null;
  const [nozzle, temps, flow, pa, vol, retract, k, mask, tower] = lists as number[][];
  if (nozzle.length !== 1 || !(nozzle[0] > 0)) return null;
  // El mismo tope que el plan (y que lo guardado en el navegador: un K fuera de él tiraría la placa entera).
  if (k && (k.length !== 1 || !(k[0] <= 2))) return null;
  // Los topes del plan para flujo y K (y una boquilla razonable): un enlace manipulado no abre una placa imposible.
  if (nozzle[0] > 2 || flow.some((x) => x < 0.5 || x > 1.5) || pa.some((x) => x > 2)) return null;
  let tests: TestId[] | undefined;
  if (withTests) {
    const m = mask[0];
    if (mask.length !== 1 || !Number.isInteger(m) || m < 1 || m > 15) return null;
    tests = TESTS.filter((_, i) => m & (1 << i));
    // Temperatura de la torre: si y solo si hay retracción, y una de la lista.
    if (tests.includes('retract') ? !(tower && tower.length === 1 && temps.includes(tower[0])) : tower !== undefined) return null;
  }
  const l: PlateLink = { code: f[1], printer: f[2], material: f[3], nozzle: nozzle[0], temps, flow, pa, vol, retract, ...(k ? { k: k[0] } : {}), ...(tests ? { tests } : {}), ...(tower ? { towerTemp: tower[0] } : {}) };
  // Forma canónica: sin ceros a la izquierda, sin decimales de sobra, progresiones escritas como tales.
  const canon = numberLists(l).map(encodeList);
  return canon.length === f.length - 4 && canon.every((c, i) => c === f[4 + i]) ? l : null;
}

/** Enlace completo a la placa. */
export const linkUrl = (fragment: string): string => `${LINK_HOST}#${fragment}`;
