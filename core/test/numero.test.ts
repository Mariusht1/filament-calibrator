import { describe, expect, it } from 'vitest';
import { generateValidated, legendMarkdown, MATERIALS, PRINTERS, TESTS, type CalibInput, type TestId } from '../src/index.ts';
import { decodeLink, LINK_HOST, plateNumber } from '../src/link.ts';
import { BAR_W, headerStrip, NUMBER_GAP, numberDigitGap, PATCH_W } from '../src/plan.ts';
import { qrMatrix, qrSvg } from '../src/qr.ts';
import { chevronSpan, DIGIT_H, DIGIT_W, textWidth } from '../src/elements.ts';
import type { Segment } from '../src/validate.ts';

const gen = (p: string, m: string, n = 0.4, extra: Partial<CalibInput> = {}) => generateValidated({ printer: PRINTERS[p], material: MATERIALS[m], nozzle: n, flavor: 'bambu', ...extra });
const combos: TestId[][] = Array.from({ length: 15 }, (_, i) => TESTS.filter((_, b) => (i + 1) & (1 << b)));
const printed = (segs: Segment[]) => segs.filter((s) => s.inBody && s.kind === 'extrude');

/* Centro de cada segmento dentro de una cifra de 2 × 3,5 mm, y qué segmentos forman cada cifra. */
const MID: Record<string, [number, number]> = { a: [1, 3.5], b: [2, 2.625], c: [2, 0.875], d: [1, 0], e: [0, 0.875], f: [0, 2.625], g: [1, 1.75] };
const DIGITS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'].map((s) => [...s].sort().join(''));

/** Lee el número rotulado a partir de lo que hay en el G-code, y su caja. */
function readNumber(segs: Segment[], gap: number) {
  const pitch = DIGIT_W + gap;
  const mine = printed(segs).filter((s) => s.elemId === 'plate-no');
  const xs = mine.flatMap((s) => [s.x0, s.x1]);
  const ys = mine.flatMap((s) => [s.y0, s.y1]);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  // El «1» solo usa el lado derecho: el origen de la rejilla se toma del borde derecho, que todas las cifras tocan.
  const x0 = box.x1 - textWidth('00000000', gap);
  const cells: Set<string>[] = Array.from({ length: 8 }, () => new Set());
  for (const s of mine) {
    const mx = (s.x0 + s.x1) / 2 - x0;
    const my = (s.y0 + s.y1) / 2 - box.y0;
    const i = Math.floor((mx + 0.5) / pitch);
    const seg = Object.entries(MID).find(([, [u, v]]) => Math.hypot(mx - i * pitch - u, my - v) < 0.01);
    cells[i].add(seg![0]);
  }
  return { text: cells.map((c) => DIGITS.indexOf([...c].sort().join(''))).join(''), box: { ...box, x0 }, segs: mine };
}

function checkNumber(input: Partial<CalibInput> & { p: string; m: string; n: number }) {
  const { p, m, n, ...extra } = input;
  const r = gen(p, m, n, extra);
  const why = JSON.stringify(input);
  expect(r.validation.errors, why).toEqual([]);
  expect(r.plan.code, why).toMatch(/^\d{8}$/);
  const gap = numberDigitGap(r.plan.lineW);
  expect(gap - r.plan.lineW, why).toBeGreaterThanOrEqual(0.55 - 1e-9); // aire entre los trazos de dos cifras
  const { text, box, segs } = readNumber(r.validation.segments, gap);
  expect(text, why).toBe(r.plan.code);
  expect(box.y1 - box.y0, why).toBeCloseTo(DIGIT_H, 6);
  expect(DIGIT_W).toBe(2);
  expect(segs.every((s) => s.z1 === r.plan.firstLayerH), why).toBe(true);
  // Dentro de la caja de la placa, y sin nada más impreso encima ni pegado a él.
  const L = r.plan.layout;
  expect(box.x0 >= L.origin.x - 1e-6 && box.x1 <= L.origin.x + L.width + 1e-6 && box.y0 >= L.origin.y, why).toBe(true);
  const near = printed(r.validation.segments).filter(
    (s) => s.elemId !== 'plate-no' && Math.max(s.x0, s.x1) > box.x0 - NUMBER_GAP + 1e-3 && Math.min(s.x0, s.x1) < box.x1 + NUMBER_GAP - 1e-3 && Math.max(s.y0, s.y1) > box.y0 - 1 && Math.min(s.y0, s.y1) < box.y1 + 1,
  );
  expect(near, why).toEqual([]);
  return r;
}

