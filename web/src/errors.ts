import { Gcode3mfError, OrcaError, PlanError, PrusaError, TemplateError, type Issue, type Segment } from '../../core/src/index.ts';
import { t, type Lang } from './i18n.ts';

const STAGE: [new (...a: never[]) => Error, string][] = [
  [PlanError, 'err-plan'],
  [PrusaError, 'err-prusa'],
  [TemplateError, 'err-template'],
  [Gcode3mfError, 'err-3mf'],
  [OrcaError, 'err-orca'],
];

/**
 * Texto de un error para mostrarlo. El núcleo escribe sus mensajes en español: en inglés se antepone la etapa que
 * falló y se deja el mensaje original como detalle. Cualquier otro error (los de main.ts ya vienen en el idioma de la
 * interfaz) se devuelve sin tocar: main.ts los reconoce por su texto.
 */
export function explain(e: unknown, lang: Lang): string {
  if (!(e instanceof Error)) return String(e);
  const key = STAGE.find(([C]) => e instanceof C)?.[1];
  if (lang === 'es' || !key) return e.message;
  return `${t(lang, key)} ${t(lang, 'errDetail', { msg: e.message })}`;
}

/** El mensaje del núcleo cuando `explain` lo deja como detalle en español dentro de un texto inglés; si no, null. */
export const coreDetail = (e: unknown, lang: Lang): string | null => (e instanceof Error && explain(e, lang) !== e.message ? e.message : null);

/** Errores del validador de una misma regla, en el orden en que aparecen. */
export interface IssueGroup {
  code: string;
  issues: Issue[];
}

/**
 * Agrupa los errores por regla (código), sin perder ninguno: el orden es el de la primera aparición de cada regla y
 * «more-errors» (los que el validador ya no detalla) va siempre al final.
 */
export function groupIssues(errors: Issue[]): IssueGroup[] {
  const m = new Map<string, Issue[]>();
  for (const e of errors) m.set(e.code, [...(m.get(e.code) ?? []), e]);
  const out = [...m].map(([code, issues]) => ({ code, issues }));
  return [...out.filter((g) => g.code !== 'more-errors'), ...out.filter((g) => g.code === 'more-errors')];
}

/**
 * Dónde ocurre cada grupo en la cama: el destino del movimiento de la línea que señala el error. Sin posición (línea 0,
 * órdenes sin movimiento, fuera del cuerpo) no hay marca. `id` = `e{índice del grupo}`.
 */
export function issueMarks(groups: IssueGroup[], segments: Segment[]): { x: number; y: number; id: string }[] {
  const at = new Map<number, Segment>();
  for (const s of segments) if (s.inBody && Number.isFinite(s.x1) && Number.isFinite(s.y1) && !at.has(s.line)) at.set(s.line, s);
  return groups.flatMap((g, i) => {
    const seen = new Set<string>();
    return g.issues.flatMap((e) => {
      const s = at.get(e.line);
      if (!s || seen.has(`${s.x1},${s.y1}`)) return [];
      seen.add(`${s.x1},${s.y1}`);
      return [{ x: s.x1, y: s.y1, id: `e${i}` }];
    });
  });
}
