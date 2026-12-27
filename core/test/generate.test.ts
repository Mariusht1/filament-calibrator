import { createHash } from 'node:crypto';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { generateValidated, legendMarkdown, MATERIALS, PlanError, PRINTERS, renderSvg, TOWER_W, type CalibInput } from '../src/index.ts';
import { ICONS, iconSvg } from '../src/icons.ts';
import { DIGIT_GAP, textWidth } from '../src/elements.ts';
import { BAR_W } from '../src/plan.ts';
import { round } from '../src/geom.ts';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

describe('rótulos de caudal', () => {
  // Hueco entre los rótulos vecinos que se imprimen, medido sobre la posición de cada barra.
  const gaps = (volFlows: number[]) => {
    const r = generateValidated({ printer: PRINTERS.a1mini, material: MATERIALS.pla, nozzle: 0.8, tests: ['vol'], temps: [220], volFlows });
    expect(r.validation.errors).toEqual([]);
    const boxes = r.legend.rows[0].vol.flatMap((v, i) => {
      if (v.label === null) return [];
      const c = r.plan.layout.barsX[i] + BAR_W / 2;
      return [[c - textWidth(v.label) / 2, c + textWidth(v.label) / 2]];
    });
    return { n: boxes.length, min: Math.min(...boxes.slice(1).map((b, i) => b[0] - boxes[i][1])) };
  };
  it('con tres cifras no se pisan; con dos se rotulan todas', () => {
    const three = gaps([11, 16.3, 21.7, 27]);
    expect(three.min).toBeGreaterThanOrEqual(DIGIT_GAP);
    expect(gaps([11, 16, 21, 27])).toMatchObject({ n: 4 });
  });
});

it('con la prueba de K, el K de impresión se fija antes de la primera extrusión', () => {
  const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, flavor: 'bambu', defaultPA: 0.02 });
  const lines = r.gcode.split('\n');
  const body = lines.indexOf('; CALIB_BODY_START');
  const firstK = lines.findIndex((l, i) => i > body && l.startsWith('M900 K'));
  const firstE = lines.findIndex((l, i) => i > body && /^G1 X.* E\d/.test(l));
  expect(lines[firstK]).toBe('M900 K0.02');
  expect(firstK).toBeLessThan(firstE);
});

describe('rótulos y chevrons', () => {
  it('con boquilla de 0,8 los rótulos de la fila no tocan los chevrons', () => {
    const gap = (nozzle: number) => {
      const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle, tests: ['pa'], temps: [220] });
      expect(r.validation.errors).toEqual([]);
      const first = r.validation.segments.filter((s) => s.kind === 'extrude' && s.z1 === r.plan.firstLayerH);
      const top = Math.max(...first.filter((s) => s.elemId === 'r0-labels').flatMap((s) => [s.y0, s.y1]));
      const bottom = Math.min(...first.filter((s) => s.elemId.startsWith('r0-pa')).flatMap((s) => [s.y0, s.y1]));
      return round(bottom - top - r.plan.lineW, 3);
    };
    expect(gap(0.6)).toBeGreaterThan(0);
    expect(gap(0.8)).toBeGreaterThan(0);
  });
});

