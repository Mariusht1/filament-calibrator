// Herramienta de desarrollo: expande las plantillas de un .gcode.3mf ya descomprimido y las compara
// con lo que hay en su G-code. Uso: node scripts/explore-template.ts <carpeta Metadata> [clave=valor ...]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contextFromConfig, expandTemplate, int, parseConfigScalar, TemplateError, vec, type Context } from '../core/src/bambu/template.ts';

const dir = process.argv[2];
const config = JSON.parse(readFileSync(join(dir, 'project_settings.config'), 'utf8'));
// El laminador intercala líneas de progreso "M73 P.. R.." al posprocesar: no son de la plantilla.
const gcode = readFileSync(join(dir, 'plate_1.gcode'), 'utf8')
  .split(/\r?\n/)
  .filter((l) => !/^M73 P\d+ R\d+$/.test(l));
const ctx: Context = contextFromConfig(config);
for (const kv of process.argv.slice(3)) {
  const [k, v] = kv.split('=');
  ctx.set(k, v.includes(',') ? vec(v.split(',').map(parseConfigScalar)) : parseConfigScalar(v));
}

function expandLenient(name: string): string[] {
  const missing: string[] = [];
  for (let guard = 0; guard < 100; guard++) {
    try {
      const text = expandTemplate(String(config[name]), ctx);
      if (missing.length) console.log(`[${name}] variables que faltaban (puestas a 0): ${missing.join(', ')}`);
      return text.split(/\r?\n/);
    } catch (e) {
      const m = e instanceof TemplateError && /Variable desconocida en la plantilla: (\w+)/.exec(e.message);
      if (!m) throw e;
      missing.push(m[1]);
      ctx.set(m[1], int(0));
    }
  }
  throw new Error('demasiadas variables desconocidas');
}

for (const name of ['machine_start_gcode', 'machine_end_gcode']) {
  const exp = expandLenient(name);
  // Ancla: primera línea no vacía de la expansión.
  const anchor = exp.findIndex((l) => l.trim() !== '');
  const at = gcode.indexOf(exp[anchor]);
  console.log(`\n== ${name}: ${exp.length} líneas; ancla "${exp[anchor]}" en línea ${at + 1}`);
  if (at < 0) continue;
  let diffs = 0;
  for (let i = 0; i < exp.length; i++) {
    const a = exp[i];
    const b = gcode[at - anchor + i];
    if (a !== b) {
      diffs++;
      if (diffs <= 40) console.log(`  L${i + 1}\n    esperado: ${JSON.stringify(b)}\n    obtenido: ${JSON.stringify(a)}`);
    }
  }
  console.log(`  diferencias: ${diffs}`);
}
