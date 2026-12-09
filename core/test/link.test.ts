import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { decodeLink, encodeLink, linkId, plateCode, type PlateLink } from '../src/link.ts';

const base: PlateLink = {
  code: '0427',
  printer: 'BAMBU-LAB-H2D',
  material: 'PLA',
  nozzle: 0.4,
  temps: [230, 225, 220, 215, 210],
  flow: [0.92, 0.96, 1, 1.04, 1.08],
  pa: [0, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.035, 0.04, 0.045, 0.05],
  vol: [10.5, 14.7, 18.9, 23.1, 27.3],
  retract: [0.2, 0.5, 0.8, 1.2],
};

const OK = '1.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C';

describe('enlace de placa', () => {
  it('ida y vuelta, compacto y solo con el alfabeto alfanumérico del QR', () => {
    const s = encodeLink(base)!;
    expect(s).toBe('1.0427.BAMBU-LAB-H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C');
    expect(decodeLink(OK)).not.toBeNull(); // las variantes de abajo fallan por lo que dicen, no por otra cosa
    expect(s).toMatch(/^[0-9A-Z.:*-]+$/);
    expect(decodeLink(s)).toEqual(base);
  });

  it('ida y vuelta con listas arbitrarias (fast-check)', () => {
    const list = (d: number, max: number) => fc.array(fc.integer({ min: 0, max }).map((n) => Number((n / 10 ** d).toFixed(d))), { minLength: 1, maxLength: 12 });
    fc.assert(
      fc.property(list(0, 400), list(3, 1500).filter((f) => f.every((x) => x >= 0.5)), list(4, 20000), list(1, 1000), list(2, 800), (temps, flow, pa, vol, retract) => {
        const l = { ...base, temps, flow, pa, vol, retract };
        const s = encodeLink(l);
        expect(s).not.toBeNull();
        expect(decodeLink(s!)).toEqual(l);
      }),
    );
  });

  it('versión 2: lleva el K de impresión al final; la 1 (sin él) se sigue escribiendo y leyendo igual', () => {
    const s = encodeLink({ ...base, k: 0.035 })!;
    expect(s).toBe('2.0427.BAMBU-LAB-H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.3Z');
    expect(decodeLink(s)).toEqual({ ...base, k: 0.035 });
    expect(decodeLink(OK)!.k).toBeUndefined();
    expect(encodeLink({ ...base, k: 0 })).toMatch(/^2\..*\.00$/);
    expect(encodeLink({ ...base, k: 0.12345 })).toBeNull();
  });

  it.each([
    ['versión 2 sin K', '2.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['versión 1 con K', '1.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.3Z'],
    ['K de más de 2', '2.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.03'],
    ['dos K', '2.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.31*2'],
    ['K no canónico', '2.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.4Z0'],
  ])('rechaza: %s', (_, s) => expect(decodeLink(s)).toBeNull());

  // Mismo enlace que OK con un campo cambiado (el resto, canónico): fuera de los topes que impone el plan.
  it.each([
    ['flujo bajo', '1.0427.H2D.PLA.14.06E:-5:5.21D.30:5:B.12X:16:5.12*5*8*C'],
    ['flujo alto', '1.0427.H2D.PLA.14.06E:-5:5.247.30:5:B.12X:16:5.12*5*8*C'],
    ['K de la prueba de más de 2', '1.0427.H2D.PLA.14.06E:-5:5.22K:4:5.1L.12X:16:5.12*5*8*C'],
    ['boquilla enorme', '1.0427.H2D.PLA.1P.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
  ])('rechaza valores fuera de los topes del plan: %s', (_, s) => expect(decodeLink(s)).toBeNull());

  const V3 = '3.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.3Z.0F.06E';

  it('versión 3: pruebas y temperatura de la torre; ida y vuelta con cada combinación', () => {
    expect(decodeLink(V3)).toMatchObject({ k: 0.035, tests: ['flow', 'pa', 'vol', 'retract'], towerTemp: 230 });
    const all = ['flow', 'pa', 'vol', 'retract'] as const;
    for (let m = 1; m < 16; m++) {
      const tests = all.filter((_, i) => m & (1 << i));
      const l: PlateLink = { ...base, k: 0.02, tests, ...(tests.includes('retract') ? { towerTemp: 220 } : {}) };
      const s = encodeLink(l)!;
      expect(s).toMatch(/^3\./);
      expect(decodeLink(s)).toEqual(l);
    }
    // La torre debe estar en la lista y solo va con retracción; sin K no hay versión 3.
    expect(encodeLink({ ...base, k: 0.02, tests: ['retract'], towerTemp: 233 })).toBeNull();
    expect(encodeLink({ ...base, k: 0.02, tests: ['retract'] })).toBeNull();
    expect(encodeLink({ ...base, k: 0.02, tests: ['flow'], towerTemp: 230 })).toBeNull();
    expect(encodeLink({ ...base, tests: ['flow'] })).toBeNull();
    expect(encodeLink({ ...base, k: 0.02, tests: [] })).toBeNull();
  });

  it.each([
    ['máscara 0', '.00.06E'],
    ['máscara 16', '.0G.06E'],
    ['máscara con decimales', '.1F.06E'],
    ['dos máscaras', '.0F*1.06E'],
    ['retracción sin torre', '.0F'],
    ['torre sin retracción', '.07.06E'],
    ['torre fuera de la lista', '.0F.06F'],
    ['dos torres', '.0F.06E*69'],
    ['campo de más', '.0F.06E.00'],
    ['sin pruebas', ''],
  ])('rechaza en versión 3: %s', (_, tail) => expect(decodeLink(V3.replace('.0F.06E', tail))).toBeNull());

  it('el número de placa de las placas anteriores no cambia y las pruebas y la torre cuentan en las nuevas', () => {
    const k = { printer: 'Bambu Lab H2D', material: 'Bambu PLA Basic', temps: [220], flow: [1], pa: [0.02], vol: [20], retract: [0.8] };
    expect(plateCode(k)).toBe('9843');
    expect(plateCode({ ...k, tests: ['flow'] })).not.toBe(plateCode(k));
    expect(plateCode({ ...k, tests: ['retract'], towerTemp: 220 })).not.toBe(plateCode({ ...k, tests: ['retract'], towerTemp: 225 }));
  });

  it('versión 4: como la 3 con el número de 8 cifras; las anteriores conservan sus 4', () => {
    const v4 = V3.replace('3.0427.', '4.04271234.');
    expect(decodeLink(v4)).toMatchObject({ code: '04271234', tests: ['flow', 'pa', 'vol', 'retract'], towerTemp: 230 });
    expect(encodeLink(decodeLink(v4)!)).toBe(v4);
    expect(encodeLink({ ...base, code: '04271234', k: 0.02, tests: ['flow'] })).toMatch(/^4\.04271234\./);
    for (const bad of [v4.replace('4.', '3.'), V3.replace('3.', '4.'), v4.replace('04271234', '0427123'), '4.04271234.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C']) expect(decodeLink(bad), bad).toBeNull();
    expect(encodeLink({ ...base, code: '04271234' })).toBeNull(); // 8 cifras sin pruebas no existe
  });

  it('sin enlace si un valor no se puede escribir exacto: nunca uno que describa otra placa', () => {
    expect(encodeLink({ ...base, pa: [0.12345] })).toBeNull();
    expect(encodeLink({ ...base, temps: [-5] })).toBeNull();
    expect(encodeLink({ ...base, code: '12' })).toBeNull();
  });

  it('modelo y tipo sin nada fuera del alfabeto', () => {
    expect(linkId('Bambu Lab H2D')).toBe('BAMBU-LAB-H2D');
    expect(linkId('pla+')).toBe('PLA');
    expect(linkId('ñ')).toBe('-');
    expect(linkId('x'.repeat(40))).toHaveLength(24);
  });

  it.each([
    ['vacío', ''],
    ['otra versión', '5.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['minúsculas', '1.0427.h2d.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['número corto', '1.427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['falta un campo', '1.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5'],
    ['campo de más', '1.0427.H2D.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C.0'],
    ['marcado', '1.0427.<B>.PLA.14.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['n enorme', '1.0427.H2D.PLA.14.06E:-5:ZZZZ.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['negativo', '1.0427.H2D.PLA.14.00:-5:3.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['progresión no canónica', '1.0427.H2D.PLA.14.06E*6J*6O.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['cero a la izquierda', '1.0427.H2D.PLA.104.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['boquilla doble', '1.0427.H2D.PLA.14*5.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['boquilla cero', '1.0427.H2D.PLA.00.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['decimales de más', '1.0427.H2D.PLA.94.06E:-5:5.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
    ['demasiado largo', '1.0427.H2D.PLA.14.' + '0' + '1*'.repeat(300) + '1.22K:4:5.30:5:B.12X:16:5.12*5*8*C'],
  ])('rechaza: %s', (_, s) => expect(decodeLink(s)).toBeNull());

  it('rechaza cualquier texto que no sea canónico (fast-check)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (s) => {
        const l = decodeLink(s);
        if (l) expect(encodeLink(l)).toBe(s);
      }),
    );
  });

  it('el número de placa: 4 cifras y cambia con cualquier valor', () => {
    const k = { printer: 'Bambu Lab H2D', material: 'Bambu PLA Basic', temps: [220], flow: [1], pa: [0.02], vol: [20], retract: [0.8] };
    expect(plateCode(k)).toMatch(/^\d{4}$/);
    expect(plateCode(k)).toBe(plateCode({ ...k }));
    expect(plateCode({ ...k, temps: [225] })).not.toBe(plateCode(k));
    expect(plateCode({ ...k, material: 'Otro' })).not.toBe(plateCode(k));
  });
});
