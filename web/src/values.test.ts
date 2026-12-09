import { expect, it } from 'vitest';
import { recommend, type Last } from './read.ts';
import { copyAll, unchanged, valueItems } from './values.ts';

const last: Last = { printer: 'P', material: 'M', temps: [230, 220], flow: [0.96, 1], pa: [0.02, 0.04], vol: [10, 20], retract: [0.4, 0.8] };
const r = recommend(last, { temps: 1, flow: 1, pa: 0, vol: 1, retract: 1 });

it('Bambu / Orca: «Copiar todo» con un ajuste por línea', () => {
  const items = valueItems(r, false, undefined);
  expect(copyAll(items)).toBe(
    ['nozzle_temperature = 220', 'filament_flow_ratio = 1', 'pressure_advance = 0.02', 'filament_max_volumetric_speed = 17', 'filament_retraction_length = 0.8'].join('\n'),
  );
  expect(items.every((i) => i.before === undefined)).toBe(true); // sin archivo, sin «antes»
});

it('solo los valores de lo que la placa lleva', () => {
  expect(copyAll(valueItems(r, false, undefined, undefined, ['retract']))).toBe('filament_retraction_length = 0.8');
  expect(valueItems(r, false, undefined, undefined, ['temps', 'vol']).map((i) => i.id)).toEqual(['temp', 'vol']);
});

it('sin laminador conocido (placa abierta por su enlace): «Copiar todo» sin nombres de ajuste', () => {
  const names = { temp: 'Temperatura', flow: 'Flujo', k: 'K', vol: 'Caudal', retract: 'Retracción' };
  expect(copyAll(valueItems(r, false, undefined, undefined, ['temps', 'pa']), names)).toBe('Temperatura: 220\nK: 0.02');
});

it('PrusaSlicer: la K es la orden del firmware, como comentario', () => {
  const items = valueItems(r, true, 'M900 K');
  expect(items.find((i) => i.id === 'k')).toMatchObject({ copy: 'M900 K0.02', line: '# start_filament_gcode: M900 K0.02' });
  expect(copyAll(items).split('\n')[0]).toBe('temperature = 220');
});

it('«antes» del perfil y «sin cambio» solo si coincide; lo que el laminador no tiene no se enseña', () => {
  const items = valueItems(r, false, undefined, { temp: 220, flowRatio: 0.98, maxVol: 17.02, retract: 0.6 });
  const by = Object.fromEntries(items.map((i) => [i.id, i]));
  expect(unchanged(by.temp)).toBe(true);
  expect(unchanged(by.flow)).toBe(false);
  expect(by.flow.before).toBe(0.98);
  expect(unchanged(by.vol)).toBe(true); // 17,02 se enseña como 17,0
  expect(by.k.before).toBeUndefined();
  expect(unchanged(by.k)).toBe(false);
  expect(by.retract.before).toBe(0.6);
});
