import { expect, it } from 'vitest';
import { loadTemplate } from '../src/bambu/assemble.ts';
import { profileOf } from '../src/profile.ts';
import { syntheticTemplate } from './helpers/synthetic.ts';

it('Bambu: valores del perfil del filamento con el que se imprime, sin K (Bambu Studio no la guarda en el perfil)', () => {
  const p = profileOf(loadTemplate(syntheticTemplate({ config: { filament_flow_ratio: ['0.98'], filament_retraction_length: ['0.6'] } })));
  expect(p).toEqual({ temp: 220, flowRatio: 0.98, maxVol: 21, retract: 0.6, bed: 'Textured PEI Plate' });
  expect(p.k).toBeUndefined();
});

it('Bambu: sin retracción propia del filamento, la de la máquina; con K activada en el perfil (archivo de Orca), se lee', () => {
  const p = profileOf(loadTemplate(syntheticTemplate({ config: { enable_pressure_advance: ['1'], pressure_advance: ['0.025'] } })));
  expect(p.retract).toBe(0.8);
  expect(p.k).toBe(0.025);
  expect(p.flowRatio).toBeUndefined(); // sin la clave no se inventa un 1
});