describe('generación completa', () => {
  it('P1S + PLA: estructura del cuerpo', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, flavor: 'bambu' });
    expect(r.validation.errors).toEqual([]);
    const lines = r.gcode.split('\n');
    const start = lines.indexOf('; CALIB_BODY_START');
    const end = lines.indexOf('; CALIB_BODY_END');
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const body = lines.slice(start, end);

    // Una espera de temperatura por fila, en el orden pedido, y otra para la torre (por defecto, la primera).
    expect(body.filter((l) => l.startsWith('M109')).map((l) => l.slice(6))).toEqual(['230', '225', '220', '215', '210', '230']);
    expect(body.filter((l) => l.startsWith('M104'))).toEqual([]);

    // K: 11 valores × 4 capas × 5 filas, más la restauración.
    const k = body.filter((l) => l.startsWith('M900 K'));
    expect(k.filter((l) => l === 'M900 K0.05')).toHaveLength(4 * 5);
    expect(k[k.length - 1]).toBe('M900 K0.02');
    expect(body.filter((l) => l === 'M400')).toHaveLength(k.length);

    // Antes del final: K por defecto y ventilador apagado.
    expect(lines[end - 1]).toBe('M107');
    expect(lines[end - 2]).toBe('M900 K0.02');

    // Sin modos absolutos de extrusión ni coordenadas relativas.
    expect(body).not.toContain('M82');
    expect(body).not.toContain('G91');
    // Lo más alto es la torre: base de 1 mm y 8 bandas de 4 mm.
    expect(r.validation.stats.maxZ).toBeCloseTo(33, 6);
  });

  it('entre el final de una fila y el principio de la siguiente (etiquetas incluidas) hay 14 mm', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, temps: [240, 230, 220], flavor: 'bambu' });
    expect(r.plan.layout.rowPitch - r.plan.layout.elemH).toBe(14);
  });

  it('la leyenda da la altura de cada banda de la torre', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 });
    expect(r.legend.towers).toHaveLength(1);
    const t = r.legend.towers[0];
    expect(t.temp).toBe(230);
    expect(t.base).toEqual({ zFrom: 0, zTo: 1 });
    expect(t.bands.map((b) => [b.retract, b.zFrom, b.zTo])).toEqual(Array.from({ length: 8 }, (_, i) => [[0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6][i], 1 + 4 * i, 5 + 4 * i]));
    expect(t.zTo).toBe(33);
    const md = legendMarkdown(r.legend, r.plan);
    expect(md).toContain('| retracción 0.6 mm | 9 | 13 |');
    expect(md).toContain('Torre de retracción — 230 °C');
    expect(md).toContain('Fila 1 — 230 °C');
    expect(md).not.toContain('puente');
  });

  it('la velocidad de cada barra corresponde a su caudal', () => {
    const r = generateValidated({ printer: PRINTERS.x1c, material: MATERIALS.pla, nozzle: 0.4 });
    r.plan.volFlows.forEach((q, i) => expect(r.plan.volSpeeds[i] * 0.5 * 0.2).toBeCloseTo(q, 2));
    // El caudal máximo medido en el G-code coincide con la barra más rápida.
    expect(r.validation.stats.maxVolumetric).toBeCloseTo(Math.max(...r.plan.volFlows), 0);
  });

  it('cada firmware usa su orden de pressure advance', () => {
    const base = { printer: PRINTERS.x1c, material: MATERIALS.pla, nozzle: 0.4, temps: [220] };
    expect(generateValidated({ ...base, flavor: 'klipper' }).gcode).toContain('SET_PRESSURE_ADVANCE ADVANCE=0.05');
    expect(generateValidated({ ...base, flavor: 'rrf' }).gcode).toContain('M572 D0 S0.05');
    expect(generateValidated({ ...base, flavor: 'marlin' }).gcode).not.toContain('M400');
  });

  it('la vista previa SVG sale de los segmentos simulados', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, temps: [220] });
    const svg = renderSvg(r.validation.segments, PRINTERS.p1s, { travels: true });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('#f6c3bd'); // zona excluida
    expect(svg).toContain('Vista lateral');
  });

  it('la vista previa dibuja placas de más de 130 000 tramos sin desbordar la pila', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, temps: [220] });
    const s = r.validation.segments.find((x) => x.inBody && x.kind === 'extrude')!;
    const many = Array.from({ length: 200_000 }, () => s);
    expect(renderSvg(many, PRINTERS.p1s).startsWith('<svg')).toBe(true);
  });

  it('la vista previa escapa el id de elemento leído del archivo, también con NUL (el separador interno)', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, temps: [220] });
    const s = r.validation.segments.find((x) => x.inBody && x.kind === 'extrude')!;
    s.elemId = 'x\u0000"><meta http-equiv="refresh"><b>';
    const svg = renderSvg(r.validation.segments, PRINTERS.p1s);
    expect(svg).not.toContain('<meta');
    expect(svg).not.toContain('<b>');
  });

  it('la leyenda de la vista previa lleva el icono de cada prueba (el mismo que la web) tras su color', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, temps: [220] });
    const svg = renderSvg(r.validation.segments, PRINTERS.p1s);
    for (const k of ['flow', 'pa', 'vol', 'tower'] as const) expect(svg).toContain(`<path d="${ICONS[k]}" transform="translate(`);
    expect(svg).not.toContain('style=');
    expect(iconSvg('pa')).toMatch(/^<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"[^>]*><path d="M11 2 5 8l6 6"\/><\/svg>$/);
  });

  it('la vista lateral alarga la escala vertical y marca cada banda de retracción de la torre', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4, temps: [220], retractLens: [0.2, 0.5, 0.8], tests: ['flow', 'retract'] });
    const towers = r.legend.towers.map((w) => ({ x0: w.x, x1: w.x + TOWER_W, bands: w.bands }));
    const svg = renderSvg(r.validation.segments, PRINTERS.p1s, { towers });
    for (const b of r.legend.towers[0].bands) expect(svg).toContain(`>${b.retract}</text>`);
    // Una raya a cada inicio de banda: las bandas se distinguen en la vista lateral.
    expect((svg.match(/stroke="#1b1f24" stroke-width="0.25"/g) ?? []).length).toBe(r.legend.towers[0].bands.length);
  });

  it('la vista previa agrupa por elemento y capa, encadena los tramos y se queda pequeña', () => {
    const r = generateValidated({ printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 });
    const towers = r.legend.towers.map((w) => ({ x0: w.x, x1: w.x + TOWER_W, bands: w.bands }));
    const svg = renderSvg(r.validation.segments, PRINTERS.p1s, { towers, marks: [{ x: 100, y: 100, id: 'e0' }] });
    const ids = new Set([...svg.matchAll(/data-el="([^"]*)"/g)].map((m) => m[1]));
    for (const id of ['r0-purge', 'r0-labels', 'r0-flow0', 'r4-pa2', 'r2-vol1', 't0', 'e0']) expect(ids).toContain(id);
    // Cada <path> de extrusión es de un elemento y una capa.
    const keys = [...svg.matchAll(/<path data-el="([^"]*)" data-z="([^"]*)"/g)].map((m) => `${m[1]}@${m[2]}`);
    expect(keys.length).toBeGreaterThan(100);
    // Bandas de la torre en la vista lateral, una por retracción.
    expect(svg).toContain(`data-el="t0-b${r.legend.towers[0].bands.length - 1}`);
    // Encadenado: hay tramos sin «M» delante (antes, un «M…L…» por segmento: 855 kB con esta placa).
    expect(svg).toMatch(/L[\d.]+ [\d.]+L/);
    // La torre de 33 mm añade 165 capas de trazos (antes, torres de 3 mm: < 600 kB).
    expect(svg.length).toBeLessThan(900_000);
  });

  it('una temperatura por encima del máximo de la impresora bloquea la salida', () => {
    const r = generateValidated({ printer: PRINTERS.a1mini, material: MATERIALS.pa, nozzle: 0.4, temps: [310] });
    expect(r.validation.ok).toBe(false);
    expect(r.validation.errors.map((e) => e.code)).toContain('nozzle-temp');
  });

  it('una temperatura por debajo del mínimo del material bloquea la salida', () => {
    const r = generateValidated({ printer: PRINTERS.x1c, material: MATERIALS.pla, nozzle: 0.4, temps: [170] });
    expect(r.validation.errors.map((e) => e.code)).toContain('cold-extrusion');
  });
});

