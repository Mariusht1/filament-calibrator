
/** Rectángulo alineado con los ejes, en mm de cama. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type FlavorId = 'marlin' | 'marlin2' | 'klipper' | 'rrf' | 'bambu' | 'prusa';

/** Pruebas que puede llevar la placa, en este orden (el de los bits de la máscara del enlace: 1, 2, 4, 8). */
export const TESTS = ['flow', 'pa', 'vol', 'retract'] as const;
export type TestId = (typeof TESTS)[number];

/**
 * Datos de impresora que necesita el núcleo.
 * `null` = SIN VERIFICAR: el validador no puede comprobar ese límite y avisa.
 */
export interface PrinterDef {
  id: string;
  name: string;
  /** Área imprimible (printable_area; en doble boquilla, la intersección de ambos extrusores). */
  bed: Rect;
  /** Altura imprimible (printable_height o la menor de extruder_printable_height). */
  maxZ: number;
  /** bed_exclude_area */
  exclude: Rect[];
  /** Mayor desfase absoluto de extruder_offset (mm) de todas las herramientas; el laminador lo resta al imprimir y esta herramienta no. */
  extruderOffset?: number;
  /** machine_max_speed_x/y, mm/s */
  maxSpeedXY: number;
  /** machine_max_speed_z, mm/s */
  maxSpeedZ: number;
  /** default_acceleration del perfil de proceso estándar, mm/s². Solo para estimar si se alcanza velocidad de crucero. */
  accel: number;
  /** nozzle_height del perfil, mm. Semántica (holgura bajo el cabezal): SIN VERIFICAR. */
  nozzleHeight: number;
  /** extruder_clearance_radius, mm */
  clearanceRadius: number;
  maxNozzleTemp: number | null;
  maxBedTemp: number | null;
  /** Caudal máximo del hotend según ficha oficial, mm³/s */
  maxVolumetric: number | null;
  extruder: 'direct' | 'bowden';
  /** retraction_length por diámetro de boquilla */
  retraction: Record<string, number>;
  /** retraction_speed, mm/s */
  retractSpeed: number;
  /** deretraction_speed, mm/s; sin él, la de retracción */
  deretractSpeed?: number;
  /** z_hop, mm */
  zHop: number;
  source: string;
}

export interface MaterialDef {
  id: string;
  name: string;
  /** nozzle_temperature */
  nozzleTemp: number;
  /** nozzle_temperature_range_low / high */
  tempMin: number;
  tempMax: number;
  /** textured_plate_temp */
  bedTemp: number;
  /** filament_max_volumetric_speed de referencia (boquilla 0,4), mm³/s */
  maxVolumetric: number;
  /** fan_max_speed, % */
  fan: number;
  /** required_nozzle_HRC > 3 */
  needsHardened: boolean;
  filamentDiameter: number;
  /**
   * Tiempo mínimo de capa del perfil (slow_down_layer_time / slowdown_below_layer_time, s) y velocidad mínima a la que se
   * puede frenar (slow_down_min_speed / min_print_speed, mm/s). Sin definir: el perfil no frena o no se conoce;
   * `null`: frena, pero no se sabe leer la velocidad mínima.
   */
  cooling?: { layerTime: number; minSpeed: number } | null;
  source: string;
}

export interface Warning {
  code: string;
  message: string;
}

export interface Speeds {
  firstLayer: number;
  normal: number;
  travel: number;
  pa: number;
  purge: number;
  z: number;
}

/** Entrada del usuario; todo lo opcional tiene valor por defecto. */
export interface CalibInput {
  printer: PrinterDef;
  material: MaterialDef;
  nozzle: number;
  /** Boquilla que imprime (desde 1), solo en impresoras de varias y si el archivo lo declara: cambia el número de placa. */
  head?: number;
  flavor?: FlavorId;
  /** Pruebas que se imprimen (por defecto, las cuatro); al menos una. */
  tests?: TestId[];
  /** Temperatura de la torre de retracción: una de `temps` (por defecto, la primera). Sin la prueba `retract` no se usa. */
  towerTemp?: number;
  temps?: number[];
  flowMults?: number[];
  paValues?: number[];
  volFlows?: number[];
  retractLens?: number[];
  paWalls?: number;
  defaultPA?: number;
  margin?: number;
  speeds?: Partial<Speeds>;
  /** Versión de quien genera (el commit de la web): solo se añade a un comentario de la cabecera. */
  version?: string;
}

export interface Layout {
  /** Esquina inferior izquierda de la matriz completa. */
  origin: { x: number; y: number };
  width: number;
  depth: number;
  rowWidth: number;
  /** Altura útil de los elementos (Y). */
  elemH: number;
  rowPitch: number;
  purgeX: number;
  flowX: number[];
  paX: number[];
  barsX: number[];
  towerPlace: 'right' | 'behind';
  /** La torre de retracción (ninguna o una): esquina inferior izquierda de sus pilares. */
  towers: { x: number; y: number }[];
}

/** Plan resuelto: todo lo necesario para generar, sin más decisiones. */
export interface Plan {
  printer: PrinterDef;
  material: MaterialDef;
  nozzle: number;
  head?: number;
  flavor: FlavorId;
  /** Pruebas elegidas, en el orden de `TESTS`. Las listas de las no elegidas se conservan pero no se imprimen. */
  tests: TestId[];
  /** Temperatura de la torre; null sin la prueba de retracción. */
  towerTemp: number | null;
  lineW: number;
  layerH: number;
  firstLayerH: number;
  temps: number[];
  flowMults: number[];
  paValues: number[];
  volFlows: number[];
  retractLens: number[];
  /** Capas de cada banda de retracción (0 sin torre). */
  bandLayers: number;
  paWalls: number;
  defaultPA: number;
  retractLen: number;
  margin: number;
  speeds: Speeds;
  /** Velocidad de cada barra de caudal, mm/s, ya limitada. */
  volSpeeds: number[];
  layout: Layout;
  /** Número de la placa, 8 cifras (link.ts): se rotula en la placa y va en el enlace. */
  code: string;
  /** Enlace a la placa; null si algún valor no se puede escribir exacto. */
  link: string | null;
  warnings: Warning[];
}

export interface LegendBand {
  retract: number;
  zFrom: number;
  zTo: number;
}

/** La torre de retracción, impresa a una sola temperatura. */
export interface LegendTower {
  temp: number;
  /** Posición de su esquina inferior izquierda. */
  x: number;
  y: number;
  zFrom: number;
  zTo: number;
  /** Capas de apoyo, a la retracción del perfil. */
  base: { zFrom: number; zTo: number };
  bands: LegendBand[];
}

export interface LegendRow {
  index: number;
  temp: number;
  y: number;
  flow: { value: number; label: string }[];
  pa: { value: number; label: string | null }[];
  vol: { value: number; speed: number; label: string | null }[];
}

export interface Legend {
  printer: string;
  material: string;
  nozzle: number;
  tests: TestId[];
  /** Una fila por temperatura; ninguna si solo se pide retracción. */
  rows: LegendRow[];
  /** Ninguna o una. */
  towers: LegendTower[];
}

export interface GenerateResult {
  gcode: string;
  plan: Plan;
  legend: Legend;
  warnings: Warning[];
}
