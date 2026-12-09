import { expect, it, vi } from 'vitest';

// Worker falso: guarda lo que recibe y no contesta nunca (como uno colgado).
const made: { posted: unknown[]; terminated: boolean }[] = [];
vi.stubGlobal(
  'Worker',
  class {
    me = { posted: [] as unknown[], terminated: false };
    onmessage: unknown = null;
    onerror: unknown = null;
    onmessageerror: unknown = null;
    constructor() {
      made.push(this.me);
    }
    postMessage(m: unknown) {
      this.me.posted.push(m);
    }
    terminate() {
      this.me.terminated = true;
    }
  },
);

it('abrir otro archivo con una petición colgada termina el worker y la siguiente va a uno nuevo', async () => {
  const { work } = await import('./work.ts');
  const bytes = new Uint8Array(1);
  const first = work({ op: 'open', bytes, kind: 'bambu' }, () => 'muerto');
  expect(made).toHaveLength(1);
  void work({ op: 'open', bytes, kind: 'bambu' }, () => 'muerto');
  await expect(first).rejects.toThrow('muerto');
  expect(made[0].terminated).toBe(true);
  expect(made).toHaveLength(2);
  expect(made[1].posted).toHaveLength(1);
}, 5000);
