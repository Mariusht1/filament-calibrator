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

it('la barra de pasos se ve desde el HTML, con el paso 1 como actual: si la mostrara el JavaScript, el contenido saltaría al cargar', () => {
  const nav = read('index.html').match(/<nav id="steps"[^>]*>[\s\S]*?<\/nav>/)![0];
  expect(nav).not.toMatch(/<nav[^>]*\bhidden\b/);
  expect(nav.match(/<li[^>]*>/g)![0]).toBe('<li data-st="current" aria-current="step">');
});

it('sin JavaScript, la zona de soltar lo dice, en las dos páginas', async () => {
  const { englishPage } = await import('../../scripts/en-page.ts');
  const html = read('index.html');
  expect(html).toMatch(/<noscript><p [^>]*data-i18n="noJs">[^<]*JavaScript[^<]*<\/p><\/noscript>/);
  expect(englishPage(html)).toMatch(/<noscript><p [^>]*data-i18n="noJs">This site needs JavaScript/);
});

it('licencias de terceros: el archivo lleva el aviso y el permiso MIT de cada biblioteca del paquete y el pie lo enlaza', () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'package.json'), 'utf8'));
  const txt = read('public', 'THIRD-PARTY-LICENSES.txt');
  for (const dep of Object.keys(pkg.dependencies)) expect(txt).toContain(dep);
  for (const autor of ['Arjun Barrett', 'Chen, Yi-Cyuan', 'Kazuhiko Arase']) expect(txt).toContain(autor);
  expect(txt.match(/Permission is hereby granted/g)!.length).toBeGreaterThanOrEqual(3);
  expect(read('index.html')).toContain('href="/THIRD-PARTY-LICENSES.txt"');
});
