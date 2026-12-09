import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { bool, dbl, int, str, vec, evalExpression, expandTemplate, TemplateError, type Context } from '../src/bambu/template.ts';

/*
 * Fuzzing del intérprete de plantillas: con cualquier entrada devuelve texto o lanza TemplateError; nunca otro error
 * (TypeError, RangeError…) ni se cuelga. Semilla fija para que la publicación no falle al azar; numRuns moderado
 * porque esto corre dentro de `npm run build` en Cloudflare.
 */
const SEED = Number(process.env.FUZZ_SEED ?? 20261203);
const RUNS = Number(process.env.FUZZ_RUNS ?? 400);

const ctx: Context = new Map([
  ['n', int(3)],
  ['x', dbl(0.4)],
  ['s', str('PLA')],
  ['b', bool(true)],
  ['v', vec([int(1), dbl(2.5), int(-4)])],
  ['vs', vec([str('PLA'), str('PETG')])],
  ['e', vec([])],
]);

// Piezas del lenguaje: así las entradas llegan al analizador en vez de morir en el primer carácter.
const TOKENS = [
  '{', '}', '[', ']', '(', ')', ',', ' ', '\n', '"', "'", ';', 'G1 X', '{if ', '{elsif ', '{else}', '{endif}', 'if', 'endif',
  '{n}', '{nope}', '{x * 2}', '{v[1]}', '{e[0]}', '{s =~ /PL/}', '{if b}', '{if n > 2}', '[nope]',
  'n', 'x', 's', 'b', 'v', 'vs', 'e', 'nope', '[n]', '[s]', 'v[', 'v[0]', 'v[99]', 'v[-1]', 'e[0]',
  '0', '1', '-1', '2.5', '1e308', '1e-320', '9007199254740993', 'true', 'false', '"PLA"',
  '+', '-', '*', '/', '%', '==', '!=', '<', '>', '<=', '>=', '&&', '||', '!', 'and', 'or', 'not', '?', ':', '=~', '!~',
  '/PLA|PETG/', '/(a+)+$/', '/[/', 'min(', 'max(', 'int(', 'round(', 'abs(', 'digits(', 'is_nil(', 'one_of(',
];
const tokenString = fc.array(fc.constantFrom(...TOKENS), { maxLength: 40 }).map((t) => t.join(''));
const input = fc.oneof(tokenString, fc.string({ maxLength: 60 }), fc.fullUnicodeString({ maxLength: 30 }));

/** Ejecuta f y devuelve true si terminó bien o con TemplateError; cualquier otro error rompe la propiedad. */
function onlyTemplateErrors(f: () => unknown): boolean {
  const t0 = performance.now();
  try {
    f();
  } catch (e) {
    if (!(e instanceof TemplateError)) throw e;
  }
  // Un caso suelto no debe tardar ni un segundo: si tarda, hay algo cuadrático o exponencial.
  expect(performance.now() - t0).toBeLessThan(1000);
  return true;
}

describe('fuzzing del intérprete de plantillas', () => {
  it('expandTemplate devuelve texto o lanza TemplateError', () => {
    fc.assert(
      fc.property(input, (src) => onlyTemplateErrors(() => expect(typeof expandTemplate(src, ctx)).toBe('string'))),
      { seed: SEED, numRuns: RUNS },
    );
  });

  it('evalExpression devuelve un escalar o lanza TemplateError', () => {
    fc.assert(
      fc.property(input, fc.integer({ min: -2, max: 5 }), (src, currentExtruder) =>
        onlyTemplateErrors(() => expect(['i', 'd', 's', 'b']).toContain(evalExpression(src, ctx, { currentExtruder }).k)),
      ),
      { seed: SEED, numRuns: RUNS },
    );
  });
});
