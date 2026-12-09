import type { IssueGroup } from './errors.ts';
import { panBy, zoomAt, zoomed, type Box } from './viewbox.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Textos que pone main.ts (dependen del idioma). */
export interface StageText {
  stage: string;
  zin: string;
  zout: string;
  layerZ: (z: number) => string;
}

/** Bajo este recorrido (px) un gesto es un toque, no un arrastre. */
const TAP_PX = 5;

/**
 * Vista previa interactiva: zoom y desplazamiento sobre el viewBox (Ctrl/⌘ + rueda, pellizco, arrastre, teclado y
 * botones), deslizador de capas por data-z, resaltado por data-el y toque sobre un elemento (`onPick` con su data-el).
 */
export function createStage(onPick: (dataEl: string) => void) {
  const box = $('preview');
  const stage = $('pv-stage');
  const layer = $<HTMLInputElement>('pv-layer');
  const out = $('pv-z');
  let full: Box = [0, 0, 1, 1];
  let cur: Box = full;
  let zs: number[] = [];
  let key: unknown = null;
  let text: StageText | null = null;
  let hl: ((id: string) => boolean) | null = null;
  const svg = () => box.querySelector('svg');

  const apply = () => {
    svg()?.setAttribute('viewBox', cur.join(' '));
    stage.toggleAttribute('data-zoomed', zoomed(cur, full));
  };
  const applyLayer = () => {
    const z = zs[layer.valueAsNumber] ?? Infinity;
    for (const el of svg()?.querySelectorAll<SVGElement>('[data-z]') ?? []) el.classList.toggle('pv-off', Number(el.dataset.z) > z + 1e-9);
    out.textContent = text && zs.length ? text.layerZ(zs[layer.valueAsNumber]) : '';
    layer.setAttribute('aria-valuetext', out.textContent);
  };
  const paintHl = () => {
    const s = svg();
    if (!s) return;
    s.classList.toggle('pv-hl', !!hl);
    for (const el of s.querySelectorAll('[data-el]')) el.classList.toggle('on', !!hl && el.getAttribute('data-el')!.split(' ').some(hl));
  };
  /** Punto del dibujo bajo unas coordenadas de pantalla. */
  const at = (cx: number, cy: number): [number, number] => {
    const r = svg()!.getBoundingClientRect();
    return [cur[0] + ((cx - r.left) * cur[2]) / r.width, cur[1] + ((cy - r.top) * cur[3]) / r.height];
  };
  const zoomCenter = (k: number) => {
    cur = zoomAt(cur, full, k, cur[0] + cur[2] / 2, cur[1] + cur[3] / 2);
    apply();
  };

  // Rueda solo con Ctrl/⌘ (el pellizco del panel táctil llega así): la rueda sola sigue desplazando la página.
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || !svg()) return;
      e.preventDefault();
      cur = zoomAt(cur, full, Math.exp(-e.deltaY * 0.002), ...at(e.clientX, e.clientY));
      apply();
    },
    { passive: false },
  );

  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let target: string | null = null;
  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !svg()) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    box.setPointerCapture(e.pointerId);
    if (pts.size === 1) {
      moved = 0;
      // Un trazo bajo el puntero manda; si no, las cajas de los chevrons se solapan: la de centro más cercano.
      const near = (el: Element) => {
        const r = el.getBoundingClientRect();
        return Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY);
      };
      const hits = document.elementsFromPoint(e.clientX, e.clientY).filter((el) => box.contains(el) && el.hasAttribute('data-el'));
      const hit = hits.find((el) => el.tagName === 'path') ?? hits.sort((a, b) => near(a) - near(b))[0];
      target = hit?.getAttribute('data-el') ?? null;
    } else moved = Infinity; // dos dedos: nunca es un toque
  });
  box.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const r = svg()!.getBoundingClientRect();
    if (pts.size === 1) {
      moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y);
      if (moved >= TAP_PX) cur = panBy(cur, full, (-(e.clientX - p.x) * cur[2]) / r.width, (-(e.clientY - p.y) * cur[3]) / r.height);
    } else if (pts.size === 2) {
      const o = [...pts].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(p.x - o.x, p.y - o.y);
      const d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (d0 > 0) cur = zoomAt(cur, full, d1 / d0, ...at((e.clientX + o.x) / 2, (e.clientY + o.y) / 2));
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    apply();
  });
  const up = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && pts.size === 0 && moved < TAP_PX && target) onPick(target);
  };
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);

  stage.addEventListener('keydown', (e) => {
    if (e.target !== stage || !svg()) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step && !zoomed(cur, full)) return; // sin acercar no hay nada que mover: la flecha desplaza la página
    if (step) cur = panBy(cur, full, step[0] * cur[2] * 0.1, step[1] * cur[3] * 0.1);
    else if (e.key === '+' || e.key === '=') cur = zoomAt(cur, full, 1.25, cur[0] + cur[2] / 2, cur[1] + cur[3] / 2);
    else if (e.key === '-' || e.key === '_') cur = zoomAt(cur, full, 0.8, cur[0] + cur[2] / 2, cur[1] + cur[3] / 2);
    else if (e.key === '0') cur = full;
    else return;
    e.preventDefault();
    apply();
  });
  $('pv-in').addEventListener('click', () => zoomCenter(1.25));
  $('pv-out').addEventListener('click', () => zoomCenter(0.8));
  $('pv-fit').addEventListener('click', () => {
    cur = full;
    apply();
  });
  layer.addEventListener('input', applyLayer);

  return {
    /** Pinta el SVG. Con la misma `k` (misma placa: cambio de idioma, campos tocados) conserva zoom y capa. */
    show(markup: string, k: unknown, tx: StageText): void {
      const same = k === key;
      const prev = layer.valueAsNumber;
      const wasTop = prev === Number(layer.max);
      box.innerHTML = markup;
      key = k;
      text = tx;
      const s = svg()!;
      const vb = s.viewBox.baseVal;
      full = [vb.x, vb.y, vb.width, vb.height];
      if (!same) cur = full;
      zs = [...new Set([...s.querySelectorAll<SVGElement>('[data-z]')].map((el) => Number(el.dataset.z)))].sort((a, b) => a - b);
      layer.max = String(Math.max(0, zs.length - 1));
      layer.value = same && !wasTop ? String(prev) : layer.max;
      layer.disabled = zs.length < 2;
      stage.setAttribute('aria-label', tx.stage);
      $('pv-in').setAttribute('aria-label', tx.zin);
      $('pv-out').setAttribute('aria-label', tx.zout);
      apply();
      applyLayer();
      paintHl();
    },
    /** Resalta los elementos cuyo data-el cumple `pred` (null: ninguno). */
    highlight(pred: ((id: string) => boolean) | null): void {
      hl = pred;
      paintHl();
    },
  };
}

