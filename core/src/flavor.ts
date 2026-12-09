import type { FlavorId, Warning } from './types.ts';
import { num } from './geom.ts';

export interface Flavor {
  id: FlavorId;
  /** Fija el pressure advance / linear advance. */
  setPA(k: number): string[];
  /** Forma de la orden de K, para decir al usuario dónde ponerla. */
  paHint: string;
  /** K que fija esta línea en este dialecto, o null si no es la orden de K de este firmware. */
  readPA(line: string): number | null;
  /** Aceleración de impresión (mm/s²). */
  accel(a: number): string;
  /** Ventilador de pieza, 0-100 %. */
  fan(pct: number): string;
}

/** Número de una orden de K, con exponente: PrusaSlicer escribe 1e-05 para K menores que 1e-4. */
const NUM = '(\\d*\\.?\\d+(?:[eE][-+]?\\d+)?)';
const readWith = (re: RegExp) => (line: string): number | null => {
  const m = re.exec(line.trim());
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) ? n : null;
};
const fanS = (pct: number) => (pct <= 0 ? 'M107' : `M106 S${Math.round((Math.min(100, pct) / 100) * 255)}`);
const accelS = (a: number) => `M204 S${Math.round(a)}`;
const accelP = (a: number) => `M204 P${Math.round(a)}`;

/*
 * Cada dialecto con la orden que su firmware entiende. Un firmware que no conoce una orden la ignora y la prueba se
 * imprime entera sin variar nada, así que la orden no se elige por tipo de archivo sino por `gcode_flavor`.
 * Fuentes en esta rama: docs/INVESTIGACION.md (M900 de Bambu, M572 de RRF, SET_PRESSURE_ADVANCE de Klipper) y
 * docs/PENDIENTE.md (M572 S y M204 P vistos en un .gcode real de Prusa). SIN VERIFICAR aquí: la cita línea a línea de
 * GCodeWriter.cpp de PrusaSlicer para marlin2 y el M106 de RRF (el análisis está solo en la rama docs-analisis).
 *  - bambu: Bambu Studio, GCodeWriter.cpp#L331-L349 -> "M400" + "M900 K<valor>".
 *  - prusa: firmware Buddy (XL, MK4, MINI): "M572 S<valor>", visto en un .gcode real de XL (docs/PENDIENTE.md §2);
 *    PrusaSlicer lo escribe con gcode_flavor prusabuddy, y con marlin2 si el fabricante es Prusa.
 *  - marlin: "M900 K<k>" (solo si el firmware compiló LIN_ADVANCE o FT_MOTION) y aceleración "M204 S".
 *  - marlin2: igual de K, con "M204 P" (PrusaSlicer, GCodeWriter.cpp:209-242).
 *  - klipper: "SET_PRESSURE_ADVANCE ADVANCE=<k>"; "M204 S" (Klipper no entiende "M204 P" suelto).
 *  - rrf: "M572 D0 S<k>"; en M106, RRF toma S de 0 a 1 como fracción: se evita S1 (sería el 100 %).
 */
/**
 * K de dos pendientes de RRF, «M572 D0 S a:b L d» (RepRapFirmware 3.7, docs/FUENTES.md): readPA leería solo la primera
 * y la placa la sustituiría al acabar por una K sencilla. No se sabe leer: el archivo se rechaza.
 * Qué otras grafías lee RRF está SIN VERIFICAR: se rechazan también minúsculas, palabras pegadas, N u otra orden delante en la misma línea y S{a,b}.
 */
