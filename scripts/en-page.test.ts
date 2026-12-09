import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { englishPage } from './en-page.ts';
import { langFromPath } from '../web/src/i18n.ts';

const es = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').replaceAll('./src/', './assets/');

it('la página inglesa lleva todos los textos en inglés, su idioma, su URL y los recursos una carpeta arriba', () => {
  const en = englishPage(es);
  expect(en).toContain('<html lang="en">');
  expect(en).toContain('<title>Filament calibrator</title>');
  expect(en).toContain('<span data-i18n="title">Filament calibrator</span>');
  expect(en).toContain('<link rel="canonical" href="https://filament-calibrator.pages.dev/en/"');
  expect(en).toContain('<meta property="og:url" content="https://filament-calibrator.pages.dev/en/"');
  expect(en).toContain('<meta property="og:locale" content="en_US" />');
  expect(en).toContain('hreflang="es" href="https://filament-calibrator.pages.dev/"');
  expect(en).toMatch(/<meta name="description" content="Drop a sliced file/);
  expect(en).toContain('aria-label="Cambiar a español" lang="es">ES');
  expect(en).not.toContain('="./assets/');
  expect(en).toContain('="../assets/');
  expect(en).toContain('<script src="../theme.js"></script>');
  expect(en).not.toMatch(/Suelta un archivo|Tu archivo laminado/);
});

it('falla si un texto no tiene inglés, en vez de dejar español en la página inglesa', () => {
  expect(() => englishPage(es.replace('data-i18n="title"', 'data-i18n="no-existe"'))).toThrow(/no-existe/);
  expect(() => englishPage(es.replace('<html lang="es">', '<html>'))).toThrow();
});

it('la ruta fija el idioma', () => {
  for (const p of ['/en', '/en/', '/en/index.html', '/sub/en/']) expect(langFromPath(p)).toBe('en');
  for (const p of ['/', '/index.html', '/encoder/', '/sub/']) expect(langFromPath(p)).toBeNull();
});
