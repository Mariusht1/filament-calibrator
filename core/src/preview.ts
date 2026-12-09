import type { PrinterDef, Rect } from './types.ts';
import type { Segment } from './validate.ts';
import { num } from './geom.ts';
import { ICONS, type IconKey } from './icons.ts';

const COLORS: Record<string, string> = {
  purge: '#8a8f98',
  label: '#3d4451',
  flow: '#1f77b4',
  pa: '#d6452b',
  vol: '#2a9d5c',
  tower: '#b7791f',
};

export interface PreviewOpts {
  /** Dibujar los desplazamientos sin extrusión. */
  travels?: boolean;
  title?: string;
  /** Textos de la leyenda y de la vista lateral (por defecto, en español). */
  labels?: Partial<Record<'purge' | 'label' | 'flow' | 'pa' | 'vol' | 'tower' | 'side' | 'zoom', string>>;
  /** La torre de retracción: en la vista lateral se marca cada banda con su retracción (mm). */
  towers?: { x0: number; x1: number; bands: { retract: number; zFrom: number; zTo: number }[] }[];
  /** Posiciones (mm de la cama) que marcar en la vista superior; `id` va a data-el. */
  marks?: { x: number; y: number; id: string }[];
}

/** Margen y franja del título de la vista previa, en mm del viewBox. */
const PAD = 8;
const TITLE_H = 10;

/** Un rectángulo de la cama (mm) en unidades del viewBox de `renderSvg` (vista superior, 1 unidad = 1 mm, Y hacia abajo). */
export function topView(printer: PrinterDef, r: Rect): { x: number; y: number; w: number; h: number } {
  return { x: PAD + r.x0 - printer.bed.x0, y: TITLE_H + PAD + printer.bed.y1 - r.y1, w: r.x1 - r.x0, h: r.y1 - r.y0 };
}

/**
 * Vista previa en SVG a partir de los segmentos simulados (es decir, de lo que hay en el G-code):
 * vista superior (X-Y) con la cama y las zonas excluidas, y vista lateral (X-Z).
 * Unidades del viewBox: mm.
 */