/** Lista de errores por regla; los grupos con posición en la vista previa se pueden enfocar para resaltarla. */
export function errorItems(groups: IssueGroup[], es: boolean, lineWord: string, markedNote: string, marked: Set<string>): HTMLLIElement[] {
  return groups.map((g, i) => {
    const li = document.createElement('li');
    const head = Object.assign(document.createElement('strong'), { textContent: g.code === 'more-errors' ? g.issues[0].message : `${g.code}${g.issues.length > 1 ? ` ×${g.issues.length}` : ''}`, translate: false });
    if (!es && g.code === 'more-errors') head.lang = 'es';
    li.append(head);
    if (marked.has(`e${i}`)) {
      li.dataset.mark = `e${i}`;
      li.tabIndex = 0;
      li.append(` · ${markedNote}`);
    }
    if (g.code === 'more-errors') return li;
    // El mensaje del núcleo siempre (en inglés también: el código solo no dice qué cambiar), marcado como español.
    const item = (msg: string, line: number) => {
      const li = Object.assign(document.createElement('li'), { textContent: `${msg}${line > 0 ? ` (${lineWord} ${line})` : ''}` });
      if (!es) li.lang = 'es';
      return li;
    };
    const ul = document.createElement('ul');
    ul.append(...g.issues.map((e) => item(e.message, e.line)));
    li.append(ul);
    return li;
  });
}
