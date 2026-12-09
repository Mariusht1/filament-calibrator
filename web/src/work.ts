// Lado de la página del worker: cada petición es una promesa; el error vuelve con su clase (revive).
import type { BambuOptions } from '../../core/src/index.ts';
import { revive, type Info, type Req, type Res, type Result } from './engine.ts';

type Open = { op: 'open'; bytes: Uint8Array; kind: 'bambu' | 'orca' | 'prusa' };
type Run = { op: 'run'; opts: BambuOptions };
const pending = new Map<number, { ok: (v: Info | Result) => void; fail: (e: Error) => void }>();
let next = 0;
let failText = () => 'worker';

function spawn(): Worker {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (ev: MessageEvent<Res>) => {
    const p = pending.get(ev.data.id);
    pending.delete(ev.data.id);
    if (ev.data.ok) p?.ok(ev.data.value);
    else p?.fail(revive(ev.data.err));
  };
  w.onerror = w.onmessageerror = (ev: Event) => {
    ev.preventDefault();
    for (const p of pending.values()) p.fail(new Error(failText()));
    pending.clear();
    w.terminate();
    worker = null; // la siguiente petición lo intenta con uno nuevo (que no tendrá plantilla: hay que volver a abrir)
  };
  return w;
}
// Arranca al cargar la página: descargar y compilar el worker cuesta ~0,5 s, que así no se suman al primer archivo.
let worker: Worker | null = spawn();

/** `fail`: el mensaje si el worker no arranca o muere (p. ej. bloqueado por la CSP); sin él, la página se quedaría esperando. */
export function work(ask: Open, fail: () => string): Promise<Info>;
export function work(ask: Run, fail: () => string): Promise<Result>;
export function work(ask: Open | Run, fail: () => string): Promise<Info | Result> {
  failText = fail;
  // Otro archivo con una petición aún en curso: el worker puede estar colgado (p. ej. una expresión regular del archivo
  // anterior que no acaba). Se descarta entero; main.ts ya ignora las respuestas de una apertura abandonada.
  if (ask.op === 'open' && pending.size > 0) {
    worker?.terminate();
    worker = null;
    for (const p of pending.values()) p.fail(new Error(failText()));
    pending.clear();
  }
  worker ??= spawn();
  const id = ++next;
  return new Promise((ok, no) => {
    pending.set(id, { ok, fail: no });
    worker!.postMessage({ ...ask, id } satisfies Req); // sin transferir los bytes: main.ts los guarda después en el navegador
  });
}
