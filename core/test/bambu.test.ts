import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { checkTemplatePlate, retractSpeeds } from './helpers/plate.ts';
import { derivedStatic, generateBambu, loadTemplate, verifyFile } from '../src/bambu/assemble.ts';
import { checkMd5, checkStructure, Gcode3mfError, gcodeMd5, packEntries, readEntries } from '../src/bambu/gcode3mf.ts';
import { FLOAT_OPTIONS } from '../src/bambu/optionTypes.ts';
import { encodePng } from '../src/bambu/png.ts';
import { SAFE_Z } from '../src/generate.ts';
import { validateGcode } from '../src/validate.ts';
import { PlanError, plateFootprint } from '../src/plan.ts';
import { contextFromConfig, dbl, evalExpression, expandTemplate, formatDouble, int, str, TemplateError, vec, type Context } from '../src/bambu/template.ts';
import { LAYER_TEMPLATE, SLICED_START, START_TEMPLATE, syntheticTemplate, type SyntheticOpts } from './helpers/synthetic.ts';

const ctxOf = (o: Record<string, unknown>): Context => contextFromConfig(o);

describe('intérprete de plantillas', () => {
  const ctx = ctxOf({
    curr_bed_type: 'Textured PEI Plate',
    nozzle_temperature_initial_layer: ['220', '230'],
    filament_type: ['PLA'],
    nozzle_diameter: ['0.4', '0.4'],
    filament_max_volumetric_speed: ['16'],
    scan_first_layer: '1',
    bed: '55',
  });
  ctx.set('max_layer_z', dbl(89.96));
  ctx.set('idx', int(1));
  ctx.set('first_filaments', vec([int(-1), int(0)]));

  it('sustituye [variable] y {expresión}', () => {
    expect(expandTemplate('M140 S[bed]', ctx)).toBe('M140 S55');
    expect(expandTemplate('M109 S{nozzle_temperature_initial_layer[idx]-20}', ctx)).toBe('M109 S210');
    expect(expandTemplate('G29.1 Z{-0.04} Z{+0.0}', ctx)).toBe('G29.1 Z-0.04 Z0');
  });

  it('formatea los reales con 6 cifras significativas, como el laminador', () => {
    // Valores comprobados en un archivo real de H2D.
    expect(expandTemplate('F{filament_max_volumetric_speed[0]/2.4}', ctx)).toBe('F6.66667');
    expect(expandTemplate('F{filament_max_volumetric_speed[0]/2.4053*60}', ctx)).toBe('F399.119');
    expect(expandTemplate('G1 Z{max_layer_z + 0.5}', ctx)).toBe('G1 Z90.46');
    expect(expandTemplate('G1 Z{max_layer_z + 100.0}', ctx)).toBe('G1 Z189.96');
    expect(formatDouble(37)).toBe('37');
    expect(formatDouble(0.1 + 0.2)).toBe('0.3');
  });

  it('if / elsif / else / endif, anidados y con condición multilínea', () => {
    const t = '{if curr_bed_type=="High Temp Plate"}A{elsif curr_bed_type=="Textured PEI Plate"}B{else}C{endif}';
    expect(expandTemplate(t, ctx)).toBe('B');
    expect(expandTemplate('{if scan_first_layer}{if idx == 0}x{else}y{endif}{endif}', ctx)).toBe('y');
    expect(expandTemplate('{if (filament_type[0] == "PLA") ||\n (filament_type[0] == "PETG")}ok{endif}', ctx)).toBe('ok');
    expect(expandTemplate('a\n{if idx == 0}\nb\n{endif}\nc', ctx)).toBe('a\n\nc');
  });

  it('no evalúa las ramas que no se toman', () => {
    expect(expandTemplate('{if idx == 0}{variable_que_no_existe}{endif}fin', ctx)).toBe('fin');
    expect(expandTemplate('{if idx == 1}si{elsif otra_que_no_existe}no{endif}', ctx)).toBe('si');
    expect(evalExpression('idx == 1 || no_existe', ctx)).toEqual({ k: 'b', v: true });
  });

  it('operadores, ternario y funciones', () => {
    expect(evalExpression('max((16/2.4053*60), 200)', ctx).v).toBeCloseTo(399.119, 3);
    expect(evalExpression('(first_filaments[0] != -1 ? first_filaments[0] : first_filaments[1])', ctx)).toEqual(int(0));
    expect(evalExpression('7 % 2', ctx)).toEqual(int(1));
    expect(evalExpression('ceil(2.1)', ctx)).toEqual(int(3));
    expect(evalExpression('!(idx == 1) || (max_layer_z + 100.0) < 320', ctx)).toEqual({ k: 'b', v: true });
    expect(evalExpression('nozzle_diameter == 0.4', ctx)).toEqual({ k: 'b', v: true });
  });

  it('igualdad entre reales con tolerancia, round() que aleja de cero y nada que se escribiría «1e+06», como Bambu Studio', () => {
    const z = ctxOf({ layer_z: '0.6' });
    expect(expandTemplate('{if layer_z - 0.2 == 0.4}si{else}no{endif}', z)).toBe('si');
    expect(expandTemplate('{if layer_z - 0.2 != 0.4}si{else}no{endif}', z)).toBe('no');
    expect(evalExpression('round(-0.5)', ctx)).toEqual(int(-1));
    expect(evalExpression('round(-2.5)', ctx)).toEqual(int(-3));
    expect(evalExpression('round(-0.4)', ctx)).toEqual(int(0));
    expect(evalExpression('round(2.5)', ctx)).toEqual(int(3));
    expect(() => expandTemplate('{999999.0 + 0.6}', ctx)).toThrow(TemplateError);
    expect(() => expandTemplate('{1000000.0 - 0.5}', ctx)).toThrow(TemplateError);
    expect(expandTemplate('{999999.0 + 0.4}', ctx)).toBe('999999');
  });

  it('un índice fuera de rango devuelve el primer elemento (comprobado con archivo real)', () => {
    expect(evalExpression('nozzle_temperature_initial_layer[first_filaments[0]]', ctx)).toEqual(int(220));
  });

  it('divide dos literales enteros como el laminador: en entero, truncando', () => {
    // Bambu Lab A1 y A1 mini escriben «F{outer_wall_volumetric_speed/(24/20) * 60}»: 24/20 vale 1 (PlaceholderParser.cpp:472).
    expect(expandTemplate('{7/2}', ctx)).toBe('3');
    expect(expandTemplate('{2*3/12}', ctx)).toBe('0');
    expect(expandTemplate('{-7/2}', ctx)).toBe('-3');
    expect(expandTemplate('F{12.0/(24/20) * 60}', ctx)).toBe('F720');
    // Con un real en medio, división real.
    expect(expandTemplate('{7.0/2}', ctx)).toBe('3.5');
  });

  it('las opciones que el laminador define como reales dividen como reales aunque se escriban sin punto', () => {
    // Bambu Lab H2S, A2L, P2S y X2D: «F{filament_max_volumetric_speed[...]/2/2.4053*60}» con la opción en «25».
    // filament_max_volumetric_speed es coFloats (PrintConfig.cpp:3327): 25/2 = 12,5, no 12.
    const speed = '{filament_max_volumetric_speed[0]/2}';
    const cfg = { filament_max_volumetric_speed: ['25'] };
    // Sin los tipos, «25» es un entero y 25/2 no es exacto: se rechaza (no se inventa 12).
    expect(() => expandTemplate(speed, contextFromConfig(cfg))).toThrow(/División ambigua/);
    // Con los tipos del laminador, es real: 12,5.
    expect(expandTemplate(speed, contextFromConfig(cfg, FLOAT_OPTIONS))).toBe('12.5');
    // Una opción entera en el laminador (nozzle_temperature es coInts) sigue entera: 221/2 sigue sin saberse.
    expect(() => expandTemplate('{nozzle_temperature[0]/2}', contextFromConfig({ nozzle_temperature: ['221'] }, FLOAT_OPTIONS))).toThrow(/División ambigua/);
    expect(expandTemplate('{nozzle_temperature[0]/2}', contextFromConfig({ nozzle_temperature: ['220'] }, FLOAT_OPTIONS))).toBe('110');
    // La lista sale de PrintConfig.cpp: las que usan las plantillas reales están.
    // (flush_volumetric_speeds no es una opción: la crea el generador y la calculamos nosotros, también real.)
    for (const k of ['filament_max_volumetric_speed', 'nozzle_diameter', 'filament_density']) expect(FLOAT_OPTIONS.has(k), k).toBe(true);
    for (const k of ['nozzle_temperature', 'curr_bed_type']) expect(FLOAT_OPTIONS.has(k), k).toBe(false);
    // Las 12 de límites por eje, registradas en un bucle (PrintConfig.cpp:5219-5267 de BS-2273), también.
    for (const ax of 'xyze') for (const k of ['speed', 'acceleration', 'jerk']) expect(FLOAT_OPTIONS.has(`machine_max_${k}_${ax}`), `${k}_${ax}`).toBe(true);
    expect(expandTemplate('{machine_max_speed_x[0]/4}', contextFromConfig({ machine_max_speed_x: ['500', '200'] }, FLOAT_OPTIONS))).toBe('125');
    expect(expandTemplate('{machine_max_speed_x[0]/3}', contextFromConfig({ machine_max_speed_x: ['500', '200'] }, FLOAT_OPTIONS))).toBe('166.667');
  });

  it('falla ante lo que no entiende en lugar de suponer', () => {
    expect(() => expandTemplate('{no_existe}', ctx)).toThrow(/Variable desconocida/);
    expect(() => expandTemplate('[no_existe]', ctx)).toThrow(TemplateError);
    expect(() => expandTemplate('{if idx == 1}x', ctx)).toThrow(/sin \{endif\}/);
    expect(() => expandTemplate('{endif}', ctx)).toThrow(TemplateError);
    expect(() => expandTemplate('{sqrt(4)}', ctx)).toThrow(/Función no admitida/);
    // Con una variable entera no se sabe si el laminador la tiene entera o real: se rechaza (con literales, no).
    expect(() => expandTemplate('{idx/2}', ctx)).toThrow(/División ambigua/);
    expect(() => expandTemplate('{1/0}', ctx)).toThrow(/División por cero/);
    expect(() => expandTemplate('{curr_bed_type == 3}', ctx)).toThrow(/cadena y número/);
    expect(() => expandTemplate('{idx @ 2}', ctx)).toThrow(TemplateError);
    expect(() => expandTemplate('{idx', ctx)).toThrow(/sin cerrar/);
  });

  it('deja intacto el texto con corchetes que no son variables', () => {
    expect(expandTemplate('; nota [con espacios] y [1]', ctx)).toBe('; nota [con espacios] y [1]');
    expect(evalExpression('"a" == "a"', ctx)).toEqual({ k: 'b', v: true });
    expect(str('x')).toEqual({ k: 's', v: 'x' });
  });
});