export const RRF_TWO_SLOPE_PA = /^[^;]*M0*572(?!\d)[^;]*S\s*[^\s;]*\s*[:{]/i;

export const FLAVORS: Record<FlavorId, Flavor> = {
  bambu: { id: 'bambu', setPA: (k) => ['M400', `M900 K${num(k, 4)}`], paHint: 'M900 K', readPA: readWith(new RegExp(`^M900 K${NUM}`)), accel: accelS, fan: fanS },
  prusa: { id: 'prusa', setPA: (k) => [`M572 S${num(k, 4)}`], paHint: 'M572 S', readPA: readWith(new RegExp(`^M572 S${NUM}`)), accel: accelP, fan: fanS },
  marlin: { id: 'marlin', setPA: (k) => [`M900 K${num(k, 4)}`], paHint: 'M900 K', readPA: readWith(new RegExp(`^M900 K${NUM}`)), accel: accelS, fan: fanS },
  marlin2: { id: 'marlin2', setPA: (k) => [`M900 K${num(k, 4)}`], paHint: 'M900 K', readPA: readWith(new RegExp(`^M900 K${NUM}`)), accel: accelP, fan: fanS },
  klipper: {
    id: 'klipper',
    setPA: (k) => [`SET_PRESSURE_ADVANCE ADVANCE=${num(k, 4)}`],
    paHint: 'SET_PRESSURE_ADVANCE ADVANCE=',
    readPA: readWith(new RegExp(`^SET_PRESSURE_ADVANCE\\b.*\\bADVANCE=${NUM}`, 'i')),
    accel: accelS,
    fan: fanS,
  },
  rrf: {
    id: 'rrf',
    setPA: (k) => [`M572 D0 S${num(k, 4)}`],
    paHint: 'M572 D0 S',
    readPA: readWith(new RegExp(`^M572 D0 S${NUM}`)),
    accel: accelP,
    fan: (pct) => (pct <= 0 ? 'M107' : `M106 S${Math.max(2, Math.round((Math.min(100, pct) / 100) * 255))}`),
  },
};

/*
 * Órdenes comunes usadas en el cuerpo: G1, G90, M83, M104/M109 S. El ventilador y la aceleración dependen del
 * dialecto: FLAVORS[...].fan y .accel. No se han contrastado contra el firmware de Bambu (docs/DISEÑO_PLACA.md).
 */
export const cmd = {
  nozzleNoWait: (t: number) => `M104 S${num(t, 0)}`,
  // Marlin y RRF: M109 S espera solo al calentar y M109 R también al enfriar; en Prusa R vale en ambos casos (docs/FUENTES.md, M109).
  // Klipper/Bambu: sin fuente de la espera al enfriar (SIN VERIFICAR), se deja M109 S.
  nozzleWait: (t: number, flavor?: FlavorId) => `M109 ${flavor === 'marlin' || flavor === 'marlin2' || flavor === 'prusa' || flavor === 'rrf' ? 'R' : 'S'}${num(t, 0)}`,
  bedNoWait: (t: number) => `M140 S${num(t, 0)}`,
  bedWait: (t: number) => `M190 S${num(t, 0)}`,
  fan: fanS,
};

/**
 * Factores de velocidad (M220) y de flujo (M221) que fija el inicio y la placa hereda: la herramienta no los emite ni
 * los repone, así que la extrusión real sería ese porcentaje de la calculada. Gana la última orden; las de un solo
 * extrusor (« T1») no cuentan; M221 S100 es el valor neutro y no avisa.
 */
export function inheritedFactors(lines: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const raw of lines) {
    const l = raw.split(';')[0].trim();
    if (/\sT\d/.test(l)) continue;
    const m = /^(M22[01])\s+S(\d+(?:\.\d+)?)(?:\s|$)/.exec(l);
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}

export function inheritedWarnings(lines: string[]): Warning[] {
  return Object.entries(inheritedFactors(lines))
    .filter(([, v]) => v !== 100)
    .map(([c, v]) => ({
      code: 'flow-inherited',
      message: `El inicio del perfil fija «${c} S${v}» (${c === 'M221' ? 'flujo' : 'velocidad'}) y la placa lo hereda: lo que se imprime es relativo a ese ${v} % (SIN VERIFICAR en impresora).`,
    }));
}

/** Booleano de config: '1' o 'true' (cadena o JSON booleano); lo demás, falso. */
const isTrue = (v: unknown): boolean => ['1', 'true'].includes(String(v ?? '').trim().toLowerCase());

/**
 * Máquinas cuyo modelo de extrusión no es el de un hotend de filamento sobre cama fija: la K y la retracción no
 * significan lo mismo y la placa no se puede dar por válida. Devuelve el motivo, o null. Un rechazo de más es seguro.
 * Por nombre es heurística (un perfil renombrado pasa; entonces solo protege el aviso 'marlin-la'). Fuentes leídas
 * (PrintConfig.cpp de Orca, CocoaPress.ini, protocolo de Dremel): docs/FUENTES.md, «Rechazos de máquinas no admitidas».
 * M900 como LED de Dremel está leído en su documento de protocolo; SIN VERIFICAR en impresora.
 */
export function unsupportedMachine(m: { names: string[]; notes?: string; belt?: unknown; pellet?: unknown }): string | null {
  const name = m.names.join(' ');
  if (/PRINTER_MATERIAL_PASTE/.test(m.notes ?? '') || /cocoa\s*press/i.test(name))
    return 'extrusor de pasta (Cocoa Press): no extruye filamento, así que K, retracción y caudal no valen.';
  if (/dremel/i.test(name)) return 'Dremel: se rechaza por prudencia, porque M900 podría no fijar K en su firmware (SIN VERIFICAR).';
  if (isTrue(m.belt)) return 'impresora de cinta (belt_printer): la cama no es un plano fijo.';
  if (isTrue(m.pellet)) return 'extrusor de granza (pellet_modded_printer): no es un hotend de filamento.';
  return null;
}
