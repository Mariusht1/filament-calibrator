import type { Rect } from './types.ts';
import type { GcodeBuilder, LineStyle, TravelOpts } from './builder.ts';

export interface FillOpts {
  perimeters: number;
  /** Líneas de relleno a lo largo de X (true) o de Y (false). */
  alongX: boolean;
  /** Opciones del desplazamiento de entrada al rectángulo. */
  entry?: TravelOpts;
}

/**
 * Rectángulo macizo: `perimeters` contornos y relleno rectilíneo en zigzag.
 * El paso del relleno se ajusta para que un número entero de líneas llene el hueco exacto;
 * la extrusión se calcula con ese paso como ancho, así el volumen depositado es el del rectángulo.
 */
export function rectFill(b: GcodeBuilder, r: Rect, s: LineStyle, o: FillOpts): void {
  let entered = false;
  const enter = (x: number, y: number) => {
    b.travel(x, y, entered ? {} : (o.entry ?? {}));
    entered = true;
  };

  for (let i = 0; i < o.perimeters; i++) {
    const d = s.w / 2 + i * s.w;
    const x0 = r.x0 + d;
    const y0 = r.y0 + d;
    const x1 = r.x1 - d;
    const y1 = r.y1 - d;
    if (x1 - x0 < s.w || y1 - y0 < s.w) break;
    enter(x0, y0);
    b.line(x1, y0, s);
    b.line(x1, y1, s);
    b.line(x0, y1, s);
    b.line(x0, y0, s);
  }

  const inset = o.perimeters > 0 ? o.perimeters * s.w - 0.15 * s.w : 0;
  const R: Rect = { x0: r.x0 + inset, y0: r.y0 + inset, x1: r.x1 - inset, y1: r.y1 - inset };
  const W = R.x1 - R.x0;
  const H = R.y1 - R.y0;
  if (W < s.w * 0.5 || H < s.w * 0.5) return;

  const across = o.alongX ? H : W;
  const n = Math.max(1, Math.round(across / s.w));
  const sp = across / n;
  const st: LineStyle = { ...s, w: sp };
  const a = (o.alongX ? R.x0 : R.y0) + sp / 2;
  const z = (o.alongX ? R.x1 : R.y1) - sp / 2;
  const lo = Math.min(a, z);
  const hi = Math.max(a, z);
  // Una sola línea de longitud cero no rellena nada: solo llevaría la boquilla al centro sin extruir.
  if (n === 1 && hi - lo < 1e-9) return;
  for (let i = 0; i < n; i++) {
    const c = (o.alongX ? R.y0 : R.x0) + sp * (i + 0.5);
    const from = i % 2 === 0 ? lo : hi;
    const to = i % 2 === 0 ? hi : lo;
    if (o.alongX) {
      if (i === 0) enter(from, c);
      else b.line(from, c, st);
      b.line(to, c, st);
    } else {
      if (i === 0) enter(c, from);
      else b.line(c, from, st);
      b.line(c, to, st);
    }
  }
}

/** Anchura en X de un chevron (sin contar la mitad del ancho de línea a cada lado). */
export const chevronSpan = (H: number, walls: number, w: number): number => H / 2 + (walls - 1) * w * Math.SQRT2;

/**
 * Chevron «<»: dos tramos a 45° con la punta a media altura, apuntando a -X.
 * Las paredes se anidan desplazadas en +X; se alterna el sentido para no viajar.
 */
export function chevron(b: GcodeBuilder, x0: number, y0: number, H: number, walls: number, s: LineStyle): void {
  const L = H / 2;
  for (let i = 0; i < walls; i++) {
    const dx = i * s.w * Math.SQRT2;
    const top: [number, number] = [x0 + dx + L, y0 + H];
    const tip: [number, number] = [x0 + dx, y0 + H / 2];
    const bot: [number, number] = [x0 + dx + L, y0];
    const [p0, p2] = i % 2 === 0 ? [top, bot] : [bot, top];
    b.travel(p0[0], p0[1]);
    b.line(tip[0], tip[1], s);
    b.line(p2[0], p2[1], s);
  }
}

