// Lo que corre en el Web Worker: leer la plantilla, autocomprobarla, generar y validar. Sin DOM, para probarlo con Vitest.
import {
  generateBambu,
  generateOrca,
  generatePrusa,
  Gcode3mfError,
  loadOrcaTemplate,
  loadPrusaTemplate,
  loadTemplate,
  OrcaError,
  PlanError,
  PrusaError,
  profileOf,
  TemplateError,
  type BambuOptions,
  type BambuResult,
  type BambuTemplate,
  type OrcaResult,
  type OrcaTemplate,
  type PrusaResult,
  type PrusaTemplate,
  type ProfileValues,
} from '../../core/src/index.ts';
import type { Brand } from './i18n.ts';

type Template = BambuTemplate | PrusaTemplate | OrcaTemplate;
export type Result = BambuResult | PrusaResult | OrcaResult;
/** Lo que la página necesita de la plantilla; la plantilla entera se queda en el worker. */
/** `profile`: los valores del perfil del archivo, para el «antes → después» del paso 4. */
export type Info = Pick<Template, 'printer' | 'nozzle' | 'material' | 'check'> & { brand: Brand; md5Bad: boolean; profile: ProfileValues; head?: number };
export type Req = { id: number } & ({ op: 'open'; bytes: Uint8Array; kind: 'bambu' | 'orca' | 'prusa' } | { op: 'run'; opts: BambuOptions });
export type Res = { id: number } & ({ ok: true; value: Info | Result } | { ok: false; err: { cls: number; message: string } });

/** Las clases de error que `explain` distingue. Al cruzar al hilo principal se pierde la clase: viaja su índice. */
const ERRORS = [PlanError, PrusaError, TemplateError, Gcode3mfError, OrcaError];

let tpl: Template | null = null;

function open(bytes: Uint8Array, kind: 'bambu' | 'orca' | 'prusa'): Info {
  tpl = null; // un archivo rechazado no deja el anterior para la siguiente generación
  const t = kind === 'bambu' ? loadTemplate(bytes) : kind === 'orca' ? loadOrcaTemplate(new TextDecoder().decode(bytes)) : loadPrusaTemplate(new TextDecoder().decode(bytes));
  tpl = t;
  const brand: Brand = 'entries' in t ? 'bambu' : 'layout' in t ? 'text' : 'prusa';
  return { brand, printer: t.printer, nozzle: t.nozzle, material: t.material, check: t.check, md5Bad: 'entries' in t && !t.check.md5Ok, profile: profileOf(t), head: 'entries' in t ? t.head : undefined };
}

function run(opts: BambuOptions): Result {
  if (!tpl) throw new Error('sin plantilla');
  return 'entries' in tpl ? generateBambu(tpl, opts) : 'layout' in tpl ? generateOrca(tpl, opts) : generatePrusa(tpl, opts);
}

export function handle(req: Req): Res {
  try {
    return { id: req.id, ok: true, value: req.op === 'open' ? open(req.bytes, req.kind) : run(req.opts) };
  } catch (e) {
    return { id: req.id, ok: false, err: { cls: ERRORS.findIndex((C) => e instanceof C), message: e instanceof Error ? e.message : String(e) } };
  }
}

/** El error con su clase de nuevo, para que `explain` dé el mismo texto que sin worker. */
export const revive = (err: { cls: number; message: string }): Error => new (ERRORS[err.cls] ?? Error)(err.message);
