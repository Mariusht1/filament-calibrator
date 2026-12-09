import { describe, expect, it } from 'vitest';
import { chipFor, matches, samePlate } from './chips.ts';
import { clampBox, panBy, zoomAt, zoomed, type Box } from './viewbox.ts';

describe('enlace entre fichas y vista previa', () => {
  it('una ficha de flujo señala ese parche en todas las filas y nada más', () => {
    const c = { field: 'flow', i: 2 } as const;
    expect(['r0-flow2', 'r4-flow2'].every((id) => matches(id, c))).toBe(true);
    expect(['r0-flow12', 'r0-flow1', 'r0-pa2', 't2'].some((id) => matches(id, c))).toBe(false);
  });

  it('la fila señala sus elementos y no la torre; la retracción, la torre y su banda', () => {
    const row = { field: 'temps', i: 1 } as const;
    expect(['r1-purge', 'r1-vol0'].every((id) => matches(id, row))).toBe(true);
    expect(['r10-purge', 't0', 't0-b1', 'r0-flow1'].some((id) => matches(id, row))).toBe(false);
    const band = { field: 'retract', i: 3 } as const;
    expect(['t0', 't0-label', 't0-b3'].every((id) => matches(id, band))).toBe(true);
    expect(['t0-b2', 't0-purge', 'r1-purge'].some((id) => matches(id, band))).toBe(false);
  });

  it('un toque marca solo una ficha sin ambigüedad', () => {
    expect(chipFor('r3-pa4')).toEqual({ field: 'pa', i: 4 });
    expect(chipFor('r2-purge')).toEqual({ field: 'temps', i: 2 });
    expect(chipFor('t0-b1')).toEqual({ field: 'retract', i: 1 });
    expect(chipFor('t0')).toBeNull(); // la torre desde arriba no dice la banda
    expect(chipFor('e0')).toBeNull();
  });

  it('solo se enlaza si la vista previa es la placa de las fichas', () => {
    const plan = { printer: { name: 'P' }, material: { name: 'M' }, temps: [220], flowMults: [1], paValues: [0.02], volFlows: [10], retractLens: [0.8] };
    const last = { printer: 'P', material: 'M', temps: [220], flow: [1], pa: [0.02], vol: [10], retract: [0.8] };
    expect(samePlate(plan, last)).toBe(true);
    expect(samePlate({ ...plan, temps: [225] }, last)).toBe(false);
  });
});

describe('zoom y desplazamiento del viewBox', () => {
  const full: Box = [0, 0, 200, 100];
  it('acerca dejando quieto el punto bajo el puntero y no deforma', () => {
    const b = zoomAt(full, full, 2, 50, 50);
    expect(b).toEqual([25, 25, 100, 50]);
    expect(zoomed(b, full)).toBe(true);
  });
  it('no sale del dibujo ni pasa de los topes', () => {
    expect(zoomAt(full, full, 0.5, 10, 10)).toEqual(full);
    expect(zoomAt(full, full, 1000, 0, 0)[2]).toBeCloseTo(200 / 12);
    expect(panBy([25, 25, 100, 50], full, -500, 500)).toEqual([0, 50, 100, 50]);
    expect(clampBox([-5, -5, 300, 10], full)).toEqual(full);
  });
});
