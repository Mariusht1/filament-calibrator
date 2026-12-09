import { expect, it } from 'vitest';
import { codeOf, fromHash, linkLast, linkOf, printerOf, sameSource, shareNames } from './link.ts';
import { cleanStore, plateSig, refine, refineOne, SINGLE, type Last, type Picks } from './read.ts';
import { encodeLink } from '../../core/src/index.ts';
import { qrMatrix } from '../../core/src/qr.ts';

const HASH = '#1.0427.BAMBU-LAB-H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C';
const src = { printer: { id: 'bambu lab h2d', name: 'Bambu Lab H2D' }, material: { id: 'pla', name: 'Bambu PLA Basic @BBL H2D' }, nozzle: 0.4 };

it('lee el fragmento solo si es un enlace válido', () => {
  expect(fromHash(HASH)?.code).toBe('0427');
  expect(fromHash('')).toBeNull();
  expect(fromHash('#')).toBeNull();
  expect(fromHash(HASH.slice(1))).toBeNull(); // sin «#» no es un fragmento
  expect(fromHash('#<img src=x onerror=alert(1)>')).toBeNull();
});

it('la placa de un enlace se casa con el archivo por modelo, tipo y boquilla', () => {
  const l = linkLast(fromHash(HASH)!);
  expect(sameSource(l, src)).toBe(true);
  expect(sameSource(l, { ...src, nozzle: 0.6 })).toBe(false);
  expect(sameSource(l, { ...src, material: { id: 'petg', name: 'x' } })).toBe(false);
  expect(codeOf(l)).toBe('0427');
});

it('una placa generada aquí se casa por los nombres de perfil, como antes', () => {
  const l = { printer: 'Bambu Lab H2D', material: 'Bambu PLA Basic @BBL H2D', temps: [220], flow: [1], pa: [0.02], vol: [20], retract: [0.8] };
  expect(sameSource(l, src)).toBe(true);
  expect(sameSource({ ...l, material: 'otro' }, src)).toBe(false);
  expect(sameSource(undefined, src)).toBe(false);
  expect(codeOf(l)).toMatch(/^\d{4}$/);
});

it('lo guardado con un enlace manipulado no se toma por enlace', () => {
  const l = linkLast(fromHash(HASH)!);
  expect(linkOf({ ...l, link: { code: '<b>', nozzle: 0.4 } } as never)).toBeNull();
  expect(linkOf({ ...l, link: 'x' } as never)).toBeNull();
  // Sobrevive a la limpieza de localStorage y su huella no coincide con la de una placa generada (marcas aparte).
  const back = cleanStore(JSON.parse(JSON.stringify({ last: l }))).last!;
  expect(linkOf(back)).toEqual({ code: '0427', nozzle: 0.4 });
  expect(plateSig(back)).toBe(plateSig(l));
});

it('el K de impresión del enlace (versión 2) pasa a la placa del paso 4; la versión 1 no trae ninguno', () => {
  const l = linkLast(fromHash(`#2${HASH.slice(2)}.3Z`)!);
  expect(l.k).toBe(0.035);
  expect(cleanStore(JSON.parse(JSON.stringify({ last: l }))).last?.k).toBe(0.035);
  expect('k' in linkLast(fromHash(HASH)!)).toBe(false);
});

it('las placas de afinado, también encadenadas y con lo elegido en un extremo, caben en el enlace sin agrandar el QR', () => {
  const start: Last = { printer: 'O1D', material: 'PLA', temps: [230, 225, 220, 215, 210], flow: [0.92, 0.96, 1, 1.04, 1.08], pa: [0, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.035, 0.04, 0.045, 0.05], vol: [10, 14, 18, 22, 26], retract: [0.2, 0.5, 0.8, 1.2] };
  const at = (l: Last, f: (v: number[]) => number): Picks => ({ temps: f(l.temps), flow: f(l.flow), pa: f(l.pa), vol: f(l.vol), retract: f(l.retract) });
  const ends = [(v: number[]) => Math.floor(v.length / 2), () => 0, (v: number[]) => v.length - 1];
  const link = (l: Last, k?: number) => encodeLink({ code: '0427', printer: l.printer, material: l.material, nozzle: 0.4, temps: l.temps, flow: l.flow, pa: l.pa, vol: l.vol, retract: l.retract, k });
  const size = qrMatrix(link(start, 0.02)!).length;
  let plates = [start];
  for (let depth = 0; depth < 2; depth++) {
    plates = plates.flatMap((l) => ends.flatMap((f) => [refine(l, at(l, f)), ...SINGLE.map((one) => refineOne(l, at(l, f), one))]).map((r) => ({ ...l, ...r })));
    for (const l of plates) {
      const s = link(l, l.k);
      expect(s, JSON.stringify(l)).not.toBeNull();
      expect(qrMatrix(s!).length).toBeLessThanOrEqual(size);
    }
  }
});

