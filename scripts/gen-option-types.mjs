// Genera core/src/orcaOptions.ts: qué opciones del bloque de configuración de un .gcode de texto son vectores y cuáles reales.
// Uso: node scripts/gen-option-types.mjs <OrcaSlicer/PrintConfig.cpp> <BambuStudio/PrintConfig.cpp> > core/src/orcaOptions.ts
// Fuentes (docs/FUENTES.md): OrcaSlicer d2f99d04c29a467e8626d9fbbb0d0cc1b42f8f53, BambuStudio cf1945fdbc.
import { readFileSync } from 'node:fs';

const keysOf = (file, types) => {
  const re = /this->add\("([A-Za-z_0-9]+)",\s*(co[A-Za-z]+)/g;
  const out = new Set();
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(re)) if (types.includes(m[2])) out.add(m[1]);
  // Los límites de la máquina se registran en un bucle por eje: this->add("machine_max_speed_" + axis.name, coFloats).
  for (const m of src.matchAll(/this->add\("([A-Za-z_0-9]+_)"\s*\+\s*axis\.name,\s*(co[A-Za-z]+)/g)) if (types.includes(m[2])) for (const ax of 'xyze') out.add(m[1] + ax);
  return [...out].sort();
};
const wrap = (name, keys) => {
  const rows = [];
  let row = '  ';
  for (const k of keys) {
    const s = `'${k}', `;
    if (row.length + s.length > 118) (rows.push(row.trimEnd()), (row = '  '));
    row += s;
  }
  rows.push(row.trimEnd());
  return `export const ${name}: ReadonlySet<string> = new Set([\n${rows.join('\n')}\n]);\n`;
};
// Los vectores de cadenas se escriben «a;"b c"»; los demás vectores, con comas. Los puntos (printable_area…) se dejan como texto.
const NUM = ['coFloats', 'coInts', 'coBools', 'coPercents', 'coFloatsOrPercents', 'coEnums'];
const [orca, bambu] = process.argv.slice(2);
console.log(`/*
 * GENERADO por scripts/gen-option-types.mjs. No editar a mano: se regenera con el guion.
 * Tipos de las opciones del bloque de configuración de un .gcode de texto. Lo que no está aquí es escalar y, si de verdad
 * era un vector, el intérprete de plantillas falla en vez de dar un número equivocado.
 */`);
console.log(wrap('ORCA_NUM_VEC', keysOf(orca, NUM)));
console.log(wrap('ORCA_STR_VEC', keysOf(orca, ['coStrings'])));
console.log(wrap('ORCA_FLOAT', keysOf(orca, ['coFloat', 'coFloats'])));
console.log(wrap('BAMBU_NUM_VEC', keysOf(bambu, NUM)));
console.log(wrap('BAMBU_STR_VEC', keysOf(bambu, ['coStrings'])));
