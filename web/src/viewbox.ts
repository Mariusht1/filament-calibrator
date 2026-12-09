/** Rectángulo del viewBox: [x, y, ancho, alto], en mm. */
export type Box = [number, number, number, number];

/** Acercamiento máximo sobre la vista completa. */
export const MAX_ZOOM = 12;

/** Mantiene la caja dentro de la vista completa (no se puede ir más allá del dibujo). */
export function clampBox(b: Box, full: Box): Box {
  const w = Math.min(full[2], Math.max(full[2] / MAX_ZOOM, b[2]));
  const h = (w * full[3]) / full[2]; // misma proporción que el dibujo: no se deforma
  const x = Math.min(full[0] + full[2] - w, Math.max(full[0], b[0]));
  const y = Math.min(full[1] + full[3] - h, Math.max(full[1], b[1]));
  return [x, y, w, h];
}

/** Acerca (`k` > 1) o aleja (`k` < 1) dejando quieto el punto (px, py) del dibujo. */
export function zoomAt(b: Box, full: Box, k: number, px: number, py: number): Box {
  const w = Math.min(full[2], Math.max(full[2] / MAX_ZOOM, b[2] / k));
  const s = w / b[2];
  return clampBox([px - (px - b[0]) * s, py - (py - b[1]) * s, w, b[3] * s], full);
}

/** Desplaza la caja (dx, dy) mm. */
export const panBy = (b: Box, full: Box, dx: number, dy: number): Box => clampBox([b[0] + dx, b[1] + dy, b[2], b[3]], full);

/** ¿Está acercada? (si no, el gesto de un dedo se deja al desplazamiento de la página). */
export const zoomed = (b: Box, full: Box): boolean => b[2] < full[2] - 1e-6;
