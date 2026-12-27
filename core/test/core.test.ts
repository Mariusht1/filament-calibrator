import { describe, expect, it } from 'vitest';
import { GcodeBuilder } from '../src/builder.ts';
import { MATERIALS, PRINTERS } from '../src/data.ts';
import { chevronSpan, label, rectFill, textWidth } from '../src/elements.ts';
import { FLAVORS, inheritedFactors, inheritedWarnings, unsupportedMachine } from '../src/flavor.ts';
import { extrusionLength, filamentArea, isAxisRect, maxOffset, num, rectsOverlap, segIntersectsRect } from '../src/geom.ts';
import { defaultTemps, findPosition, PlanError, resolvePlan } from '../src/plan.ts';
import { bandsThatFit, cooledSpeed, towerHeight, towerLayerCount, TOWER_MAX_H } from '../src/tower.ts';
import { generateValidated } from '../src/index.ts';

const opts = {
  filamentDiameter: 1.75,
  retractLen: 0.8,
  retractSpeed: 30,
  travelSpeed: 250,
  zSpeed: 12,
  zHop: 0.4,
  minRetractTravel: 2,
  clearance: 0.6,
  startZ: 3,
};

/** Suma de E de las líneas G1 (extrusión relativa). */
const sumE = (lines: string[]) =>
  lines.reduce((acc, l) => {
    const m = /^G1 .*E(-?[\d.]+)/.exec(l);
    return m ? acc + Number(m[1]) : acc;
  }, 0);

describe('geometría y cálculo de E', () => {
  it('E = flujo × ancho × alto × longitud / área del filamento', () => {
    // 0,45 × 0,2 × 100 mm = 9 mm³; área de 1,75 mm = 2,40528 mm²
    expect(filamentArea(1.75)).toBeCloseTo(2.40528, 5);
    expect(extrusionLength(1, 0.45, 0.2, 100, 1.75)).toBeCloseTo(9 / 2.40528, 4);
    expect(extrusionLength(1.08, 0.45, 0.2, 100, 1.75)).toBeCloseTo((9 * 1.08) / 2.40528, 4);
  });

  it('num() no deja ceros de relleno ni -0', () => {
    expect(num(1.5)).toBe('1.5');
    expect(num(2)).toBe('2');
    expect(num(-0.00001)).toBe('0');
    expect(num(0.12345, 5)).toBe('0.12345');
  });

  it('intersección segmento-rectángulo', () => {
    const r = { x0: 0, y0: 0, x1: 18, y1: 28 };
    expect(segIntersectsRect(-5, 10, 30, 10, r)).toBe(true);
    expect(segIntersectsRect(20, 0, 20, 50, r)).toBe(false);
    expect(segIntersectsRect(18, 0, 18, 28, r)).toBe(false); // solo toca el borde
    expect(segIntersectsRect(5, 5, 6, 6, r)).toBe(true); // completamente dentro
    expect(rectsOverlap(r, { x0: 18, y0: 0, x1: 30, y1: 10 })).toBe(false);
  });
});

