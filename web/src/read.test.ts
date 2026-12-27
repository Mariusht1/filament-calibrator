import { expect, it } from 'vitest';
import { generateBambu, flowLimit, loadTemplate, retractLimit } from '../../core/src/index.ts';
import { syntheticTemplate } from '../../core/test/helpers/synthetic.ts';
import { cleanStore, edges, fitLimits, HIST_MAX, isLast, keysOf, plateSig, recommend, refine, refineOne, restorePicks, SINGLE, type Last } from './read.ts';

const last: Last = {
  printer: 'Bambu Lab P1S',
  material: 'PLA',
  temps: [230, 225, 220, 215, 210],
  flow: [0.92, 0.96, 1, 1.04, 1.08],
  pa: [0, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.035, 0.04, 0.045, 0.05],
  vol: [10, 14, 18, 22, 26],
  retract: [0.2, 0.5, 0.8, 1.2],
};
// La banda 2 de la torre (0,8).
const picks = { temps: 2, flow: 1, pa: 4, vol: 2, retract: 2 };

it('traduce lo elegido en valores de perfil, con margen en el caudal', () => {
  expect(recommend(last, picks)).toEqual({ temp: 220, flowRatio: 0.96, k: 0.02, maxVol: 15.3, retract: 0.8 });
});

it('solo se lee lo que la placa lleva; sin `tests` (placa anterior), todo', () => {
  expect(keysOf(last)).toEqual(['temps', 'flow', 'pa', 'vol', 'retract']);
  expect(keysOf({ ...last, tests: ['retract'] })).toEqual(['retract']); // solo la torre: no hay filas
  expect(keysOf({ ...last, tests: ['vol'] })).toEqual(['temps', 'vol']);
  const ends = { temps: 0, flow: 0, pa: 10, vol: 4, retract: 3 };
  expect(edges({ ...last, tests: ['retract'], towerTemp: 230 }, ends).map((e) => e.key)).toEqual(['retract']);
});

it('el afinado conserva las pruebas de la placa y deja igual lo que no lleva', () => {
  const l: Last = { ...last, tests: ['vol', 'retract'], towerTemp: 230, k: 0.03 };
  const r = refine(l, picks);
  expect(r).toMatchObject({ tests: ['vol', 'retract'], towerTemp: 220, k: 0.03, flow: l.flow, pa: l.pa }); // el K no se ha medido
  expect(refineOne(l, picks, 'vol')).toMatchObject({ tests: ['vol'], temps: [220] });
  expect(refineOne(l, picks, 'vol').towerTemp).toBeUndefined();
  const only = refine({ ...last, tests: ['retract'], towerTemp: 225 }, picks);
  expect(only).toMatchObject({ tests: ['retract'], towerTemp: 225, temps: last.temps }); // sin filas, la lista no cambia
  expect(only.k).toBeUndefined();
  // Un recorte que se lleva la temperatura de la torre no la deja fuera de la lista.
  expect(fitLimits({ ...r, temps: [240, 230], towerTemp: 240 }, 232, 2, 100)).toMatchObject({ temps: [230], towerTemp: 230 });
});

it('lo guardado antes (una retracción por temperatura) se conserva, con la de la temperatura elegida', () => {
  const old = { ...picks, retract: [0, 1, 3, 0, 0] };
  const s = cleanStore({ picks: { sig: plateSig(last), picks: old }, history: [{ at: 1, last, picks: old }] });
  expect(s.picks!.picks.retract).toBe(3);
  expect(s.history![0].picks!.retract).toBe(3);
  expect(cleanStore({ tests: ['retract'] })).toEqual({ tests: ['retract'] });
  for (const bad of [[], ['x'], 'flow']) expect(cleanStore({ tests: bad })).toEqual({});
});

it('la placa de afinado se centra en lo elegido con pasos más finos', () => {
  const r = refine(last, picks);
  expect(r.temps).toEqual([226, 223, 220, 217, 214]); // paso 5 → 3 (la mitad, redondeada), de más a menos
  expect(r.flow).toEqual([0.94, 0.95, 0.96, 0.97, 0.98]); // paso 0,04 → 0,01
  expect(r.pa).toEqual([0.016, 0.017, 0.018, 0.019, 0.02, 0.021, 0.022, 0.023, 0.024]); // paso 0,005 → 0,001
  expect(r.vol).toEqual([18, 19, 20, 21, 22]); // entre la última buena y la siguiente
  expect(r.retract).toEqual([0.6, 0.7, 0.8, 0.9, 1]); // pasos de 0,1 mm [ELLIS-RETR]
  expect(r.k).toBe(0.02); // el K marcado: con él se imprime el resto de la placa
});

