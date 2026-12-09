import { expect } from 'vitest';
import { countLayers } from '../../src/generate.ts';
import type { GenerateResult } from '../../src/types.ts';
import type { ValidationResult } from '../../src/validate.ts';

/** Lo que cada ruta con plantilla debe cumplir también sin torre o sin filas. */
export function checkTemplatePlate(r: GenerateResult & { validation: ValidationResult; file: unknown }, mark: string): void {
  expect(r.validation.errors).toEqual([]);
  expect(r.file).not.toBeNull();
  const lines = r.gcode.split('\n');
  expect(lines.filter((l) => l === mark)).toHaveLength(countLayers(r.plan));
  for (const l of lines) {
    const total = /^; total layer(?: number:| ?s count =) (\d+)/.exec(l);
    if (total) expect(Number(total[1])).toBe(countLayers(r.plan));
  }
  const top = Math.max(...r.validation.segments.filter((s) => s.inBody && s.kind === 'extrude').map((s) => s.z1));
  expect(top).toBe(r.legend.towers[0]?.zTo ?? top);
  // El primer movimiento en Z del final no baja de lo impreso (el validador lo comprueba en todos).
  const endZ = lines.slice(lines.indexOf('; CALIB_BODY_END')).map((l) => /^\s*G[01]\b[^;]*Z(-?[\d.]+)/.exec(l)?.[1]).find((z) => z !== undefined);
  if (endZ !== undefined) expect(Number(endZ)).toBeGreaterThanOrEqual(top);
}

/** Velocidades (mm/s) de las retracciones y desretracciones del cuerpo. */
export function retractSpeeds(segments: { kind: string; f: number; inBody: boolean }[]): { retract: number[]; unretract: number[] } {
  const of = (kind: string) => [...new Set(segments.filter((s) => s.inBody && s.kind === kind).map((s) => s.f / 60))];
  return { retract: of('retract'), unretract: of('unretract') };
}
