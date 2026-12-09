import { expect, it } from 'vitest';
import { isFresh, TTL_MS } from './persist.ts';

it('lo guardado caduca a los 30 días y no vale si la fecha es dudosa', () => {
  const now = 1_800_000_000_000;
  expect(isFresh(now - 1000, now)).toBe(true);
  expect(isFresh(now - TTL_MS, now)).toBe(true);
  expect(isFresh(now - TTL_MS - 1, now)).toBe(false);
  // Del futuro (reloj cambiado) o sin fecha: no vale.
  expect(isFresh(now + 1000, now)).toBe(false);
  expect(isFresh(NaN, now)).toBe(false);
});