describe('constructor de G-code', () => {
  it('un rectángulo macizo deposita el volumen del rectángulo', () => {
    const b = new GcodeBuilder(opts);
    b.setLayer(0.2);
    b.element('flow', 't');
    const s = { w: 0.45, h: 0.2, flow: 1, speed: 80 };
    rectFill(b, { x0: 10, y0: 10, x1: 23, y1: 26 }, s, { perimeters: 1, alongX: true });
    const volume = b.filamentUsed * filamentArea(1.75);
    const nominal = 13 * 16 * 0.2;
    // El solape perímetro-relleno (15 % de un ancho) y los enlaces del zigzag añaden un poco.
    expect(volume).toBeGreaterThan(nominal * 0.97);
    expect(volume).toBeLessThan(nominal * 1.06);
  });

  it('no entra al relleno si su única línea mide cero', () => {
    const b = new GcodeBuilder(opts);
    b.setLayer(0.2);
    b.element('flow', 't');
    // Con un perímetro, el hueco interior mide justo un ancho de línea en X y en Y.
    rectFill(b, { x0: 10, y0: 10, x1: 10 + 2.7 * 0.45, y1: 10 + 2.7 * 0.45 }, { w: 0.45, h: 0.2, flow: 1, speed: 80 }, { perimeters: 1, alongX: true });
    expect(b.toString().trim().split('\n').at(-1)).toBe('G1 X10.225 Y10.225 E0.02862');
  });

  it('el multiplicador de flujo escala E linealmente', () => {
    const run = (flow: number) => {
      const b = new GcodeBuilder(opts);
      b.setLayer(0.2);
      b.element('flow', 't');
      rectFill(b, { x0: 10, y0: 10, x1: 23, y1: 26 }, { w: 0.45, h: 0.2, flow, speed: 80 }, { perimeters: 1, alongX: false });
      return b.filamentUsed;
    };
    expect(run(1.08) / run(1)).toBeCloseTo(1.08, 3);
  });

  it('retracciones y desretracciones cuadran, también al cambiar la longitud', () => {
    const b = new GcodeBuilder(opts);
    b.setLayer(0.2);
    b.element('x', 'a');
    const s = { w: 0.45, h: 0.2, flow: 1, speed: 80 };
    b.travel(10, 10);
    b.line(20, 10, s);
    b.travel(40, 10, { flat: true, retractLen: 0.2 });
    b.line(50, 10, s);
    b.travel(80, 10, { flat: true, retractLen: 1.2 });
    b.line(90, 10, s);
    b.travel(100, 50);
    b.line(110, 50, s);
    expect(b.retracted).toBe(0);
    const pureE = b.out.filter((l) => /^G1 E/.test(l)).map((l) => Number(/E(-?[\d.]+)/.exec(l)![1]));
    expect(pureE.reduce((a, v) => a + v, 0)).toBeCloseTo(0, 9);
    expect(pureE).toContain(-0.2);
    expect(pureE).toContain(-1.2);
    expect(sumE(b.out)).toBeCloseTo(b.filamentUsed, 6);
  });

  it('los viajes largos retraen y suben Z; los cortos no', () => {
    const b = new GcodeBuilder(opts);
    b.setLayer(0.2);
    b.element('x', 'a');
    const s = { w: 0.45, h: 0.2, flow: 1, speed: 80 };
    b.travel(10, 10);
    b.line(20, 10, s);
    const n = b.out.length;
    b.travel(21, 10); // 1 mm
    expect(b.out.slice(n)).toEqual(['G1 X21 Y10 F15000']);
    b.line(22, 10, s);
    const m = b.out.length;
    b.travel(60, 10); // 38 mm
    // Sube a la capa + holgura (0,6) sobre lo que acaba de imprimir.
    expect(b.out.slice(m)).toEqual(['G1 E-0.8 F1800', 'G1 Z0.8 F720', 'G1 X60 Y10 F15000']);
  });

  it('pasa por encima de lo ya impreso con holgura', () => {
    const b = new GcodeBuilder(opts);
    const s = { w: 0.45, h: 0.2, flow: 1, speed: 80 };
    b.element('x', 'alto');
    b.setLayer(1.0);
    b.travel(50, 10);
    b.line(50, 30, s); // obstáculo de 1 mm en x=50
    b.element('x', 'bajo');
    b.setLayer(0.2);
    b.travel(10, 20);
    b.line(20, 20, s);
    const n = b.out.length;
    b.travel(90, 20); // cruza x=50
    const zLine = b.out.slice(n).find((l) => /^G1 Z/.test(l));
    expect(zLine).toBe('G1 Z1.6 F720');
  });

  it('nunca extruye con el filamento retraído', () => {
    const b = new GcodeBuilder(opts);
    b.setLayer(0.2);
    b.element('x', 'a');
    b.travel(10, 10);
    b.retract();
    b.line(20, 10, { w: 0.45, h: 0.2, flow: 1, speed: 80 });
    const i = b.out.findIndex((l) => l.includes('X20'));
    expect(b.out[i - 1]).toMatch(/^G1 E0\.8/);
  });
});

