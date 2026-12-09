import type { Legend, Plan, TestId } from './types.ts';
import { num } from './geom.ts';
import { versionTag } from './generate.ts';

/** Hoja de lectura en Markdown: qué valor tiene cada elemento y banda. `version`: la de la web que la generó. */
export function legendMarkdown(legend: Legend, plan: Plan, version?: string): string {
  const o: string[] = [];
  o.push(`# Hoja de lectura — ${legend.printer}, ${legend.material}, boquilla ${num(legend.nozzle)} mm`);
  o.push('');
  o.push(`**Número de placa: ${plan.code}** (rotulado delante de ${legend.rows.length > 0 ? 'la primera fila' : 'la torre'}).`);
  o.push('');
  o.push(
    plan.link
      ? `Enlace a esta placa (abre la web con estos valores): ${plan.link}`
      : 'Esta placa no tiene enlace: algún valor lleva más decimales de los que caben en él.',
  );
  o.push('');
  const has = (t: TestId) => legend.tests.includes(t);
  const signs = [
    legend.rows.length > 0 && '**t** temperatura (carril de purga)',
    has('flow') && '**FL** flujo',
    has('pa') && '**PA** K (pressure advance)',
    has('vol') && '**CA** caudal máximo',
    has('retract') && '**rE** retracción (torre)',
  ].filter(Boolean);
  if (legend.rows.length > 0) {
    const blocks = ['purga', has('flow') && 'flujo', has('pa') && 'K', has('vol') && 'caudal'].filter(Boolean);
    o.push(`La fila 1 es la más cercana al frente de la cama. Dentro de cada fila, de izquierda a derecha: ${blocks.join(', ')}.`);
    o.push('');
  }
  o.push(`Siglas rotuladas: ${signs.join(' · ')}.`);
  o.push('');
  if (legend.rows.length > 0) {
    o.push('## Filas (una por temperatura)');
    o.push('');
    for (const r of legend.rows) {
      o.push(`### Fila ${r.index + 1} — ${num(r.temp)} °C`);
      o.push('');
      if (has('flow')) o.push(`- **Flujo** (multiplicador; etiqueta = ×100): ${r.flow.map((f) => num(f.value, 3)).join(' · ')}`);
      if (has('pa')) o.push(`- **K** (etiqueta = K×1000 donde la hay): ${r.pa.map((p) => num(p.value, 4) + (p.label === null ? '' : ` [${p.label}]`)).join(' · ')}`);
      if (has('vol')) o.push(`- **Caudal** (mm³/s → mm/s): ${r.vol.map((v) => `${num(v.value, 1)} → ${num(v.speed, 0)}` + (v.label === null ? '' : ` [${v.label}]`)).join(' · ')}`);
      o.push('');
    }
  }
  for (const s of legend.towers) {
    o.push(`## Torre de retracción — ${num(s.temp)} °C (X=${num(s.x, 1)}, Y=${num(s.y, 1)})`);
    o.push('');
    o.push(
      (legend.rows.length === 0 ? '' : plan.layout.towerPlace === 'right' ? 'Está a la derecha de las filas y se imprime después de todas ellas. ' : 'Está detrás de las filas y se imprime después de todas ellas. ') +
        'Alturas Z en mm desde la cama, de abajo arriba; cada banda empieza con una ranura. Mide los hilos entre los dos pilares.',
    );
    o.push('');
    o.push('| Tramo | Z desde | Z hasta |');
    o.push('|---|---|---|');
    o.push(`| base maciza | ${num(s.base.zFrom, 2)} | ${num(s.base.zTo, 2)} |`);
    for (const b of s.bands) o.push(`| retracción ${num(b.retract, 2)} mm | ${num(b.zFrom, 2)} | ${num(b.zTo, 2)} |`);
    o.push('');
  }
  if (plan.warnings.length > 0) {
    o.push('## Avisos');
    o.push('');
    for (const w of plan.warnings) o.push(`- ${w.message}`);
    o.push('');
  }
  if (versionTag(version)) o.push(`Generada con filament-calibrator${versionTag(version)}.`, '');
  return o.join('\n');
}