describe('hallazgos del generador', () => {
  const base = { printer: PRINTERS.p1s, material: MATERIALS.pla, nozzle: 0.4 } as const;
  it('M109 espera al enfriar (R) solo en marlin, marlin2, prusa y rrf', () => {
    const waits = (flavor: CalibInput['flavor']) => generateValidated({ ...base, flavor }).gcode.split('\n').filter((l) => l.startsWith('M109'));
    for (const f of ['marlin', 'marlin2', 'prusa', 'rrf'] as const) expect(waits(f).every((l) => l.startsWith('M109 R'))).toBe(true);
    for (const f of ['klipper', 'bambu'] as const) expect(waits(f).every((l) => l.startsWith('M109 S'))).toBe(true);
  });
  it('el tope de velocidad cuenta el mayor multiplicador de flujo', () => {
    const r = generateValidated({ ...base, material: MATERIALS.tpu, flowMults: [1.5], flavor: 'bambu' });
    const cap = Math.floor(MATERIALS.tpu.maxVolumetric / (0.42 * 0.2 * 1.5));
    expect(r.plan.speeds.normal).toBeLessThanOrEqual(cap);
  });
  it('los K remuestreados al recortar coinciden con sus etiquetas (milésimas)', () => {
    const r = generateValidated({ printer: PRINTERS.a1mini, material: MATERIALS.pla, nozzle: 0.4, flavor: 'bambu' });
    const ks = r.plan.paValues;
    if (ks.length < 11) expect(ks.every((k) => Math.abs(k * 1000 - Math.round(k * 1000)) < 1e-9)).toBe(true);
    expect(r.warnings.find((w) => w.code === 'trimmed')?.message ?? '').toContain('K reubicados');
  });
  it('con un solo parche de flujo, el número de placa no pisa las siglas FL (ningún tramo de rótulo repetido)', () => {
    for (const flowMults of [[1], [0.95, 1], undefined]) {
      const r = generateValidated({ ...base, flavor: 'bambu', flowMults, temps: [220] });
      const lines = r.gcode.split('\n');
      const from = lines.indexOf(';ELEM label r0-labels');
      const to = lines.findIndex((l, i) => i > from && l.startsWith(';ELEM'));
      let x = NaN;
      let y = NaN;
      const seen = new Set<string>();
      for (const l of lines.slice(from, to)) {
        const nx = Number(/ X(-?[\d.]+)/.exec(l)?.[1] ?? x);
        const ny = Number(/ Y(-?[\d.]+)/.exec(l)?.[1] ?? y);
        if (/^G1 X.* E[\d.]+/.test(l) || /^G1 Y.* E[\d.]+/.test(l)) {
          const seg = [`${x},${y}`, `${nx},${ny}`].sort().join('-');
          expect(seen.has(seg), `${String(flowMults)}: ${seg}`).toBe(false);
          seen.add(seg);
        }
        x = nx;
        y = ny;
      }
      expect(seen.size).toBeGreaterThan(0);
    }
  });
});

