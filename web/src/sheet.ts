// Hoja de lectura para imprimir: la placa a tamaño real (1:1), partida en hojas si no cabe en una, con el valor de cada
// parche y una casilla, la regla de 50 mm, el número de placa, el QR con el enlace y la versión. Las piezas SVG se arman sin
// DOM (con su test); fillSheet las pone en #sheet, que solo se ve al imprimir (@media print en style.css). Complementa la
// hoja .md (legendMarkdown), que sigue igual.
import { qrMatrix, qrSvg } from '../../core/src/qr.ts';
import { renderSvg, topView, type PrinterDef, type Rect, type Segment } from '../../core/src/index.ts';
import type { Result } from './engine.ts';
import { t, type Lang } from './i18n.ts';

/**
 * Placa que cabe en una hoja, mm. A4 (210 × 297) y carta (216 × 279) con los 10 mm de margen de @page dejan 190 × 259; lo
 * que sobra de alto es para el pie de cada hoja (texto y regla).
 */
export const TILE_W = 180;
export const TILE_H = 215;
/** Aire alrededor de lo impreso, mm. */
const AIR = 3;
const INK = '#1b1f24'; // el de los rótulos de la vista previa: el dibujo es papel claro también en tema oscuro
const n3 = (v: number) => Number(v.toFixed(3));

/** Caja de todo lo que se imprime (matriz, torre y rótulos), con un poco de aire. */
export function plateBox(segs: Segment[]): Rect {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const s of segs)
    if (s.inBody && s.kind === 'extrude')
      for (const [x, y] of [[s.x0, s.y0], [s.x1, s.y1]]) Object.assign(b, { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) });
  return { x0: b.x0 - AIR, y0: b.y0 - AIR, x1: b.x1 + AIR, y1: b.y1 + AIR };
}

/** Hojas iguales que cubren `box`, por filas: la primera, atrás a la izquierda (la cama vista desde delante, como en la vista previa). */
export function tiles(box: Rect, w = TILE_W, h = TILE_H): { nx: number; rects: Rect[] } {
  const W = box.x1 - box.x0;
  const H = box.y1 - box.y0;
  const nx = Math.max(1, Math.ceil(W / w - 1e-9));
  const ny = Math.max(1, Math.ceil(H / h - 1e-9));
  const rects: Rect[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) rects.push({ x0: box.x0 + (i * W) / nx, x1: box.x0 + ((i + 1) * W) / nx, y1: box.y1 - (j * H) / ny, y0: box.y1 - ((j + 1) * H) / ny });
  return { nx, rects };
}

/** Lo de dentro del SVG de la vista previa, para recortarlo en hojas con otro viewBox. */
export const svgBody = (svg: string): string => svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));

/**
 * Una hoja: el trozo `r` de la cama a tamaño real (width y height en mm, viewBox en mm), con su borde de corte punteado y, en
 * cada lado que se une con otra hoja, una flecha con el número de esa hoja.
 */
export function tileSvg(body: string, printer: PrinterDef, r: Rect, next: { left?: number; right?: number; up?: number; down?: number } = {}): string {
  const v = topView(printer, r);
  const [x, y, w, h] = [n3(v.x), n3(v.y), n3(v.w), n3(v.h)];
  const label = (tx: number, ty: number, anchor: string, s: string) => `<text x="${n3(tx)}" y="${n3(ty)}" font-size="4" font-weight="700" text-anchor="${anchor}" fill="${INK}">${s}</text>`;
  const marks = [
    next.left && label(x + 1.5, y + h / 2, 'start', `← ${next.left}`),
    next.right && label(x + w - 1.5, y + h / 2, 'end', `${next.right} →`),
    next.up && label(x + w / 2, y + 5, 'middle', `↑ ${next.up}`),
    next.down && label(x + w / 2, y + h - 2, 'middle', `↓ ${next.down}`),
  ].filter(Boolean);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="${x} ${y} ${w} ${h}" font-family="system-ui, sans-serif">` +
    body +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${INK}" stroke-width="0.3" stroke-dasharray="2 1.5"/>` +
    marks.join('') +
    '</svg>'
  );
}

