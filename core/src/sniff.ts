/**
 * De qué laminador es un archivo, por su contenido y no por su extensión.
 * Un .gcode.3mf es un ZIP («PK»). El texto de PrusaSlicer se nombra en la cabecera y en el bloque de
 * configuración del final; el de Orca y Bambu Studio lleva «; CONFIG_BLOCK_START»; un .bgcode («GCDE») también va por Prusa, para que su lector explique el rechazo.
 */
export function sniff(bytes: Uint8Array): 'bambu' | 'prusa' | 'orca' | null {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'bambu';
  const head = new TextDecoder().decode(bytes.subarray(0, 400_000));
  const ends = head.slice(0, 2000) + new TextDecoder().decode(bytes.subarray(-200_000));
  if (ends.startsWith('GCDE') || ends.includes('; prusaslicer_config = begin')) return 'prusa';
  // El bloque de configuración de OrcaSlicer y de Bambu Studio en texto: antes del cuerpo (cabecera) o después (final).
  // La señal es estructural (una línea exacta), no el nombre del laminador: el bloque puede nombrar otros.
  if (/^; CONFIG_BLOCK_START\r?$/m.test(head + ends)) return 'orca';
  return ends.includes('PrusaSlicer') ? 'prusa' : null;
}