describe('.gcode.3mf', () => {
  it('MD5 en mayúsculas, 32 caracteres, igual que el de Node', () => {
    const bytes = strToU8('G1 X1 Y1\n');
    const expected = createHash('md5').update(bytes).digest('hex').toUpperCase();
    expect(gcodeMd5(bytes)).toBe(expected);
    expect(gcodeMd5(bytes)).toMatch(/^[0-9A-F]{32}$/);
  });

  it('empaquetar recalcula el MD5 y lo guarda sin salto de línea', () => {
    const e = readEntries(syntheticTemplate());
    e['Metadata/plate_1.gcode'] = strToU8('G1 X5\n');
    e['Metadata/plate_1.gcode.md5'] = strToU8('MD5 VIEJO');
    const back = readEntries(packEntries(e));
    expect(strFromU8(back['Metadata/plate_1.gcode.md5'])).toBe(gcodeMd5(strToU8('G1 X5\n')));
    expect(checkMd5(back).ok).toBe(true);
    expect(checkStructure(back)).toEqual([]);
  });

  it('detecta un MD5 que no corresponde al G-code y una estructura incompleta', () => {
    const e = readEntries(syntheticTemplate());
    e['Metadata/plate_1.gcode'] = strToU8('G1 X999\n');
    expect(checkMd5(e).ok).toBe(false);
    delete e['_rels/.rels'];
    delete e['Metadata/model_settings.config'];
    expect(checkStructure(e)).toHaveLength(2);
    expect(() => readEntries(strToU8('esto no es un zip'))).toThrow(Gcode3mfError);
    expect(() => readEntries(syntheticTemplate(), 10)).toThrow(/demasiado/);
  });

  it('un ZIP que declara más de 500 MB descomprimidos se rechaza por tamaño', () => {
    const z = zipSync({ 'a.gcode': [strToU8('G1'), { level: 0 }] });
    const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
    // Tamaño sin comprimir en la cabecera local (+22) y en el directorio central (+24): 600 MB.
    v.setUint32(22, 6e8, true);
    for (let i = 0; i < z.length - 4; i++) if (v.getUint32(i, true) === 0x02014b50) v.setUint32(i + 24, 6e8, true);
    expect(() => readEntries(z)).toThrow(/demasiado al descomprimirlo/);
  });

  it('PNG con firma y dimensiones correctas', () => {
    const png = encodePng(2, 3, new Uint8Array(2 * 3 * 4));
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const dv = new DataView(png.buffer);
    expect(dv.getUint32(16)).toBe(2);
    expect(dv.getUint32(20)).toBe(3);
  });
});

