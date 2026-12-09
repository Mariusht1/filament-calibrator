#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Gcode3mfError,
  generateBambu,
  generateOrca,
  generatePrusa,
  generateValidated,
  legendMarkdown,
  loadOrcaTemplate,
  loadPrusaTemplate,
  loadTemplate,
  MATERIALS,
  PlanError,
  PRINTERS,
  OrcaError,
  PrusaError,
  renderSvg,
  sniff,
  TemplateError,
  TESTS,
  TOWER_W,
  type TestId,
  type CalibInput,
  type FlavorId,
  type GenerateResult,
  type ValidationResult,
} from '../core/src/index.ts';

/** Dialectos del modo genérico; `satisfies` obliga a que cada uno exista en FLAVORS. */
const GENERIC_FLAVORS = ['marlin', 'marlin2', 'klipper', 'rrf'] as const satisfies readonly FlavorId[];
const isGenericFlavor = (f: string): f is (typeof GENERIC_FLAVORS)[number] => (GENERIC_FLAVORS as readonly string[]).includes(f);

/** Error de uso de la línea de órdenes: se explica sin traza y sale con código 2. */
class UsageError extends Error {}

const HELP = `Uso:
  node cli/calib.ts --template <plantilla.gcode.3mf> -o <salida.gcode.3mf> [opciones]
  node cli/calib.ts --template <plantilla.gcode> -o <salida.gcode> [opciones]   (PrusaSlicer, OrcaSlicer o Bambu Studio en texto; SIN PROBAR en impresora)
  node cli/calib.ts --printer <id> --material <id> -o <salida.gcode> [opciones]

Modo plantilla (Bambu Lab): toma el inicio, el fin y la configuración de un .gcode.3mf
laminado por ti para tu impresora, con el filamento y la placa que vas a calibrar.

  --template <ruta>   .gcode.3mf laminado («Export plate sliced file»)

Modo genérico (otros firmwares; NO imprimir en Bambu Lab):

  --printer <id>      ${Object.keys(PRINTERS).join(' | ')}
  --material <id>     ${Object.keys(MATERIALS).join(' | ')}
  --nozzle <mm>       0.2 | 0.4 | 0.6 | 0.8 (por defecto 0.4)
  --flavor <id>       ${GENERIC_FLAVORS.join(' | ')} (por defecto marlin)

Comunes:

  --tests a,b         pruebas a imprimir: flow, pa, vol, retract (por defecto, las cuatro)
  --temps a,b,c       temperaturas de las filas, en orden de impresión
  --tower-temp <t>    temperatura de la torre de retracción: una de --temps (por defecto, la primera)
  --flow a,b,c        multiplicadores de flujo
  --pa a,b,c          valores de K
  --vol a,b,c         caudales en mm³/s
  --retract a,b,c     retracciones de la torre, mm, de abajo arriba
  -o, --out <ruta>    archivo de salida
  --svg <ruta>        vista previa SVG
  --legend <ruta>     hoja de lectura en Markdown
  --travels           dibujar los desplazamientos en la vista previa`;

const WITH_VALUE = new Set(['template', 'printer', 'material', 'nozzle', 'flavor', 'tests', 'tower-temp', 'temps', 'flow', 'pa', 'vol', 'retract', 'out', 'svg', 'legend']);

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') out.help = '1';
    else if (a === '--travels') out.travels = '1';
    else if (a === '-o' || a.startsWith('--')) {
      const name = a === '-o' ? 'out' : a.slice(2);
      if (!WITH_VALUE.has(name)) throw new UsageError(`Opción no reconocida: ${a}`);
      const v = argv[++i];
      if (v === undefined || v === '' || v.startsWith('-')) throw new UsageError(`Falta el valor de ${a}`);
      out[name] = v;
    } else throw new UsageError(`Argumento no reconocido: ${a}`);
  }
  return out;
}

/** Ninguna salida puede coincidir con la plantilla ni con otra salida: se perdería el archivo laminado. */
function checkPaths(a: Record<string, string>): void {
  const seen = new Map<string, string>();
  if (a.template) seen.set(resolve(a.template), '--template');
  for (const k of ['out', 'svg', 'legend']) {
    if (!a[k]) continue;
    const prev = seen.get(resolve(a[k]));
    if (prev) throw new UsageError(`--${k} apunta al mismo archivo que ${prev}: se niega a sobrescribirlo.`);
    seen.set(resolve(a[k]), `--${k}`);
  }
}

