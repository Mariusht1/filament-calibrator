// Imagen para compartir el resultado del paso 4: los valores elegidos, la impresora, el filamento y una miniatura de la placa.
// El SVG se arma sin DOM (con su test); los colores llegan de las variables de style.css. Sin nombre de archivo ni datos personales.

export interface ShareData {
  title: string;
  printer: string;
  material: string;
  /** [nombre, valor] de cada ajuste elegido. */
  rows: [string, string][];
  footer: string;
  /** Para la miniatura: filas y valores de cada prueba (0 si la placa no la lleva; `retract`, bandas de la torre) y lo elegido. */
  temps: number;
  flow: number;
  pa: number;
  vol: number;
  retract: number;
  pick: { temps: number; flow: number; pa: number; vol: number; retract: number };
}
export type ShareColors = Record<'bg' | 'surface' | 'ink' | 'muted' | 'line' | 'accent' | 'ok' | 'flow' | 'pa' | 'vol' | 'tower' | 'font', string>;

export const SHARE_W = 1200;
export const SHARE_H = 630;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Miniatura: una fila por temperatura con lo que lleva la placa y, a la derecha, la torre con sus bandas. Lo elegido, rodeado. */
function plate(d: ShareData, c: ShareColors, x0: number, y0: number, w: number, h: number): string {
  const o: string[] = [`<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="16" fill="${c.surface}" stroke="${c.line}" stroke-width="2"/>`];
  const pad = 24;
  const chosen = ` stroke="${c.ok}" stroke-width="4"`;
  const towerW = d.retract ? (d.temps ? 36 : 120) : 0;
  const rowW = w - 2 * pad - (towerW ? towerW + 16 : 0);
  const rowH = (h - 2 * pad) / Math.max(1, d.temps);
  const cell = (rowH - 10) * 0.8;
  const unit = (rowW - 14) / (d.flow + d.pa * 0.5 + d.vol + 2);
  for (let r = 0; r < d.temps; r++) {
    const y = y0 + pad + r * rowH + (rowH - cell) / 2;
    let x = x0 + pad;
    const chosenRow = r === d.pick.temps;
    o.push(`<rect x="${x}" y="${y}" width="10" height="${cell}" rx="2" fill="${c.muted}"/>`);
    x += 14;
    const put = (n: number, wEach: number, color: string, pick: number) => {
      if (!n) return;
      for (let i = 0; i < n; i++, x += wEach) o.push(`<rect x="${x + 2}" y="${y}" width="${wEach - 4}" height="${cell}" rx="2" fill="${color}"${chosenRow && i === pick ? chosen : ''}/>`);
      x += unit * 0.33;
    };
    put(d.flow, unit, c.flow, d.pick.flow);
    put(d.pa, unit * 0.5, c.pa, d.pick.pa);
    put(d.vol, unit, c.vol, d.pick.vol);
    if (chosenRow) o.push(`<rect x="${x0 + pad - 6}" y="${y - 6}" width="${rowW + 12}" height="${cell + 12}" rx="6" fill="none" stroke="${c.accent}" stroke-width="3"/>`);
  }
  // La torre, de abajo arriba; sin filas, en el centro.
  const tx = d.temps ? x0 + w - pad - towerW : x0 + (w - towerW) / 2;
  const bandH = (h - 2 * pad) / Math.max(1, d.retract);
  for (let j = 0; j < d.retract; j++)
    o.push(`<rect x="${tx}" y="${y0 + h - pad - (j + 1) * bandH + 2}" width="${towerW}" height="${bandH - 4}" rx="2" fill="${c.tower}"${j === d.pick.retract ? chosen : ''}/>`);
  return o.join('');
}

export function shareSvg(d: ShareData, c: ShareColors): string {
  const text = (x: number, y: number, size: number, fill: string, s: string, weight = 400) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`;
  const rows = d.rows.flatMap(([k, v], i) => [text(64, 276 + i * 56, 24, c.muted, k), text(380, 276 + i * 56, 30, c.ink, v, 700)]);
  // Nombres de perfil largos: recortados para no pisar la miniatura (unos 40 caracteres caben en 580 px a 26 px).
  const clip = (s: string) => ([...s].length > 40 ? `${[...s].slice(0, 39).join('')}…` : s);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_W}" height="${SHARE_H}" viewBox="0 0 ${SHARE_W} ${SHARE_H}" font-family="${esc(c.font)}">`,
    `<rect width="${SHARE_W}" height="${SHARE_H}" fill="${c.bg}"/>`,
    `<rect x="64" y="56" width="56" height="6" rx="3" fill="${c.accent}"/>`,
    text(64, 112, 40, c.ink, d.title, 700),
    text(64, 160, 26, c.muted, clip(d.printer)),
    text(64, 198, 26, c.muted, clip(d.material)),
    ...rows,
    text(64, SHARE_H - 40, 18, c.muted, d.footer),
    plate(d, c, 680, 56, 456, SHARE_H - 112),
    '</svg>',
  ].join('');
}

/** PNG del SVG por un lienzo. Pasa por una URL data: (la CSP admite `img-src data:`, no `blob:`). Falla si el navegador no deja leer el lienzo. */
export function toPng(svg: string): Promise<Blob> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => {
      try {
        const cv = Object.assign(document.createElement('canvas'), { width: SHARE_W, height: SHARE_H });
        cv.getContext('2d')!.drawImage(img, 0, 0);
        cv.toBlob((b) => (b ? ok(b) : fail(new Error('toBlob'))), 'image/png');
      } catch (e) {
        fail(e); // lienzo «contaminado» en algún navegador: se descarga el SVG
      }
    };
    img.onerror = () => fail(new Error('svg'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}