describe('modo plantilla (archivo sintético)', () => {
  it('el cabezal es -1 sin reparto dinámico (aunque haya una sola boquilla); con él, rechaza', () => {
    const make = (h: number, dynamicMap?: string) =>
      syntheticTemplate({
        dynamicMap,
        config: { machine_start_gcode: START_TEMPLATE.replace('M83', 'M620.6 I0 H[initial_no_support_hotend] W1\nM83') },
        slicedStart: [';===== inicio de prueba =====', 'M140 S55', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', `M620.6 I0 H${h} W1`, 'M83'],
      });
    expect(() => loadTemplate(make(-1, 'false'))).not.toThrow();
    expect(() => loadTemplate(make(0, 'false'))).toThrow(/Autocomprobación/);
    expect(() => loadTemplate(make(-1))).toThrow(/Autocomprobación/);
    expect(() => loadTemplate(make(0, 'true'))).toThrow(/reparto dinámico/);
  });

  it('la autocomprobación acepta una plantilla coherente', () => {
    const tpl = loadTemplate(syntheticTemplate());
    // La impresora sale de la configuración del archivo, no de una tabla.
    expect(tpl.printer).toMatchObject({
      name: 'Impresora de prueba',
      bed: { x0: 0, y0: 0, x1: 256, y1: 256 },
      maxZ: 250,
      exclude: [{ x0: 0, y0: 0, x1: 18, y1: 28 }],
      maxSpeedXY: 500,
      accel: 10000,
      nozzleHeight: 4.2,
      clearanceRadius: 68,
      retraction: { '0.4': 0.8 },
      maxNozzleTemp: 300, // de la ficha oficial, por printer_model_id
    });
    expect(tpl.nozzle).toBe(0.4);
    expect(tpl.material.maxVolumetric).toBe(21);
    expect(tpl.check).toMatchObject({ startLines: 9, endLines: 6, layerChangeLines: 3, md5Ok: true });
    expect(tpl.preStart).toEqual(['M73 P0 R2', 'M201 X20000 Y20000 Z500 E5000', '; FEATURE: Custom']);
    expect(tpl.postStart).toEqual(['; MACHINE_START_GCODE_END', '; filament start gcode', 'M106 S0']);
    expect(tpl.preEnd).toEqual(['; MACHINE_END_GCODE_START', '; filament end gcode']);
    expect(tpl.postEnd).toEqual(['M73 P100 R0']);
  });

  it('una placa ya generada por la herramienta no vale como plantilla', () => {
    const first = generateBambu(loadTemplate(syntheticTemplate()), { temps: [220] });
    expect(() => loadTemplate(first.file!)).toThrow(/ya es una placa generada/);
  });

  it('la línea del laminador se recorta a 200 caracteres', () => {
    const e = readEntries(syntheticTemplate());
    const g = strFromU8(e['Metadata/plate_1.gcode']).replace('; BambuStudio 00.00.00.00', '; BambuStudio 00.00.00.00' + ' '.repeat(5000) + 'x');
    expect(loadTemplate(zipSync({ ...e, 'Metadata/plate_1.gcode': strToU8(g) })).check.producer.length).toBe(200);
  });

  it('solo la placa 1: el G-code de otra placa se rechaza, también si es la única', () => {
    const e = readEntries(syntheticTemplate());
    const zip = (x: Record<string, Uint8Array>) => zipSync(x);
    expect(() => loadTemplate(zip({ ...e, 'Metadata/plate_2.gcode': e['Metadata/plate_1.gcode'] }))).toThrow(/otra placa \(plate_2\.gcode\)/);
    const moved = Object.fromEntries(Object.entries(e).map(([k, v]) => [k.replace('plate_1.', 'plate_2.'), v]));
    expect(() => loadTemplate(zip(moved))).toThrow(/otra placa \(plate_2\.gcode\).*placa 1/);
  });

  it('solo admite el dialecto marlin de Bambu: con otro firmware, M900 no fijaría K', () => {
    expect(() => loadTemplate(syntheticTemplate({ config: { gcode_flavor: 'marlin' } }))).not.toThrow();
    for (const f of ['klipper', 'reprapfirmware', 'marlin2'])
      expect(() => loadTemplate(syntheticTemplate({ config: { gcode_flavor: f } }))).toThrow(new RegExp(`gcode_flavor «${f}»`));
  });

  it('reglas de impresoras: cama, bloqueos, extrusión absoluta y extruder_offset', () => {
    const load = (config: Record<string, unknown>) => () => loadTemplate(syntheticTemplate({ config }));
    expect(load({ printable_area: ['0x0', '256x0', '256x256', '0x256'] })).not.toThrow();
    const circle = Array.from({ length: 12 }, (_, i) => `${Math.round(128 + 128 * Math.cos((i * Math.PI) / 6))}x${Math.round(128 + 128 * Math.sin((i * Math.PI) / 6))}`);
    expect(load({ printable_area: circle })).toThrow(/no es un rectángulo/);
    expect(load({ printable_area: ['0x0', '128x0', '256x0', '256x256', '0x256'] })).toThrow(/no es un rectángulo/);
    expect(load({ belt_printer: '1' })).toThrow(/cinta/);
    expect(load({ belt_printer: true })).toThrow(/cinta/);
    expect(load({ pellet_modded_printer: 'true' })).toThrow(/granza/);
    expect(load({ belt_printer: '0', pellet_modded_printer: '0' })).not.toThrow();
    expect(load({ pellet_modded_printer: '1' })).toThrow(/granza/);
    expect(load({ printer_model: 'Dremel 3D45' })).toThrow(/Dremel/);
    expect(load({ printer_notes: 'PRINTER_MATERIAL_PASTE' })).toThrow(/pasta/);
    expect(load({ use_relative_e_distances: '0' })).toThrow(/extrusión relativa/);
    expect(load({ use_relative_e_distances: '1' })).not.toThrow(); // y sin la clave pasa: el defecto es relativa
    for (const z of ['0.2', '-0.15', 'x']) expect(load({ z_offset: z })).toThrow(/z_offset/);
    expect(load({ z_offset: '0' })).not.toThrow(); // y sin la clave pasa
    expect(loadTemplate(syntheticTemplate()).printer.extruderOffset).toBe(0);
    expect(loadTemplate(syntheticTemplate({ config: { extruder_offset: ['0x0', '-2x5'] } })).printer.extruderOffset).toBe(5);
    expect(load({ extruder_offset: ['0x0', 'x'] })).toThrow(/extruder_offset/);
  });

  it('avisa del M221 heredado de la plantilla', () => {
    const tpl = loadTemplate(syntheticTemplate({ afterStart: ['M221 S95'] }));
    expect(generateBambu(tpl).warnings.find((w) => w.code === 'flow-inherited')?.message).toMatch(/M221 S95/);
    expect(generateBambu(loadTemplate(syntheticTemplate())).warnings.map((w) => w.code)).not.toContain('flow-inherited');
  }, 30_000);

  it('rechaza una plantilla cuyo G-code no sale de sus propias plantillas', () => {
    const bad = syntheticTemplate({ slicedStart: [';===== inicio de prueba =====', 'M140 S60', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', 'M83'] });
    expect(() => loadTemplate(bad)).toThrow(/Autocomprobación fallida/);
  });

  it('las variables de cámara solo miran los filamentos usados en la placa', () => {
    // Proyecto con un segundo filamento cargado (cámara a 65 °C) que no imprime: el laminador no lo cuenta.
    const base = [';===== inicio de prueba =====', 'M140 S55', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', 'M83'];
    const o = {
      config: { chamber_temperatures: ['0', '65'], machine_start_gcode: `${START_TEMPLATE}{if (overall_chamber_temperature >= 40)}\nM145 P1\n{else}\nM145 P0\n{endif}\n` },
      slicedStart: [...base, '', 'M145 P0', ''],
    };
    expect(loadTemplate(syntheticTemplate(o)).filament).toBe(0);
    expect(() => loadTemplate(syntheticTemplate({ ...o, slicedStart: [...base, '', 'M145 P1', ''] }))).toThrow(/Autocomprobación fallida/);
  });

  it('la placa calcula la cámara solo con su filamento, no con los de la pieza original', () => {
    // Pieza original con PLA (imprime primero) y ASA (cámara a 65 °C): el archivo calienta la cámara.
    // La placa es solo de PLA: no debe heredar la cámara del ASA.
    const base = [';===== inicio de prueba =====', 'M140 S55', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', 'M83'];
    const tplWith = (other: string, o: { layer?: string; before?: string[]; firstExtruder?: number; chamber?: string[] } = {}) => ({
      config: {
        chamber_temperatures: o.chamber ?? ['0', '65'],
        temperature_vitrification: ['100', '55'],
        filament_vendor: ['Bambu Lab', 'Generic'],
        machine_start_gcode: `${START_TEMPLATE}{if (overall_chamber_temperature >= 40)}\nM191 S[overall_chamber_temperature]\n{else}\n${other}\n{endif}\n`,
        ...(o.layer ? { layer_change_gcode: o.layer } : {}),
      },
      slicedStart: [...(o.before ?? []), ...base, '', 'M191 S65', ''],
      moreFilaments: [2],
      firstExtruder: o.firstExtruder,
    });
    const tpl = loadTemplate(syntheticTemplate(tplWith('M145 P0')));
    const g = strFromU8(readEntries(generateBambu(tpl, { temps: [220] }).file!)['Metadata/plate_1.gcode']);
    expect(g).not.toContain('M191');
    expect(g).toContain('M145 P0');
    // Vitrificación y «todo Bambu Lab», también solo con el PLA (en la pieza original: 55 y falso).
    expect(tpl.baseCtx.get('min_vitrification_temperature')?.v).toBe(100);
    expect(tpl.baseCtx.get('is_all_bbl_filament')?.v).toBe(true);
    // Si la rama que toma la placa no se puede interpretar, se rechaza al leer, no al generar…
    expect(() => loadTemplate(syntheticTemplate(tplWith('M145 P[no_existe]')))).toThrow(/con solo el filamento de la placa.*Lamina la pieza solo con el filamento/);
    // …también si la rama solo se abre en una capa posterior (como P2S y X2D).
    const layer = '; layer num/total_layer_count: {layer_num+1}/[total_layer_count]\nM73 L{layer_num+1}\nM991 S0 P{layer_num}{if (overall_chamber_temperature < 40) && (layer_num == 3)}\nM106 P2 S[no_existe]{endif}\n';
    expect(() => loadTemplate(syntheticTemplate(tplWith('M145 P0', { layer })))).toThrow(/con solo el filamento de la placa/);
    // Una cámara que el laminador escribe fuera de las plantillas (antes del inicio) no se copia a la placa.
    expect(() => loadTemplate(syntheticTemplate(tplWith('M145 P0', { before: ['M191 S65 ;set chamber_temperature and wait for it to be reached'] })))).toThrow(/pone la cámara a 65 °C por otro/);
    // Con el filamento de la placa fuera del vector de cámara no se inventa un 0: se rechaza.
    expect(() => loadTemplate(syntheticTemplate(tplWith('M145 P0', { chamber: ['65'], firstExtruder: 1 })))).toThrow(/desconocida en la plantilla: overall_chamber_temperature/);
  });

  it('variables propias de P2S, X2D y H2C: hold_chamber_temp_for_flat_print, wipe_tower_center_pos_valid, current_nozzle_id y max_additional_fan', () => {
    const base = [';===== inicio de prueba =====', 'M140 S55', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', 'M83'];
    const start = `${START_TEMPLATE}{if hold_chamber_temp_for_flat_print}\nM191 S60\n{endif}\n{if wipe_tower_center_pos_valid}\nM620.14 X1\n{else}\nM620.14 X95.5\n{endif}\n`;
    const layer = '; layer num/total_layer_count: {layer_num+1}/[total_layer_count]\nM73 L{layer_num+1}\nM991 S0 P{layer_num}{if layer_num == 3}\nM106 P{current_nozzle_id} S[max_additional_fan]{endif}\n';
    const config = { machine_start_gcode: start, layer_change_gcode: layer, initial_layer_print_height: '0.2', additional_cooling_fan_speed: ['60'], optional_cooling_fan_speed: ['80'] };
    // (la condición falsa de hold deja una línea vacía, como en el laminador)
    const o = { config, slicedStart: [...base, '', '', 'M620.14 X95.5', ''] };
    // La pieza original (20 mm) es mucho más alta que su primera capa (0,2 mm): hold es falso; sin torre de purga: valid es falso.
    const tpl = loadTemplate(syntheticTemplate(o));
    const g = strFromU8(readEntries(generateBambu(tpl, { temps: [220] }).file!)['Metadata/plate_1.gcode']);
    expect(g).toContain('M620.14 X95.5');
    expect(g).not.toContain('M191 S60');
    // current_nozzle_id (boquilla 0) y max_additional_fan = el mayor de los dos ajustes (80), real: en la capa 3.
    expect(g).toContain('M106 P0 S80');
    // Sin la altura de la primera capa en la configuración no se puede saber si la pieza es plana: se rechaza, no se supone.
    const { initial_layer_print_height: _omit, ...sinAltura } = config;
    expect(() => loadTemplate(syntheticTemplate({ config: sinAltura, slicedStart: o.slicedStart }))).toThrow(/hold_chamber_temp_for_flat_print/);
  });

  it('no copia movimientos de la pieza original que rodean al inicio y al final', () => {
    const tpl = loadTemplate(syntheticTemplate({ slicedStart: ['G1 X1.234 Y5.678 F600', ...SLICED_START], slicedEnd: [';===== fin de prueba =====', 'G1 Z20.5 F900', '', 'G1 Z120 F600', '', 'M104 S0', 'G0 X8.765 Y4.321'] }));
    const g = generateBambu(tpl, { temps: [220] }).gcode;
    expect(g).not.toContain('X1.234 Y5.678');
    expect(g).not.toContain('X8.765 Y4.321');
  });

  it('rechaza una plantilla sin la holgura del cabezal', () => {
    expect(() => loadTemplate(syntheticTemplate({ config: { extruder_clearance_max_radius: undefined } }))).toThrow(/holgura/);
  });

  it('rechaza un cambio de capa que no reproduce el del archivo', () => {
    const layer = LAYER_TEMPLATE.replace('M991 S0', 'M991 S1');
    expect(() => loadTemplate(syntheticTemplate({ config: { layer_change_gcode: layer } }))).toThrow(/cambio de capa/);
  });

  it('con dos boquillas y un cambio de capa que usa current_nozzle_id, rechaza si el archivo no dice con cuál se imprimió', () => {
    const layer = '; layer num/total_layer_count: {layer_num+1}/[total_layer_count]\nM73 L{layer_num+1}\nM991 S0 P{layer_num}{if layer_num == 3}\nM106 P{current_nozzle_id} S10{endif}\n';
    // El inicio no distingue la boquilla: las dos candidatas lo reproducen, pero el cambio de capa diría otra cosa.
    const dual = { nozzle_diameter: ['0.4', '0.4'], layer_change_gcode: layer };
    expect(() => loadTemplate(syntheticTemplate({ config: dual }))).toThrow(/más de una boquilla/);
    // Con una sola boquilla no hay duda.
    expect(() => loadTemplate(syntheticTemplate({ config: { layer_change_gcode: layer } }))).not.toThrow();
  });

  it('con initial_layer_acceleration 0, la primera capa lleva la aceleración por defecto, como Bambu Studio', () => {
    const firstLayerAccel = (v: string) => {
      const g = strFromU8(readEntries(generateBambu(loadTemplate(syntheticTemplate({ config: { initial_layer_acceleration: v } })), { temps: [220] }).file!)['Metadata/plate_1.gcode']).split('\n');
      const body = g.slice(g.indexOf('; CALIB_BODY_START'));
      const second = body.findIndex((l, i) => l === '; CHANGE_LAYER' && body.slice(0, i).includes('; CHANGE_LAYER'));
      return body.slice(0, second).filter((l) => l.startsWith('M204'));
    };
    expect(firstLayerAccel('500')).toEqual(['M204 S500']);
    expect(firstLayerAccel('0')).toEqual(['M204 S10000']);
  });

  it('cuerpo como Bambu Studio: aceleración de la pared exterior en los chevrons y ventilador auxiliar desde la capa que pide el perfil', () => {
    const fan = { auxiliary_fan: '1', additional_cooling_fan_speed: ['70'], close_additional_fan_first_x_layers: ['1'], additional_fan_full_speed_layer: ['0'], first_x_layer_fan_speed: ['0'] };
    const body = (config: Record<string, unknown>) => {
      const tpl = loadTemplate(syntheticTemplate({ config }));
      return strFromU8(readEntries(generateBambu(tpl, { temps: [220] }).file!)['Metadata/plate_1.gcode']).split('\n');
    };
    const g = body({ ...fan, outer_wall_acceleration: '5000' });
    // Chevrons (no la primera capa): M204 S5000 justo antes de la primera K de cada fila de chevrons; después, la general.
    const k = g.indexOf('M204 S5000');
    expect(k).toBeGreaterThan(0);
    // Fuera de la primera capa (la de cada fila usa la inicial) y antes de la primera K del chevron.
    expect(g.slice(0, k).filter((x) => x.startsWith('; CHANGE_LAYER')).length).toBeGreaterThan(1);
    expect(g.slice(k, k + 8).some((l) => /^M900 K/.test(l))).toBe(true);
    expect(g.slice(k).some((l) => l === 'M204 S10000')).toBe(true);
    // Ventilador auxiliar: 70 % = S178 (truncado de 178,5), apagado en la primera capa y al final.
    expect(g.filter((l) => l === 'M106 P2 S178').length).toBeGreaterThan(0);
    expect(g).toContain('M106 P2 S0');
    const firstOn = g.indexOf('M106 P2 S178');
    expect(g.slice(0, firstOn).some((l) => l.startsWith('; CHANGE_LAYER'))).toBe(true);
    // La torre (rotulada «Inner wall»), fuera de la primera capa, con la aceleración de la pared interior.
    const t = body({ inner_wall_acceleration: '6000' });
    const tower = t.findIndex((l) => l.includes('TOWER 0 band'));
    expect(t.slice(tower).filter((l) => l.startsWith('M204'))).toContain('M204 S6000');
    expect(t.slice(0, t.findIndex((l) => l.includes('TOWER 0 temp'))).includes('M204 S6000')).toBe(false);
    expect(g.includes('M204 S6000')).toBe(false);
    // Sin la aceleración de la pared exterior distinta, no se añade ninguna orden de más.
    expect(body({ ...fan, outer_wall_acceleration: '10000' }).filter((l) => l === 'M204 S5000')).toEqual([]);
    // Lo que no se leyó en el código no se emite: sin ventilador auxiliar o con rampa.
    expect(body({ auxiliary_fan: '0', additional_cooling_fan_speed: ['70'] }).some((l) => l.startsWith('M106 P2 S1'))).toBe(false);
    expect(body({ ...fan, additional_fan_full_speed_layer: ['5'] }).some((l) => l === 'M106 P2 S178')).toBe(false);
    // Segundo ventilador auxiliar (M106 P10): copia a P2 con «sync» y lleva sus ajustes con control independiente.
    const p10 = (config: Record<string, unknown>) => [...new Set(body({ ...fan, ...config }).filter((l) => /^M106 P(2|10) S[1-9]/.test(l)))];
    expect(p10({ sync_auxiliary_fan_to_second_fan: '1' })).toEqual(['M106 P2 S178', 'M106 P10 S178']);
    const own = { aux_fan_independent_control: '1', optional_cooling_fan_speed: ['80'], close_optional_fan_first_x_layers: ['1'], optional_fan_full_speed_layer: ['0'], first_x_layer_optional_fan_speed: ['0'] };
    expect(p10(own)).toEqual(['M106 P2 S178', 'M106 P10 S204']);
    expect(p10({ ...own, additional_cooling_fan_speed: ['0'] })).toEqual(['M106 P10 S204']);
    // Lo que no se sabe reproducir no se emite, y se avisa; sin velocidad no hay nada que avisar.
    const warns = (config: Record<string, unknown>) => generateBambu(loadTemplate(syntheticTemplate({ config })), { temps: [220] }).warnings.some((w) => w.code === 'aux-fan');
    const ramped = { ...fan, ...own, optional_fan_full_speed_layer: ['5'] };
    expect(p10(ramped)).toEqual([]);
    expect(warns(ramped)).toBe(true);
    // Capas cerradas que pide el perfil (calc_aux_fan_speed): con 3, se enciende en la cuarta capa de cada fila y de la torre.
    const three = body({ ...fan, close_additional_fan_first_x_layers: ['3'], sync_auxiliary_fan_to_second_fan: '1' });
    expect(warns({ ...fan, close_additional_fan_first_x_layers: ['3'] })).toBe(false);
    const starts = three.flatMap((l, i) => (/^; (ROW \d+|TOWER 0 temp)/.test(l) ? [i] : [])).concat(three.length);
    expect(starts.length).toBeGreaterThan(2);
    for (let r = 0; r + 1 < starts.length; r++) {
      const part = three.slice(starts[r], starts[r + 1]);
      const on = part.indexOf('M106 P2 S178');
      expect(on, three[starts[r]]).toBeGreaterThan(0);
      expect(part.slice(0, on).filter((l) => l === '; CHANGE_LAYER').length, three[starts[r]]).toBe(4);
      expect(part[on + 1]).toBe('M106 P10 S178');
    }
    // Rampa sin efecto (capa de velocidad plena = cerradas + 1, como en los perfiles de fábrica): igual que sin rampa.
    expect(body({ ...fan, additional_fan_full_speed_layer: ['2'] })).toEqual(body(fan));
    expect(warns({ ...fan, additional_fan_full_speed_layer: ['2'] })).toBe(false);
    // Velocidad propia de las capas cerradas: no se reproduce, se avisa.
    expect(warns({ ...fan, first_x_layer_fan_speed: ['40'] })).toBe(true);
    expect(warns(fan)).toBe(false);
    expect(warns({ ...fan, additional_cooling_fan_speed: ['0'] })).toBe(false);
    // Sin aceleración por defecto no hay con qué restaurar tras los chevrons: no se toca la aceleración.
    expect(body({ ...fan, outer_wall_acceleration: '5000', default_acceleration: '0' }).filter((l) => l === 'M204 S5000')).toEqual([]);
  });

  it('si el archivo no cuadra, dice qué variable calculada lo explicaría, pero no genera', () => {
    // El archivo cuenta la cámara de un filamento que no imprime: la regla da 0 y el archivo, 65.
    const base = [';===== inicio de prueba =====', 'M140 S55', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', 'M83'];
    const config = { chamber_temperatures: ['0', '65'], machine_start_gcode: `${START_TEMPLATE}{if (overall_chamber_temperature >= 40)}\nM145 P1\n{else}\nM145 P0\n{endif}\n` };
    const load = (line: string) => () => loadTemplate(syntheticTemplate({ config, slicedStart: [...base, '', line, ''] }));
    expect(load('M145 P1')).toThrow(/Autocomprobación fallida.*Diagnóstico: la herramienta calcula mal «overall_chamber_temperature»; con overall_chamber_temperature = 65/);
    // Lo que ninguna variable explica: el error de siempre, sin diagnóstico.
    expect(load('M145 P7')).toThrow(/Autocomprobación fallida/);
    expect(load('M145 P7')).not.toThrow(/Diagnóstico/);
  });

  it('con varios filamentos usa el que imprimió la pieza de la plantilla', () => {
    // Dos filamentos; la pieza se laminó con el segundo (220 °C, cama 55). El primero es ASA a 100 °C de cama.
    const config = {
      filament_type: ['ASA', 'PLA'],
      filament_settings_id: ['ASA de prueba', 'PLA de prueba'],
      filament_vendor: ['Prueba', 'Prueba'],
      nozzle_temperature: ['270', '220'],
      nozzle_temperature_initial_layer: ['270', '220'],
      nozzle_temperature_range_low: ['240', '190'],
      nozzle_temperature_range_high: ['280', '240'],
      filament_max_volumetric_speed: ['18', '21'],
      fan_max_speed: ['35', '100'],
      filament_diameter: ['1.75', '1.75'],
      filament_density: ['1.05', '1.24'],
      textured_plate_temp: ['100', '55'],
      textured_plate_temp_initial_layer: ['100', '55'],
    };
    const tpl = loadTemplate(syntheticTemplate({ config, firstExtruder: 1 }));
    expect(tpl.filament).toBe(1);
    expect(tpl.material.name).toBe('PLA de prueba');
    expect(tpl.material.tempMax).toBe(240);
    // Si se supusiera el primer filamento, la plantilla no coincidiría y se rechazaría.
    expect(() => loadTemplate(syntheticTemplate({ config, firstExtruder: 0 }))).toThrow(/Autocomprobación fallida/);
  });

  it('con ajustes por variante de extrusor se queda con la variante en uso', () => {
    // Dos filamentos × dos variantes (Standard, High Flow), como guarda Bambu Studio 02.09.
    const config = {
      filament_type: ['ASA', 'PLA'],
      filament_settings_id: ['ASA de prueba', 'PLA de prueba'],
      filament_vendor: ['Prueba', 'Prueba'],
      filament_self_index: ['1', '1', '2', '2'],
      filament_extruder_variant: ['Direct Drive Standard', 'Direct Drive High Flow', 'Direct Drive Standard', 'Direct Drive High Flow'],
      nozzle_volume_type: ['Standard'],
      nozzle_temperature: ['270', '275', '220', '225'],
      nozzle_temperature_initial_layer: ['270', '275', '220', '225'],
      nozzle_temperature_range_low: ['240', '190'],
      nozzle_temperature_range_high: ['280', '240'],
      filament_max_volumetric_speed: ['18', '25', '21', '30'],
      fan_max_speed: ['35', '100'],
      filament_diameter: ['1.75', '1.75'],
      filament_density: ['1.05', '1.24'],
      textured_plate_temp: ['100', '55'],
      textured_plate_temp_initial_layer: ['100', '55'],
    };
    // Sin colapsar, el segundo elemento sería 275 °C (ASA High Flow) y la autocomprobación fallaría.
    const tpl = loadTemplate(syntheticTemplate({ config, firstExtruder: 1 }));
    expect(tpl.material.nozzleTemp).toBe(220);
    expect(tpl.material.maxVolumetric).toBe(21);
  });

  describe('dos boquillas: el reparto con el que se laminó', () => {
    // Dos filamentos; imprime el segundo. El proyecto (modo automático) guarda «1,1» y el laminado usó «1,2».
    // En el inicio, la T sale del reparto, como en el de la H2D: boquilla 2 -> T0.
    const start = `${START_TEMPLATE}M104 S200 T{filament_map[initial_no_support_filament_id] % 2}\n`;
    const two = (v: string) => [v, v];
    const config = {
      nozzle_diameter: two('0.4'),
      filament_type: two('PLA'),
      filament_settings_id: two('PLA de prueba'),
      filament_vendor: two('Prueba'),
      nozzle_temperature: two('220'),
      nozzle_temperature_initial_layer: two('220'),
      nozzle_temperature_range_low: two('190'),
      nozzle_temperature_range_high: two('240'),
      filament_max_volumetric_speed: two('21'),
      fan_max_speed: two('100'),
      filament_diameter: two('1.75'),
      filament_density: two('1.24'),
      textured_plate_temp: two('55'),
      textured_plate_temp_initial_layer: two('55'),
      extruder_type: two('Direct Drive'),
      nozzle_volume_type: two('Standard'),
      physical_extruder_map: ['1', '0'],
      filament_map: two('1'),
      machine_start_gcode: start,
    };
    const slicedStart = [';===== inicio de prueba =====', 'M140 S55', 'M104 S220', '', 'G29.1 Z-0.04', '', 'G29 A X100 Y100 I20 J20', 'M109 S220', 'M83', 'M104 S200 T0'];
    const nozzles = ['id="0" extruder_id="1" nozzle_diameter="0.4"', 'id="1" extruder_id="2" nozzle_diameter="0.4"'];
    const make = (o: SyntheticOpts = {}) =>
      syntheticTemplate({
        slicedStart,
        firstExtruder: 1,
        moreFilaments: [2],
        configBlock: ['; filament_map = 1,2', '; filament_volume_map = 0,0'],
        sliceMaps: '1 2',
        plateMaps: '1 2',
        filamentAttrs: { 1: ' group_id="0"', 2: ' group_id="1"' },
        nozzles,
        ...o,
        config: { ...config, ...o.config },
      });

    it('reproduce el inicio y la placa declara solo la boquilla que imprime', () => {
      const tpl = loadTemplate(make());
      expect(tpl.config.filament_map).toEqual(['1', '2']);
      const out = readEntries(generateBambu(tpl, { temps: [220] }).file!);
      expect(strFromU8(out['Metadata/plate_1.gcode'])).toContain('\nM104 S200 T0\n');
      const info = strFromU8(out['Metadata/slice_info.config']);
      expect(info).toContain('key="filament_maps" value="1 2"');
      expect(info.match(/<nozzle [^>]*>/g)).toEqual([`<nozzle ${nozzles[1]}/>`]);
      expect(JSON.parse(strFromU8(out['Metadata/plate_1.json'])).first_extruder).toBe(1);
    });

    it('el número de placa distingue la boquilla que imprime', () => {
      const one = { configBlock: ['; filament_map = 1,1', '; filament_volume_map = 0,0'], sliceMaps: '1 1', plateMaps: '1 1', filamentAttrs: { 1: ' group_id="0"', 2: ' group_id="0"' }, slicedStart: [...slicedStart.slice(0, -1), 'M104 S200 T1'] };
      const [first, second] = [make(one), make()].map((x) => generateBambu(loadTemplate(x), { temps: [220] }).plan);
      expect([first.head, second.head]).toEqual([1, 2]);
      expect(first.code).not.toBe(second.code);
      expect(generateBambu(loadTemplate(syntheticTemplate()), { temps: [220] }).plan.head).toBeUndefined();
    });

    it.each(['; nozzle_diameter = 0.4,0.6', '; nozzle_volume_type = Standard,High Flow'])('sin reparto en el archivo, también rechaza «%s»', (line) => {
      const o = { configBlock: [line], sliceMaps: undefined, plateMaps: undefined, slicedStart: [...slicedStart.slice(0, -1), 'M104 S200 T1'] };
      expect(() => loadTemplate(make(o))).toThrow(/no coinciden/);
    });

    it('acepta el mismo diámetro y tipo escritos en slice_info y en el G-code', () => {
      const o = { nozzles: [nozzles[0], 'id="1" extruder_id="2" nozzle_diameter="0.40" volume_type="Standard"'], configBlock: ['; filament_map = 1,2', '; nozzle_diameter = 0.40,0.4'] };
      expect(loadTemplate(make(o)).nozzle).toBe(0.4);
    });

    it('con group_id en slice_info, el cambio de capa usa la boquilla que imprime; sin él, rechaza', () => {
      const layer = '; layer num/total_layer_count: {layer_num+1}/[total_layer_count]\nM73 L{layer_num+1}\nM991 S0 P{layer_num}{if layer_num == 3}\nM106 P{current_nozzle_id} S10{endif}\n';
      const tpl = loadTemplate(make({ config: { layer_change_gcode: layer } }));
      expect(strFromU8(readEntries(generateBambu(tpl, { temps: [220] }).file!)['Metadata/plate_1.gcode'])).toContain('M106 P1 S10');
      expect(() => loadTemplate(make({ config: { layer_change_gcode: layer }, filamentAttrs: {}, nozzles: [] }))).toThrow(/más de una boquilla/);
    });

    it('rechaza si la boquilla que imprime es Bowden', () => {
      expect(() => loadTemplate(make({ config: { extruder_type: ['Direct Drive', 'Bowden'] } }))).toThrow(/Bowden/);
    });

    it.each<[string, SyntheticOpts]>([
      ['slice_info dice otra cosa', { sliceMaps: '1 1' }],
      ['model_settings dice otra cosa', { plateMaps: '2 2' }],
      ['falta en el G-code', { configBlock: [] }],
      ['longitud distinta', { configBlock: ['; filament_map = 2'], sliceMaps: '2', plateMaps: '2' }],
      ['boquilla 3', { configBlock: ['; filament_map = 1,3'], sliceMaps: '1 3', plateMaps: '1 3' }],
      ['repetido y distinto', { configBlock: ['; filament_map = 1,2', '; filament_map = 1,1'] }],
      ['la boquilla de slice_info es otra', { nozzles: ['id="1" extruder_id="1" nozzle_diameter="0.4"'] }],
      ['tipo de boquilla del filamento distinto', { configBlock: ['; filament_map = 1,2', '; filament_volume_map = 0,1'] }],
      ['reparto dinámico', { configBlock: ['; filament_map = 1,2', '; enable_filament_dynamic_map = 1'] }],
      ['tipo de la boquilla en slice_info distinto', { nozzles: [nozzles[0], `${nozzles[1]} volume_type="High Flow"`] }],
      ['diámetro de la boquilla en slice_info distinto', { nozzles: [nozzles[0], 'id="1" extruder_id="2" nozzle_diameter="0.6"'] }],
      ['diámetro del G-code distinto', { configBlock: ['; filament_map = 1,2', '; nozzle_diameter = 0.4,0.6'] }],
    ])('rechaza si no se puede saber: %s', (_name, o) => {
      expect(() => loadTemplate(make(o))).toThrow(/con qué boquilla se laminó/);
    });

    // Un valor por variante, [extrusor 1, extrusor 2]; los de máquina, dos por variante (normal, silencioso).
    const perNozzle = {
      print_extruder_id: ['1', '2'],
      print_extruder_variant: two('Direct Drive Standard'),
      printer_extruder_id: ['1', '2'],
      printer_extruder_variant: two('Direct Drive Standard'),
      default_acceleration: ['10000', '6000'],
      initial_layer_acceleration: ['500', '300'],
      outer_wall_acceleration: ['5000', '3000'],
      retraction_length: ['0.8', '1.2'],
      retraction_speed: ['30', '40'],
      z_hop: ['0.4', '0.6'],
      machine_max_speed_x: ['500', '500', '400', '200'],
    };

    it('con valores distintos por boquilla usa los de la que imprime', () => {
      const tpl = loadTemplate(make({ config: perNozzle }));
      expect(tpl.printer).toMatchObject({ accel: 6000, retraction: { '0.4': 1.2 }, retractSpeed: 40, zHop: 0.6, maxSpeedXY: 400 });
      expect(tpl.initialAccel).toBe(300);
      const g = strFromU8(readEntries(generateBambu(tpl, { temps: [220] }).file!)['Metadata/plate_1.gcode']);
      expect(g).toContain('M204 S3000');
      expect(g).not.toMatch(/M204 S(10000|5000|500)\n/);
    });

    it('con valores distintos y sin poder saber cuál corresponde, rechaza', () => {
      // Sin las listas de variantes.
      const { print_extruder_id: _a, ...sinLista } = perNozzle;
      expect(() => loadTemplate(make({ config: sinLista }))).toThrow(/valores distintos de "default_acceleration"/);
      // Sin ningún reparto en el archivo.
      expect(() => loadTemplate(make({ config: perNozzle, configBlock: [], sliceMaps: undefined, plateMaps: undefined, slicedStart: [...slicedStart.slice(0, -1), 'M104 S200 T1'] }))).toThrow(/valores distintos/);
      const otro = [nozzles[0], 'id="1" extruder_id="2" nozzle_diameter="0.6"'];
      expect(() => loadTemplate(make({ config: { nozzle_diameter: ['0.4', '0.6'] }, nozzles: otro }))).toThrow(/distinto diámetro/);
    });

    it.each([['M104 S250 T1 N0'], ['M109 T1 S250'], ['M620 S0A'], ['M621 S0A'], ['T0']])('rechaza «%s» en lo que se copia tal cual alrededor del inicio', (line) => {
      expect(() => loadTemplate(make({ afterStart: [line, 'M109 S250'] }))).toThrow(/otra boquilla/);
    });

    it('toma los ajustes de filamento de la variante de su boquilla', () => {
      const variants = {
        nozzle_volume_type: ['Standard', 'High Flow'],
        filament_self_index: ['1', '1', '2', '2'],
        filament_extruder_variant: ['Direct Drive Standard', 'Direct Drive High Flow', 'Direct Drive Standard', 'Direct Drive High Flow'],
        filament_max_volumetric_speed: ['18', '25', '21', '30'],
      };
      const block = ['; filament_map = 1,2', '; filament_volume_map = 0,1'];
      expect(loadTemplate(make({ config: variants, configBlock: block })).material.maxVolumetric).toBe(30);
      // La variante de su boquilla no está entre las del filamento.
      const sin = { ...variants, filament_extruder_variant: two('Direct Drive Standard').concat(two('Direct Drive Standard')) };
      expect(() => loadTemplate(make({ config: sin, configBlock: block }))).toThrow(/variante «Direct Drive High Flow»/);
    });

    it('H2D: 65 mm³/s solo si la boquilla que imprime es High Flow; si no, 40', () => {
      const load = (modelId: string, volumes: string[], map: string) => {
        const variants = volumes.map((v) => `Direct Drive ${v}`);
        const config = { nozzle_volume_type: volumes, filament_self_index: ['1', '2'], filament_extruder_variant: variants, filament_max_volumetric_speed: two('50'), machine_max_speed_x: ['1000'], machine_max_speed_y: ['1000'] };
        return loadTemplate(make({ modelId, config, configBlock: ['; filament_map = 1,2', `; filament_volume_map = ${map}`] }));
      };
      const hf = load('O1D', ['Standard', 'High Flow'], '0,1');
      expect(hf.printer.maxVolumetric).toBe(65);
      expect(load('O1D', ['High Flow', 'Standard'], '1,0').printer.maxVolumetric).toBe(40); // la High Flow es la otra
      expect(load('O1D', two('Standard'), '0,0').printer.maxVolumetric).toBe(40);
      expect(load('O1E', ['Standard', 'High Flow'], '0,1').printer.maxVolumetric).toBeNull(); // sin ficha leída
      const { plan, validation } = generateBambu(hf, { temps: [220], volFlows: [45, 60, 80] });
      expect(plan.volFlows).toEqual([45, 60, 65]);
      expect(validation.errors).toEqual([]);
    });

    it('retracción: el filamento anula a la máquina y nil toma el valor de la boquilla que imprime', () => {
      const machine = {
        printer_extruder_id: ['1', '2'],
        printer_extruder_variant: two('Direct Drive Standard'),
        retraction_length: ['0.8', '0.9'],
        retraction_speed: ['30', '40'],
        deretraction_speed: ['25', '35'],
        retract_restart_extra: two('0'),
        z_hop: ['0.4', '0.6'],
      };
      // Imprime el segundo filamento, en la boquilla 2.
      const nil = { filament_retraction_speed: ['10', 'nil'], filament_deretraction_speed: ['10', 'nil'], filament_z_hop: ['1', 'nil'] };
      expect(loadTemplate(make({ config: { ...machine, ...nil } })).printer).toMatchObject({ retraction: { '0.4': 0.9 }, retractSpeed: 40, deretractSpeed: 35, zHop: 0.6 });
      const own = { filament_retraction_length: ['nil', '0.5'], filament_retraction_speed: ['nil', '10'], filament_deretraction_speed: ['nil', '25'], filament_z_hop: ['nil', '0.2'] };
      expect(loadTemplate(make({ config: { ...machine, ...own } })).printer).toMatchObject({ retraction: { '0.4': 0.5 }, retractSpeed: 10, deretractSpeed: 25, zHop: 0.2 });
    });

    // PrintApply.cpp:1649-1662: la plantilla solo ve la del filamento si, resuelta, difiere del 0,8 de partida.
    it.each([
      ['anula a la máquina', '0.8', '0.4', '-0.4', 0.4],
      ['igual a 0,8: la plantilla ve la de máquina', '3', '0.8', '-3', 0.8],
      ['nil: la de máquina', '3', 'nil', '-3', 3],
      ['es 0,8 con dos filamentos cargados: manda', '3', '0.8', '-0.8', 0.8, 2],
    ])('retracción en la plantilla, filamento que %s', (_name, machine, filament, sliced, body, loaded = 1) => {
      const lines = [';===== inicio de prueba =====', `G1 E${sliced} F1800`];
      const tpl = loadTemplate(syntheticTemplate({
        config: { retraction_length: [machine], filament_type: Array(loaded).fill('PLA'), filament_retraction_length: Array(loaded).fill(filament), machine_start_gcode: `${lines[0]}\nG1 E{-retraction_length[initial_extruder]} F1800\n` },
        slicedStart: lines,
      }));
      expect(tpl.printer.retraction['0.4']).toBe(body);
    });

    // Relaminado en la misma sesión de la ventana: la plantilla vuelve a ver la de máquina (SIN VERIFICAR en la ventana).
    it('retracción en la plantilla: vale la del filamento o la de máquina, y la placa escribe la del archivo', () => {
      const config = { retraction_length: ['0.8'], filament_retraction_length: ['0.4'], machine_start_gcode: ';===== inicio de prueba =====\nG1 E{-retraction_length[initial_extruder]} F1800\n' };
      const make = (e: string) => syntheticTemplate({ config, slicedStart: [';===== inicio de prueba =====', `G1 E${e} F1800`] });
      for (const e of ['-0.4', '-0.8']) {
        const tpl = loadTemplate(make(e));
        expect(tpl.printer.retraction['0.4']).toBe(0.4);
        const g = strFromU8(readEntries(generateBambu(tpl, { temps: [220] }).file!)['Metadata/plate_1.gcode']).split('\n');
        expect(g[g.indexOf(';===== inicio de prueba =====') + 1]).toBe(`G1 E${e} F1800`);
      }
      expect(() => loadTemplate(make('-0.6'))).toThrow(/Autocomprobación fallida.*E-0\.6/);
    });

    it('retracción: el valor del filamento es el de la variante de su boquilla', () => {
      const config = {
        nozzle_volume_type: ['Standard', 'High Flow'],
        filament_self_index: ['1', '1', '2', '2'],
        filament_extruder_variant: ['Direct Drive Standard', 'Direct Drive High Flow', 'Direct Drive Standard', 'Direct Drive High Flow'],
        filament_retraction_speed: ['11', '12', '13', '14'],
      };
      expect(loadTemplate(make({ config, configBlock: ['; filament_map = 1,2', '; filament_volume_map = 0,1'] })).printer.retractSpeed).toBe(14);
    });

    // Boquilla 2 High Flow: los valores que se leen tienen que ser los de esa variante.
    const std = 'Direct Drive Standard';
    const hf = 'Direct Drive High Flow';
    it.each<[string, Record<string, unknown>]>([
      ['una entrada por filamento', { filament_self_index: ['1', '2'], filament_extruder_variant: [std, std] }],
      ['sin filament_self_index', { filament_extruder_variant: [std, std] }],
      ['filamento anterior sin entradas', { filament_self_index: ['2', '2', '2'], filament_extruder_variant: [std, std, std] }],
      ['filamento anterior sin entradas, con la variante presente', { filament_self_index: ['2', '2', '2'], filament_extruder_variant: [hf, std, std] }],
      ['la variante está en la posición de otro filamento', { filament_self_index: ['2', '1'], filament_extruder_variant: [hf, std] }],
      ['sin listas de variantes', {}],
    ])('rechaza los ajustes de otra variante: %s', (_name, lists) => {
      const o = { config: { nozzle_volume_type: ['Standard', 'High Flow'], ...lists }, configBlock: ['; filament_map = 1,2', '; filament_volume_map = 0,1'] };
      expect(() => loadTemplate(make(o))).toThrow(/ajustes del filamento/);
    });

    it('acepta una entrada por filamento si es la de su variante', () => {
      const config = { nozzle_volume_type: ['Standard', 'High Flow'], filament_self_index: ['1', '2'], filament_extruder_variant: [std, hf] };
      expect(loadTemplate(make({ config, configBlock: ['; filament_map = 1,2', '; filament_volume_map = 0,1'] })).material.maxVolumetric).toBe(21);
    });
  });

  describe('una boquilla con dos variantes (Standard, High Flow)', () => {
    const rows = (std: string, hf: string) => [std, hf];
    const config = {
      nozzle_volume_type: ['High Flow'],
      printer_extruder_id: rows('1', '1'),
      printer_extruder_variant: rows('Direct Drive Standard', 'Direct Drive High Flow'),
      retraction_speed: rows('30', '18'),
      deretraction_speed: rows('30', '12'),
      retract_restart_extra: rows('0', '0'),
    };
    const load = (o: Record<string, unknown> = {}) => loadTemplate(syntheticTemplate({ config: { ...config, ...o } }));

    it('usa la fila de la variante seleccionada', () => {
      expect(load().printer).toMatchObject({ retractSpeed: 18, deretractSpeed: 12 });
      expect(load({ nozzle_volume_type: ['Standard'] }).printer).toMatchObject({ retractSpeed: 30, deretractSpeed: 30 });
    });

    it('el extra al desretraer se mira en esa fila', () => {
      expect(() => load({ retract_restart_extra: rows('0', '0.2') })).toThrow(/retract_restart_extra/);
      expect(load({ retract_restart_extra: rows('0.2', '0') }).printer.retractSpeed).toBe(18);
    });

    it('las plantillas leen la fila de esa variante, no la primera', () => {
      const o = {
        config: { ...config, print_extruder_id: rows('1', '1'), print_extruder_variant: config.printer_extruder_variant, outer_wall_acceleration: rows('5000', '3000'), machine_start_gcode: `${START_TEMPLATE}M204 S[outer_wall_acceleration]\n` },
        slicedStart: [...SLICED_START, 'M204 S3000'],
      };
      expect(loadTemplate(syntheticTemplate(o)).config.outer_wall_acceleration).toEqual(['3000']);
      expect(() => loadTemplate(syntheticTemplate({ ...o, slicedStart: [...SLICED_START, 'M204 S5000'] }))).toThrow(/Autocomprobación/);
    });

    it('la aceleración de la torre es la de esa fila', () => {
      const tpl = load({ print_extruder_id: rows('1', '1'), print_extruder_variant: config.printer_extruder_variant, inner_wall_acceleration: rows('7000', '4000') });
      expect(tpl.config.inner_wall_acceleration).toEqual(['4000']);
    });

    it('sin saber qué fila es y con filas distintas, rechaza', () => {
      expect(() => load({ printer_extruder_id: undefined })).toThrow(/valores distintos de "retraction_speed"/);
    });
  });

  describe('retracción y salto del filamento', () => {
    const load = (config: Record<string, unknown>) => loadTemplate(syntheticTemplate({ config }));

    it('la placa retrae, desretrae y salta con los del filamento, también en la torre', () => {
      const tpl = load({ filament_retraction_length: ['0.5'], filament_retraction_speed: ['10'], filament_deretraction_speed: ['25'], filament_z_hop: ['0.2'] });
      for (const tests of [undefined, ['retract'] as const]) {
        const r = generateBambu(tpl, { temps: [220], ...(tests ? { tests: [...tests] } : {}) });
        expect(r.validation.errors).toEqual([]);
        expect(retractSpeeds(r.validation.segments)).toEqual({ retract: [10], unretract: [25] });
      }
      expect(tpl.printer.zHop).toBe(0.2);
    });

    it('nil no anula; redondea como el laminador y desretracción 0 es la de retracción', () => {
      const nil = ['filament_retraction_length', 'filament_retraction_speed', 'filament_deretraction_speed', 'filament_z_hop', 'filament_retract_restart_extra'];
      expect(load(Object.fromEntries(nil.map((k) => [k, ['nil']]))).printer).toMatchObject({ retraction: { '0.4': 0.8 }, retractSpeed: 30, deretractSpeed: 30, zHop: 0.4 });
      expect(load({ filament_retraction_speed: ['10.5'], filament_deretraction_speed: ['0'] }).printer).toMatchObject({ retractSpeed: 11, deretractSpeed: 11 });
    });

    it.each<[string, Record<string, unknown>, RegExp]>([
      ['valor ilegible', { filament_retraction_speed: ['rapido'] }, /filament_retraction_speed/],
      ['velocidad 0', { filament_retraction_speed: ['0'] }, /mayor que 0/],
      ['no se sabe cuál es el del filamento', { filament_z_hop: ['0.2', '0.4'] }, /corresponde al filamento/],
      ['extra al desretraer del filamento', { filament_retract_restart_extra: ['0.1'] }, /retract_restart_extra/],
      ['extra al desretraer de la máquina', { retract_restart_extra: ['-0.1'] }, /retract_restart_extra/],
    ])('rechaza: %s', (_name, config, why) => {
      expect(() => load(config)).toThrow(why);
    });

    it('el validador bloquea una placa que retraiga más rápido que el perfil', () => {
      const tpl = load({});
      const r = generateBambu(tpl, { temps: [220] });
      const slow = validateGcode(r.gcode, { printer: { ...tpl.printer, retractSpeed: 10, deretractSpeed: 10 }, material: tpl.material, firstLayerH: r.plan.firstLayerH, safeStartZ: SAFE_Z });
      expect(slow.errors.map((e) => e.code)).toContain('retract-speed');
    });
  });

  it('no copia movimientos de la pieza original ni filamentos que no imprime', () => {
    const tpl = loadTemplate(syntheticTemplate({ afterStart: ['G1 Z.6 F30000', 'G1 X100 Y100 F3000'] }));
    expect(tpl.postStart).toEqual(['; MACHINE_START_GCODE_END', '; filament start gcode', 'M106 S0']);
    // Pieza original a dos colores: en slice_info solo debe quedar el filamento que imprime.
    const info = strFromU8(tpl.entries['Metadata/slice_info.config']).replace(/( *)(<filament id="1"[^\n]*)/, '$1$2\n$1<filament id="2" type="ASA" color="#000000" used_m="1" used_g="1" />');
    tpl.entries['Metadata/slice_info.config'] = strToU8(info);
    const r = generateBambu(tpl, { temps: [220] });
    const out = strFromU8(readEntries(r.file!)['Metadata/slice_info.config']);
    expect(out.match(/<filament /g)).toHaveLength(1);
    expect(out).toContain('<filament id="1"');
    // El K por defecto se avisa: la plantilla sintética no trae uno activado.
    expect(r.warnings.map((w) => w.code)).toContain('default-k');
  });

  it('acepta un modelo que no conoce, leyendo sus medidas del archivo', () => {
    // Doble boquilla inventada: la cama útil es la zona común a los dos extrusores.
    const config = {
      printer_model: 'Modelo nuevo',
      printable_area: ['0x0', '300x0', '300x200', '0x200'],
      extruder_printable_area: ['0x0,280x0,280x200,0x200', '20x0,300x0,300x200,20x200'],
      printable_height: '220',
      extruder_printable_height: ['210', '220'],
      bed_exclude_area: [],
      filament_retraction_length: ['0.5'],
    };
    const tpl = loadTemplate(syntheticTemplate({ modelId: 'XX-1', config }));
    expect(tpl.printer).toMatchObject({
      id: 'xx-1',
      name: 'Modelo nuevo',
      bed: { x0: 20, y0: 0, x1: 280, y1: 200 },
      maxZ: 210,
      exclude: [],
      retraction: { '0.4': 0.5 }, // la del filamento manda sobre la de la máquina
      maxNozzleTemp: null, // sin ficha: el límite queda sin verificar
    });
    const r = generateBambu(tpl, {});
    expect(r.validation.errors).toEqual([]);
    expect(r.warnings.map((w) => w.code)).toContain('nozzle-limit-unverified');
    const L = r.plan.layout;
    expect(L.origin.x).toBeGreaterThanOrEqual(25);
    expect(L.origin.x + L.width).toBeLessThanOrEqual(275);
  });

  it('X1E (C13): límites de Bambu Studio; un filamento cuyo mínimo supera su máximo se rechaza con su motivo', () => {
    const tpl = loadTemplate(syntheticTemplate({ modelId: 'C13' }));
    expect(tpl.printer).toMatchObject({ maxNozzleTemp: 320, maxBedTemp: 110, maxVolumetric: null });
    expect(generateBambu(tpl, {}).validation.errors).toEqual([]);
    const cold = loadTemplate(syntheticTemplate({ modelId: 'C13', config: { nozzle_temperature_range_low: ['330'], nozzle_temperature_range_high: ['350'] } }));
    expect(() => generateBambu(cold, {})).toThrow(/330 °C.*320 °C/);
  });

  it.each([['BL-P001', 110, []], ['BL-P001', 120, ['bed-temp']], ['BL-P002', 110, []], ['BL-P002', 120, ['bed-temp']]] as const)('%s con la cama a %i °C: errores %j (tope de 110: X1 Carbon a 220 V, y el X1 por prudencia)', (modelId, bed, codes) => {
    const tpl = loadTemplate(syntheticTemplate({
      modelId,
      slicedStart: SLICED_START.map((l) => (l === 'M140 S55' ? `M140 S${bed}` : l)),
      config: { textured_plate_temp: [String(bed)], textured_plate_temp_initial_layer: [String(bed)] },
    }));
    expect([...new Set(generateBambu(tpl, {}).validation.errors.map((e) => e.code))]).toEqual(codes);
  });

  // Cifras copiadas de docs/FUENTES.md y docs/INVESTIGACION.md §5.4: una errata en la tabla de límites tiene que romper esto.
  it.each([
    ['BL-P001', 300, 110, 32],
    ['N1', 300, 80, 28],
    ['N2S', 300, 100, 28],
    ['O1D', 350, 120, 40],
    ['C13', 320, 110, null],
    ['C12', 300, 100, null],
    ['C11', 300, 100, null],
    ['BL-P002', 300, 110, null],
    ['N11', 300, 110, null],
    ['N7', 300, 110, null],
    ['N6', 300, 120, null],
  ] as const)('límites de %s: boquilla %s, cama %s, caudal %s', (modelId, maxNozzleTemp, maxBedTemp, maxVolumetric) => {
    expect(loadTemplate(syntheticTemplate({ modelId })).printer).toMatchObject({ maxNozzleTemp, maxBedTemp, maxVolumetric });
  });

  it('un printer_model_id que coincide con una clave heredada (constructor, __proto__) no trae límites', () => {
    for (const modelId of ['constructor', '__proto__', 'toString']) {
      const tpl = loadTemplate(syntheticTemplate({ modelId }));
      expect(tpl.printer, modelId).toMatchObject({ maxNozzleTemp: null, maxBedTemp: null, maxVolumetric: null });
      expect(() => generateBambu(tpl, { temps: [2600] }), modelId).toThrow(PlanError);
    }
  });

  it('rechaza plantillas sin medidas de impresora o con variables desconocidas', () => {
    expect(() => loadTemplate(syntheticTemplate({ config: { printable_area: [] } }))).toThrow(/printable_area/);
    expect(() => loadTemplate(syntheticTemplate({ config: { nozzle_height: undefined } }))).toThrow(/nozzle_height/);
    expect(() => loadTemplate(syntheticTemplate({ config: { machine_start_gcode: 'M104 S{variable_rara}\n' } }))).toThrow(/Variable desconocida/);
  });

  it('rechaza al cargar un plate_1.json ausente o ilegible, que la generación necesita', () => {
    const with_ = (plate: string | null) => {
      const e = readEntries(syntheticTemplate());
      if (plate === null) delete e['Metadata/plate_1.json'];
      else e['Metadata/plate_1.json'] = strToU8(plate);
      return zipSync(e);
    };
    expect(() => loadTemplate(with_(null))).toThrow(/plate_1\.json/);
    expect(() => loadTemplate(with_('{roto'))).toThrow(/plate_1\.json/);
    expect(() => loadTemplate(with_('[]'))).toThrow(/plate_1\.json/);
  });

  it('rechaza al cargar una plantilla sin densidad del filamento: el peso de slice_info no se inventa', () => {
    expect(() => loadTemplate(syntheticTemplate({ config: { filament_density: undefined } }))).toThrow(/filament_density/);
    expect(() => loadTemplate(syntheticTemplate({ config: { filament_density: [''] } }))).toThrow(/filament_density/);
  });

  it('genera un .gcode.3mf con el inicio y el fin recalculados para nuestra geometría', () => {
    const tpl = loadTemplate(syntheticTemplate());
    const r = generateBambu(tpl, { temps: [220, 210] });
    expect(r.validation.errors).toEqual([]);
    expect(r.file).not.toBeNull();
    const L = r.plan.layout;
    const lines = r.gcode.split('\n');

    // Zona de nivelado = caja de todo lo impreso + 2 mm, recortada a la cama.
    const F = plateFootprint(r.plan);
    const bed = tpl.printer.bed;
    const g29 = lines.find((l) => l.startsWith('G29 A'))!;
    const m = /X([\d.]+) Y([\d.]+) I([\d.]+) J([\d.]+)/.exec(g29)!.slice(1).map(Number);
    expect(m[0]).toBeCloseTo(Math.max(bed.x0, F.x0 - 2), 2);
    expect(m[1]).toBeCloseTo(Math.max(bed.y0, F.y0 - 2), 2);
    expect(m[2]).toBeCloseTo(Math.min(bed.x1, F.x1 + 2) - Math.max(bed.x0, F.x0 - 2), 2);
    expect(m[3]).toBeCloseTo(Math.min(bed.y1, F.y1 + 2) - Math.max(bed.y0, F.y0 - 2), 2);

    // El final sube respecto a NUESTRA altura, no a la del cubo de la plantilla (20,5).
    // La altura impresa es la de lo más alto (una torre); el máximo del validador suma además el salto de desplazamiento.
    const top = Math.max(...r.legend.towers.map((t) => t.zTo));
    expect(lines).toContain(`G1 Z${top + 0.5} F900`);
    expect(lines).not.toContain('G1 Z20.5 F900');

    // Marcadores y orden.
    const at = (s: string) => lines.indexOf(s);
    expect(at('; HEADER_BLOCK_START')).toBe(0);
    expect(at('; CONFIG_BLOCK_START')).toBeGreaterThan(at('; HEADER_BLOCK_END'));
    expect(at('; EXECUTABLE_BLOCK_START')).toBeGreaterThan(at('; CONFIG_BLOCK_END'));
    expect(at('; MACHINE_START_GCODE_END')).toBeLessThan(at('; CALIB_BODY_START'));
    expect(at('; MACHINE_END_GCODE_START')).toBeGreaterThan(at('; CALIB_BODY_END'));
    expect(lines[lines.length - 2]).toBe('; EXECUTABLE_BLOCK_END');

    // Capas: numeradas de 1 a N, con su M73 L y M991.
    const total = lines.filter((l) => l === '; CHANGE_LAYER').length;
    expect(lines).toContain(`; total layer number: ${total}`);
    expect(lines).toContain(`; layer num/total_layer_count: ${total}/${total}`);
    expect(lines).toContain(`M991 S0 P${total - 1}`);
    expect(lines.filter((l) => /^M73 L\d+$/.test(l))).toHaveLength(total);

    // Progreso: empieza en 0, no decrece y termina en 100.
    const p = lines.filter((l) => /^M73 P\d+ R\d+$/.test(l)).map((l) => Number(/P(\d+)/.exec(l)![1]));
    expect(p[0]).toBe(0);
    expect(p[p.length - 1]).toBe(100);
    for (let i = 1; i < p.length; i++) expect(p[i]).toBeGreaterThanOrEqual(p[i - 1]);
    expect(r.gcode).not.toContain('@@');
    expect(r.gcode).not.toContain(';@M73@');

    // Cada elemento lleva su tipo de trazo; sin él, Bambu Studio lo dibuja todo plano.
    for (const f of ['Outer wall', 'Internal solid infill', 'Inner wall']) expect(lines).toContain(`; FEATURE: ${f}`);
    expect(lines.indexOf('; FEATURE: Outer wall')).toBeGreaterThan(at('; CALIB_BODY_START'));

    // Órdenes de ventilador y aceleración con la forma vista en el G-code real.
    expect(lines).toContain('M204 S500');
    expect(lines).toContain('M204 S10000');
    expect(lines).toContain('M106 S255');
    expect(lines).not.toContain('M107');
  });

  it('el archivo empaquetado es coherente: estructura, MD5 y metadatos', () => {
    const tpl = loadTemplate(syntheticTemplate());
    const r = generateBambu(tpl, { temps: [220] });
    const v = verifyFile(r.file!, tpl.printer, tpl.material, r.plan.firstLayerH);
    expect(v.structure).toEqual([]);
    expect(v.md5Ok).toBe(true);
    expect(v.validation.ok).toBe(true);

    const e = readEntries(r.file!);
    expect(strFromU8(e['Metadata/plate_1.gcode.md5'])).toBe(r.md5);
    expect(strFromU8(e['Metadata/plate_1.gcode'])).toBe(r.gcode);
    const info = strFromU8(e['Metadata/slice_info.config']);
    expect(info).toContain('key="printer_model_id" value="BL-P001"');
    // Un único objeto, el nuestro, y el tiempo de primera capa recalculado (no el 33 de la plantilla).
    expect(info.match(/<object /g)).toHaveLength(1);
    expect(info).toContain('name="placa de calibracion"');
    expect(info).not.toContain('name="cubo"');
    expect(info).toMatch(/key="first_layer_time" value="\d+\.\d{6}"/);
    expect(info).not.toContain('key="first_layer_time" value="33"');
    expect(info).not.toContain('<warning');
    expect(info).not.toContain('value="120"');
    expect(info).toMatch(/layer_ranges="0 \d+"/);
    const plate = JSON.parse(strFromU8(e['Metadata/plate_1.json']));
    expect(plate.bed_type).toBe('textured_plate');
    expect(plate.bbox_all[0]).toBeCloseTo(r.plan.layout.origin.x, 3);
    expect(plate.bbox_objects).toHaveLength(1);
    // La configuración de la plantilla se conserva tal cual.
    expect(strFromU8(e['Metadata/project_settings.config'])).toBe(strFromU8(readEntries(syntheticTemplate())['Metadata/project_settings.config']));
    // Miniatura regenerada (PNG válido), no la de la plantilla.
    expect([...e['Metadata/plate_1.png'].subarray(1, 4)]).toEqual([80, 78, 71]);
  });

  it('el mismo contenido produce exactamente el mismo archivo', () => {
    const a = generateBambu(loadTemplate(syntheticTemplate()), { temps: [220] });
    const b = generateBambu(loadTemplate(syntheticTemplate()), { temps: [220] });
    expect(createHash('sha256').update(a.file!).digest('hex')).toBe(createHash('sha256').update(b.file!).digest('hex'));
  });

  it('bloquea el archivo si el final de máquina bajaría contra lo impreso', () => {
    const end = [';===== fin peligroso =====', 'G1 Z{max_layer_z - 30} F900', 'M104 S0', ''].join('\n');
    const tpl = loadTemplate(syntheticTemplate({ endTemplate: end }));
    const r = generateBambu(tpl, {});
    expect(r.validation.ok).toBe(false);
    expect(r.validation.errors.map((e) => e.code)).toContain('end-z-below-print');
    expect(r.file).toBeNull();
  });

  it('rechaza una plantilla cuyo final de máquina no se reproduce línea a línea', () => {
    const slicedEnd = [';===== fin de prueba =====', 'G1 Z20.5 F900', '', 'G1 Z120 F600', '', 'M104 S5'];
    expect(() => loadTemplate(syntheticTemplate({ slicedEnd }))).toThrow(/Autocomprobación fallida.*final/s);
  });

  it('rechaza sin colgarse una boquilla de 0 o vacía y un número de capas absurdo', () => {
    const t0 = Date.now();
    for (const nozzle_diameter of [['0'], [''], ['5']]) expect(() => loadTemplate(syntheticTemplate({ config: { nozzle_diameter } }))).toThrow(Gcode3mfError);
    expect(() => loadTemplate(syntheticTemplate({ config: { printable_height: '1000000000' } }))).toThrow(/demasiadas capas/);
    expect(Date.now() - t0).toBeLessThan(5000);
  });

  it('un valor vacío no se lee como 0', () => {
    expect(() => loadTemplate(syntheticTemplate({ config: { nozzle_temperature_range_low: [''] } }))).toThrow(Gcode3mfError);
  });
});

/*
 * Pruebas con archivos REALES del usuario. No se suben al repositorio (fixtures/private):
 * se ejecutan con los .gcode.3mf que haya en esa carpeta. Procedimiento en docs/VALIDACION.md.
 */
const PRIVATE = join(import.meta.dirname, '..', '..', 'fixtures', 'private');
const realFiles = existsSync(PRIVATE) ? readdirSync(PRIVATE).filter((f) => f.endsWith('.gcode.3mf')) : [];

describe.skipIf(realFiles.length === 0)('modo plantilla (archivos reales)', () => {
  it.each(realFiles)('%s: el intérprete reproduce su inicio y su final, y genera un archivo válido', (name) => {
    const tpl = loadTemplate(new Uint8Array(readFileSync(join(PRIVATE, name))));
    expect(tpl.check.startLines).toBeGreaterThan(200);
    expect(tpl.check.endLines).toBeGreaterThan(40);
    expect(tpl.check.md5Ok).toBe(true);

    const r = generateBambu(tpl, {});
    expect(r.validation.errors).toEqual([]);
    const v = verifyFile(r.file!, tpl.printer, tpl.material, r.plan.firstLayerH);
    expect(v.structure).toEqual([]);
    expect(v.md5Ok).toBe(true);
    // Ningún número mal calculado, ni en el G-code ni en los metadatos (un "NaN" en la duración
    // hizo que la nube de Bambu rechazara el envío con HTTP 400).
    expect(r.gcode).not.toMatch(/NaN|Infinity/);
    const e = readEntries(r.file!);
    expect(strFromU8(e['Metadata/slice_info.config'])).not.toMatch(/NaN|Infinity/);
    expect(strFromU8(e['Metadata/slice_info.config'])).toMatch(/key="prediction" value="[1-9]\d*"/);
    expect(strFromU8(e['Metadata/plate_1.json'])).not.toMatch(/NaN|null/);
    // Que el final de máquina no baje contra la torre lo comprueba el validador (end-z-below-print),
    // ya incluido en `errors`; cada modelo escribe esa subida de una forma distinta.
    expect(v.validation.ok).toBe(true);
  });
});

describe('detalles del intérprete que dependen del laminador', () => {
  const ctx: Context = new Map([['w', { k: 'b', v: false }], ['t', { k: 'b', v: true }], ['n', int(3)]]);
  it('un booleano en la forma antigua [var] sale «1» o «0»; en {expr}, «true» o «false»', () => {
    expect(expandTemplate('[w] [t] [n]', ctx)).toBe('0 1 3');
    expect(expandTemplate('{w} {t}', ctx)).toBe('false true');
  });
  it('rechaza las construcciones de regex que boost lee distinto que JavaScript', () => {
    const c: Context = new Map([['s', str('PLA')]]);
    expect(evalExpression('s =~ /PLA|PETG/', c)).toEqual({ k: 'b', v: true });
    for (const re of ['[[:alpha:]]+', '\\APLA', 'PLA\\z', '(?i)pla', '\\<PLA\\>', '\\p{L}+', 'a\\x{31}', '\\N', '\\X'])
      expect(() => evalExpression(`s =~ /${re}/`, c), re).toThrow(/no admitida/);
  });
});

it('solo torre y sin torre con la plantilla de .gcode.3mf', () => {
  const tpl = loadTemplate(syntheticTemplate());
  for (const tests of [['retract'], ['flow']] as const) checkTemplatePlate(generateBambu(tpl, { tests: [...tests] }), '; CHANGE_LAYER');
});

it('outer_wall_volumetric_speed redondea en float de 32 bits en cada paso, como Bambu Studio', () => {
  // X1 0.6 «0.30mm Standard»: el laminado escribe D499.213 y F5556.2; en double (o redondeando solo al final), 499.212 y 5556.19.
  const f = (speed: string, fmax: string, expr: string): string => {
    const c = { outer_wall_speed: [speed], layer_height: '0.3', nozzle_diameter: ['0.6'], filament_max_volumetric_speed: [fmax], outer_wall_line_width: '0.62' };
    const ctx: Context = new Map();
    derivedStatic(c, ctx, 0, [0]);
    return expandTemplate(expr, ctx);
  };
  expect(f('120', '21', '{outer_wall_volumetric_speed/(1.75*1.75/4*3.14)*60}')).toBe('499.213');
  expect(f('150', '29', '{outer_wall_volumetric_speed/(0.3*0.9) * 60}')).toBe('5556.2');
});
