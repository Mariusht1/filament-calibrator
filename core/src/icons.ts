// Iconos de cada prueba, dibujados aquí (no son de ninguna colección): trazos en una caja de 16 × 16, sin relleno.
// Los usan la leyenda de la vista previa (preview.ts) y las leyendas de las fichas de la web: una sola geometría.
export type IconKey = 'temp' | 'flow' | 'pa' | 'vol' | 'tower';

export const ICONS: Record<IconKey, string> = {
  // Termómetro
  temp: 'M6.5 9.6V3a1.5 1.5 0 0 1 3 0v6.6a3 3 0 1 1-3 0Z',
  // Parche de flujo: líneas paralelas
  flow: 'M3 4h10M3 8h10M3 12h10',
  // Chevron de K
  pa: 'M11 2 5 8l6 6',
  // Barras de caudal, cada vez más altas
  vol: 'M3 14v-3M6.5 14V8.5M10 14V6M13.5 14V3',
  // Torre de retracción: dos pilares y un hilo entre ellos
  tower: 'M4 2v12M12 2v12M4 6.5q4 3 8 0',
};

/** El icono como SVG en línea, con el color del texto (atributos de presentación: sin estilos en línea). */
export const iconSvg = (k: IconKey, cls = 'ic'): string =>
  `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[k]}"/></svg>`;
