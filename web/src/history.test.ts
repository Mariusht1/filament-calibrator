import { expect, it } from 'vitest';
import { earlier, findByNumber, fromLink, known, picksOf, remember, tellApart, typedNumber, withPicks } from './history.ts';
import { codeOf } from './link.ts';
import { cleanStore, HIST_MAX, type Last } from './read.ts';

const a: Last = { printer: 'P1S', material: 'PLA', temps: [220, 215], flow: [1], pa: [0.02], vol: [18], retract: [0.8] };
const b: Last = { ...a, temps: [218, 216] }; // la placa de afinado del mismo filamento
const c: Last = { ...a, material: 'PETG' };
const picks = { temps: 1, flow: 0, pa: 0, vol: 0, retract: 0 };

it('la placa de afinado no pisa la primera: cada una conserva lo marcado', () => {
  let h = remember([], a, 1);
  h = withPicks(h, a, picks);
  h = remember(h, b, 2);
  expect(h.map((e) => e.last)).toEqual([b, a]);
  expect(h[1].picks).toEqual(picks);
  expect(earlier(h, b)).toEqual([h[1]]); // la actual no se lista, ni las que no tienen nada marcado
  expect(earlier(h, a)).toEqual([]);
  // Volver a generar la misma placa la sube sin perder lo marcado; otro filamento no se mezcla.
  h = remember(remember(h, c, 3), a, 4);
  expect(h.map((e) => e.at)).toEqual([4, 3, 2]);
  expect(h[0].picks).toEqual(picks);
  expect(earlier(withPicks(h, c, picks), b).map((e) => e.last)).toEqual([a]);
});

it('el historial está acotado', () => {
  let h = remember([], a, 0);
  for (let i = 1; i <= HIST_MAX + 5; i++) h = remember(h, { ...a, temps: [200 + i] }, i);
  expect(h).toHaveLength(HIST_MAX);
  expect(h[0].at).toBe(HIST_MAX + 5);
});

const coded: Last = { ...a, code: '12345678', nozzle: 0.4, tests: ['flow'] };

it('una placa anterior (4 cifras) y su regeneración (8) son dos entradas: la impresa se sigue encontrando', () => {
  const h = remember(withPicks(remember([], a, 1), a, picks), coded, 2);
  expect(h).toHaveLength(2);
  expect(findByNumber(known(h), codeOf(a)).map((e) => e.last)).toEqual([a]);
  expect(findByNumber(known(h), '12345678').map((e) => e.last)).toEqual([coded]);
  expect(findByNumber(known(h), '00000000')).toEqual([]);
});

it('mismo número aunque cambie una lista sin marcar: una sola entrada y el historial sigue siendo válido', () => {
  const h = withPicks(remember([], coded, 1), coded, { ...picks, temps: 1, pa: 0 });
  const shorter: Last = { ...coded, temps: [220] };
  const again = remember(h, shorter, 2);
  expect(again).toHaveLength(1);
  expect(again[0].picks).toEqual({ ...picks, temps: 0 });
  expect(cleanStore({ history: again }).history).toEqual(again);
  expect(cleanStore({ history: withPicks(h, shorter, { ...picks, temps: 0 }) }).history).toHaveLength(1);
  expect(picksOf(again, coded)).toEqual(again[0].picks);
});

it('dos placas con las mismas 4 cifras salen las dos: no se adivina', () => {
  const n = codeOf(a);
  let twin: Last | undefined;
  for (let i = 1; !twin; i++) if (codeOf({ ...a, material: `m${i}` }) === n) twin = { ...a, material: `m${i}` };
  expect(findByNumber(known(remember(remember([], a, 1), twin, 2)), n).map((e) => e.last)).toEqual([twin, a]);
});

it('la placa del paso 4 que no está en el historial (abierta desde un enlace) también se encuentra, una sola vez', () => {
  expect(known([], coded)).toEqual([{ last: coded }]);
  expect(known(remember([], coded, 1), coded)).toHaveLength(1);
  // Abierta desde su enlace (con los códigos en vez de los nombres) y además en el historial: es una sola.
  const linked = known(remember([], coded, 1), { ...coded, printer: 'C12' });
  expect(findByNumber(linked, '12345678').map((e) => e.last)).toEqual([coded]);
});

it('el número tecleado: 4 u 8 cifras, con o sin espacios', () => {
  expect(typedNumber(' 1234 5678 ')).toBe('12345678');
  expect(typedNumber('0427')).toBe('0427');
  for (const bad of ['', '123', '123456', '123456789', '12a4']) expect(typedNumber(bad)).toBeNull();
});

it('el enlace de una placa que está en el historial es esa entrada; con otra boquilla u otros valores, no', () => {
  const h = remember([], coded, 1);
  const link = { code: '12345678', printer: 'C12', material: 'PLA', nozzle: 0.4, temps: coded.temps, flow: coded.flow, pa: [0.3], vol: coded.vol, retract: coded.retract, tests: coded.tests };
  expect(fromLink(h, link)).toBe(h[0]); // la lista de K no se imprime: no cuenta
  for (const other of [{ code: '12345679' }, { nozzle: 0.6 }, { temps: [220] }, { flow: [1.05] }, { tests: ['pa' as const] }]) expect(fromLink(h, { ...link, ...other })).toBeUndefined();
  expect(fromLink(remember([], a, 1), { ...link, code: codeOf(a), tests: undefined })).toBeUndefined(); // 4 cifras: no se adivina
});

it('entre placas con el mismo número se enseñan las temperaturas y las listas que difieren', () => {
  expect(tellApart([{ last: a }, { last: { ...a, pa: [0.03] } }])).toEqual(['temps', 'pa']);
});

it('una placa con su boquilla sobrevive a lo guardado, sea la que sea: una entrada rechazada borraría el historial', () => {
  for (const head of [1, 2, 3]) expect(cleanStore({ history: remember([], { ...coded, head }, 1) }).history).toHaveLength(1);
});