export function renderSvg(segments: Segment[], printer: PrinterDef, opts: PreviewOpts = {}): string {
  const bed = printer.bed;
  const pad = PAD;
  const W = bed.x1 - bed.x0;
  const H = bed.y1 - bed.y0;
  const body = segments.filter((s) => s.inBody);
  // reduce y no Math.max(...): con más de ~110 000 tramos, pasarlos como argumentos desborda la pila.
  const maxZ = body.reduce((m, s) => (s.kind === 'extrude' && s.z1 > m ? s.z1 : m), 1);
  // La placa mide unos milímetros y la cama cientos: sin alargar la escala vertical las bandas de una torre no se distinguen.
  const zk = Math.min(8, Math.max(1, Math.floor(24 / maxZ)));
  const sideH = Math.ceil(maxZ * zk) + 6;
  const titleH = TITLE_H;
  const totalW = W + 2 * pad;
  const totalH = titleH + H + pad + sideH + 2 * pad + 8;

  // Vista superior: Y hacia arriba.
  const tx = (x: number) => num(pad + (x - bed.x0), 2);
  const ty = (y: number) => num(titleH + pad + (bed.y1 - y), 2);
  // Vista lateral: Z hacia arriba, bajo la superior.
  const sideBase = titleH + pad + H + pad + 8 + sideH;
  const sz = (z: number) => num(sideBase - z * zk, 2);

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(totalW, 1)} ${num(totalH, 1)}" width="${Math.round(totalW * 4)}" height="${Math.round(totalH * 4)}" font-family="system-ui, sans-serif">`,
  );
  out.push(`<rect width="100%" height="100%" fill="#ffffff"/>`);
  out.push(`<text x="${pad}" y="7" font-size="4.5" fill="#1b1f24">${escapeXml(opts.title ?? printer.name)}</text>`);

  // Cama y rejilla cada 50 mm.
  out.push(`<rect x="${tx(bed.x0)}" y="${ty(bed.y1)}" width="${W}" height="${H}" fill="#f4f5f7" stroke="#aab0ba" stroke-width="0.4"/>`);
  for (let gx = Math.ceil(bed.x0 / 50) * 50; gx <= bed.x1; gx += 50)
    out.push(`<line x1="${tx(gx)}" y1="${ty(bed.y0)}" x2="${tx(gx)}" y2="${ty(bed.y1)}" stroke="#dfe2e7" stroke-width="0.2"/>`);
  for (let gy = Math.ceil(bed.y0 / 50) * 50; gy <= bed.y1; gy += 50)
    out.push(`<line x1="${tx(bed.x0)}" y1="${ty(gy)}" x2="${tx(bed.x1)}" y2="${ty(gy)}" stroke="#dfe2e7" stroke-width="0.2"/>`);
  for (const ex of printer.exclude) {
    out.push(
      `<rect x="${tx(ex.x0)}" y="${ty(ex.y1)}" width="${num(ex.x1 - ex.x0)}" height="${num(ex.y1 - ex.y0)}" fill="#f6c3bd" stroke="#c0392b" stroke-width="0.3"/>`,
    );
  }

  if (opts.travels) {
    const d: string[] = [];
    for (const s of body) {
      if (s.kind !== 'travel' || Number.isNaN(s.x0)) continue;
      d.push(`M${tx(s.x0)} ${ty(s.y0)}L${tx(s.x1)} ${ty(s.y1)}`);
    }
    out.push(`<path d="${d.join('')}" fill="none" stroke="#f0a500" stroke-width="0.12" opacity="0.55"/>`);
  }

  // Extrusiones: un <g> por tipo con el estilo y, dentro, un <path> por elemento y capa (data-el, data-z) para que la web
  // pueda resaltar un elemento o cortar por capa. Los tramos que empiezan donde acabó el anterior se encadenan sin «M».
  const top = new Map<string, Map<string, Path>>();
  const side = new Map<string, Map<string, Path>>();
  const boxes = new Map<string, { x0: number; y0: number; x1: number; y1: number; z: number }>();
  for (const s of body) {
    if (s.kind !== 'extrude') continue;
    const k = s.elemType in COLORS ? s.elemType : 'label';
    const z = num(s.z1, 3);
    addSeg(top, k, s.elemId, z, tx(s.x0), ty(s.y0), tx(s.x1), ty(s.y1));
    addSeg(side, k, s.elemId, z, tx(s.x0), sz(s.z0), tx(s.x1), sz(s.z1));
    const b = boxes.get(s.elemId);
    const [xa, xb, ya, yb] = [Math.min(s.x0, s.x1), Math.max(s.x0, s.x1), Math.min(s.y0, s.y1), Math.max(s.y0, s.y1)];
    if (!b) boxes.set(s.elemId, { x0: xa, x1: xb, y0: ya, y1: yb, z: s.z1 });
    else Object.assign(b, { x0: Math.min(b.x0, xa), x1: Math.max(b.x1, xb), y0: Math.min(b.y0, ya), y1: Math.max(b.y1, yb), z: Math.min(b.z, s.z1) });
  }
  out.push(...groups(top, 'stroke-width="0.35" stroke-linecap="round" opacity="0.8"'));
  // Un rectángulo transparente por elemento: blanco fácil para el puntero y contorno del resaltado. Los rótulos, debajo.
  const order = [...boxes].sort(([a], [b]) => Number(/label/.test(b)) - Number(/label/.test(a)));
  for (const [id, b] of order)
    out.push(`<rect data-el="${escapeXml(id)}" data-z="${num(b.z, 3)}" x="${num(Number(tx(b.x0)) - 0.5, 2)}" y="${num(Number(ty(b.y1)) - 0.5, 2)}" width="${num(b.x1 - b.x0 + 1, 2)}" height="${num(b.y1 - b.y0 + 1, 2)}" fill="transparent"/>`);

  // Vista lateral.
  out.push(`<text x="${pad}" y="${num(sideBase - sideH - 2, 1)}" font-size="3.5" fill="#1b1f24">${escapeXml(opts.labels?.side ?? 'Vista lateral (X-Z), altura máx.')} ${num(maxZ, 2)} mm${zk > 1 ? ` · ${escapeXml(opts.labels?.zoom ?? 'escala vertical ×')}${zk}` : ''}</text>`);
  out.push(`<line x1="${tx(bed.x0)}" y1="${sz(0)}" x2="${tx(bed.x1)}" y2="${sz(0)}" stroke="#aab0ba" stroke-width="0.4"/>`);
  out.push(...groups(side, 'stroke-width="0.2" opacity="0.8"'));
  // Bandas de retracción de la torre: una raya a cada cambio y la retracción de cada banda a su derecha.
  for (const [i, tw] of (opts.towers ?? []).entries()) {
    for (const [j, b] of tw.bands.entries()) {
      out.push(`<rect data-el="t${i}-b${j}" x="${tx(tw.x0)}" y="${sz(b.zTo)}" width="${num(tw.x1 - tw.x0, 2)}" height="${num((b.zTo - b.zFrom) * zk, 2)}" fill="transparent"/>`);
      out.push(`<line x1="${tx(tw.x0)}" y1="${sz(b.zFrom)}" x2="${tx(tw.x1)}" y2="${sz(b.zFrom)}" stroke="#1b1f24" stroke-width="0.25"/>`);
      out.push(`<text x="${num(Number(tx(tw.x1)) + 1.5, 2)}" y="${num(Number(sz((b.zFrom + b.zTo) / 2)) + 1, 2)}" font-size="3" fill="#1b1f24">${num(b.retract, 2)}</text>`);
    }
  }

  // Dónde falla una regla del validador: un círculo por posición conocida.
  for (const m of opts.marks ?? [])
    out.push(`<circle data-el="${escapeXml(m.id)}" cx="${tx(m.x)}" cy="${ty(m.y)}" r="2.5" fill="none" stroke="#c0392b" stroke-width="0.6"/>`);

  // Leyenda de colores.
  const names: Record<string, string> = { purge: 'purga', label: 'etiquetas', flow: 'flujo', pa: 'K', vol: 'caudal', tower: 'torre', ...opts.labels };
  // Sin título, la leyenda empieza en el margen; con título, a su derecha.
  let lx = opts.title === '' ? pad : pad + 70;
  for (const k of Object.keys(COLORS)) {
    out.push(`<rect x="${lx}" y="3.5" width="4" height="4" fill="${COLORS[k]}"/>`);
    // El icono de la prueba (icons.ts), 4 mm, tras el color: el mismo que en las fichas del paso 4.
    const icon = ICONS[k as IconKey];
    if (icon) out.push(`<path d="${icon}" transform="translate(${lx + 5} 3.5) scale(0.25)" fill="none" stroke="#1b1f24" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`);
    const tx = lx + (icon ? 10 : 5);
    out.push(`<text x="${tx}" y="7" font-size="3.5" fill="#1b1f24">${escapeXml(names[k])}</text>`);
    lx = tx + 4 + names[k].length * 2;
  }
  out.push('</svg>');
  return out.join('\n');
}

/** Trazo de un elemento en una capa; `end`: dónde acabó el último tramo, para encadenar el siguiente sin «M». */
interface Path {
  d: string[];
  end: string;
}

function addSeg(m: Map<string, Map<string, Path>>, k: string, id: string, z: string, x0: string, y0: string, x1: string, y1: string): void {
  let g = m.get(k);
  if (!g) m.set(k, (g = new Map()));
  const key = `${id}\u0000${z}`;
  let p = g.get(key);
  if (!p) g.set(key, (p = { d: [], end: '' }));
  const from = `${x0} ${y0}`;
  p.d.push(from === p.end ? `L${x1} ${y1}` : `M${from}L${x1} ${y1}`);
  p.end = `${x1} ${y1}`;
}

function groups(m: Map<string, Map<string, Path>>, style: string): string[] {
  return [...m].map(([k, g]) => {
    const paths = [...g].map(([key, p]) => {
      const [id, z] = key.split('\u0000');
      return `<path data-el="${escapeXml(id)}" data-z="${escapeXml(z)}" d="${p.d.join('')}"/>`;
    });
    return `<g data-k="${k}" fill="none" stroke="${COLORS[k]}" ${style}>\n${paths.join('\n')}\n</g>`;
  });
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
