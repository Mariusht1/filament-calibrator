import { beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { generateValidated } from '../src/index.ts';
import { MATERIALS, PRINTERS } from '../src/data.ts';
import { validateGcode, type ValidationContext } from '../src/validate.ts';
import { SAFE_Z } from '../src/generate.ts';

/*
 * Fuzzing del validador: se parte de un G-code bueno generado y se le mete UN defecto peligroso en el cuerpo
 * (entre CALIB_BODY_START y CALIB_BODY_END, que es lo que el validador comprueba en geometría). Siempre debe rechazarlo.
 * X1C porque su temperatura máxima de boquilla está anotada (300 °C); en la P1S es null (SIN VERIFICAR) y una
 * temperatura excesiva solo da aviso, no error.
 * Semilla fija y pocas ejecuciones: corre dentro de `npm run build` en Cloudflare.
 */
const SEED = Number(process.env.FUZZ_SEED ?? 20261203);
const RUNS = Number(process.env.FUZZ_RUNS ?? 15);

const printer = PRINTERS.x1c;
const material = MATERIALS.pla;
let lines: string[] = [];
let body: number[] = []; // índices de las líneas del cuerpo
let extrudes: number[] = []; // índices de G1 con X, Y y E dentro del cuerpo
let ctx: ValidationContext;

beforeAll(() => {
  const r = generateValidated({ printer, material, nozzle: 0.4 });
  expect(r.validation.errors).toEqual([]);
  ctx = { printer, material, firstLayerH: r.plan.firstLayerH, safeStartZ: SAFE_Z };
  lines = r.gcode.split('\n');
  const a = lines.findIndex((l) => l.includes('CALIB_BODY_START'));
  const b = lines.findIndex((l) => l.includes('CALIB_BODY_END'));
  body = Array.from({ length: b - a - 1 }, (_, i) => a + 1 + i);
  extrudes = body.filter((i) => /^G1 (?=.*X)(?=.*Y)(?=.*E\d)/.test(lines[i]));
  expect(extrudes.length).toBeGreaterThan(100);
});

const rejects = (mutated: string[]) => validateGcode(mutated.join('\n'), ctx).ok === false;
const replaceArg = (line: string, letter: string, value: string) => line.replace(new RegExp(` ${letter}-?[\\d.]+`), ` ${letter}${value}`);
const pick = fc.nat(); // se reduce al tamaño de la lista dentro de cada propiedad
const opts = { seed: SEED, numRuns: RUNS };

// Órdenes que el validador conoce (validate.ts: CHECKED, PASSIVE y las que trata aparte). Las demás, en el cuerpo, son error.
const KNOWN = new Set(['G0', 'G1', 'G28', 'G90', 'G91', 'G92', 'M82', 'M83', 'M104', 'M109', 'M140', 'M190', 'M220', 'M221',
  'M107', 'M106', 'M84', 'M400', 'M900', 'M572', 'G4', 'M73', 'M204', 'G21', 'M991']);

describe('fuzzing del validador: un defecto en G-code bueno siempre se rechaza', () => {
  it('X o Y fuera de la cama', () => {
    const { x0, y0, x1, y1 } = printer.bed;
    const outside = fc.oneof(
      fc.record({ l: fc.constant('X'), v: fc.double({ min: x1 + 0.01, max: x1 + 1000, noNaN: true }) }),
      fc.record({ l: fc.constant('X'), v: fc.double({ min: x0 - 1000, max: x0 - 0.01, noNaN: true }) }),
      fc.record({ l: fc.constant('Y'), v: fc.double({ min: y1 + 0.01, max: y1 + 1000, noNaN: true }) }),
      fc.record({ l: fc.constant('Y'), v: fc.double({ min: y0 - 1000, max: y0 - 0.01, noNaN: true }) }),
    );
    fc.assert(fc.property(pick, outside, (i, { l, v }) => {
      const m = [...lines];
      const k = extrudes[i % extrudes.length];
      m[k] = replaceArg(m[k], l, v.toFixed(3));
      return rejects(m);
    }), opts);
  });

  it('Z negativa', () => {
    fc.assert(fc.property(pick, fc.double({ min: 0.001, max: 100, noNaN: true }), (i, z) => {
      const m = [...lines];
      m.splice(body[i % body.length] + 1, 0, `G1 Z-${z.toFixed(3)} F720`);
      return rejects(m);
    }), opts);
  });

  it('E enorme', () => {
    fc.assert(fc.property(pick, fc.double({ min: 50, max: 1e6, noNaN: true }), (i, e) => {
      const m = [...lines];
      const k = extrudes[i % extrudes.length];
      m[k] = replaceArg(m[k], 'E', e.toFixed(5));
      return rejects(m);
    }), opts);
  });

  it('temperatura de boquilla por encima del máximo del modelo', () => {
    const max = printer.maxNozzleTemp!;
    fc.assert(fc.property(pick, fc.integer({ min: max + 1, max: 1000 }), fc.constantFrom('M104', 'M109'), (i, t, c) => {
      const m = [...lines];
      m.splice(body[i % body.length] + 1, 0, `${c} S${t}`);
      return rejects(m);
    }), opts);
  });

  it('orden desconocida', () => {
    const unknown = fc
      .tuple(fc.constantFrom('G', 'M', 'T'), fc.integer({ min: 0, max: 9999 }))
      .map(([l, n]) => `${l}${n}`)
      .filter((c) => !KNOWN.has(c));
    fc.assert(fc.property(pick, unknown, (i, c) => {
      const m = [...lines];
      m.splice(body[i % body.length] + 1, 0, c);
      return rejects(m);
    }), opts);
  });
});