describe('regresión (dorados)', () => {
  const cases: [string, string, number, CalibInput['flavor']?][] = [
    ['p1s', 'pla', 0.4],
    ['h2d', 'abs', 0.4],
    ['a1mini', 'petg', 0.4],
    ['x1c', 'pa', 0.6],
    // Otro dialecto: la orden de K y la de aceleración cambian con el firmware.
    ['p1s', 'pla', 0.4, 'klipper'],
  ];
  for (const [p, m, n, flavor = 'bambu'] of cases) {
    const name = `${p}-${m}-${n}${flavor === 'bambu' ? '' : `-${flavor}`}`;
    it(name, async () => {
      const r = generateValidated({ printer: PRINTERS[p], material: MATERIALS[m], nozzle: n, flavor });
      expect(r.validation.errors).toEqual([]);
      // Resumen legible: el diff de `vitest -u` dice qué órdenes cambiaron, no solo que el sha256 es otro.
      const lines = r.gcode.split('\n');
      const commands: Record<string, number> = {};
      for (const l of lines) {
        const c = /^(G[0-3]|M\d+|G92|SET_\w+)\b/.exec(l.trim())?.[1];
        if (!c) continue;
        const k = c === 'G1' && /\bE-/.test(l) ? 'G1 retracción' : c;
        commands[k] = (commands[k] ?? 0) + 1;
      }
      const settings = [...new Set(lines.filter((l) => /^(M104|M109|M140|M190|G92|M900|M204|M106 P|SET_PRESSURE_ADVANCE)\b/.test(l.trim())))].sort();
      const summary = {
        sha256: sha(r.gcode),
        commands,
        settings,
        lines: r.gcode.split('\n').length,
        filamentMm: Number(r.validation.stats.filamentMm.toFixed(3)),
        maxZ: r.validation.stats.maxZ,
        bbox: r.validation.stats.bbox,
        layout: r.plan.layout,
        temps: r.plan.temps,
        warnings: r.warnings.map((w) => w.code),
      };
      await expect(JSON.stringify(summary, null, 2) + '\n').toMatchFileSnapshot(`golden/${name}.json`);
    });
  }
});

