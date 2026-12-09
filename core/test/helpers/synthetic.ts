import { strToU8, zipSync } from 'fflate';
import { gcodeMd5 } from '../../src/bambu/gcode3mf.ts';

/*
 * Plantilla .gcode.3mf SINTÉTICA para tests. No es de Bambu Lab: las plantillas de inicio y fin
 * son inventadas y mínimas, solo ejercitan el mecanismo. El G-code «laminado» está escrito a mano
 * (no con nuestro intérprete), para que la autocomprobación compare contra algo independiente.
 */

export const START_TEMPLATE = [
  ';===== inicio de prueba =====',
  'M140 S[bed_temperature_initial_layer_single]',
  'M104 S{nozzle_temperature_initial_layer[initial_extruder]}',
  '{if curr_bed_type=="Textured PEI Plate"}',
  'G29.1 Z{-0.04}',
  '{endif}',
  'G29 A X{first_layer_print_min[0]} Y{first_layer_print_min[1]} I{first_layer_print_size[0]} J{first_layer_print_size[1]}',
  'M109 S{nozzle_temperature_initial_layer[initial_extruder]}',
  'M83',
  '',
].join('\n');

export const END_TEMPLATE = [
  ';===== fin de prueba =====',
  'G1 Z{max_layer_z + 0.5} F900',
  '{if (max_layer_z + 100.0) < 250}',
  'G1 Z{max_layer_z + 100.0} F600',
  '{else}',
  'G1 Z250 F600',
  '{endif}',
  'M104 S0',
  '',
].join('\n');

export const LAYER_TEMPLATE = ['; layer num/total_layer_count: {layer_num+1}/[total_layer_count]', 'M73 L{layer_num+1}', 'M991 S0 P{layer_num}', ''].join('\n');

