import { expect, it } from 'vitest';
import { generateValidated, MATERIALS, PRINTERS, renderSvg, topView } from '../../core/src/index.ts';
import { plateBox, rulerSvg, svgBody, tiles, tileSvg, TILE_H, TILE_W } from './sheet.ts';

const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, flavor: 'bambu' });
const segs = r.validation.segments;
const attrs = (svg: string, tag: string) => [...svg.matchAll(new RegExp(`<${tag} ([^>]*)>`, 'g'))].map((m) => Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));

it('topView da las mismas coordenadas que dibuja la vista previa (cama y marcas)', () => {
  const svg = renderSvg(segs, PRINTERS.p1s, { marks: [{ x: 100, y: 50, id: 'm' }] });
  const bed = topView(PRINTERS.p1s, PRINTERS.p1s.bed);
  const rect = attrs(svg, 'rect').find((a) => a.fill === '#f4f5f7')!;
  expect([+rect.x, +rect.y, +rect.width, +rect.height]).toEqual([bed.x, bed.y, bed.w, bed.h]);
  const c = attrs(svg, 'circle').find((a) => a['data-el'] === 'm')!;
  const m = topView(PRINTERS.p1s, { x0: 100, x1: 100, y0: 50, y1: 50 });
  expect([+c.cx, +c.cy]).toEqual([m.x, m.y]);
});

it('la caja de la placa cubre todo lo extruido, y solo eso', () => {
  const b = plateBox(segs);
  const ext = segs.filter((s) => s.inBody && s.kind === 'extrude');
  expect(ext.every((s) => Math.min(s.x0, s.x1) > b.x0 && Math.max(s.x0, s.x1) < b.x1 && Math.min(s.y0, s.y1) > b.y0 && Math.max(s.y0, s.y1) < b.y1)).toBe(true);
  expect(b.x1 - b.x0).toBeLessThan(PRINTERS.p1s.bed.x1 - PRINTERS.p1s.bed.x0);
});

it('lo que no cabe en una hoja se parte en hojas iguales, por filas desde atrás a la izquierda, sin huecos', () => {
  expect(tiles({ x0: 10, y0: 20, x1: 100, y1: 120 }).rects).toHaveLength(1);
  const box = { x0: 0, y0: 0, x1: 2 * TILE_W + 1, y1: TILE_H + 1 };
  const { nx, rects } = tiles(box);
  expect([nx, rects.length]).toEqual([3, 6]);
  expect(rects[0]).toMatchObject({ x0: 0, y1: box.y1 });
  expect(rects[5]).toMatchObject({ x1: box.x1, y0: 0 });
  for (const t of rects) expect(t.x1 - t.x0 <= TILE_W && t.y1 - t.y0 <= TILE_H).toBe(true);
  expect(rects[1].x0).toBe(rects[0].x1);
  expect(rects[3].y1).toBe(rects[0].y0);
});

it('cada hoja está a tamaño real (1 unidad = 1 mm) y dice con qué hoja se une por cada lado', () => {
  const rect = { x0: 50, y0: 60, x1: 170, y1: 200 };
  const svg = tileSvg(svgBody(renderSvg(segs, PRINTERS.p1s)), PRINTERS.p1s, rect, { right: 2, down: 4 });
  const a = attrs(svg, 'svg')[0];
  const [, , vw, vh] = a.viewBox.split(' ').map(Number);
  expect([a.width, a.height]).toEqual([`${vw}mm`, `${vh}mm`]);
  expect([vw, vh]).toEqual([120, 140]);
  expect(svg).toContain('2 →');
  expect(svg).toContain('↓ 4');
  expect(svg).not.toContain('←');
  expect(svg).not.toMatch(/style=|<style/); // CSP: style-src 'self'
});

it('la regla mide 50 mm en el papel: una raya por milímetro, del 0 al 50', () => {
  const svg = rulerSvg();
  const a = attrs(svg, 'svg')[0];
  expect(a.width).toBe(`${a.viewBox.split(' ').map(Number)[2]}mm`);
  const d = attrs(svg, 'path')[0].d;
  expect(d.match(/M/g)).toHaveLength(51);
  expect(d).toMatch(/^M0 0/);
  expect(d).toContain('M50 0');
});

it('la vista previa pinta los trazos con el color pleno: con opacidad, caudal y torre no llegan a 3:1 sobre la cama', () => {
  const svg = renderSvg(segs, PRINTERS.p1s);
  expect(attrs(svg, 'g').filter((a) => a.opacity !== undefined)).toEqual([]);
});

it('la regla deja sitio al «mm» del final (de x = 51 a unos 55,7 con letra de 2,6)', () => {
  const [x, , w] = attrs(rulerSvg(), 'svg')[0].viewBox.split(' ').map(Number);
  expect(x + w).toBeGreaterThanOrEqual(57);
});
