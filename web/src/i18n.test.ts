import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { label, warningText } from './i18n.ts';

it('un aviso sin traducción se enseña con el texto del núcleo en vez de romper la vista en inglés', () => {
  const w = { code: 'nuevo-aviso', message: 'Mensaje del núcleo' };
  expect(warningText('en', w)).toBe('Mensaje del núcleo');
  expect(warningText('es', w)).toBe('Mensaje del núcleo');
  expect(warningText('en', { code: 'trimmed', message: 'x' })).toMatch(/^The matrix did not fit/);
  expect(warningText('es', { code: 'trimmed', message: 'x' })).toBe('x');
});

it('cada texto de index.html (data-i18n) tiene su versión en inglés', () => {
  const html = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');
  const keys = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
  expect(keys.length).toBeGreaterThan(10);
  expect(keys.filter((k) => !label('en', 'bambu', k))).toEqual([]);
});
