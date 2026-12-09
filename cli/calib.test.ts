import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { syntheticTemplate } from '../core/test/helpers/synthetic.ts';

const dir = mkdtempSync(join(tmpdir(), 'calib-cli-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
// La opción hace falta en Node 22 anteriores a 22.18 (engines admite desde 22.12); en los posteriores no cambia nada.
const run = (...args: string[]) => spawnSync(process.execPath, ['--experimental-strip-types', join(import.meta.dirname, 'calib.ts'), ...args], { encoding: 'utf8' });

it('un error de uso sale con código 2 y un mensaje, sin traza', () => {
  for (const args of [
    ['--printer', 'p1s', '--material', 'pla', '--temps', '230,,220'],
    ['--printer', 'p1s', '--material', 'pla', '--temps', '230,'],
    ['--printer', 'p1s', '--material', 'pla', '--temps', '0xE6,0b11011100'],
    ['--printer', 'p1s', '--material', 'pla', '--temps', '2.3e2'],
    ['--printer', 'p1s', '--material', 'pla', '--flavor', 'bambu'],
    ['--printer', 'p1s', '--material', 'pla', '--desconocida', '1'],
    ['--printer', 'p1s', '--material', 'pla', '-o'],
  ]) {
    const r = run(...args);
    expect(r.status, args.join(' ')).toBe(2);
    expect(r.stderr, args.join(' ')).not.toMatch(/\n\s+at /);
  }
  expect(run('--printer', 'p1s', '--material', 'pla', '--temps', '230,,220').stderr).toMatch(/Lista numérica no válida/);
});

it('el tipo de la plantilla se decide por el contenido, no por la extensión', () => {
  // Un .gcode.3mf con otro nombre sigue siendo un ZIP de Bambu.
  const zip = join(dir, 'placa.gcode');
  writeFileSync(zip, syntheticTemplate());
  const r = run('--template', zip);
  expect(r.stdout).toMatch(/Autocomprobación del intérprete/);
  // Lo que no es de ningún laminador se rechaza con su motivo, aunque se llame .gcode.3mf.
  const junk = join(dir, 'nada.gcode.3mf');
  writeFileSync(junk, 'G1 X0\n');
  const j = run('--template', junk);
  expect(j.status).toBe(2);
  expect(j.stderr).toMatch(/No reconozco el archivo/);
});

it('lo que viene del archivo sale sin caracteres de control (un ESC no borra la terminal ni inventa líneas)', () => {
  const evil = 'X\u001b[2J\u001b]0;T\u0007\nVALIDACION FALSA';
  const ok = join(dir, 'esc.gcode.3mf');
  writeFileSync(ok, syntheticTemplate({ config: { printer_model: evil } }));
  const r = run('--template', ok, '--out', join(dir, 'esc-out.gcode.3mf'));
  expect(r.stdout).toMatch(/X\?\[2J/);
  const bad = join(dir, 'esc-bad.gcode.3mf');
  writeFileSync(bad, syntheticTemplate({ config: { gcode_flavor: evil } }));
  const b = run('--template', bad);
  expect(b.status).toBe(2);
  for (const out of [r.stdout, r.stderr, b.stdout, b.stderr]) {
    expect(out).not.toMatch(/[\u001b\u0007]/);
    expect(out).not.toMatch(/^VALIDACION FALSA/m);
  }
});

it('dice el número de 8 cifras y el enlace; ya no hay QR en la placa ni --no-qr', () => {
  const r = run('--printer', 'p1s', '--material', 'pla');
  expect(r.stdout).toMatch(/Placa nº (\d{8}) · enlace: https:\/\/filament-calibrator\.pages\.dev\/#4\.\1\./);
  expect(r.stdout).not.toMatch(/QR/);
  const old = run('--printer', 'p1s', '--material', 'pla', '--no-qr');
  expect(old.status).toBe(2);
  expect(old.stderr).toMatch(/Opción no reconocida: --no-qr/);
});

it('--tests y --tower-temp: eligen pruebas y temperatura de la torre; lo que no vale sale con código 2', () => {
  const base = ['--printer', 'p1s', '--material', 'pla'];
  const r = run(...base, '--tests', 'retract', '--tower-temp', '220');
  expect(r.status).toBe(0);
  expect(r.stdout).toMatch(/Pruebas: retract · sin filas/);
  expect(r.stdout).toMatch(/Torre de retracción a 220 °C: 8 bandas .*33 mm de alto/);
  expect(run(...base, '--tests', 'flow,vol').stdout).not.toMatch(/Torre de retracción/);
  for (const bad of [['--tests', 'nada'], ['--tests', 'flow,'], ['--tower-temp', '230,220'], ['--tests', 'flow', '--tower-temp', '230'], ['--tower-temp', '999']]) {
    const x = run(...base, ...bad);
    expect(x.status, bad.join(' ')).toBe(2);
    expect(x.stderr, bad.join(' ')).not.toMatch(/\n\s+at /);
  }
  expect(run('--help').stdout).toMatch(/--tests[\s\S]*--tower-temp/);
});
