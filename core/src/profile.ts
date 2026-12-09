// Valores del perfil leídos del archivo del usuario, para enseñar «antes → después» junto a los recomendados del paso 4.
// Solo lectura y sin `need()`: lo que falta o no se sabe leer queda sin definir y no se enseña; nunca rechaza un archivo.
import { numAt, type BambuTemplate } from './bambu/assemble.ts';
import type { OrcaTemplate } from './orca.ts';
import type { PrusaTemplate } from './prusa.ts';

export interface ProfileValues {
  /** nozzle_temperature (Bambu, Orca) / temperature (PrusaSlicer), °C */
  temp: number;
  /** filament_flow_ratio (Bambu, Orca) / extrusion_multiplier (PrusaSlicer) */
  flowRatio?: number;
  /** pressure_advance con enable_pressure_advance = 1 (Orca; los perfiles de Bambu Studio no lo traen, docs/INVESTIGACION.md §8.3) o la K del inicio del filamento (PrusaSlicer) */
  k?: number;
  /** filament_max_volumetric_speed, mm³/s */
  maxVol: number;
  /** Retracción efectiva: la del filamento si la tiene, si no la de la máquina (la misma que usa el plan), mm */
  retract?: number;
  /** curr_bed_type: la placa de cama elegida al laminar (Bambu Studio y Orca; PrusaSlicer no la tiene) */
  bed?: string;
}

type Config = Record<string, unknown>;
const fromConfig = (c: Config, f: number) => {
  const k = numAt(c, 'enable_pressure_advance', f) === 1 ? numAt(c, 'pressure_advance', f) : null;
  const bed = typeof c.curr_bed_type === 'string' && c.curr_bed_type.trim() !== '' ? c.curr_bed_type : undefined;
  return { flowRatio: numAt(c, 'filament_flow_ratio', f) ?? undefined, k: k ?? undefined, bed };
};
/** Número decimal simple de la configuración de PrusaSlicer; lo demás (listas, «nil», vacío) queda sin definir. */
const prusaNum = (v: string | undefined) => (v !== undefined && /^\s*\d+(\.\d+)?\s*$/.test(v) ? Number(v) : undefined);

export function profileOf(t: BambuTemplate | PrusaTemplate | OrcaTemplate): ProfileValues {
  const base = { temp: t.material.nozzleTemp, maxVol: t.material.maxVolumetric, retract: t.printer.retraction[String(t.nozzle)] };
  if ('entries' in t) return { ...base, ...fromConfig(t.config, t.filament) };
  if ('layout' in t) return { ...base, ...fromConfig(t.config, 0) };
  return { ...base, flowRatio: prusaNum(t.config.get('extrusion_multiplier')), k: t.profileK ?? undefined };
}