/** Línea de purga en serpentina dentro del carril. */
export function purge(b: GcodeBuilder, lane: Rect, s: LineStyle, passes: number, minZ: number): void {
  const pitch = s.w + 0.8;
  const x0 = lane.x0 + 2 + s.w / 2;
  const ya = lane.y0 + 1;
  const yb = lane.y1 - 1;
  b.travel(x0, ya, { minZ });
  return void purgeLines(b, x0, ya, yb, pitch, passes, s);
}

function purgeLines(b: GcodeBuilder, x0: number, ya: number, yb: number, pitch: number, passes: number, s: LineStyle): void {
  for (let i = 0; i < passes; i++) {
    const x = x0 + i * pitch;
    if (i > 0) b.line(x, i % 2 === 0 ? ya : yb, s);
    b.line(x, i % 2 === 0 ? yb : ya, s);
  }
}

/** Posición a la que se aparca la boquilla antes de purgar. */
export const purgeStart = (lane: Rect, s: LineStyle): [number, number] => [lane.x0 + 2 + s.w / 2, lane.y0 + 1];

/* ---------- Rotulación con dígitos de 7 segmentos ---------- */

export const DIGIT_W = 2;
export const DIGIT_H = 3.5;
export const DIGIT_GAP = 1;

const SEGMENTS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  // Letras que se leen en 7 segmentos, para las siglas de cada bloque.
  A: 'abcefg',
  C: 'adef',
  E: 'adefg',
  F: 'aefg',
  L: 'def',
  P: 'abefg',
  r: 'eg',
  t: 'defg',
};

type P = [number, number];
const SEG_PTS: Record<string, [P, P]> = {
  a: [[0, 1], [1, 1]],
  b: [[1, 1], [1, 0.5]],
  c: [[1, 0.5], [1, 0]],
  d: [[0, 0], [1, 0]],
  e: [[0, 0.5], [0, 0]],
  f: [[0, 1], [0, 0.5]],
  g: [[0, 0.5], [1, 0.5]],
};

export const textWidth = (text: string, gap = DIGIT_GAP): number => text.length * DIGIT_W + Math.max(0, text.length - 1) * gap;

/** Escribe `text` (dígitos y guion) con la esquina inferior izquierda en (x,y). */
export function label(b: GcodeBuilder, text: string, x: number, y: number, s: LineStyle, gap = DIGIT_GAP): void {
  let cx = x;
  for (const ch of text) {
    const segs = SEGMENTS[ch];
    if (segs === undefined) throw new Error(`Carácter no rotulable: "${ch}"`);
    const pending = segs.split('').map((k) => SEG_PTS[k].map(([u, v]) => [cx + u * DIGIT_W, y + v * DIGIT_H] as P));
    let cur: P | null = null;
    while (pending.length > 0) {
      // Encadena el segmento que empiece (o acabe) donde está la boquilla; si no hay, el primero.
      let idx = 0;
      let flip = false;
      if (cur) {
        const near = (p: P) => Math.hypot(p[0] - cur![0], p[1] - cur![1]) < 1e-6;
        const j = pending.findIndex((sg) => near(sg[0]) || near(sg[1]));
        if (j >= 0) {
          idx = j;
          flip = !near(pending[j][0]);
        }
      }
      const [sg] = pending.splice(idx, 1);
      const p0 = flip ? sg[1] : sg[0];
      const p1 = flip ? sg[0] : sg[1];
      b.travel(p0[0], p0[1]);
      b.line(p1[0], p1[1], s);
      cur = p1;
    }
    cx += DIGIT_W + gap;
  }
}

/** Etiqueta centrada bajo un elemento de anchura `width` que empieza en `x`. */
export function labelCentered(b: GcodeBuilder, text: string, x: number, width: number, y: number, s: LineStyle): void {
  label(b, text, x + (width - textWidth(text)) / 2, y, s);
}