it('un valor elegido en un extremo avisa y desplaza el rango hacia ese lado', () => {
  expect(edges(last, picks)).toEqual([]);
  // La temperatura más alta, el flujo más bajo, el K más alto y la barra más alta.
  const p = { temps: 0, flow: 0, pa: 10, vol: 4, retract: 3 };
  expect(edges(last, p)).toEqual([
    { key: 'temps', toward: 1 },
    { key: 'flow', toward: -1 },
    { key: 'pa', toward: 1 },
    { key: 'vol', toward: 1 },
    { key: 'retract', toward: 1 },
  ]);
  const r = refine(last, p);
  expect(r.temps).toEqual([239, 236, 233, 230, 227]); // de más a menos; 230 queda segundo por abajo
  expect(r.flow).toEqual([0.89, 0.9, 0.91, 0.92, 0.93]);
  expect(r.pa).toEqual([0.049, 0.05, 0.051, 0.052, 0.053, 0.054, 0.055, 0.056, 0.057]);
  expect(r.vol).toEqual([26, 27.9, 29.9, 31.8, 33.8]); // sin barra siguiente: hasta un 30 % más
  expect(r.retract).toEqual([1.1, 1.2, 1.3, 1.4, 1.5]);
  // La primera barra de caudal no es un extremo: el límite está entre ella y la siguiente.
  expect(edges(last, { ...picks, vol: 0 })).toEqual([]);
});

it('en un tope duro no avisa ni pasa del tope', () => {
  // K = 0 y la retracción 0 no tienen nada por debajo; flujo 1,5 nada por encima.
  const l = { ...last, flow: [1.42, 1.46, 1.5], retract: [0, 0.4] };
  const p = { temps: 2, flow: 2, pa: 0, vol: 2, retract: 0 };
  expect(edges(l, p)).toEqual([]);
  const r = refine(l, p);
  expect(Math.max(...r.flow)).toBeLessThanOrEqual(1.5);
  expect(Math.min(...r.pa)).toBe(0);
  expect(r.retract.every((x) => x >= 0)).toBe(true);
});

it('afinado de una sola prueba: solo ella, a la temperatura elegida; las demás listas siguen enteras', () => {
  expect(refineOne(last, picks, 'flow')).toEqual({ temps: [220], flow: [0.94, 0.95, 0.96, 0.97, 0.98], pa: last.pa, vol: last.vol, retract: last.retract, tests: ['flow'], k: 0.02 });
  expect(refineOne(last, picks, 'retract')).toMatchObject({ temps: [220], retract: [0.6, 0.7, 0.8, 0.9, 1], tests: ['retract'], towerTemp: 220 });
});

it('los topes de la impresora recortan el afinado sin dejar listas vacías', () => {
  const r = refine(last, { temps: 0, flow: 2, pa: 4, vol: 2, retract: 3 });
  const f = fitLimits(r, 232, 1.3, (r.vol[1] + r.vol[2]) / 2);
  expect(f.temps).toEqual([230, 227]);
  expect(f.retract).toEqual([1.1, 1.2, 1.3]);
  expect(f.vol).toEqual(r.vol.slice(0, 2));
  expect(fitLimits(r, 100, 0.1, 0.1)).toEqual(r);
});

it('cada placa de afinado (completa o de un ensayo, en el centro o en un extremo) genera, pasa el validador y se imprime con el K elegido', () => {
  const tpl = loadTemplate(syntheticTemplate());
  const base = generateBambu(tpl).plan;
  const l: Last = { printer: base.printer.name, material: base.material.name, temps: base.temps, flow: base.flowMults, pa: base.paValues, vol: base.volFlows, retract: base.retractLens };
  const n = (v: number[]) => v.length - 1;
  const ends = [
    { temps: 0, flow: 0, pa: n(l.pa), vol: n(l.vol), retract: n(l.retract) },
    { temps: n(l.temps), flow: n(l.flow), pa: 0, vol: 0, retract: 0 },
    { temps: 1, flow: 1, pa: 3, vol: 1, retract: 1 },
  ];
  for (const p of ends)
    for (const r of [refine(l, p), ...SINGLE.map((k) => refineOne(l, p, k))]) {
      const f = fitLimits(r, tpl.printer.maxNozzleTemp ?? tpl.material.tempMax, retractLimit(tpl.printer, tpl.nozzle), flowLimit(tpl.material));
      const res = generateBambu(tpl, { temps: f.temps, flowMults: f.flow, paValues: f.pa, volFlows: f.vol, retractLens: f.retract, tests: f.tests, towerTemp: f.towerTemp, defaultPA: f.k });
      expect(res.validation.ok, JSON.stringify(res.validation.errors.slice(0, 2))).toBe(true);
      expect(res.warnings.map((w) => w.code)).not.toContain('default-k');
      expect(res.plan.defaultPA).toBe(r.k);
    }
});

it('en los extremos no produce negativos ni repetidos', () => {
  const r = refine(last, { temps: 0, flow: 0, pa: 0, vol: 4, retract: 0 });
  expect(r.pa[0]).toBe(0);
  expect(new Set(r.pa).size).toBe(r.pa.length);
  expect(r.vol[0]).toBe(26);
  expect(r.vol[4]).toBe(33.8); // sin barra siguiente: hasta un 30 % más
  // Caudal recortado al tope del hotend: barras repetidas se quitan.
  expect(refine({ ...last, vol: [20, 20] }, { ...picks, vol: 0 }).vol).toEqual([20]);
  expect(r.retract.every((x) => x >= 0)).toBe(true);
});