const testList = (s: string | undefined): TestId[] | undefined => {
  if (s === undefined) return undefined;
  const parts = s.split(',').map((x) => x.trim());
  if (!parts.every((x): x is TestId => (TESTS as readonly string[]).includes(x))) throw new UsageError(`Pruebas no válidas: ${s} (usa ${TESTS.join(', ')}).`);
  return parts;
};

const list = (s: string | undefined): number[] | undefined => {
  if (s === undefined) return undefined;
  // Solo decimales simples, como la web: ni vacíos («230,,220», que Number('') haría 0) ni «0xE6», «1e3» o signos.
  const parts = s.split(',').map((x) => x.trim());
  if (!parts.every((x) => /^\d+(\.\d+)?$/.test(x))) throw new UsageError(`Lista numérica no válida: ${s}`);
  return parts.map(Number);
};

/** Texto que viene del archivo, sin caracteres de control: un ESC podría borrar la terminal o inventar líneas. */
const safe = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?');

function report(res: GenerateResult, v: ValidationResult, a: Record<string, string>): boolean {
  const { plan } = res;
  const L = plan.layout;
  console.log(`${safe(plan.printer.name)} · ${safe(plan.material.name)} · boquilla ${plan.nozzle} mm`);
  const rows = res.legend.rows.map((r) => r.temp);
  console.log(`Pruebas: ${plan.tests.join(', ')}${rows.length ? ` · filas: ${rows.join(', ')} °C` : ' · sin filas'} · placa ${L.width.toFixed(1)} × ${L.depth.toFixed(1)} mm en (${L.origin.x}, ${L.origin.y})`);
  for (const t of res.legend.towers)
    console.log(`Torre de retracción a ${t.temp} °C: ${t.bands.length} bandas (${t.bands.map((b) => b.retract).join(', ')} mm), ${t.zTo} mm de alto${rows.length ? (L.towerPlace === 'right' ? ', a la derecha de las filas' : ', detrás de las filas') : ''}`);
  console.log(`Filamento ≈ ${(v.stats.filamentMm / 1000).toFixed(2)} m · tiempo de movimiento ≈ ${(v.stats.timeS / 60).toFixed(0)} min (aproximado: sin aceleraciones ni esperas de temperatura) · altura ${v.stats.maxZ} mm`);
  console.log(`Placa nº ${plan.code}${plan.link ? ` · enlace: ${plan.link}` : ''}`);
  for (const w of [...res.warnings, ...v.warnings.filter((x) => !res.warnings.some((y) => y.code === x.code))]) console.log(`AVISO  ${safe(w.message)}`);
  if (a.svg) {
    writeFileSync(a.svg, renderSvg(v.segments, plan.printer, { travels: !!a.travels, title: `${plan.printer.name} · ${plan.material.name} · ${plan.nozzle} mm`, towers: res.legend.towers.map((w) => ({ x0: w.x, x1: w.x + TOWER_W, bands: w.bands })) }));
    console.log(`Vista previa: ${a.svg}`);
  }
  if (!v.ok) {
    console.error(`\nVALIDACIÓN FALLIDA (${v.errors.length} errores). No se escribe el archivo.`);
    for (const e of v.errors.slice(0, 20)) console.error(`  [${e.code}] línea ${e.line}: ${safe(e.message)}`);
    return false;
  }
  console.log('Validación de seguridad: correcta.');
  if (a.legend) {
    writeFileSync(a.legend, legendMarkdown(res.legend, plan));
    console.log(`Hoja de lectura: ${a.legend}`);
  }
  return true;
}

