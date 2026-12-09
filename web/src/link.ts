import { decodeLink, linkId, plateCode, type PlateLink } from '../../core/src/index.ts';
import type { Last } from './read.ts';

/*
 * La web abierta desde el enlace de una placa (el QR de la pantalla o el de la hoja en papel). El enlace no lleva los nombres de los
 * perfiles, solo el modelo de impresora y el tipo de filamento: una placa abierta así se casa con un archivo por esos dos
 * datos y la boquilla, y se confirma con su número.
 */

/** Lo que distingue una placa abierta desde un enlace: su número y la boquilla. */
export interface LinkInfo {
  code: string;
  nozzle: number;
}
export type LinkedLast = Last & { link?: LinkInfo };

/** El enlace del fragmento de la dirección («#…»); null si no hay o no se sabe leer. */
export const fromHash = (hash: string): PlateLink | null => (hash.startsWith('#') && hash.length > 1 ? decodeLink(hash.slice(1)) : null);

/** La placa del enlace, como «última placa» del paso 4. */
export const linkLast = (l: PlateLink): LinkedLast => ({
  printer: l.printer,
  material: l.material,
  temps: l.temps,
  flow: l.flow,
  pa: l.pa,
  vol: l.vol,
  retract: l.retract,
  link: { code: l.code, nozzle: l.nozzle },
  ...(l.code.length === 8 ? { code: l.code } : {}),
  ...(l.tests === undefined ? {} : { tests: l.tests }),
  ...(l.towerTemp === undefined ? {} : { towerTemp: l.towerTemp }),
  ...(l.k === undefined ? {} : { k: l.k }), // K de impresión (enlace de versión 2): se genera con él al soltar el archivo
});

/** Los datos del enlace de una placa guardada, si los tiene y están bien formados (lo guardado puede estar manipulado). */
export function linkOf(l: Last | undefined): LinkInfo | null {
  const k = (l as LinkedLast | undefined)?.link;
  return k && typeof k === 'object' && typeof k.code === 'string' && /^(\d{4}|\d{8})$/.test(k.code) && typeof k.nozzle === 'number' && k.nozzle > 0 ? k : null;
}

interface Source {
  printer: { id: string; name: string };
  material: { id: string; name: string };
  nozzle: number;
  head?: number;
}

/** ¿Es este archivo el de la placa? Por nombres de perfil o, si la placa viene de un enlace, por modelo, tipo y boquilla. */
export function sameSource(l: Last | undefined, s: Source): boolean {
  if (!l) return false;
  if (l.head !== undefined && l.head !== s.head) return false; // otra boquilla de la misma impresora: otra placa
  const k = linkOf(l);
  if (k) return l.printer === linkId(s.printer.id) && l.material === linkId(s.material.id) && k.nozzle === s.nozzle;
  return l.printer === s.printer.name && l.material === s.material.name && (l.nozzle === undefined || l.nozzle === s.nozzle);
}

/** Número que lleva rotulado la placa: el del enlace, el guardado (8 cifras) o, en las anteriores, el de 4. */
export const codeOf = (l: Last): string => linkOf(l)?.code ?? l.code ?? plateCode(l);

/** Modelos de Bambu Lab por su printer_model_id, el código que lleva el enlace (docs/INVESTIGACION.md §5.1). */
const BAMBU_MODELS: Record<string, string> = {
  N1: 'A1 mini', N2S: 'A1', N9: 'A2L', C11: 'P1P', C12: 'P1S', N7: 'P2S', 'BL-P002': 'X1', 'BL-P001': 'X1 Carbon',
  C13: 'X1E', N6: 'X2D', O1S: 'H2S', O1D: 'H2D', O1E: 'H2D Pro', O1C2: 'H2C', N10: 'H3C',
};

const modelName = (id: string): string => (Object.hasOwn(BAMBU_MODELS, id) ? `Bambu Lab ${BAMBU_MODELS[id]}` : '');

/** Impresora para enseñar: el nombre del perfil o, si la placa viene de un enlace, el del modelo; si no se conoce, nada (nunca el código interno). */
export const printerOf = (l: Last): string => (linkOf(l) ? modelName(l.printer) : l.printer);

/**
 * Impresora y filamento de la imagen para compartir: el modelo y el tipo, como el enlace; nunca los nombres de perfil, que
 * los escribe el usuario. Sin enlace ni archivo de la placa cargado, nada.
 */
export function shareNames(l: Last, s: Source | null): { printer: string; material: string } {
  if (linkOf(l)) return { printer: printerOf(l), material: l.material };
  return s && sameSource(l, s) ? { printer: modelName(linkId(s.printer.id)), material: linkId(s.material.id) } : { printer: '', material: '' };
}
