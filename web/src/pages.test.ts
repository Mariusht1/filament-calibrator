import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const read = (...p: string[]) => readFileSync(join(import.meta.dirname, '..', ...p), 'utf8');

it('404.html: una ruta que no existe no devuelve la portada (sin estilos en línea, fuera de los buscadores, con enlaces a las dos portadas)', () => {
  const html = read('public', '404.html');
  expect(html).toContain('<meta name="robots" content="noindex" />');
  expect(html).toContain('href="/"');
  expect(html).toContain('href="/en/"');
  expect(html).not.toMatch(/style=|<style|<script/); // CSP: style-src y script-src 'self'
});