describe('propiedades', () => {
  it('toda configuración válida produce G-code que pasa el validador', () => {
    const printers = Object.values(PRINTERS);
    const materials = Object.values(MATERIALS);
    const arb = fc
      .record({
        printer: fc.constantFrom(...printers),
        material: fc.constantFrom(...materials),
        nozzle: fc.constantFrom(0.2, 0.4, 0.6, 0.8),
        nTemps: fc.integer({ min: 1, max: 6 }),
        tempSeed: fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 6, maxLength: 6 }),
        nFlow: fc.integer({ min: 1, max: 7 }),
        nPa: fc.integer({ min: 1, max: 14 }),
        nVol: fc.integer({ min: 1, max: 7 }),
        nRetract: fc.integer({ min: 1, max: 5 }),
        paWalls: fc.integer({ min: 1, max: 4 }),
        paMax: fc.double({ min: 0.01, max: 0.5, noNaN: true }),
        volMax: fc.double({ min: 2, max: 60, noNaN: true }),
        flavor: fc.constantFrom('marlin', 'klipper', 'rrf', 'bambu'),
      })
      .map((c): CalibInput => {
        const m = c.material;
        const cap = Math.min(m.tempMax, c.printer.maxNozzleTemp ?? m.tempMax);
        return {
          printer: c.printer,
          material: m,
          nozzle: c.nozzle,
          flavor: c.flavor as CalibInput['flavor'],
          temps: c.tempSeed.slice(0, c.nTemps).map((u) => Math.round(m.tempMin + u * (cap - m.tempMin))),
          flowMults: Array.from({ length: c.nFlow }, (_, i) => Number((0.9 + i * 0.03).toFixed(2))),
          paValues: Array.from({ length: c.nPa }, (_, i) => Number(((c.paMax * i) / Math.max(1, c.nPa - 1)).toFixed(4))),
          volFlows: Array.from({ length: c.nVol }, (_, i) => Number(((Math.min(c.volMax, 2 * m.maxVolumetric) * (i + 1)) / c.nVol).toFixed(1))),
          retractLens: Array.from({ length: c.nRetract }, (_, i) => Number((0.2 + i * 0.4).toFixed(1))),
          paWalls: c.paWalls,
        };
      });

    let generated = 0;
    fc.assert(
      fc.property(arb, (input) => {
        let r;
        try {
          r = generateValidated(input);
        } catch (e) {
          // Lo único aceptable es que el plan declare que no cabe o que la entrada no vale.
          if (e instanceof PlanError) return true;
          throw e;
        }
        generated++;
        // Un material cuya cama supera la de la impresora no es una configuración válida: debe bloquearse.
        const bedTooHot = input.printer.maxBedTemp !== null && input.material.bedTemp > input.printer.maxBedTemp;
        if (bedTooHot) {
          expect(r.validation.errors.every((e) => e.code === 'bed-temp')).toBe(true);
          expect(r.validation.ok).toBe(false);
          return true;
        }
        if (!r.validation.ok) throw new Error(JSON.stringify(r.validation.errors.slice(0, 3)));
        return true;
      }),
      // FC_RUNS / FC_SEED permiten pasadas de estrés: FC_RUNS=500 FC_SEED=7 npm test
      { numRuns: Number(process.env.FC_RUNS ?? 60), seed: Number(process.env.FC_SEED ?? 20261129) },
    );
    // Sin este mínimo, una regresión que lance PlanError casi siempre dejaría el test en verde sin probar el validador.
    expect(generated).toBeGreaterThanOrEqual(1);
  }, 180_000);
});
