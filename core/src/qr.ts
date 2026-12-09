import qrcode from 'qrcode-generator';
import { LINK_HOST } from './link.ts';

/* El QR del enlace a una placa, para la pantalla y la hoja en papel. En la placa no se imprime: no se leía. */

/** Zona de silencio alrededor del QR, en módulos (la que pide la norma). */
export const QR_QUIET = 4;

/**
 * Módulos del QR de un fragmento. El servidor y «#» van aparte: la dirección, en mayúsculas y en modo alfanumérico
 * (el esquema y el servidor no distinguen mayúsculas); el «#» no cabe en ese modo y va como byte; el fragmento ya está
 * en el alfabeto alfanumérico (link.ts). Corrección M: un 15 % de módulos dañados se recupera.
 */
export function qrMatrix(fragment: string): boolean[][] {
  const q = qrcode(0, 'M');
  q.addData(LINK_HOST.toUpperCase(), 'Alphanumeric');
  q.addData('#', 'Byte');
  q.addData(fragment, 'Alphanumeric');
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

/** El QR como SVG (para la web): un solo trazado, sin estilos en línea; el color lo pone la hoja de estilos. */
export function qrSvg(dark: boolean[][], title: string): string {
  const n = dark.length;
  const d: string[] = [];
  dark.forEach((row, r) => row.forEach((on, c) => on && d.push(`M${c + QR_QUIET} ${r + QR_QUIET}h1v1h-1z`)));
  const esc = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const w = n + 2 * QR_QUIET;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${w}" role="img" aria-label="${esc}" shape-rendering="crispEdges"><rect class="qr-bg" width="${w}" height="${w}"/><path class="qr-fg" d="${d.join('')}"/></svg>`;
}