describe('elementos', () => {
  it('rótulos de 7 segmentos: anchura y caracteres admitidos', () => {
    expect(textWidth('100')).toBe(8);
    expect(textWidth('5')).toBe(2);
    const b = new GcodeBuilder(opts);
    b.setLayer(0.2);
    b.element('label', 'l');
    label(b, '0123456789-', 10, 10, { w: 0.45, h: 0.2, flow: 1, speed: 40 });
    expect(b.filamentUsed).toBeGreaterThan(0);
    // Siglas de los bloques: solo las letras que se leen en 7 segmentos.
    for (const sigla of ['t', 'FL', 'PA', 'CA', 'rE']) label(b, sigla, 10, 20, { w: 0.45, h: 0.2, flow: 1, speed: 40 });
    expect(() => label(b, 'K', 10, 10, { w: 0.45, h: 0.2, flow: 1, speed: 40 })).toThrow();
  });

  it('el 8 tiene siete segmentos y el 1 dos', () => {
    const count = (ch: string) => {
      const b = new GcodeBuilder(opts);
      b.setLayer(0.2);
      b.element('label', 'l');
      label(b, ch, 10, 10, { w: 0.45, h: 0.2, flow: 1, speed: 40 });
      return b.out.filter((l) => /^G1 X.* E/.test(l)).length;
    };
    expect(count('8')).toBe(7);
    expect(count('1')).toBe(2);
    expect(count('-')).toBe(1);
  });

  it('anchura del chevron', () => {
    expect(chevronSpan(16, 1, 0.45)).toBe(8);
    expect(chevronSpan(16, 3, 0.45)).toBeCloseTo(8 + 2 * 0.45 * Math.SQRT2, 9);
  });
});

describe('órdenes de pressure advance por firmware', () => {
  it('usa la forma verificada de cada firmware', () => {
    expect(FLAVORS.bambu.setPA(0.02)).toEqual(['M400', 'M900 K0.02']);
    expect(FLAVORS.marlin.setPA(0.02)).toEqual(['M900 K0.02']);
    expect(FLAVORS.klipper.setPA(0.035)).toEqual(['SET_PRESSURE_ADVANCE ADVANCE=0.035']);
    expect(FLAVORS.rrf.setPA(0.035)).toEqual(['M572 D0 S0.035']);
    expect(FLAVORS.marlin2.setPA(0.02)).toEqual(['M900 K0.02']);
  });

  it('cada dialecto lee solo su propia orden de K', () => {
    expect(FLAVORS.prusa.readPA('M572 S0.04')).toBe(0.04);
    expect(FLAVORS.marlin.readPA('M900 K0.04')).toBe(0.04);
    expect(FLAVORS.klipper.readPA('SET_PRESSURE_ADVANCE ADVANCE=0.04')).toBe(0.04);
    expect(FLAVORS.klipper.readPA('set_pressure_advance advance=0.04 smooth_time=0.04')).toBe(0.04);
    expect(FLAVORS.rrf.readPA('M572 D0 S0.04')).toBe(0.04);
    // La de otro firmware, o una sin valor, no cuenta.
    expect(FLAVORS.klipper.readPA('M900 K0.04')).toBeNull();
    expect(FLAVORS.marlin.readPA('M572 S0.04')).toBeNull();
    expect(FLAVORS.rrf.readPA('M572 S0.04')).toBeNull();
    expect(FLAVORS.klipper.readPA('SET_PRESSURE_ADVANCE')).toBeNull();
  });

  it('aceleración y ventilador por dialecto', () => {
    expect(FLAVORS.prusa.accel(1000)).toBe('M204 P1000');
    expect(FLAVORS.marlin2.accel(1000)).toBe('M204 P1000');
    expect(FLAVORS.rrf.accel(1000)).toBe('M204 P1000');
    // Marlin heredado y Klipper: «M204 P» suelto no lo entienden.
    expect(FLAVORS.marlin.accel(1000)).toBe('M204 S1000');
    expect(FLAVORS.klipper.accel(1000)).toBe('M204 S1000');
    // Nunca «M106 P»: Klipper lo ignora y otros firmwares lo toman como otro ventilador.
    expect(FLAVORS.klipper.fan(100)).toBe('M106 S255');
    expect(FLAVORS.klipper.fan(0)).toBe('M107');
    // RepRapFirmware toma S de 0 a 1 como fracción: S1 sería el 100 %, no el 0,4 %.
    expect(FLAVORS.marlin.fan(0.4)).toBe('M106 S1');
    expect(FLAVORS.rrf.fan(0.4)).toBe('M106 S2');
    expect(FLAVORS.rrf.fan(100)).toBe('M106 S255');
  });
});

