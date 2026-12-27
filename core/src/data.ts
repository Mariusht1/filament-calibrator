import type { MaterialDef, PrinterDef } from './types.ts';
import { rect } from './geom.ts';

/*
 * Datos PROVISIONALES de la fase 1 (la base de datos completa, generada desde los perfiles, es la fase 3).
 * Procedencia de cada valor: docs/INVESTIGACION.md §5 y §8.
 *  - Geometría, velocidades, retracción, nozzle_height: perfiles de máquina BBL 02.09.00.83
 *    (%APPDATA%\BambuStudio\system\BBL\machine), herencia resuelta.
 *  - accel: default_acceleration de "0.20mm Standard @BBL <modelo>".
 *  - maxNozzleTemp / maxBedTemp: fichas oficiales de bambulab.com (29-11-2026); null = SIN VERIFICAR (no hay ficha localizada).
 *  - maxVolumetric: SIN VERIFICAR (no consta de qué ficha sale, salvo los de H2D y X1 Carbon; docs/FUENTES.md).
 */

const RETRACT_XP: Record<string, number> = { '0.2': 0.4, '0.4': 0.8, '0.6': 1.4, '0.8': 3 };

export const PRINTERS: Record<string, PrinterDef> = {
  p1s: {
    id: 'p1s',
    name: 'Bambu Lab P1S',
    bed: rect(0, 0, 256, 256),
    maxZ: 250,
    exclude: [rect(0, 0, 18, 28)],
    maxSpeedXY: 500,
    maxSpeedZ: 20,
    accel: 10000,
    nozzleHeight: 4.2,
    clearanceRadius: 57,
    maxNozzleTemp: null, // SIN VERIFICAR
    maxBedTemp: null, // SIN VERIFICAR
    maxVolumetric: null, // SIN VERIFICAR
    extruder: 'direct',
    retraction: RETRACT_XP,
    retractSpeed: 30,
    zHop: 0.4,
    source: 'Bambu Lab P1S 0.4 nozzle.json; 0.20mm Standard @BBL X1C.json',
  },
  x1c: {
    id: 'x1c',
    name: 'Bambu Lab X1 Carbon',
    bed: rect(0, 0, 256, 256),
    maxZ: 250,
    exclude: [rect(0, 0, 18, 28)],
    maxSpeedXY: 500,
    maxSpeedZ: 20,
    accel: 10000,
    nozzleHeight: 4.2,
    clearanceRadius: 57,
    maxNozzleTemp: 300,
    maxBedTemp: 110, // a 220 V; 120 a 110 V (ficha oficial, docs/FUENTES.md)
    maxVolumetric: 32,
    extruder: 'direct',
    retraction: RETRACT_XP,
    retractSpeed: 30,
    zHop: 0.4,
    source: 'Bambu Lab X1 Carbon 0.4 nozzle.json; bambulab.com/en/x1',
  },
  a1mini: {
    id: 'a1mini',
    name: 'Bambu Lab A1 mini',
    bed: rect(0, 0, 180, 180),
    maxZ: 180,
    exclude: [],
    maxSpeedXY: 500,
    maxSpeedZ: 30,
    accel: 6000,
    nozzleHeight: 4.76,
    clearanceRadius: 57,
    maxNozzleTemp: 300,
    maxBedTemp: 80,
    maxVolumetric: 28,
    extruder: 'direct',
    retraction: RETRACT_XP,
    retractSpeed: 30,
    zHop: 0.4,
    source: 'Bambu Lab A1 mini 0.4 nozzle.json; bambulab.com/en/a1-mini/tech-specs',
  },
  h2d: {
    id: 'h2d',
    name: 'Bambu Lab H2D',
    // extruder_printable_area: 0..325 y 25..350 en X -> intersección válida para ambas boquillas.
    bed: rect(25, 0, 325, 320),
    // extruder_printable_height = 320 | 325 -> la menor.
    maxZ: 320,
    exclude: [],
    maxSpeedXY: 1000,
    maxSpeedZ: 30,
    accel: 8000,
    nozzleHeight: 4,
    clearanceRadius: 49,
    maxNozzleTemp: 350,
    maxBedTemp: 120,
    maxVolumetric: 40,
    extruder: 'direct',
    retraction: RETRACT_XP,
    retractSpeed: 30,
    zHop: 0.4,
    source: 'Bambu Lab H2D 0.4 nozzle.json; bambulab.com/en/h2d/tech-specs',
  },
};

const mat = (
  id: string,
  name: string,
  nozzleTemp: number,
  tempMin: number,
  tempMax: number,
  bedTemp: number,
  maxVolumetric: number,
  fan: number,
  needsHardened: boolean,
  source: string,
): MaterialDef => ({ id, name, nozzleTemp, tempMin, tempMax, bedTemp, maxVolumetric, fan, needsHardened, filamentDiameter: 1.75, source });

/*
 * Temperatura, rango y cama (placa texturizada): fdm_filament_<mat>.json / perfil «Bambu … @BBL X1C».
 * maxVolumetric: valor «Direct Drive Standard» del perfil Bambu de referencia a 0,4.
 * fan: fan_max_speed del mismo perfil.
 */
export const MATERIALS: Record<string, MaterialDef> = {
  pla: mat('pla', 'PLA', 220, 190, 240, 55, 21, 100, false, 'Bambu PLA Basic @BBL X1C'),
  petg: mat('petg', 'PETG', 255, 220, 270, 70, 12, 90, false, 'Generic PETG'),
  abs: mat('abs', 'ABS', 270, 240, 280, 90, 16, 60, false, 'Bambu ABS @BBL X1C'),
  asa: mat('asa', 'ASA', 270, 240, 280, 100, 18, 35, false, 'Bambu ASA @BBL X1C'),
  tpu: mat('tpu', 'TPU', 230, 200, 250, 35, 3.6, 100, false, 'Bambu TPU 95A @BBL X1C'),
  pa: mat('pa', 'PA', 290, 260, 300, 100, 8, 60, true, 'fdm_filament_pa'),
  pc: mat('pc', 'PC', 280, 260, 290, 110, 18, 40, false, 'Bambu PC @BBL X1C'),
};