describe('el número de placa rotulado: entero y legible', () => {
  for (const p of Object.keys(PRINTERS))
    it(`${p}: cada combinación de pruebas, con las cuatro boquillas`, () => {
      for (const n of [0.2, 0.4, 0.6, 0.8]) for (const tests of combos) checkNumber({ p, m: 'pla', n, tests });
    });

  it('con bloques más estrechos que el número (un valor, dos o tres), en cada cama', () => {
    for (const p of Object.keys(PRINTERS))
      for (const tests of combos)
        for (const k of [1, 2, 3]) {
          const cut = <T>(v: T[]) => v.slice(0, k);
          checkNumber({ p, m: 'pla', n: 0.4, tests, flowMults: cut([0.95, 1, 1.05]), paValues: cut([0.01, 0.02, 0.03]), volFlows: cut([8, 10, 12]), temps: [220] });
        }
  });

  it('cada sigla queda sobre su bloque, también con un solo valor por lista', () => {
    for (const p of Object.keys(PRINTERS))
      for (const n of [0.4, 0.8])
        for (const tests of combos)
          for (const k of [1, 2, 3]) {
            const { plan } = gen(p, 'pla', n, { tests, flowMults: [0.95, 1, 1.05].slice(0, k), paValues: [0.01, 0.02, 0.03].slice(0, k), volFlows: [8, 10, 12].slice(0, k), temps: [220] });
            if (!tests.some((t) => t !== 'retract')) continue;
            const L = plan.layout;
            const span = chevronSpan(L.elemH, plan.paWalls, plan.lineW);
            const blocks = ([[L.flowX, PATCH_W], [L.paX, span], [L.barsX, BAR_W]] as const).filter(([xs]) => xs.length > 0);
            headerStrip(L, span, plan.lineW).signs.forEach((s, i) => {
              const [xs, w] = blocks[i];
              const mid = s.x + textWidth(s.text) / 2;
              expect(mid >= xs[0] - 1e-6 && mid <= xs[xs.length - 1] + w + 1e-6, `${p} ${n} ${tests} ${k} ${s.text}`).toBe(true);
            });
          }
  });

  it('las siglas de cada bloque se imprimen todas aunque el número les quite el sitio', () => {
    // FL, PA y CA: segmentos de 7 segmentos de cada sigla (F 4 + L 3, P 5 + A 6, C 4 + A 6) y la t (4).
    for (const [tests, n] of [[['flow'], 11], [['pa'], 15], [['vol'], 14], [['flow', 'pa', 'vol'], 32]] as const) {
      const r = checkNumber({ p: 'a1mini', m: 'petg', n: 0.4, tests: [...tests], flowMults: [1], paValues: [0.02], volFlows: [10] });
      const front = r.plan.layout.origin.y + 5;
      expect(printed(r.validation.segments).filter((s) => s.elemId.endsWith('labels') && Math.max(s.y0, s.y1) < front)).toHaveLength(n);
    }
  });
});

