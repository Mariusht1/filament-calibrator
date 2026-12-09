// Modo taller (móvil): las fichas del paso 4 en un <dialog> a pantalla completa, una prueba cada vez. Se mueven los
// <fieldset> reales, no copias: mismos manejadores y mismas elecciones que la página. Al cerrar (botón o Esc) vuelven.

/** Prueba que toca tras pedir `i`, dentro de 0 … n − 1. */
export const clampStep = (i: number, n: number): number => Math.min(Math.max(i, 0), n - 1);

export interface TallerEls {
  dialog: HTMLDialogElement;
  open: HTMLElement;
  close: HTMLElement;
  prev: HTMLButtonElement;
  next: HTMLButtonElement;
  body: HTMLElement;
  pos: HTMLElement;
  /** Donde viven los <fieldset> en la página. */
  home: HTMLElement;
}

export function setupTaller(el: TallerEls, posText: (n: number, total: number) => string): void {
  let parts: HTMLElement[] = [];
  /** Todas las fichas de la página en su orden, también las ocultas: al cerrar se reponen así. */
  let order: Element[] = [];
  let at = 0;
  const go = (i: number) => {
    at = clampStep(i, parts.length);
    parts.forEach((p, j) => (p.hidden = j !== at));
    el.pos.textContent = posText(at + 1, parts.length);
    // Un botón enfocado que se deshabilita deja el foco en <body>: pasa antes al otro (o a Cerrar si solo hay una prueba).
    const off = (b: HTMLButtonElement, other: HTMLElement) => {
      if (b === document.activeElement) (parts.length > 1 ? other : el.close).focus();
      b.disabled = true;
    };
    el.prev.disabled = el.next.disabled = false;
    if (at === 0) off(el.prev, el.next);
    if (at === parts.length - 1) off(el.next, el.prev);
  };
  el.open.addEventListener('click', () => {
    parts = [...el.home.querySelectorAll<HTMLElement>(':scope > fieldset:not([hidden])')];
    if (!parts.length) return;
    order = [...el.home.children];
    el.body.append(...parts);
    go(0);
    el.dialog.showModal();
  });
  el.prev.addEventListener('click', () => go(at - 1));
  el.next.addEventListener('click', () => go(at + 1));
  el.close.addEventListener('click', () => el.dialog.close());
  el.dialog.addEventListener('close', () => {
    for (const p of parts) p.hidden = false;
    el.home.append(...order);
    parts = [];
    el.open.focus();
  });
}
