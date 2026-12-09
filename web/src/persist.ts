/*
 * El archivo laminado del usuario se guarda SOLO en su navegador (IndexedDB), para que recargar la página no obligue a
 * soltarlo otra vez. No sale de su equipo. Caduca a los 30 días y el botón «Olvidar mis datos» lo borra.
 * Si el navegador no deja guardar (modo privado, almacenamiento lleno), la web funciona igual, sin recordar.
 */
const DB = 'bfc';
const STORE = 'file';
const KEY = 'last';
/** Cuánto se recuerda un archivo. */
export const TTL_MS = 30 * 24 * 3600 * 1000;

export interface SavedFile {
  name: string;
  bytes: Uint8Array;
  /** Cuándo se guardó (ms desde 1970). */
  at: number;
}

/** ¿Sigue vigente lo guardado en `at`? */
export const isFresh = (at: number, now: number): boolean => Number.isFinite(at) && now - at >= 0 && now - at <= TTL_MS;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const rq = f(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(rq.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveFile(name: string, bytes: Uint8Array, now = Date.now()): Promise<void> {
  try {
    await run('readwrite', (s) => s.put({ name, bytes, at: now } satisfies SavedFile, KEY));
  } catch {
    // Sin espacio o sin almacenamiento: no se recuerda, y el archivo anterior tampoco debe quedar (no coincidiría con lo visto).
    await forgetFile();
  }
}

/** El último archivo guardado, si existe y no ha caducado. */
export async function loadFile(now = Date.now()): Promise<SavedFile | null> {
  try {
    const v = await run<SavedFile | undefined>('readonly', (s) => s.get(KEY));
    if (v && typeof v.name === 'string' && v.bytes instanceof Uint8Array && isFresh(v.at, now)) return v;
    if (v) await forgetFile(); // caducado o dañado: se borra de verdad, no solo se oculta
    return null;
  } catch {
    return null;
  }
}

export async function forgetFile(): Promise<void> {
  try {
    await run('readwrite', (s) => s.delete(KEY));
  } catch {
    /* nada que borrar */
  }
}
