import { describe, expect, it } from 'vitest';
import { countLayers } from '../src/generate.ts';
import { generateValidated, MATERIALS, PlanError, PRINTERS, TESTS, TOWER_W, type CalibInput, type TestId } from '../src/index.ts';

/* Una sola torre y pruebas opcionales (docs/DISEÑO_PLACA.md). */
const combos: TestId[][] = Array.from({ length: 15 }, (_, i) => TESTS.filter((_, b) => (i + 1) & (1 << b)));
/** Las cinco impresoras y materiales de los dorados. */
const machines = [
  ['p1s', 'pla', 'bambu'],
  ['h2d', 'abs', 'bambu'],
  ['a1mini', 'petg', 'bambu'],
  ['x1c', 'pa', 'bambu'],
  ['p1s', 'pla', 'klipper'],
] as const;

/** Extrusiones del cuerpo, en orden. */
const extrusions = (r: ReturnType<typeof generateValidated>) => r.validation.segments.filter((s) => s.inBody && s.kind === 'extrude');

function check(input: CalibInput) {
  const r = generateValidated(input);
  expect(r.validation.errors).toEqual([]);
  const tests = r.plan.tests;
  const types = new Set(extrusions(r).map((s) => s.elemType));
  expect([...types].filter((t) => ['flow', 'pa', 'vol', 'tower'].includes(t)).sort()).toEqual(tests.map((t) => (t === 'retract' ? 'tower' : t)).sort());
  expect(r.legend.rows.length).toBe(tests.some((t) => t !== 'retract') ? r.plan.temps.length : 0);
  expect(r.legend.towers.length).toBe(tests.includes('retract') ? 1 : 0);
  // Todo lo impreso queda dentro de la caja de la placa (de ella sale la zona de nivelado).
  const L = r.plan.layout;
  for (const s of extrusions(r)) {
    // Un rótulo de tres cifras sobre una barra de 4 mm sobresale hasta 2 mm (ya pasaba antes de la torre única).
    const over = s.elemType === 'label' ? 2 : 0;
    expect(s.x1).toBeGreaterThanOrEqual(L.origin.x - 1e-6);
    expect(s.x1).toBeLessThanOrEqual(L.origin.x + L.width + over + 1e-3);
    expect(s.y1).toBeGreaterThanOrEqual(L.origin.y - 1e-6);
    expect(s.y1).toBeLessThanOrEqual(L.origin.y + L.depth + 1e-6);
  }
  // Capas contadas (van a la cabecera y al M73) = cambios de capa emitidos.
  expect(r.gcode.split('\n').filter((l) => /^; LAYER \d+ z=/.test(l))).toHaveLength(countLayers(r.plan));
  return r;
}

describe('cada combinación de pruebas, en las impresoras de los dorados', () => {
  for (const [p, m, flavor] of machines)
    for (const nozzle of [0.2, 0.4, 0.6, 0.8])
      it(`${p} ${m} ${flavor} ${nozzle}`, () => {
        for (const tests of combos) check({ printer: PRINTERS[p], material: MATERIALS[m], nozzle, flavor, tests });
      });
});

