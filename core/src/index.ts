export * from './types.ts';
export { PRINTERS, MATERIALS } from './data.ts';
export { FLAVORS } from './flavor.ts';
export { GcodeBuilder } from './builder.ts';
export { resolvePlan, defaultTemps, findPosition, PlanError, retractLimit } from './plan.ts';
export { generate, generateFromPlan, BODY_START, BODY_END, SAFE_Z } from './generate.ts';
export { validateGcode } from './validate.ts';
export type { ValidationResult, ValidationContext, Segment, Issue } from './validate.ts';
export { sniff } from './sniff.ts';
export { renderSvg, topView } from './preview.ts';
export { TOWER_W, BASE_BRIM } from './tower.ts';
export { legendMarkdown } from './legend.ts';
export { profileOf, type ProfileValues } from './profile.ts';
export { ICONS, iconSvg, type IconKey } from './icons.ts';
export { decodeLink, encodeLink, linkId, plateCode, plateNumber, type PlateLink } from './link.ts';
export { qrMatrix, qrSvg } from './qr.ts';
export { extrusionLength, filamentArea } from './geom.ts';
export { loadTemplate, generateBambu, verifyFile } from './bambu/assemble.ts';
export type { BambuTemplate, BambuResult, BambuOptions } from './bambu/assemble.ts';
export { loadPrusaTemplate, generatePrusa, PrusaError } from './prusa.ts';
export type { PrusaTemplate, PrusaResult } from './prusa.ts';
export { loadOrcaTemplate, generateOrca, OrcaError } from './orca.ts';
export type { OrcaTemplate, OrcaResult } from './orca.ts';
export { expandTemplate, evalExpression, contextFromConfig, TemplateError } from './bambu/template.ts';
export { Gcode3mfError, gcodeMd5, readEntries, packEntries, checkMd5, checkStructure } from './bambu/gcode3mf.ts';

import type { CalibInput, GenerateResult } from './types.ts';
import { generate, SAFE_Z } from './generate.ts';
import { validateGcode, type ValidationResult } from './validate.ts';

/** Genera y valida. `gcode` solo debe entregarse al usuario si `validation.ok`. */
export function generateValidated(input: CalibInput): GenerateResult & { validation: ValidationResult } {
  const res = generate(input);
  const validation = validateGcode(res.gcode, {
    printer: res.plan.printer,
    material: res.plan.material,
    firstLayerH: res.plan.firstLayerH,
    safeStartZ: SAFE_Z,
  });
  return { ...res, validation };
}
