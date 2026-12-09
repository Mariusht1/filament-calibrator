import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { md5 } from 'js-md5';

/*
 * Lectura y escritura de .gcode.3mf. Estructura verificada en el código de Bambu Studio
 * (docs/INVESTIGACION.md §1) y contrastada con un archivo real.
 */

export const GCODE_PATH = 'Metadata/plate_1.gcode';
export const MD5_PATH = 'Metadata/plate_1.gcode.md5';
export const PROJECT_SETTINGS_PATH = 'Metadata/project_settings.config';
export const SLICE_INFO_PATH = 'Metadata/slice_info.config';
export const PLATE_JSON_PATH = 'Metadata/plate_1.json';
export const MODEL_SETTINGS_PATH = 'Metadata/model_settings.config';
export const MODEL_PATH = '3D/3dmodel.model';
export const RELS_PATH = '_rels/.rels';

export class Gcode3mfError extends Error {}

export type Entries = Record<string, Uint8Array>;

/** MD5 como lo escribe Bambu Studio: 32 hexadecimales en MAYÚSCULAS, sin salto de línea. */
export function gcodeMd5(gcodeBytes: Uint8Array): string {
  return md5(gcodeBytes).toUpperCase();
}

/**
 * Tope de lo descomprimido: un ZIP pequeño puede declarar gigas y colgar la pestaña. Por debajo de lo que el TextDecoder
 * de Chromium y Node convierten en una cadena (medido en la auditoría: en Chromium 530 MB bien y 540 MB vacío; en Node,
 * error), para que un G-code mayor se
 * rechace con este motivo y no con otro falso.
 */
export const MAX_UNZIPPED = 5e8;

export function readEntries(bytes: Uint8Array, max = MAX_UNZIPPED): Entries {
  let raw: Entries;
  let total = 0;
  try {
    // fflate reserva el tamaño declarado de cada entrada y no lo amplía: sumar lo declarado acota la memoria.
    raw = unzipSync(bytes, { filter: (f) => (total += f.originalSize) <= max });
  } catch {
    throw new Gcode3mfError('El archivo no es un ZIP válido (.gcode.3mf).');
  }
  if (total > max) throw new Gcode3mfError('El archivo ocupa demasiado al descomprimirlo.');
  // Normaliza separadores por si el ZIP se creó en Windows.
  const out: Entries = {};
  for (const [k, v] of Object.entries(raw)) out[k.replace(/\\/g, '/')] = v;
  return out;
}

export const text = (e: Entries, path: string): string => {
  const b = e[path];
  if (!b) throw new Gcode3mfError(`Falta "${path}" en el .gcode.3mf.`);
  return strFromU8(b);
};

/** Comprueba que el MD5 guardado coincide con el G-code empaquetado. */
export function checkMd5(e: Entries): { ok: boolean; stored: string | null; actual: string } {
  const g = e[GCODE_PATH];
  if (!g) throw new Gcode3mfError(`Falta "${GCODE_PATH}" en el .gcode.3mf.`);
  const actual = gcodeMd5(g);
  const stored = e[MD5_PATH] ? strFromU8(e[MD5_PATH]) : null;
  return { ok: stored === actual, stored, actual };
}

/** Comprobaciones mínimas para que Bambu Studio abra el archivo (bbs_3mf.cpp). */
export function checkStructure(e: Entries): string[] {
  const problems: string[] = [];
  if (!e[RELS_PATH]) problems.push(`Falta ${RELS_PATH}.`);
  else if (!strFromU8(e[RELS_PATH]).includes('/3D/3dmodel.model')) problems.push(`${RELS_PATH} no enlaza el modelo.`);
  if (!e[MODEL_PATH]) problems.push(`Falta ${MODEL_PATH}.`);
  if (!e[MODEL_SETTINGS_PATH]) problems.push(`Falta ${MODEL_SETTINGS_PATH}.`);
  else if (!strFromU8(e[MODEL_SETTINGS_PATH]).includes(`key="gcode_file" value="${GCODE_PATH}"`))
    problems.push(`${MODEL_SETTINGS_PATH} no declara gcode_file.`);
  if (!e[GCODE_PATH]) problems.push(`Falta ${GCODE_PATH}.`);
  if (!e[MD5_PATH]) problems.push(`Falta ${MD5_PATH}.`);
  return problems;
}

/** Empaqueta las entradas. El MD5 se recalcula siempre a partir del G-code que se guarda. */
export function packEntries(e: Entries): Uint8Array {
  const g = e[GCODE_PATH];
  if (!g) throw new Gcode3mfError('No hay G-code que empaquetar.');
  const all: Entries = { ...e, [MD5_PATH]: strToU8(gcodeMd5(g)) };
  // Fecha fija: el mismo contenido produce siempre el mismo archivo.
  const mtime = new Date('2026-01-01T00:00:00Z');
  const input: Record<string, [Uint8Array, { level: 0 | 6; mtime: Date }]> = {};
  for (const [k, v] of Object.entries(all)) input[k] = [v, { level: k.endsWith('.png') ? 0 : 6, mtime }];
  return zipSync(input);
}

export { strFromU8, strToU8 };