it('la impresora de una placa abierta desde su enlace se enseña por su nombre, o nada; nunca el código del modelo', () => {
  const at = (id: string) => printerOf(linkLast(fromHash(HASH.replace('BAMBU-LAB-H2D', id))!));
  expect(at('O1D')).toBe('Bambu Lab H2D');
  expect(at('BL-P001')).toBe('Bambu Lab X1 Carbon');
  expect(at('MK4S')).toBe('');
  expect(at('TOSTRING')).toBe('');
  expect(printerOf({ printer: 'Bambu Lab H2D 0.4 nozzle', material: 'x', temps: [1], flow: [1], pa: [0], vol: [1], retract: [1] })).toBe('Bambu Lab H2D 0.4 nozzle');
});

it('la imagen para compartir lleva el modelo y el tipo, nunca los nombres de perfil', () => {
  const mine = { printer: { id: 'o1d', name: 'Impresora de Juan' }, material: { id: 'pla', name: 'PLA de la tienda X' }, nozzle: 0.4 };
  const l: Last = { printer: mine.printer.name, material: mine.material.name, temps: [1], flow: [1], pa: [0], vol: [1], retract: [1] };
  expect(shareNames(l, mine)).toEqual({ printer: 'Bambu Lab H2D', material: 'PLA' });
  expect(shareNames(l, null)).toEqual({ printer: '', material: '' });
  expect(shareNames(l, { ...mine, printer: { id: 'xl', name: 'Otra' } })).toEqual({ printer: '', material: '' });
  expect(shareNames(l, { ...mine, printer: { id: 'xl', name: mine.printer.name } })).toEqual({ printer: '', material: 'PLA' });
  expect(shareNames(linkLast(fromHash(HASH.replace('BAMBU-LAB-H2D', 'O1D'))!), null)).toEqual({ printer: 'Bambu Lab H2D', material: 'PLA' });
});

it('un enlace de versión 4 trae el número de 8 cifras; la boquilla de una placa guardada también cuenta', () => {
  const v4 = linkLast(fromHash('#4.04271234.BAMBU-LAB-H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.3Z.07')!);
  expect([codeOf(v4), v4.code, linkOf(v4)?.code]).toEqual(['04271234', '04271234', '04271234']);
  expect(cleanStore(JSON.parse(JSON.stringify({ last: v4 }))).last).toEqual(v4);
  const l: Last = { printer: src.printer.name, material: src.material.name, temps: [1], flow: [1], pa: [0], vol: [1], retract: [1], code: '12345678', nozzle: 0.4 };
  expect(codeOf(l)).toBe('12345678');
  expect(sameSource(l, src)).toBe(true);
  expect(sameSource(l, { ...src, nozzle: 0.6 })).toBe(false);
  for (const bad of [{ code: '1234' }, { code: '<b>' }, { nozzle: -1 }]) expect(cleanStore({ last: { ...l, ...bad } }).last).toBeUndefined();
});

it('en una impresora de dos boquillas, el archivo de la otra no es el de la placa', () => {
  const l: Last = { printer: 'H2D', material: 'PLA', temps: [220], flow: [1], pa: [0.02], vol: [18], retract: [0.8], code: '12345678', nozzle: 0.4, head: 1 };
  const file = { printer: { id: 'O1D', name: 'H2D' }, material: { id: 'PLA', name: 'PLA' }, nozzle: 0.4 };
  expect(sameSource(l, { ...file, head: 1 })).toBe(true);
  expect(sameSource(l, { ...file, head: 2 })).toBe(false);
  expect(sameSource(l, file)).toBe(false); // un archivo que no dice con cuál: no se adivina
  expect(sameSource({ ...l, head: undefined }, { ...file, head: 2 })).toBe(true);
});