it('lo marcado se recupera solo si es de esta placa y cabe en sus listas', () => {
  const saved = { sig: plateSig(last), picks: { temps: 1, flow: 0, pa: 3, vol: 4, retract: 3 } };
  expect(restorePicks(last, saved)).toEqual(saved.picks);
  // Otra placa (cualquier valor distinto): se empieza de cero.
  expect(restorePicks({ ...last, pa: [...last.pa.slice(1), 0.06] }, saved)).toBeNull();
  expect(restorePicks({ ...last, material: 'PETG' }, saved)).toBeNull();
  expect(restorePicks(last, undefined)).toBeNull();
  // Lo guardado fuera de rango, con otra forma o manipulado no se acepta.
  for (const bad of [
    { ...saved.picks, temps: 5 },
    { ...saved.picks, vol: -1 },
    { ...saved.picks, flow: 0.5 },
    { ...saved.picks, retract: 4 },
    { ...saved.picks, retract: -1 },
    { ...saved.picks, retract: 'x' as unknown as number },
  ])
    expect(restorePicks(last, { sig: saved.sig, picks: bad }), JSON.stringify(bad)).toBeNull();
  expect(restorePicks(last, { sig: saved.sig } as never)).toBeNull();
});

it('lo guardado con otra forma no se toma por una placa', () => {
  expect(isLast(last)).toBe(true);
  for (const bad of [null, undefined, 5, 'x', [], {}, { ...last, temps: 5 }, { ...last, temps: [] }, { ...last, pa: [0, NaN] }, { ...last, material: 3 }, { ...last, retract: ['0.4'] }])
    expect(isLast(bad), JSON.stringify(bad)).toBe(false);
});

it('lo guardado se limpia campo a campo: lo mal formado se quita y lo bueno se conserva en su orden', () => {
  const ok = { lang: 'en', last: { ...last, k: 0.02 }, refine: refine(last, picks), picks: { sig: plateSig(last), picks }, history: [{ at: 1, last, picks }, { at: 0, last }] };
  expect(cleanStore(ok)).toEqual(ok);
  expect(JSON.stringify(cleanStore(JSON.parse(JSON.stringify(ok))))).toBe(JSON.stringify(ok));
  // Un idioma desconocido dejaba la página en blanco al arrancar.
  expect(cleanStore({ ...ok, lang: 'fr' })).toEqual({ last: ok.last, refine: ok.refine, picks: ok.picks, history: ok.history });
  // K de impresión fuera de 0-2 (manipulado): la placa o el afinado no se usan.
  expect(cleanStore({ lang: 'es', last: { ...last, k: 5 }, refine: { ...ok.refine, k: -1 } })).toEqual({ lang: 'es' });
  // Historial: una entrada mal formada o con marcas que no caben en su placa, o demasiadas entradas, y no se usa.
  for (const bad of [[{ at: 1, last: { ...last, temps: 5 } }], [{ at: 'x', last }], [{ at: '1', last }], [{ at: 1e20, last }], [{ at: 1, last, picks: { ...picks, temps: 9 } }], Array(HIST_MAX + 1).fill({ at: 1, last }), {}])
    expect(cleanStore({ lang: 'es', history: bad }), JSON.stringify(bad).slice(0, 80)).toEqual({ lang: 'es' });
  expect(cleanStore({ lang: 'es', refine: { temps: [230] } })).toEqual({ lang: 'es' });
  expect(cleanStore({ lang: 'es', picks: 'x', otra: 1 })).toEqual({ lang: 'es' });
  expect(cleanStore({ lang: 'es', last: { ...last, temps: 5 } })).toEqual({ lang: 'es' });
  for (const bad of [null, 5, 'x', [], undefined]) expect(cleanStore(bad)).toEqual({});
});

it('el tema guardado solo vale «light» o «dark»; lo demás se quita (sin él, el del sistema)', () => {
  expect(cleanStore({ lang: 'es', theme: 'dark' })).toEqual({ lang: 'es', theme: 'dark' });
  expect(cleanStore({ theme: 'light' })).toEqual({ theme: 'light' });
  for (const bad of ['', 'system', 'DARK', 1, null, { dark: true }]) expect(cleanStore({ lang: 'es', theme: bad })).toEqual({ lang: 'es' });
});

it('el afinado pendiente guarda la placa de la que sale; uno con una placa mal formada se descarta, uno sin ella se conserva', () => {
  const r = { ...refine(last, picks), from: last };
  expect(cleanStore(JSON.parse(JSON.stringify({ refine: r }))).refine).toEqual(r);
  expect(cleanStore({ refine: { ...r, from: { printer: 1 } } }).refine).toBeUndefined();
  expect(cleanStore({ refine: refine(last, picks) }).refine).toEqual(refine(last, picks));
});
