import { expect, it } from 'vitest';
import { clampStep } from './taller.ts';

it('modo taller: anterior y siguiente no se salen de las pruebas', () => {
  expect(clampStep(-1, 5)).toBe(0);
  expect(clampStep(2, 5)).toBe(2);
  expect(clampStep(5, 5)).toBe(4);
});
