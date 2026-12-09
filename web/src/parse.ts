/**
 * "230, 225" → [230, 225]; vacío → undefined (valor por defecto); null si no se entiende.
 * Los valores se separan con coma y espacio, punto y coma o espacios. Una coma pegada entre
 * cifras es decimal ("0,96"), así que "230,225,220" se rechaza en vez de adivinar.
 */
export function parseList(s: string, integers = false): number[] | undefined | null {
  const tokens = s.split(/[;\s]+|,\s+/).map((x) => x.replace(/,$/, '')).filter(Boolean);
  if (tokens.length === 0) return undefined;
  const ok = integers ? /^\d+$/ : /^\d+([.,]\d+)?$/;
  return tokens.every((x) => ok.test(x)) ? tokens.map((x) => Number(x.replace(',', '.'))) : null;
}

/** Dos frases seguidas, con punto entre ellas aunque la primera (un mensaje del núcleo) no lo lleve. */
export const sentences = (a: string, b: string): string => `${a}${/[.!?…]$/.test(a) ? '' : '.'} ${b}`;

export { sniff } from '../../core/src/sniff.ts';

/** La descarga solo se permite con un archivo que haya pasado el validador y con los campos sin tocar desde que se generó. */
export const downloadAllowed = (file: unknown, dirty: boolean): boolean => Boolean(file) && !dirty;

/** Lo soltado: ningún archivo → null; uno → ese; varios → 'many' (se rechaza en vez de adivinar cuál). */
export function pickOne<T>(files: ArrayLike<T>): T | 'many' | null {
  return files.length > 1 ? 'many' : (files[0] ?? null);
}