describe('la torre única', () => {
  const base = { printer: PRINTERS.h2d, material: MATERIALS.abs, nozzle: 0.4, flavor: 'bambu' } as const;

  it('se imprime después de todas las filas y es lo último', () => {
    const r = check(base);
    const e = extrusions(r);
    const first = e.findIndex((s) => s.elemId.startsWith('t0'));
    expect(first).toBeGreaterThan(0);
    expect(e.slice(first).every((s) => s.elemId.startsWith('t0'))).toBe(true);
    expect(e.slice(0, first).every((s) => !s.elemId.startsWith('t0'))).toBe(true);
    expect(e[e.length - 1].z1).toBe(r.legend.towers[0].zTo);
    expect(r.validation.stats.maxZ).toBe(r.legend.towers[0].zTo);
  });

  it('va a la derecha de las filas, centrada en Y, y no tapa el hueco entre pilares', () => {
    const r = check(base);
    const L = r.plan.layout;
    const t = r.legend.towers[0];
    expect(L.towerPlace).toBe('right');
    expect(t.x).toBeGreaterThan(L.origin.x + L.rowWidth);
    // Bloque de 35 mm (rótulos, carril y base) que empieza 25 mm bajo los pilares: centrado con las filas.
    expect(t.y - 25 + 17.5).toBeCloseTo(L.origin.y + L.depth / 2, 6);
    const gap = [t.x + 8.5, t.x + TOWER_W - 8.5];
    const over = extrusions(r).filter((s) => s.elemType === 'tower' && s.z1 > t.base.zTo && Math.min(s.x0, s.x1) < gap[1] && Math.max(s.x0, s.x1) > gap[0]);
    expect(over).toEqual([]);
  });

  it('cada banda empieza con una ranura de 0,6 mm y usa su retracción al cruzar', () => {
    const r = check({ ...base, retractLens: [0.3, 0.9] });
    const t = r.legend.towers[0];
    const minX = (z: number) => Math.min(...extrusions(r).filter((s) => s.elemType === 'tower' && Math.abs(s.z1 - z) < 1e-6).flatMap((s) => [s.x0, s.x1]));
    const { zFrom } = t.bands[1];
    for (const dz of [0.2, 0.4, 0.6]) expect(minX(zFrom + dz)).toBeGreaterThan(minX(zFrom + 0.8) + 0.2);
    const lines = r.gcode.split('\n');
    const at = lines.indexOf('; TOWER 0 band retract=0.9');
    expect(lines.slice(at, lines.indexOf('; CALIB_BODY_END')).filter((l) => /^G1 E-/.test(l)).every((l) => l.startsWith('G1 E-0.9'))).toBe(true);
  });

  it('la ranura no baja de 0,6 mm con ninguna boquilla', () => {
    const grooved = [0.2, 0.4, 0.6, 0.8].map((nozzle) => {
      const r = check({ ...base, nozzle, tests: ['retract'], retractLens: [0.5] });
      const e = extrusions(r).filter((s) => s.elemType === 'tower' && s.z1 > r.legend.towers[0].base.zTo + 1e-6);
      const minX = (z: number) => Math.min(...e.filter((s) => s.z1 === z).flatMap((s) => [s.x0, s.x1]));
      const zs = [...new Set(e.map((s) => s.z1))];
      return zs.filter((z) => minX(z) > Math.min(...zs.map(minX)) + 0.1).length;
    });
    expect(grooved).toEqual([6, 3, 2, 2]);
  });

  it('a la temperatura elegida, que por defecto es la primera', () => {
    const temps = [270, 260, 250];
    const input = { ...base, temps };
    expect(check(input).legend.towers[0].temp).toBe(270);
    const r = check({ ...input, towerTemp: 250 });
    expect(r.legend.towers[0].temp).toBe(250);
    const waits = r.gcode.split('\n').filter((l) => l.startsWith('M109')).map((l) => l.slice(6));
    expect(waits).toEqual(['270', '260', '250', '250']);
    expect(() => generateValidated({ ...input, towerTemp: 255 })).toThrow(PlanError);
    expect(() => generateValidated({ ...input, tests: [] })).toThrow(PlanError);
  });

  it('solo retracción: sin filas, una sola espera a la temperatura de la torre, purga y número', () => {
    const r = check({ ...base, tests: ['retract'], temps: [270, 260], towerTemp: 260 });
    expect(r.gcode.split('\n').filter((l) => l.startsWith('M109'))).toEqual(['M109 S260']);
    expect(r.gcode).toContain('M104 S260');
    const ids = new Set(extrusions(r).map((s) => s.elemId));
    expect([...ids].sort()).toEqual(['plate-no', 't0', 't0-label', 't0-purge']);
    expect([r.plan.layout.width, r.plan.layout.depth]).toEqual([36, 40]);
  });

  it('no frena sin dato de enfriamiento; con él, frena los pilares y no la base', () => {
    const feeds = (cooling: CalibInput['material']['cooling']) => {
      const r = check({ ...base, material: { ...MATERIALS.abs, cooling }, tests: ['retract'] });
      return [...new Set(extrusions(r).filter((s) => s.elemType === 'tower' && s.z1 > 1.1).map((s) => Math.round(s.f / 60)))];
    };
    expect(feeds(undefined)).toEqual([80]);
    const slow = feeds({ layerTime: 12, minSpeed: 10 });
    // Dos pilares de 8 × 8 a 0,45 de línea: 284 mm en 12 s.
    expect(Math.max(...slow)).toBeLessThanOrEqual(33);
    expect(Math.min(...slow)).toBeGreaterThanOrEqual(10);
    expect(generateValidated({ ...base, material: { ...MATERIALS.abs, cooling: null } }).warnings.map((w) => w.code)).toContain('tower-cooling-unread');
  });
});
