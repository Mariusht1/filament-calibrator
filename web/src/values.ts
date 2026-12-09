// Valores para el perfil del paso 4 sin DOM: qué ajuste es cada uno, qué se copia y el valor que traía el archivo («antes»).
import type { ProfileValues } from '../../core/src/index.ts';
import type { Key, recommend } from './read.ts';

export type Rec = ReturnType<typeof recommend>;
export type ValueId = 'temp' | 'flow' | 'k' | 'vol' | 'retract';
export interface Item {
  id: ValueId;
  value: number;
  /** Nombre interno del ajuste, sin notas. */
  setting: string;
  /** Lo que se pega con «Copiar»: el número con punto decimal (o la orden de K en PrusaSlicer). */
  copy: string;
  /** Lo que lleva «Copiar todo». */
  line: string;
  /** Valor del perfil del archivo; sin él, no se enseña «antes». */
  before?: number;
}

/**
 * `profile`: los valores del archivo cargado, solo si es el de la placa (sin archivo, o con una placa abierta desde un
 * enlace, no hay «antes»). `paHint`: la orden de K del firmware en PrusaSlicer (en el inicio del filamento, no es un ajuste).
 */
export function valueItems(r: Rec, prusa: boolean, paHint: string | undefined, profile?: ProfileValues, keys?: readonly Key[]): Item[] {
  const num = (v: number) => String(v);
  const kCmd = `${paHint ?? 'M572 S'}${num(r.k)}`;
  const s = prusa
    ? { temp: 'temperature', flow: 'extrusion_multiplier', k: 'start_filament_gcode', vol: 'filament_max_volumetric_speed', retract: 'filament_retract_length' }
    : { temp: 'nozzle_temperature', flow: 'filament_flow_ratio', k: 'pressure_advance', vol: 'filament_max_volumetric_speed', retract: 'filament_retraction_length' };
  const item = (id: ValueId, value: number, setting: string, before?: number, copy = num(value)): Item => ({ id, value, setting, copy, line: `${setting} = ${copy}`, ...(before === undefined ? {} : { before }) });
  const all = [
    item('temp', r.temp, s.temp, profile?.temp),
    item('flow', r.flowRatio, s.flow, profile?.flowRatio),
    // En PrusaSlicer la K es una orden dentro del G-code de inicio del filamento: va como comentario, no como ajuste.
    prusa ? { ...item('k', r.k, s.k, profile?.k, kCmd), line: `# ${s.k}: ${kCmd}` } : item('k', r.k, s.k, profile?.k),
    item('vol', r.maxVol, s.vol, profile?.maxVol),
    item('retract', r.retract, s.retract, profile?.retract),
  ];
  // Solo lo que la placa lleva.
  const key: Record<ValueId, Key> = { temp: 'temps', flow: 'flow', k: 'pa', vol: 'vol', retract: 'retract' };
  return keys ? all.filter((i) => keys.includes(key[i.id])) : all;
}

/** «Copiar todo»: una línea `ajuste = valor` por ajuste; con `names` (sin laminador conocido), `nombre: valor`. */
export const copyAll = (items: Item[], names?: Record<ValueId, string>): string => items.map((i) => (names ? `${names[i.id]}: ${i.copy}` : i.line)).join('\n');

/** ¿Coincide el valor recomendado con el del perfil? Con la precisión con que se enseña (el caudal va redondeado a 0,1). */
export const unchanged = (i: Item): boolean => i.before !== undefined && Math.abs(i.before - i.value) < (i.id === 'vol' ? 0.05 : 1e-6);
