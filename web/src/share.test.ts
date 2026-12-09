import { expect, it } from 'vitest';
import { shareSvg, type ShareColors, type ShareData } from './share.ts';

const c = Object.fromEntries(['bg', 'surface', 'ink', 'muted', 'line', 'accent', 'ok', 'flow', 'pa', 'vol', 'tower'].map((k) => [k, '#123456'])) as ShareColors;
c.font = "system-ui, 'Segoe UI'";
c.ok = '#00ff00';
const d: ShareData = {
  title: 'Resultado',
  printer: 'Bambu Lab H2D',
  material: 'PLA <Basic> & "Matte"',
  rows: [['Temperatura', '220 °C'], ['K', '0,02']],
  footer: 'filament-calibrator.pages.dev · abc1234',
  temps: 5,
  flow: 5,
  pa: 11,
  vol: 5,
  retract: 8,
  pick: { temps: 2, flow: 1, pa: 4, vol: 3, retract: 5 },
};

it('lleva impresora, filamento y valores, con el texto escapado', () => {
  const svg = shareSvg(d, c);
  expect(svg).toContain('PLA &lt;Basic&gt; &amp; &quot;Matte&quot;');
  expect(svg).not.toContain('<Basic>');
  expect(svg).toContain('220 °C');
  expect(svg).toContain('Bambu Lab H2D');
  expect(svg).toContain(`font-family="system-ui, 'Segoe UI'"`);
});

it('recorta un nombre de filamento largo para que no pise la miniatura', () => {
  const svg = shareSvg({ ...d, material: 'x'.repeat(60) }, c);
  expect(svg).toContain(`>${'x'.repeat(39)}…<`);
  expect(svg).not.toContain('x'.repeat(40));
});

it('la miniatura tiene un elemento por valor y marca solo lo elegido', () => {
  const svg = shareSvg(d, c);
  // 5 filas × (purga + 5 flujo + 11 K + 5 caudal) y las 8 bandas de la única torre, más el fondo, la tarjeta, la raya y el marco de la fila elegida.
  expect(svg.match(/<rect /g)).toHaveLength(5 * (1 + 5 + 11 + 5) + 8 + 4);
  expect(svg.match(/stroke="#00ff00"/g)).toHaveLength(4);
});

it('solo torre: sin filas, solo sus bandas; sin torre, ninguna banda', () => {
  const only = shareSvg({ ...d, temps: 0, flow: 0, pa: 0, vol: 0 }, c);
  expect(only.match(/<rect /g)).toHaveLength(8 + 3);
  expect(only).not.toMatch(/NaN|Infinity|="-/);
  expect(shareSvg({ ...d, flow: 0, pa: 0, retract: 0 }, c).match(/<rect /g)).toHaveLength(5 * (1 + 5) + 4);
});