/** Lo que el «laminador» habría escrito para un cubo de 20 mm en (100,100). */
export const SLICED_START = [';===== inicio de prueba =====', 'M140 S55', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', 'M83'];
const SLICED_END = [';===== fin de prueba =====', 'G1 Z20.5 F900', '', 'G1 Z120 F600', '', 'M104 S0'];
const SLICED_LAYER = ['; layer num/total_layer_count: 1/100', 'M73 L1', 'M991 S0 P0'];

export interface SyntheticOpts {
  endTemplate?: string;
  /** Sustituye líneas del inicio «laminado» (para simular una plantilla que no coincide). */
  slicedStart?: string[];
  /** Sustituye líneas del final «laminado». */
  slicedEnd?: string[];
  modelId?: string;
  config?: Record<string, unknown>;
  /** plate_1.json → first_extruder */
  firstExtruder?: number;
  /** Líneas entre el inicio de máquina y la primera capa (lo que el laminador pone por la pieza). */
  afterStart?: string[];
  /** Filamentos más, además del 1, que la pieza original usa según slice_info.config (ids desde 1). */
  moreFilaments?: number[];
  /** Líneas «; clave = valor» del CONFIG_BLOCK (impresoras de varias boquillas). */
  configBlock?: string[];
  /** filament_maps de slice_info.config y de model_settings.config («1 2»). */
  sliceMaps?: string;
  plateMaps?: string;
  /** Atributos de más en <filament id="N"> y líneas <nozzle> de slice_info.config. */
  filamentAttrs?: Record<number, string>;
  nozzles?: string[];
  /** enable_filament_dynamic_map de slice_info.config («false», «true»). */
  dynamicMap?: string;
}

export function syntheticTemplate(o: SyntheticOpts = {}): Uint8Array {
  const config: Record<string, unknown> = {
    version: '0.0.0.0',
    name: 'project_settings',
    from: 'project',
    curr_bed_type: 'Textured PEI Plate',
    nozzle_diameter: ['0.4'],
    filament_type: ['PLA'],
    filament_settings_id: ['PLA de prueba'],
    filament_vendor: ['Prueba'],
    nozzle_temperature: ['220'],
    nozzle_temperature_initial_layer: ['220'],
    nozzle_temperature_range_low: ['190'],
    nozzle_temperature_range_high: ['240'],
    filament_max_volumetric_speed: ['21'],
    fan_max_speed: ['100'],
    filament_diameter: ['1.75'],
    filament_density: ['1.24'],
    textured_plate_temp: ['55'],
    textured_plate_temp_initial_layer: ['55'],
    initial_layer_acceleration: '500',
    machine_max_acceleration_extruding: ['20000', '20000'],
    // La impresora se lee de aquí (valores del X1 Carbon, docs/INVESTIGACION.md §5.2).
    printer_model: 'Impresora de prueba',
    printable_area: ['0x0', '256x0', '256x256', '0x256'],
    printable_height: '250',
    bed_exclude_area: ['0x0', '18x0', '18x28', '0x28'],
    machine_max_speed_x: ['500', '500'],
    machine_max_speed_y: ['500', '500'],
    machine_max_speed_z: ['20', '20'],
    default_acceleration: ['10000'],
    nozzle_height: '4.2',
    extruder_clearance_max_radius: '68',
    extruder_type: ['Direct Drive'],
    retraction_length: ['0.8'],
    retraction_speed: ['30'],
    deretraction_speed: ['30'],
    z_hop: ['0.4'],
    machine_start_gcode: START_TEMPLATE,
    machine_end_gcode: o.endTemplate ?? END_TEMPLATE,
    layer_change_gcode: LAYER_TEMPLATE,
    ...o.config,
  };

  const gcode = [
    '; HEADER_BLOCK_START',
    '; BambuStudio 00.00.00.00 (ARCHIVO DE PRUEBA SINTETICO)',
    '; model printing time: 1m 0s; total estimated time: 2m 0s',
    '; total layer number: 100',
    '; filament_density: 1.24',
    '; filament_diameter: 1.75',
    '; max_z_height: 20.00',
    '; HEADER_BLOCK_END',
    '',
    '; CONFIG_BLOCK_START',
    '; layer_height = 0.2',
    ...(o.configBlock ?? []),
    '; CONFIG_BLOCK_END',
    '',
    '; EXECUTABLE_BLOCK_START',
    'M73 P0 R2',
    'M201 X20000 Y20000 Z500 E5000',
    '; FEATURE: Custom',
    ...(o.slicedStart ?? SLICED_START),
    '; MACHINE_START_GCODE_END',
    '; filament start gcode',
    'M106 S0',
    ...(o.afterStart ?? []),
    '; CHANGE_LAYER',
    '; Z_HEIGHT: 0.2',
    '; LAYER_HEIGHT: 0.2',
    ...SLICED_LAYER,
    'G1 X100 Y100 F3000',
    'G1 X120 Y100 E1',
    'M73 P50 R1',
    '; MACHINE_END_GCODE_START',
    '; filament end gcode',
    ...(o.endTemplate ? o.endTemplate.replace('{max_layer_z - 30}', '-10').split('\n').filter((l, i, a) => !(i === a.length - 1 && l === '')) : (o.slicedEnd ?? SLICED_END)),
    'M73 P100 R0',
    '; EXECUTABLE_BLOCK_END',
    '',
  ].join('\n');
  const g = strToU8(gcode);

  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    '_rels/.rels': strToU8('<Relationships><Relationship Target="/3D/3dmodel.model" Id="rel-1"/></Relationships>'),
    '3D/3dmodel.model': strToU8('<model><metadata name="Application">BambuStudio-00.00.00.00</metadata><resources/><build/></model>'),
    'Metadata/model_settings.config': strToU8(
      `<config><plate>${o.plateMaps === undefined ? '' : `<metadata key="filament_maps" value="${o.plateMaps}"/>`}<metadata key="gcode_file" value="Metadata/plate_1.gcode"/></plate></config>`,
    ),
    'Metadata/slice_info.config': strToU8(
      [
        '<config>',
        '  <plate>',
        `    <metadata key="printer_model_id" value="${o.modelId ?? 'BL-P001'}"/>`,
        '    <metadata key="prediction" value="120"/>',
        '    <metadata key="weight" value="9.99"/>',
        '    <metadata key="first_layer_time" value="33"/>',
        ...(o.sliceMaps === undefined ? [] : [`    <metadata key="filament_maps" value="${o.sliceMaps}"/>`]),
        ...(o.dynamicMap === undefined ? [] : [`    <metadata key="enable_filament_dynamic_map" value="${o.dynamicMap}"/>`]),
        '    <object identify_id="1" name="cubo" skipped="false" />',
        `    <filament id="1" type="PLA" color="#FFFFFF" used_m="9.99" used_g="9.99"${o.filamentAttrs?.[1] ?? ''} />`,
        ...(o.moreFilaments ?? []).map((id) => `    <filament id="${id}" type="ASA" color="#000000" used_m="1" used_g="1"${o.filamentAttrs?.[id] ?? ''} />`),
        ...(o.nozzles ?? []).map((n) => `    <nozzle ${n}/>`),
        '    <warning msg="x" level="1" error_code ="0"  />',
        '    <layer_filament_lists>',
        '      <layer_filament_list filament_list="0" layer_ranges="0 99" />',
        '    </layer_filament_lists>',
        '  </plate>',
        '</config>',
      ].join('\n'),
    ),
    'Metadata/plate_1.json': strToU8(JSON.stringify({ bbox_all: [100, 100, 120, 120], bbox_objects: [], bed_type: 'textured_plate', first_layer_time: 33, nozzle_diameter: 0.4, version: 2, first_extruder: o.firstExtruder ?? 0 })),
    'Metadata/project_settings.config': strToU8(JSON.stringify(config)),
    'Metadata/plate_1.png': Uint8Array.from([1, 2, 3]),
    'Metadata/plate_1.gcode': g,
    'Metadata/plate_1.gcode.md5': strToU8(gcodeMd5(g)),
  });
}
