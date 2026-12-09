import { describe, expect, it } from 'vitest';
import { MATERIALS, PRINTERS } from '../src/data.ts';
import { validateGcode } from '../src/validate.ts';

const ctx = { printer: PRINTERS.x1c, material: MATERIALS.pla, firstLayerH: 0.2, safeStartZ: 3 };

/** Cuerpo mínimo correcto al que se le inyectan líneas. */
const wrap = (body: string[], pre: string[] = ['M104 S220']) =>
  ['G90', 'M83', ...pre, '; CALIB_BODY_START', 'G1 Z3 F720', 'G1 X50 Y50 F15000', 'G1 Z0.2 F720', ...body, '; CALIB_BODY_END'].join('\n');

const codes = (g: string, c = ctx) => validateGcode(g, c).errors.map((e) => e.code);

describe('validador de seguridad', () => {
  it('acepta un cuerpo correcto', () => {
    const r = validateGcode(wrap(['G1 X60 Y50 E0.4 F2400', 'G1 E-0.8 F1800', 'G1 Z0.6 F720', 'G1 X80 Y50 F15000', 'G1 Z0.2 F720', 'G1 E0.8 F1800', 'G1 X90 Y50 E0.4 F2400']), ctx);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.stats.filamentMm).toBeCloseTo(0.8, 6);
    expect(r.stats.bbox).toEqual({ x0: 50, y0: 50, x1: 90, y1: 50 });
  });

  it('bloquea un movimiento fuera del área imprimible', () => {
    expect(codes(wrap(['G1 X300 Y50 E1 F2400']))).toContain('out-of-bed');
    expect(codes(wrap(['G1 X50 Y-1 F15000']))).toContain('out-of-bed');
  });

  it('bloquea entrar en una zona excluida o cruzarla', () => {
    expect(codes(wrap(['G1 Z3', 'G1 X10 Y10 F15000']))).toContain('exclude-zone');
    // De (30,10) a (5,40): atraviesa la esquina 18×28 aunque los extremos queden fuera.
    expect(codes(wrap(['G1 Z3', 'G1 X30 Y10 F15000', 'G1 X5 Y40']))).toContain('exclude-zone');
  });

  it('bloquea Z por debajo de la primera capa y por encima de la altura imprimible', () => {
    expect(codes(wrap(['G1 Z0.1 F720']))).toContain('z-too-low');
    expect(codes(wrap(['G1 Z251 F720']))).toContain('z-too-high');
  });

  it('bloquea un desplazamiento que atraviesa algo ya impreso', () => {
    const body = [
      'G1 Z1 F720',
      'G1 X60 Y50 E0.4 F2400', // pieza de 1 mm de alto entre x=50 y x=60
      'G1 E-0.8 F1800',
      'G1 Z3 F720',
      'G1 X55 Y40 F15000',
      'G1 Z0.2 F720', // baja a 0,2 al lado
      'G1 X55 Y60 F15000', // y cruza la pieza a 0,2
    ];
    expect(codes(wrap([...body, 'G1 E0.8 F1800']))).toContain('collision');
  });

  it('admite pasar a la misma altura que lo recién impreso', () => {
    const body = ['G1 X60 Y50 E0.4 F2400', 'G1 X55 Y50 F15000', 'G1 X55 Y60 E0.4 F2400'];
    expect(codes(wrap(body))).toEqual([]);
  });

  it('bloquea bajar en Z sobre material impreso', () => {
    const body = ['G1 Z1 F720', 'G1 X60 Y50 E0.4 F2400', 'G1 Z0.2 F720'];
    expect(codes(wrap(body))).toContain('collision');
  });

  it('bloquea temperaturas por encima del máximo del modelo', () => {
    expect(codes(wrap([], ['M104 S310']))).toContain('nozzle-temp');
    expect(codes(wrap([], ['M104 S220', 'M140 S130']))).toContain('bed-temp');
    expect(codes(wrap(['M109 S305']))).toContain('nozzle-temp');
  });

  it('bloquea extruir por debajo de la temperatura mínima del material', () => {
    expect(codes(wrap(['G1 X60 Y50 E0.4 F2400'], ['M104 S150']))).toContain('cold-extrusion');
    expect(codes(wrap(['G1 X60 Y50 E0.4 F2400'], []))).toContain('cold-extrusion');
  });

  it('bloquea retracciones que no cuadran', () => {
    expect(codes(wrap(['G1 E-0.8 F1800']))).toContain('retract-unbalanced');
    expect(codes(wrap(['G1 E-0.8 F1800', 'G1 X60 Y50 E0.4 F2400', 'G1 E0.8 F1800']))).toContain('extrude-retracted');
    expect(codes(wrap(['G1 E-0.5 F1800', 'G1 E0.8 F1800']))).toContain('unretract-excess');
  });

  // Cada regla, sola: el G-code salta exactamente con su código (apagar una regla tiene que romper su fila).
  const bare = (body: string[], head = ['G90', 'M83', 'M104 S220']) => [...head, '; CALIB_BODY_START', ...body, '; CALIB_BODY_END'].join('\n');
  it.each([
    ['g92-xyz', wrap(['G92 X0 Y0'])],
    ['negative-e-move', wrap(['G1 X60 Y50 E-0.8 F2400'])],
    ['no-feedrate', bare(['G1 Z3', 'G1 X50 Y50'])],
    ['extrude-unknown-pos', bare(['G1 Z3 F720', 'G1 X50 Y50 E1 F2400'])],
    ['exclude-zone', bare(['G1 Z3 F720', 'G1 X10 Y10 F15000'])],
    ['extrude-z-change', wrap(['G1 X60 Y50 Z0.4 E0.4 F2400'])],
    ['absolute-e', bare(['G1 Z3 F720', 'G1 X50 Y50 F15000', 'G1 Z0.2 F720', 'G1 X60 Y50 E0.4 F2400'], ['G90', 'M104 S220'])],
  ])('regla %s', (code, g) => {
    expect(codes(g)).toEqual([code]);
  });

  it('bloquea un movimiento solo en Z que extruye o retrae', () => {
    expect(codes(wrap(['G1 X60 Y50 E0.4 F2400', 'G1 Z0.6 E50 F720']))).toContain('z-with-e');
    expect(codes(wrap(['G1 X60 Y50 E0.4 F2400', 'G1 Z0.6 E-5 F720']))).toContain('z-with-e');
    expect(codes(wrap(['G1 X60 Y50 E0.4 F2400', 'G1 Z0.6 F720']))).toEqual([]);
  });

  it('bloquea velocidad o caudal por encima de los límites del modelo', () => {
    expect(codes(wrap(['G1 X60 Y50 F36000']))).toContain('speed-xy'); // 600 mm/s > 500
    expect(codes(wrap(['G1 Z5 F3000']))).toContain('speed-z'); // 50 mm/s > 20
    // 10 mm con E=2 a 200 mm/s -> 2×2,405/10×200 = 96 mm³/s > 32
    expect(codes(wrap(['G1 X60 Y50 E2 F12000']))).toContain('volumetric');
  });

  it('bloquea modos relativos/absolutos incoherentes y el homing dentro del cuerpo', () => {
    expect(codes(wrap(['G91']))).toContain('relative-xyz');
    expect(codes(wrap(['M82']))).toContain('absolute-e');
    expect(codes(wrap(['G28']))).toContain('home-in-body');
  });

  it('exige ir alto en el primer desplazamiento y conocer Z antes de moverse', () => {
    const low = ['G90', 'M83', 'M104 S220', '; CALIB_BODY_START', 'G1 Z0.5 F720', 'G1 X50 Y50 F15000', '; CALIB_BODY_END'].join('\n');
    expect(codes(low)).toContain('first-travel-low');
    const noZ = ['G90', 'M83', 'M104 S220', '; CALIB_BODY_START', 'G1 X50 Y50 F15000', '; CALIB_BODY_END'].join('\n');
    expect(codes(noZ)).toContain('z-unknown');
  });

  it('bloquea órdenes con valores que no son números', () => {
    expect(codes(wrap(['M73 PNaN RNaN']))).toContain('not-a-number');
    expect(codes(wrap(['G1 X60 Y50 EInfinity F2400']))).toContain('not-a-number');
    expect(codes(wrap(['; un comentario con NaN no cuenta']))).toEqual([]);
  });

  it('exige los marcadores del cuerpo', () => {
    expect(codes('G90\nM83\n')).toContain('no-body');
    expect(codes('; CALIB_BODY_START\nG90\n')).toContain('no-body-end');
  });

  it('detecta la holgura del cabezal respecto a algo alto', () => {
    // Columna de 10 mm en (100,100); después se imprime a Z=0,2 a 20 mm de ella.
    const body = ['G1 Z3 F720', 'G1 X100 Y100 F15000', 'G1 Z10 F720', 'G1 X101 Y100 E0.1 F2400', 'G1 E-0.8 F1800', 'G1 Z12 F720', 'G1 X120 Y100 F15000', 'G1 Z0.2 F720', 'G1 E0.8 F1800', 'G1 X121 Y100 E0.1 F2400'];
    expect(codes(wrap(body))).toContain('head-clearance');
  });

  it('avisa de los límites sin verificar en lugar de darlos por buenos', () => {
    const r = validateGcode(wrap(['M104 S400']), { ...ctx, printer: PRINTERS.p1s });
    expect(r.errors.map((e) => e.code)).not.toContain('nozzle-temp');
    expect(r.warnings.map((w) => w.code)).toContain('nozzle-limit-unverified');
  });

  it('rechaza dentro del cuerpo un arco o una orden desconocida', () => {
    expect(codes(wrap(['G2 X300 Y300 I5 J5 E5 F2400']))).toContain('unsupported-command');
    expect(codes(wrap(['M211 S0']))).toContain('unsupported-command');
    expect(codes(wrap(['G1X300Y300F15000']))).toContain('unsupported-command');
    expect(codes(wrap(['M73 P50 R3', 'SET_VELOCITY_LIMIT ACCEL=500', 'SET_PRESSURE_ADVANCE ADVANCE=0.04']))).toEqual([]);
  });

  it('rechaza dentro del cuerpo órdenes que no se simulan: SET_ fuera de la lista, G92 sin E, M84 y G4', () => {
    for (const l of ['SET_KINEMATIC_POSITION Z=10', 'SET_GCODE_OFFSET Z=-2 MOVE=1', 'SET_HEATER_TEMPERATURE HEATER=extruder TARGET=500', 'M84', 'G4 S86400'])
      expect(codes(wrap([l])), l).toContain('unsupported-command');
    expect(codes(wrap(['G92']))).toContain('g92-no-e');
    expect(codes(wrap(['G92 E0']))).toEqual([]);
    // Fuera del cuerpo son del inicio y del fin de la máquina.
    expect(codes(wrap([], ['M104 S220', 'G92', 'M84', 'G4 S1', 'SET_GCODE_OFFSET Z=0']))).toEqual([]);
  });

  it('sin máximo del modelo, bloquea en el cuerpo una boquilla por encima del máximo del filamento', () => {
    const p1s = { ...ctx, printer: PRINTERS.p1s };
    expect(codes(wrap(['M109 S500'], ['M104 S220']), p1s)).toContain('nozzle-over-material');
    expect(codes(wrap([`M104 S${MATERIALS.pla.tempMax}`]), p1s)).toEqual([]);
    expect(codes(wrap([], ['M104 S500']), p1s)).toEqual([]);
  });

  it('rechaza un marcador de cuerpo duplicado', () => {
    const dup = ['G90', 'M83', 'M104 S220', '; CALIB_BODY_START', '; CALIB_BODY_END', '; CALIB_BODY_START', 'G1 Z3 F720', 'G1 X300 Y300 F15000', '; CALIB_BODY_END'].join('\n');
    expect(codes(dup)).toContain('marker-duplicate');
    expect(codes(['; CALIB_BODY_END', '; CALIB_BODY_START', '; CALIB_BODY_END'].join('\n'))).toContain('marker-duplicate');
  });

  it('rechaza movimientos en modo relativo dentro del cuerpo aunque el G91 venga de antes', () => {
    const g = ['G91', '; CALIB_BODY_START', 'G1 X300 Y300 F15000', '; CALIB_BODY_END'].join('\n');
    expect(codes(g)).toContain('relative-xyz');
  });

  it('rechaza M220/M221 con S distinto de 100 o sin S dentro del cuerpo', () => {
    expect(codes(wrap(['M220 S800']))).toContain('speed-factor');
    expect(codes(wrap(['M221 S900']))).toContain('speed-factor');
    expect(codes(wrap(['M221']))).toContain('speed-factor');
    expect(codes(wrap(['M220 S100', 'M221 S100']))).toEqual([]);
  });

  it('rechaza argumentos ilegibles y lee R en M109/M190', () => {
    expect(codes(wrap(['G1 X+300 Y50 F15000']))).toContain('bad-arg');
    expect(codes(wrap(['G1 X300. Y50 F15000']))).toContain('bad-arg');
    expect(codes(wrap([], ['M104 S{temp}']))).toContain('bad-arg');
    expect(codes(wrap(['M109 R999']))).toContain('nozzle-temp');
    expect(codes(wrap([], ['M104 S220', 'M190 R200']))).toContain('bed-temp');
    expect(codes(wrap([], ['M104 S0 A']))).toEqual([]);
    // Argumento repetido: Marlin toma el primero y aquí gana el último, así que no se sabe cuál vale.
    expect(codes(wrap([], ['M104 S220 S150']))).toContain('bad-arg');
    expect(codes(wrap(['G1 X60 X70 Y50 F15000']))).toContain('bad-arg');
    // M109 con solo R fija el objetivo: enfriar a 150 y extruir es extrusión en frío.
    expect(codes(wrap(['M109 R150', 'G1 X60 Y50 E0.4 F2400'], ['M104 S220']))).toContain('cold-extrusion');
    expect(codes(wrap(['M109 R215', 'G1 X60 Y50 E0.4 F2400'], ['M104 S220']))).not.toContain('cold-extrusion');
  });

  it('un token numérico larguísimo se rechaza sin congelar la pestaña', () => {
    const t0 = performance.now();
    expect(codes(wrap([`G1 X${'1'.repeat(100_000)}x Y50 F15000`]))).toContain('bad-arg');
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  it('avisa con «…y N errores más» cuando hay más de 60 errores', () => {
    const r = validateGcode(wrap(Array.from({ length: 100 }, (_, i) => `G1 X${300 + i} Y50 F15000`)), ctx);
    expect(r.errors.length).toBe(61);
    expect(r.errors.at(-1)?.code).toBe('more-errors');
  });
});
