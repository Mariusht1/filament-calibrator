import { describe, expect, it } from 'vitest';
import { Gcode3mfError, OrcaError, PlanError, PrusaError, TemplateError, type Segment } from '../../core/src/index.ts';
import { coreDetail, explain, groupIssues, issueMarks } from './errors.ts';

describe('errores del validador agrupados por regla', () => {
  const i = (code: string, line: number) => ({ code, line, message: `${code}@${line}` });

  it('no pierde ninguno, respeta el orden y deja «more-errors» al final', () => {
    const errs = [i('speed-xy', 10), i('more-errors', 0), i('z-too-low', 12), i('speed-xy', 30), i('no-body', 0)];
    const g = groupIssues(errs);
    expect(g.map((x) => x.code)).toEqual(['speed-xy', 'z-too-low', 'no-body', 'more-errors']);
    expect(g.flatMap((x) => x.issues)).toHaveLength(errs.length);
    expect(g[0].issues.map((x) => x.line)).toEqual([10, 30]);
  });

  it('marca la posición solo si la línea es un movimiento del cuerpo, una vez por punto', () => {
    const seg = (line: number, x: number, y: number, inBody = true) => ({ line, x1: x, y1: y, inBody }) as Segment;
    const g = groupIssues([i('a', 10), i('a', 11), i('a', 12), i('b', 0), i('c', 20)]);
    expect(issueMarks(g, [seg(10, 5, 6), seg(11, 5, 6), seg(12, 7, 8), seg(20, 1, 1, false)])).toEqual([
      { x: 5, y: 6, id: 'e0' },
      { x: 7, y: 8, id: 'e0' },
    ]);
  });
});

it('en español devuelve el mensaje del núcleo tal cual', () => {
  expect(explain(new PlanError('Diámetro de boquilla no válido'), 'es')).toBe('Diámetro de boquilla no válido');
});

it('en inglés dice la etapa y conserva el original; cada clase la suya', () => {
  const out = [PlanError, PrusaError, TemplateError, Gcode3mfError, OrcaError].map((C) => explain(new C('motivo-x'), 'en'));
  for (const o of out) expect(o).toMatch(/could not .*Detail.*motivo-x/);
  expect(new Set(out).size).toBe(5);
  expect(out[0]).toContain('planned');
  expect(out[2]).toContain('reproduced');
});

it('un Error plano o un valor cualquiera no se envuelve (main.ts los compara por texto)', () => {
  expect(explain(new Error('x'), 'en')).toBe('x');
  expect(explain(new Error('x'), 'es')).toBe('x');
  expect(explain('texto', 'en')).toBe('texto');
});

it('el detalle en español solo existe cuando explain lo deja dentro del texto inglés', () => {
  const e = new PlanError('Mensaje del núcleo');
  expect(coreDetail(e, 'en')).toBe('Mensaje del núcleo');
  expect(coreDetail(e, 'es')).toBeNull();
  expect(coreDetail(new Error('Already in English'), 'en')).toBeNull();
});
