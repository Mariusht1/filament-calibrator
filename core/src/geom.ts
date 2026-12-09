import type { Rect } from './types.ts';

export const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0, y0, x1, y1 });

export const inflate = (r: Rect, d: number): Rect => ({ x0: r.x0 - d, y0: r.y0 - d, x1: r.x1 + d, y1: r.y1 + d });

export const rectsOverlap = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

export const rectContains = (outer: Rect, inner: Rect, eps = 1e-9): boolean =>
  inner.x0 >= outer.x0 - eps && inner.y0 >= outer.y0 - eps && inner.x1 <= outer.x1 + eps && inner.y1 <= outer.y1 + eps;

export const pointInRect = (x: number, y: number, r: Rect, eps = 1e-9): boolean =>
  x >= r.x0 - eps && x <= r.x1 + eps && y >= r.y0 - eps && y <= r.y1 + eps;

/**
 * ¿El segmento (x0,y0)-(x1,y1) pasa por el interior del rectángulo? (Liang-Barsky)
 * Tocar solo el borde no cuenta.
 */
export function segIntersectsRect(x0: number, y0: number, x1: number, y1: number, r: Rect): boolean {
  const eps = 1e-9;
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - (r.x0 + eps), r.x1 - eps - x0, y0 - (r.y0 + eps), r.y1 - eps - y0];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

/** Área de la sección del filamento, mm². */
export const filamentArea = (diameter: number): number => Math.PI * (diameter / 2) ** 2;

/**
 * Longitud de filamento para un tramo (modelo de sección rectangular):
 * E = flujo × ancho × alto × longitud / (π × (Ø/2)²)
 */
export const extrusionLength = (flow: number, w: number, h: number, len: number, filamentDiameter: number): number =>
  (flow * w * h * len) / filamentArea(filamentDiameter);

/** Número con como mucho `d` decimales, sin ceros de relleno ni "-0". */
export function num(v: number, d = 3): string {
  let s = v.toFixed(d);
  if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

export const round = (v: number, d: number): number => Number(v.toFixed(d));

/** ¿Los puntos son exactamente las esquinas de su envolvente (rectángulo alineado con los ejes)? Rechaza círculos, L y puntos intermedios. */
export function isAxisRect(pts: number[][]): boolean {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (!(x1 - x0 > 0) || !(y1 - y0 > 0)) return false;
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const corner = (p: number[], x: number, y: number) => eq(p[0], x) && eq(p[1], y);
  return (
    pts.every((p) => (eq(p[0], x0) || eq(p[0], x1)) && (eq(p[1], y0) || eq(p[1], y1))) &&
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].every(([x, y]) => pts.some((p) => corner(p, x, y)))
  );
}

/** Mayor desfase absoluto (mm) de una lista de «XxY» (extruder_offset, una por herramienta); null si algo no se puede leer. */
export function maxOffset(items: string[]): number | null {
  let max = 0;
  for (const s of items) {
    const m = /^\s*(-?\d+(?:\.\d+)?)x(-?\d+(?:\.\d+)?)\s*$/.exec(s);
    if (!m) return null;
    max = Math.max(max, Math.abs(Number(m[1])), Math.abs(Number(m[2])));
  }
  return items.length > 0 ? max : null;
}