function main(): number {
  const a = parseArgs(process.argv.slice(2));
  if (a.help || (!a.template && (!a.printer || !a.material))) {
    console.log(HELP);
    return a.help ? 0 : 2;
  }
  checkPaths(a);
  if (a.template) for (const k of ['printer', 'material', 'nozzle', 'flavor']) if (a[k]) throw new UsageError(`--${k} no se usa con --template (la plantilla ya lo trae).`);
  const tests = testList(a.tests);
  const tower = list(a['tower-temp']);
  if (tower && tower.length !== 1) throw new UsageError('--tower-temp admite una sola temperatura.');
  if (tower && tests && !tests.includes('retract')) throw new UsageError('--tower-temp no se usa sin la prueba retract.');
  const common = { tests, towerTemp: tower?.[0], temps: list(a.temps), flowMults: list(a.flow), paValues: list(a.pa), volFlows: list(a.vol), retractLens: list(a.retract) };

  // El tipo se decide por el contenido, como en la web, no por la extensión.
  const bytes = a.template ? new Uint8Array(readFileSync(a.template)) : null;
  const kind = bytes && sniff(bytes);
  if (bytes && !kind) throw new UsageError('No reconozco el archivo de --template: admite el .gcode.3mf laminado o el G-code de texto (.gcode, no .bgcode) de PrusaSlicer, OrcaSlicer o Bambu Studio.');
  if (bytes && kind !== 'bambu') {
    const text = new TextDecoder().decode(bytes);
    const tpl = kind === 'orca' ? loadOrcaTemplate(text) : loadPrusaTemplate(text);
    console.log(`Plantilla: ${safe(tpl.check.producer)}`);
    console.log(`Autocomprobación del intérprete: inicio ${tpl.check.startLines} líneas, final ${tpl.check.endLines}, cambio de capa ${tpl.check.layerChangeLines}: coinciden con el G-code de la plantilla.`);
    const res = 'layout' in tpl ? generateOrca(tpl, common) : generatePrusa(tpl, common);
    if (!report(res, res.validation, a)) return 1;
    if (a.out && res.file) {
      writeFileSync(a.out, res.file);
      console.log(`Archivo: ${a.out}`);
      console.log('Estado: probado con tests y contra la plantilla; SIN PROBAR en impresora ni en el visor del laminador.');
    }
    return 0;
  }
  if (bytes) {
    const tpl = loadTemplate(bytes);
    console.log(`Plantilla: ${safe(tpl.check.producer.replace(/^; /, ''))}`);
    console.log(`Autocomprobación del intérprete: inicio ${tpl.check.startLines} líneas, final ${tpl.check.endLines}, cambio de capa ${tpl.check.layerChangeLines}: coinciden con el G-code de la plantilla.`);
    if (!tpl.check.md5Ok) console.log('AVISO  El MD5 guardado en la plantilla no coincide con su G-code.');
    const res = generateBambu(tpl, common);
    if (!report(res, res.validation, a)) return 1;
    if (a.out && res.file) {
      writeFileSync(a.out, res.file);
      console.log(`Archivo: ${a.out}  (MD5 ${res.md5})`);
      console.log('Estado: probado con tests y contra la plantilla; SIN PROBAR en impresora. Revisa la vista previa en Bambu Studio y vigila la primera capa.');
    }
    return 0;
  }

  if (!Object.hasOwn(PRINTERS, a.printer)) throw new UsageError(`Impresora desconocida: ${a.printer}`);
  if (!Object.hasOwn(MATERIALS, a.material)) throw new UsageError(`Material desconocido: ${a.material}`);
  const printer = PRINTERS[a.printer];
  const material = MATERIALS[a.material];
  const flavor = a.flavor ?? 'marlin';
  if (!isGenericFlavor(flavor)) throw new UsageError(`Firmware desconocido «${flavor}»: usa ${GENERIC_FLAVORS.join(', ')}.`);
  const input: CalibInput = { printer, material, nozzle: a.nozzle ? Number(a.nozzle) : 0.4, flavor, ...common };
  const res = generateValidated(input);
  if (!report(res, res.validation, a)) return 1;
  if (a.out) {
    writeFileSync(a.out, res.gcode);
    console.log(`G-code: ${a.out}  (inicio y fin genéricos: NO imprimir en Bambu Lab)`);
  }
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  const known = e instanceof PlanError || e instanceof Gcode3mfError || e instanceof PrusaError || e instanceof OrcaError || e instanceof TemplateError;
  if (e instanceof UsageError) console.error(e.message);
  else console.error(known ? `No se puede generar: ${safe((e as Error).message)}` : e instanceof Error ? (e.stack ?? e.message) : e);
  process.exitCode = 2;
}
