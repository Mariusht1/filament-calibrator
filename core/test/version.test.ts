import { expect, it } from 'vitest';
import { generateBambu, legendMarkdown, loadTemplate } from '../src/index.ts';
import { versionTag } from '../src/generate.ts';
import { syntheticTemplate } from './helpers/synthetic.ts';

it('la versión va en un único comentario de cabecera y no cambia nada más', () => {
  const tpl = loadTemplate(syntheticTemplate());
  const plain = generateBambu(tpl);
  const tagged = generateBambu(tpl, { version: 'abc1234' });
  expect(tagged.validation.ok).toBe(true);
  expect(tagged.file).not.toBeNull();
  const a = plain.gcode.split('\n');
  const b = tagged.gcode.split('\n');
  expect(b.length).toBe(a.length);
  const diff = b.filter((l, i) => l !== a[i]);
  expect(diff).toHaveLength(1);
  expect(diff[0]).toMatch(/^; cuerpo sustituido .* · versión abc1234$/);
  expect(legendMarkdown(tagged.legend, tagged.plan, 'abc1234')).toContain('versión abc1234');
  expect(legendMarkdown(tagged.legend, tagged.plan)).not.toContain('versión');
});

it('una versión que no es un identificador simple no entra en el G-code', () => {
  expect(versionTag('abc\nG28')).toBe('');
  expect(versionTag('')).toBe('');
  expect(versionTag('dev')).toBe(' · versión dev');
});