/** Regla de 50 mm (una raya por milímetro): si en el papel no mide 50 mm, la hoja no se imprimió al 100 %. */
export function rulerSvg(): string {
  const ticks: string[] = [];
  const nums: string[] = [];
  for (let i = 0; i <= 50; i++) {
    ticks.push(`M${i} 0v${i % 10 === 0 ? 4 : i % 5 === 0 ? 3 : 2}`);
    if (i % 10 === 0) nums.push(`<text x="${i}" y="7.5" font-size="2.6" text-anchor="middle" fill="#000">${i}</text>`);
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="9mm" viewBox="-3 -0.5 60 9" font-family="system-ui, sans-serif" role="img" aria-label="50 mm">` +
    `<rect x="0" y="-0.15" width="50" height="0.3" fill="#000"/><path d="${ticks.join('')}" stroke="#000" stroke-width="0.15" fill="none"/>${nums.join('')}<text x="51" y="2.5" font-size="2.6" fill="#000">mm</text></svg>`
  );
}

/** Pone la hoja de la placa `r` en #sheet y la deja lista para imprimir. `fmt`: números en el formato del idioma. */
export function fillSheet(r: Result, lang: Lang, version: string, fmt: (v: number) => string): void {
  const $ = (id: string) => document.getElementById(id)!;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const { plan: p, legend: L } = r;
  $('sh-for').textContent = `${L.printer} · ${L.material} · ${fmt(L.nozzle)} mm`;
  $('sh-code').textContent = t(lang, 'plateNo', { code: p.code });
  $('sh-version').textContent = version;
  $('sh-ruler').innerHTML = rulerSvg();
  $('sh-link-box').hidden = !p.link;
  if (p.link) {
    $('sh-qr').innerHTML = qrSvg(qrMatrix(p.link.slice(p.link.indexOf('#') + 1)), t(lang, 'qrAlt', { code: p.code }));
    $('sh-link').textContent = p.link;
  }

  // Cada valor con su casilla y, si lo lleva, el rótulo que tiene en la placa.
  const vals = (v: { text: string; label?: string | null }[]) => {
    const ul = el('ul', '', 'sheet-vals');
    for (const x of v) {
      const li = el('li');
      li.append(el('span', '', 'sheet-box'), x.text, ...(x.label ? [' ', el('small', `[${x.label}]`)] : []));
      ul.append(li);
    }
    return ul;
  };
  const row = (cells: (string | Node)[], head = false) => {
    const tr = el('tr');
    cells.forEach((c, i) => {
      const td = el(head || i === 0 ? 'th' : 'td');
      if (!head && i === 0) td.scope = 'row';
      td.append(c);
      tr.append(td);
    });
    return tr;
  };
  // Solo las columnas y tablas de lo que la placa lleva.
  const cols = (['flow', 'pa', 'vol'] as const).filter((k) => L.tests.includes(k));
  for (const k of ['flow', 'pa', 'vol'] as const) $(`sh-th-${k}`).hidden = !cols.includes(k);
  $('sh-rows-table').hidden = $('sh-how-rows').hidden = L.rows.length === 0;
  $('sh-towers-table').hidden = L.towers.length === 0;
  $('sh-rows').replaceChildren(
    ...L.rows.map((x) =>
      row([`${x.index + 1}`, vals([{ text: `${fmt(x.temp)} °C` }]), ...cols.map((k) => vals(x[k].map((v) => ({ text: fmt(v.value), label: v.label }))))]),
    ),
  );
  $('sh-towers').replaceChildren(...L.towers.map((w) => row([`${fmt(w.temp)} °C`, vals(w.bands.map((b) => ({ text: `${fmt(b.retract)} mm`, label: `Z ${fmt(b.zFrom)}–${fmt(b.zTo)}` })))])));

  // La placa a tamaño real, en tantas hojas como haga falta.
  const body = svgBody(renderSvg(r.validation.segments, p.printer, { title: '' }));
  const { nx, rects } = tiles(plateBox(r.validation.segments));
  $('sh-tiles').replaceChildren(
    ...rects.map((rect, k) => {
      const i = k % nx;
      const near = (ok: boolean, n: number) => (ok ? n + 1 : undefined);
      const page = el('section', '', 'sheet-page sheet-tile');
      const fig = el('figure');
      fig.innerHTML = tileSvg(body, p.printer, rect, { left: near(i > 0, k - 1), right: near(i < nx - 1, k + 1), up: near(k >= nx, k - nx), down: near(k + nx < rects.length, k + nx) });
      const cap = el('figcaption', t(lang, 'shTile', { i: k + 1, n: rects.length, code: p.code }));
      cap.insertAdjacentHTML('beforeend', rulerSvg());
      fig.append(cap);
      page.append(fig);
      return page;
    }),
  );
  $('sheet').dataset.ready = '1';
}

/** La hoja deja de valer (otra placa, campos tocados, otro idioma): sin ella, imprimir la página imprime la página. */
export function clearSheet(): void {
  const s = document.getElementById('sheet');
  if (s) delete s.dataset.ready;
}