describe('plan y colocación', () => {
  it('temperaturas por defecto centradas y dentro del rango', () => {
    expect(defaultTemps(MATERIALS.pla)).toEqual([230, 225, 220, 215, 210]);
    expect(defaultTemps(MATERIALS.pa)).toEqual([300, 295, 290, 285, 280]);
    for (const m of Object.values(MATERIALS)) {
      for (const t of defaultTemps(m)) {
        expect(t).toBeGreaterThanOrEqual(m.tempMin);
        expect(t).toBeLessThanOrEqual(m.tempMax);
      }
    }
  });

  it('rechaza temperaturas con decimales', () => {
    expect(() => resolvePlan({ printer: PRINTERS.x1c, material: MATERIALS.pla, nozzle: 0.4, temps: [220.2, 220.4, 219.5] })).toThrow(/enteros/);
    expect(() => resolvePlan({ printer: PRINTERS.x1c, material: MATERIALS.pla, nozzle: 0.4, temps: [220, 215] })).not.toThrow();
  });

  it('con un filamento de más caudal que el hotend, la placa por defecto pasa su validador', () => {
    for (const [printer, nozzle] of [[PRINTERS.x1c, 0.8], [PRINTERS.a1mini, 0.8]] as const) {
      const r = generateValidated({ printer, material: { ...MATERIALS.pla, maxVolumetric: printer.maxVolumetric! + 3 }, nozzle });
      expect(r.validation.errors.map((e) => e.code), printer.id).not.toContain('volumetric');
    }
  });

  it('al recortar los K no repite valores, y avisa si dos rótulos de K coinciden', () => {
    const ks = Array.from({ length: 9 }, (_, i) => 0.023 + i * 0.0005);
    const trimmed = resolvePlan({ printer: PRINTERS.a1mini, material: MATERIALS.pla, nozzle: 0.4, paValues: ks });
    expect(new Set(trimmed.paValues).size).toBe(trimmed.paValues.length);
    const codes = resolvePlan({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, paValues: ks }).warnings.map((w) => w.code);
    expect(codes).toContain('pa-labels-repeated');
    expect(resolvePlan({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 }).warnings.map((w) => w.code)).not.toContain('pa-labels-repeated');
  });

  it('la purga no supera el caudal máximo del filamento', () => {
    const p = resolvePlan({ printer: PRINTERS.p1s, material: { ...MATERIALS.pla, maxVolumetric: 2 }, nozzle: 0.4 });
    expect(p.speeds.purge * 2 * p.nozzle * p.firstLayerH).toBeLessThanOrEqual(2);
  });

  it('valores por defecto del encargo en P1S + PLA', () => {
    const p = resolvePlan({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 });
    expect(p.lineW).toBe(0.45);
    expect(p.layerH).toBe(0.2);
    expect(p.flowMults).toEqual([0.92, 0.96, 1, 1.04, 1.08]);
    expect(p.retractLens).toEqual([0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6]);
    expect(p.tests).toEqual(['flow', 'pa', 'vol', 'retract']);
    expect(p.towerTemp).toBe(p.temps[0]);
    expect(p.paValues).toHaveLength(11);
    expect(p.paValues[0]).toBe(0);
    expect(p.paValues[10]).toBe(0.05);
    expect(p.layout.towerPlace).toBe('right');
    expect(p.layout.elemH).toBe(16);
    expect(p.warnings.some((w) => w.code === 'trimmed')).toBe(false);
  });

  it('la matriz queda dentro de la cama y fuera de las zonas excluidas', () => {
    for (const printer of Object.values(PRINTERS)) {
      const p = resolvePlan({ printer, material: MATERIALS.pla, nozzle: 0.4 });
      const L = p.layout;
      const box = { x0: L.origin.x, y0: L.origin.y, x1: L.origin.x + L.width, y1: L.origin.y + L.depth };
      expect(box.x0).toBeGreaterThanOrEqual(printer.bed.x0 + p.margin - 1e-6);
      expect(box.y0).toBeGreaterThanOrEqual(printer.bed.y0 + p.margin - 1e-6);
      expect(box.x1).toBeLessThanOrEqual(printer.bed.x1 - p.margin + 1e-6);
      expect(box.y1).toBeLessThanOrEqual(printer.bed.y1 - p.margin + 1e-6);
      for (const ex of printer.exclude) expect(rectsOverlap(box, ex)).toBe(false);
    }
  });

  it('la separación con las zonas excluidas es max(2, extruderOffset)', () => {
    const base = resolvePlan({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 }).layout;
    // Franja que invade el borde superior de la placa centrada, para obligarla a desplazarse.
    const ex = { x0: PRINTERS.p1s.bed.x0, y0: base.origin.y + base.depth - 1, x1: PRINTERS.p1s.bed.x1, y1: PRINTERS.p1s.bed.y1 };
    for (const extruderOffset of [0, 1, 6]) {
      const printer = { ...PRINTERS.p1s, exclude: [ex], extruderOffset };
      const p = resolvePlan({ printer, material: MATERIALS.pla, nozzle: 0.4, margin: 0 });
      const L = p.layout;
      const box = { x0: L.origin.x, y0: L.origin.y, x1: L.origin.x + L.width, y1: L.origin.y + L.depth };
      const gap = ex.y0 - box.y1;
      const need = Math.max(2, extruderOffset);
      expect(gap, `extruderOffset ${extruderOffset}`).toBeGreaterThanOrEqual(need - 1e-6);
      // Si solo cuenta lo mínimo, la placa queda justo a esa distancia (rejilla de 1 mm).
      expect(gap).toBeLessThan(need + 1 + 1e-6);
    }
  });

  it('en A1 mini reduce la matriz y avisa de lo recortado', () => {
    const p = resolvePlan({ printer: PRINTERS.a1mini, material: MATERIALS.pla, nozzle: 0.4 });
    const w = p.warnings.find((x) => x.code === 'trimmed');
    expect(w).toBeDefined();
    expect(p.temps.length).toBeLessThan(5);
    expect(p.layout.towerPlace).toBe('behind');
    expect(p.warnings.some((x) => x.code === 'tower-behind')).toBe(true);
  });

  it('busca otra posición si el centro pisa una zona excluida', () => {
    const bed = { x0: 0, y0: 0, x1: 100, y1: 100 };
    const centre = findPosition(bed, [], 5, 40, 40);
    expect(centre).toEqual({ x: 30, y: 30 });
    const moved = findPosition(bed, [{ x0: 40, y0: 40, x1: 60, y1: 60 }], 5, 30, 30);
    expect(moved).not.toBeNull();
    const r = { x0: moved!.x, y0: moved!.y, x1: moved!.x + 30, y1: moved!.y + 30 };
    expect(rectsOverlap(r, { x0: 38, y0: 38, x1: 62, y1: 62 })).toBe(false);
    expect(findPosition(bed, [], 5, 95, 10)).toBeNull();
  });

  it('la lista de temperaturas por defecto no pasa del máximo de la impresora', () => {
    const printer = { ...PRINTERS.a1mini, maxNozzleTemp: 320 };
    const p = resolvePlan({ printer, material: { ...MATERIALS.pa, nozzleTemp: 315, tempMin: 280, tempMax: 350 }, nozzle: 0.4 });
    expect(Math.max(...p.temps)).toBe(320);
  });

  it('avisa si la temperatura supera el máximo de la impresora o el rango del material', () => {
    const p = resolvePlan({ printer: PRINTERS.a1mini, material: MATERIALS.pa, nozzle: 0.4, temps: [320] });
    expect(p.warnings.some((w) => w.code === 'temp-over-printer')).toBe(true);
    expect(p.warnings.some((w) => w.code === 'temp-out-of-range')).toBe(true);
    expect(p.warnings.some((w) => w.code === 'needs-hardened')).toBe(true);
  });

  it('declara los límites sin verificar del P1S', () => {
    const p = resolvePlan({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 });
    for (const code of ['nozzle-limit-unverified', 'bed-limit-unverified', 'flow-limit-unverified'])
      expect(p.warnings.some((w) => w.code === code)).toBe(true);
  });

  it('recorta velocidades al caudal del material y los caudales al hotend', () => {
    const tpu = resolvePlan({ printer: PRINTERS.x1c, material: MATERIALS.tpu, nozzle: 0.4 });
    expect(tpu.speeds.pa * tpu.lineW * tpu.layerH).toBeLessThanOrEqual(MATERIALS.tpu.maxVolumetric + 1e-9);
    const big = resolvePlan({ printer: PRINTERS.a1mini, material: MATERIALS.pla, nozzle: 0.4, volFlows: [10, 20, 40] });
    expect(Math.max(...big.volFlows)).toBeLessThanOrEqual(28);
    expect(big.warnings.some((w) => w.code === 'flow-clamped')).toBe(true);
  });

  it('rechaza entradas no válidas', () => {
    const base = { printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 };
    expect(() => resolvePlan({ ...base, temps: [] })).toThrow(PlanError);
    expect(() => resolvePlan({ ...base, flowMults: [2] })).toThrow(PlanError);
    expect(() => resolvePlan({ ...base, nozzle: 0 })).toThrow(PlanError);
    expect(() => resolvePlan({ ...base, paWalls: 9 })).toThrow(PlanError);
    // P1S sin máximo oficial: el tope es el del filamento (un «2600» por «260» no pasa).
    expect(() => resolvePlan({ ...base, temps: [MATERIALS.pla.tempMax + 1] })).toThrow(/máximo del filamento/);
    expect(() => resolvePlan({ ...base, temps: [MATERIALS.pla.tempMax] })).not.toThrow();
    // Un «8» de más en la retracción o en K no llega a la impresora.
    const r = PRINTERS.p1s.retraction['0.4'];
    expect(() => resolvePlan({ ...base, retractLens: [r, 4 * r + 0.1] })).toThrow(/Retracción de más de/);
    expect(() => resolvePlan({ ...base, retractLens: [r, 4 * r] })).not.toThrow();
    // Ni un caudal de más del doble del máximo del filamento, aunque no se conozca el del hotend (P1S).
    const q = MATERIALS.pla.maxVolumetric;
    expect(() => resolvePlan({ ...base, volFlows: [q, 2 * q + 0.1] })).toThrow(/Caudal de más de 42 mm³\/s/);
    expect(() => resolvePlan({ ...base, volFlows: [q, 2 * q] })).not.toThrow();
    expect(() => resolvePlan({ ...base, paValues: [0.02, 20] })).toThrow(/Valores de K/);
    expect(() => resolvePlan({ ...base, paValues: [0, 2] })).not.toThrow();
    // El K de impresión (el elegido en una placa anterior, leído del navegador) tiene el mismo tope.
    for (const k of [-0.01, 2.5, NaN]) expect(() => resolvePlan({ ...base, defaultPA: k }), String(k)).toThrow(/K de impresión/);
    expect(resolvePlan({ ...base, defaultPA: 0.03 }).defaultPA).toBe(0.03);
  });

  it('la serie de retracciones por defecto pasa por la del perfil', () => {
    for (const r of [0.4, 0.8, 1.3, 1.5, 5]) {
      const p = resolvePlan({ printer: { ...PRINTERS.p1s, retraction: { '0.4': r } }, material: MATERIALS.pla, nozzle: 0.4 });
      expect(p.retractLens).toHaveLength(8);
      expect(p.retractLens[3]).toBe(r);
    }
  });

  it('altura de la torre: base de 1 mm y bandas de 4 mm, con cualquier altura de capa', () => {
    for (const [h, layers] of [[0.1, 10 + 8 * 40], [0.2, 5 + 8 * 20], [0.3, 3 + 8 * 13], [0.4, 3 + 8 * 10]] as const) {
      const p = { firstLayerH: h, layerH: h };
      expect(towerLayerCount(p, 8)).toBe(layers);
      expect(towerHeight(p, 8)).toBeCloseTo(layers * h, 6);
    }
    expect(bandsThatFit({ firstLayerH: 0.2, layerH: 0.2 }, TOWER_MAX_H)).toBe(14);
  });

  it('si no caben todas las bandas bajo el tope, se quitan por los extremos y se avisa', () => {
    const base = { printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, temps: [220] };
    const lens = Array.from({ length: 17 }, (_, i) => (i + 1) / 10);
    const p = resolvePlan({ ...base, retractLens: lens });
    expect(p.retractLens).toEqual(lens.slice(1, 15));
    expect(p.warnings.map((w) => w.code)).toContain('retract-trimmed');
    expect(towerHeight(p, p.retractLens.length)).toBeLessThanOrEqual(TOWER_MAX_H);
    // Una impresora baja limita antes que el tope.
    const low = resolvePlan({ ...base, printer: { ...PRINTERS.p1s, maxZ: 10 } });
    expect(low.retractLens).toHaveLength(2);
    expect(() => resolvePlan({ ...base, printer: { ...PRINTERS.p1s, maxZ: 3 } })).toThrow(/no cabe en la altura imprimible/);
  });

  it('la altura del cabezal ya no recorta la torre: las ocho bandas en H2D (nozzle_height 4)', () => {
    const p = resolvePlan({ printer: PRINTERS.h2d, material: MATERIALS.pla, nozzle: 0.4, temps: [220] });
    expect(p.retractLens).toHaveLength(8);
    expect(towerHeight(p, 8)).toBeCloseTo(33, 6);
  });

  it('frenado por enfriamiento: hasta el tiempo mínimo, sin bajar de la velocidad mínima', () => {
    const c = { layerTime: 10, minSpeed: 20 };
    expect(cooledSpeed(80, 900, c)).toBe(80); // ya dura 11 s
    expect(cooledSpeed(80, 300, c)).toBe(30);
    expect(cooledSpeed(80, 100, c)).toBe(20);
    expect(cooledSpeed(15, 100, c)).toBe(15); // nunca acelera
    expect(cooledSpeed(80, 100, undefined)).toBe(80);
    expect(cooledSpeed(80, 100, null)).toBe(80);
  });
});

