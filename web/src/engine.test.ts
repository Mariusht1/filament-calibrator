import { expect, it } from 'vitest';
import { syntheticTemplate } from '../../core/test/helpers/synthetic.ts';
import { Gcode3mfError, loadTemplate } from '../../core/src/index.ts';
import { handle, revive, type Res } from './engine.ts';
import { explain } from './errors.ts';

const value = (r: Res) => {
  if (!r.ok) throw new Error(r.err.message);
  return r.value;
};

it('abre y genera, y lo que devuelve cruza al hilo principal sin perder nada', () => {
  const info = value(handle({ id: 1, op: 'open', bytes: syntheticTemplate(), kind: 'bambu' }));
  expect(info).toMatchObject({ brand: 'bambu', md5Bad: false, profile: { temp: 220, maxVol: 21, retract: 0.8 } });
  expect(structuredClone(info)).toEqual(info);
  const result = value(handle({ id: 2, op: 'run', opts: { version: 'abc1234' } }));
  expect(structuredClone(result)).toEqual(result);
  expect('validation' in result && result.validation.ok).toBe(true);
});

it('un error vuelve con su clase y explain da el mismo texto', () => {
  const bad = new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]);
  let original: unknown;
  try {
    loadTemplate(bad);
  } catch (e) {
    original = e;
  }
  expect(original).toBeInstanceOf(Gcode3mfError);
  const r = handle({ id: 3, op: 'open', bytes: bad, kind: 'bambu' });
  expect(r.ok).toBe(false);
  if (r.ok) return;
  const back = revive(structuredClone(r.err));
  expect(back).toBeInstanceOf(Gcode3mfError);
  for (const lang of ['es', 'en'] as const) expect(explain(back, lang)).toBe(explain(original, lang));
});

it('tras un archivo rechazado no se genera con el anterior', () => {
  value(handle({ id: 4, op: 'open', bytes: syntheticTemplate(), kind: 'bambu' }));
  expect(handle({ id: 5, op: 'open', bytes: new Uint8Array([1, 2, 3]), kind: 'bambu' }).ok).toBe(false);
  expect(handle({ id: 6, op: 'run', opts: {} }).ok).toBe(false);
});
