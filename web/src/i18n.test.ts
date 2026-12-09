import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { label, prominentCodes, t, warningText } from './i18n.ts';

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

it('los campos de lista piden el teclado completo (el decimal no trae separador de valores) y el aviso dice cómo separar', () => {
  const html = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');
  for (const id of ['temps', 'flow', 'pa', 'vol', 'retract']) expect(html).not.toMatch(new RegExp(`id="${id}"[^>]*inputmode="decimal"`));
  expect(t('es', 'badList', { example: '230, 225' })).toMatch(/coma y espacio.*punto y coma/);
  expect(t('en', 'badList', { example: '230, 225' })).toMatch(/comma and a space.*semicolon/);
});

it('en inglés, el botón dice que la hoja de lectura descargada está en español y la pista remite a la hoja para imprimir', () => {
  expect(label('en', 'bambu', 'legend')).toMatch(/\(Spanish\)/);
  expect(label('en', 'bambu', 'hRetract')).toMatch(/full-size sheet/);
});

it('inglés: decimales con punto en el dibujo de la portada, «This tool accepts» y «100%»', () => {
  expect(['plBand1', 'plBand2', 'plBand3'].map((k) => label('en', 'bambu', k))).toEqual(['0.2', '0.8', '1.6']);
  expect(t('en', 'unknown')).toMatch(/This tool accepts/);
  expect(label('en', 'bambu', 'shRuler')).toContain('100%');
});

it('el pie no promete que lo guardado dure: Safari lo borra tras 7 días de uso sin visitar la web', () => {
  const html = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');
  expect(html.match(/data-i18n="remember">([^<]*)/)![1]).toMatch(/Safari.*7 días/);
  expect(label('en', 'bambu', 'remember')).toMatch(/Safari.*7 days/);
});

it('la pista de caudal dice que, con decimales, la etiqueta de la placa es el valor ×10', () => {
  const html = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');
  expect(html.match(/data-i18n="hVol">([^<]*)/)![1]).toContain('×10');
  expect(label('en', 'bambu', 'hVol')).toContain('×10');
});

it('con un .gcode de texto, los avisos de timelapse y Flow Dynamics van a la vista, en inglés también; y el K, en pressure_advance', () => {
  for (const code of ['no-timelapse', 'disable-flow-cali']) {
    expect(prominentCodes('text').has(code)).toBe(true);
    expect(prominentCodes('bambu').has(code)).toBe(false); // ahí ya lo dice «Cómo enviarlo»
    expect(warningText('en', { code, message: 'x' })).not.toBe('x');
  }
  expect(label('es', 'text', 'where')).toMatch(/pressure_advance/);
  expect(label('en', 'text', 'where')).toMatch(/pressure_advance/);
});