describe('reglas de impresoras', () => {
  it('M220/M221 heredados: solo los de todas las herramientas y con valor', () => {
    expect(inheritedFactors(['M221 S95 T1'])).toEqual({});
    expect(inheritedFactors(['M221 S95 ; flujo'])).toEqual({ M221: 95 });
    expect(inheritedFactors(['; M221 S90', 'M220 S80', 'M221 S95', 'M221 S100'])).toEqual({ M220: 80, M221: 100 });
    expect(inheritedWarnings(['M221 S100'])).toEqual([]);
    expect(inheritedWarnings(['M221 S95'])[0]).toMatchObject({ code: 'flow-inherited', message: expect.stringContaining('SIN VERIFICAR') });
  });

  it('isAxisRect: solo las cuatro esquinas de un rectángulo, en cualquier orden', () => {
    expect(isAxisRect([[0, 0], [250, 0], [250, 210], [0, 210]])).toBe(true);
    expect(isAxisRect([[250, 210], [0, 0], [0, 210], [250, 0]])).toBe(true);
    const circle = Array.from({ length: 12 }, (_, i) => [100 + 100 * Math.cos((i * Math.PI) / 6), 100 + 100 * Math.sin((i * Math.PI) / 6)]);
    expect(isAxisRect(circle)).toBe(false);
    expect(isAxisRect([[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200]])).toBe(false); // L
    expect(isAxisRect([[0, 0], [125, 0], [250, 0], [250, 210], [0, 210]])).toBe(false); // punto intermedio
    expect(isAxisRect([[0, 0], [100, 0], [200, 0], [300, 0]])).toBe(false); // colineales
    expect(isAxisRect([[0, 0], [250, 0], [250, 210]])).toBe(false); // falta una esquina
  });

  it('maxOffset: el mayor valor absoluto de todas las herramientas; ilegible es null', () => {
    expect(maxOffset(['0x0'])).toBe(0);
    expect(maxOffset(['0x0', '-4.5x2'])).toBe(4.5);
    expect(maxOffset(['0x0', ''])).toBeNull();
    expect(maxOffset(['axb'])).toBeNull();
    expect(maxOffset([])).toBeNull();
  });

  it('unsupportedMachine: pasta, Dremel, cinta y granza se rechazan; una Prusa normal no', () => {
    expect(unsupportedMachine({ names: ['MK4'], notes: 'PRINTER_VENDOR_PRUSA3D' })).toBeNull();
    expect(unsupportedMachine({ names: ['x'], notes: 'PRINTER_MATERIAL_PASTE' })).toMatch(/pasta/);
    expect(unsupportedMachine({ names: ['Dremel 3D45'] })).toMatch(/Dremel/);
    expect(unsupportedMachine({ names: ['x'], belt: '1' })).toMatch(/cinta/);
    expect(unsupportedMachine({ names: ['x'], pellet: '1' })).toMatch(/granza/);
    expect(unsupportedMachine({ names: ['x'], belt: true })).toMatch(/cinta/);
    expect(unsupportedMachine({ names: ['x'], pellet: 'true' })).toMatch(/granza/);
    expect(unsupportedMachine({ names: ['x'], belt: '0', pellet: false })).toBeNull();
  });

  it('extruder_offset: el margen se duplica y las zonas excluidas se separan ese valor', () => {
    const off = (n: number) => resolvePlan({ printer: { ...PRINTERS.p1s, extruderOffset: n }, material: MATERIALS.pla, nozzle: 0.4 }).margin;
    expect(resolvePlan({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 }).margin).toBe(5);
    expect(off(0)).toBe(5);
    expect(off(2)).toBe(5);
    expect(off(4)).toBe(8);
    // Con una zona excluida, la separación pasa de 2 mm (hoy) a la del desfase.
    const bed = { x0: 0, y0: 0, x1: 100, y1: 100 };
    const ex = [{ x0: 40, y0: 40, x1: 60, y1: 60 }];
    const gap = (clearance?: number) => {
      const p = findPosition(bed, ex, 5, 20, 20, clearance)!;
      return Math.max(ex[0].x0 - (p.x + 20), p.x - ex[0].x1, ex[0].y0 - (p.y + 20), p.y - ex[0].y1);
    };
    expect(gap()).toBeGreaterThanOrEqual(2 - 1e-9);
    expect(gap(6)).toBeGreaterThanOrEqual(6 - 1e-9);
  });
});
