// Web Worker: lectura, autocomprobación, generación y validación fuera del hilo de la página (ver engine.ts).
import { handle, type Req } from './engine.ts';

onmessage = (ev: MessageEvent<Req>) => postMessage(handle(ev.data));
