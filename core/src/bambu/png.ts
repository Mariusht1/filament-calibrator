import { zlibSync } from 'fflate';
import type { PrinterDef } from '../types.ts';
import type { Segment } from '../validate.ts';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Codifica un búfer RGBA (8 bits por canal) como PNG. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8; // profundidad
  ihdr[9] = 6; // RGBA
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filtro "none"
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (1 + width * 4) + 1);
  }
  const sig = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', zlibSync(raw)), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const COLORS: Record<string, [number, number, number]> = {
  purge: [138, 143, 152],
  label: [61, 68, 81],
  flow: [31, 119, 180],
  pa: [214, 69, 43],
  vol: [42, 157, 92],
  tower: [183, 121, 31],
  bridge: [183, 121, 31],
};

/** Miniatura cuadrada con la vista superior de la placa (cama completa). `blank` = transparente. */
export function renderThumbnail(segments: Segment[], printer: PrinterDef, size: number, blank = false): Uint8Array {
  const px = new Uint8Array(size * size * 4);
  if (blank) return encodePng(size, size, px);
  for (let i = 0; i < size * size; i++) px.set([244, 245, 247, 255], i * 4);
  const bed = printer.bed;
  const scale = (size - 8) / Math.max(bed.x1 - bed.x0, bed.y1 - bed.y0);
  const ox = (size - (bed.x1 - bed.x0) * scale) / 2;
  const oy = (size - (bed.y1 - bed.y0) * scale) / 2;
  const put = (x: number, y: number, c: [number, number, number]) => {
    const i = Math.round(x);
    const j = Math.round(y);
    if (i < 0 || j < 0 || i >= size || j >= size) return;
    px.set([c[0], c[1], c[2], 255], (j * size + i) * 4);
  };
  for (const s of segments) {
    if (!s.inBody || s.kind !== 'extrude') continue;
    const c = COLORS[s.elemType] ?? COLORS.label;
    const x0 = ox + (s.x0 - bed.x0) * scale;
    const y0 = size - (oy + (s.y0 - bed.y0) * scale);
    const x1 = ox + (s.x1 - bed.x0) * scale;
    const y1 = size - (oy + (s.y1 - bed.y0) * scale);
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let k = 0; k <= n; k++) put(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, c);
  }
  return encodePng(size, size, px);
}