describe('cómo se calcula el número', () => {
  const k = { printer: 'Bambu Lab H2D', material: 'Bambu PLA Basic', nozzle: 0.4, temps: [220, 215], flow: [1], pa: [0.02], vol: [20], retract: [0.8], tests: [...TESTS], towerTemp: 220, k: 0.02 };

  it('misma configuración, mismo número (fijado: ya habrá placas impresas)', () => {
    expect(plateNumber(k)).toBe(plateNumber(structuredClone(k)));
    expect(plateNumber(k)).toBe('86959102');
  });

  it('cualquier cambio de la configuración da otro', () => {
    const changes = [{ printer: 'P1S' }, { material: 'otro' }, { nozzle: 0.6 }, { temps: [220, 210] }, { flow: [1.01] }, { pa: [0.021] }, { vol: [21] }, { retract: [0.9] }, { tests: ['flow', 'pa', 'vol'] as TestId[] }, { towerTemp: 215 }, { k: 0.021 }];
    expect(new Set([k, ...changes.map((c) => ({ ...k, ...c }))].map(plateNumber)).size).toBe(changes.length + 1);
  });

  it('lo que la placa no lleva no cuenta: listas sin marcar y, solo con la torre, las demás temperaturas', () => {
    const flow = { ...k, tests: ['flow'] as TestId[], towerTemp: null };
    expect(plateNumber({ ...flow, pa: [0.1], vol: [5], retract: [2] })).toBe(plateNumber(flow));
    const tower = { ...k, tests: ['retract'] as TestId[] };
    expect(plateNumber({ ...tower, temps: [220], flow: [1.1] })).toBe(plateNumber(tower));
  });

  it('la boquilla y el K de impresión llegan al número de una placa generada', () => {
    const a = gen('p1s', 'pla').plan.code;
    expect(gen('p1s', 'pla').plan.code).toBe(a);
    expect(gen('p1s', 'pla', 0.6).plan.code).not.toBe(a);
    expect(gen('p1s', 'pla', 0.4, { defaultPA: 0.035 }).plan.code).not.toBe(a);
  });
});

describe('enlace, hoja de lectura y QR de pantalla', () => {
  it('el enlace lleva el número y el K: la placa abierta desde él se regenera igual', () => {
    for (const defaultPA of [0.035, undefined]) {
      const r = gen('p1s', 'pla', 0.4, { defaultPA, paValues: [0, 0.01, 0.02] });
      const l = decodeLink(r.plan.link!.slice(r.plan.link!.indexOf('#') + 1))!;
      expect(l.code).toBe(r.plan.code);
      expect(l.k).toBe(r.plan.defaultPA);
      const again = gen('p1s', 'pla', l.nozzle, { defaultPA: l.k, temps: l.temps, flowMults: l.flow, paValues: l.pa, volFlows: l.vol, retractLens: l.retract, tests: l.tests, towerTemp: l.towerTemp });
      expect([again.plan.link, again.plan.code]).toEqual([r.plan.link, r.plan.code]);
    }
  });

  it('la hoja de lectura lleva el número y el enlace, y ya no habla de un QR impreso', () => {
    const r = gen('p1s', 'pla');
    const md = legendMarkdown(r.legend, r.plan);
    expect(md).toContain(`Número de placa: ${r.plan.code}`);
    expect(md).toContain(r.plan.link!);
    expect(r.plan.link!.startsWith(LINK_HOST + '#4.')).toBe(true);
    expect(md).not.toContain('QR');
    expect(r.gcode).not.toContain('; ELEM qr');
  });

  it('un valor con más decimales de los que caben: sin enlace, con aviso, y el número sí', () => {
    for (const extra of [{ paValues: [0.01, 0.02, 0.03125] }, { defaultPA: 0.03125 }]) {
      const r = gen('p1s', 'pla', 0.4, extra);
      expect(r.validation.errors).toEqual([]);
      expect(r.plan.link).toBeNull();
      expect(readNumber(r.validation.segments, numberDigitGap(r.plan.lineW)).text).toBe(r.plan.code);
      expect(r.warnings.map((w) => w.code)).toContain('qr-no-link');
    }
  });

  it('el SVG del QR: sin estilos en línea y con el título escapado', () => {
    const svg = qrSvg(qrMatrix('4.04271234.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.3Z.07'), 'a "<b>"');
    expect(svg).not.toMatch(/style/i);
    expect(svg).toContain('aria-label="a &quot;&lt;b&gt;&quot;"');
  });
});

it('el índice del núcleo no reexporta el QR: el worker lo importa y no lo usa (la página lo toma de qr.ts)', async () => {
  const core = await import('../src/index.ts');
  expect('qrSvg' in core || 'qrMatrix' in core).toBe(false);
});
