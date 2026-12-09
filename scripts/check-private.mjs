// `npm run check:private`: prueba con los archivos reales de fixtures/private/ (no están en el repositorio ni en la CI).
// Falla si falta la carpeta, si no tiene .gcode.3mf, si los tests que la usan se saltan o fallan, o si la CLI no genera.
// No imprime nada del contenido de los archivos: solo nombres de test, códigos de salida y tamaños.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const priv = join(root, 'fixtures', 'private');
const fail = (msg) => {
  console.error(`check:private: ${msg}`);
  process.exit(1);
};

const files = existsSync(priv) ? readdirSync(priv).filter((f) => f.endsWith('.gcode.3mf')).sort() : [];
if (files.length === 0) fail('no hay .gcode.3mf en fixtures/private/ (procedimiento en docs/VALIDACION.md).');
if (!existsSync(join(priv, 'prusa-xl.gcode'))) fail('falta fixtures/private/prusa-xl.gcode (core/test/prusa.test.ts, bloque «(privado)»).');

const tmp = mkdtempSync(join(tmpdir(), 'calib-private-'));
try {
  // 1. Tests con archivos reales (core/test/bambu.test.ts, bloque «archivos reales», y core/test/prusa.test.ts, bloque
  // «(privado)»), con su resultado en JSON.
  const report = join(tmp, 'vitest.json');
  const t = spawnSync('npx', ['vitest', 'run', 'core/test/bambu.test.ts', 'core/test/prusa.test.ts', '--reporter=json', `--outputFile=${report}`], { cwd: root, stdio: 'ignore' });
  if (!existsSync(report)) fail(`vitest no dejó informe (salida ${t.status}).`);
  const all = JSON.parse(readFileSync(report, 'utf8')).testResults.flatMap((f) => f.assertionResults);
  const under = (s) => all.filter((a) => a.ancestorTitles.some((x) => x.includes(s)));
  const bambu = under('archivos reales');
  const prusa = under('(privado)');
  const real = [...bambu, ...prusa];
  const bad = real.filter((a) => a.status !== 'passed');
  for (const a of real) console.log(`${a.status === 'passed' ? 'ok  ' : 'MAL '} ${a.title} (${a.status})`);
  if (bambu.length !== files.length) fail(`se esperaban ${files.length} tests con archivos reales y hay ${bambu.length}.`);
  if (prusa.length === 0) fail('no hay tests con el archivo privado de Prusa.');
  if (bad.length > 0 || t.status !== 0) fail(`${bad.length} tests con archivos reales no pasan (vitest salió con ${t.status}).`);

  // 2. Una generación con la CLI sobre el primer archivo real. Salida descartada: puede citar datos del archivo.
  const out = join(tmp, 'salida.gcode.3mf');
  const c = spawnSync(process.execPath, ['cli/calib.ts', '--template', join(priv, files[0]), '-o', out], { cwd: root, stdio: 'ignore' });
  if (c.status !== 0 || !existsSync(out)) fail(`la CLI no generó con ${files[0]} (salida ${c.status}); ejecútala a mano para ver el motivo.`);
  console.log(`ok   CLI con ${files[0]}: ${statSync(out).size} bytes`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`check:private: en verde (${files.length} archivos reales).`);
