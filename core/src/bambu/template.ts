/*
 * Intérprete de las plantillas de G-code de los perfiles de Bambu Studio / OrcaSlicer
 * (machine_start_gcode, machine_end_gcode, layer_change_gcode…).
 *
 * Subconjunto admitido (el que usan los perfiles BBL, docs/INVESTIGACION.md §3.2):
 *   {if c} … {elsif c} … {else} … {endif}   anidados, con condiciones multilínea
 *   {expresión}  [variable]
 *   + - * / %   == != < > <= >=   && || !   ?:   v[i]   max() min() ceil() floor() round()
 *   Dialecto de PrusaSlicer (contrastado con un .gcode real de XL, docs/PENDIENTE.md §2):
 *   and or not   =~ /regex/   !~ /regex/   is_nil()
 *
 * Reglas de seguridad:
 *   - una variable desconocida es un ERROR, nunca un valor por defecto;
 *   - las ramas no tomadas no se evalúan (pueden nombrar variables que no conocemos);
 *   - una división entre dos enteros que no sea exacta trunca si los dos son literales; si interviene una variable es
 *     un ERROR: sin saber el tipo de la opción en el laminador no podemos decidir entre división entera y real. Las
 *     opciones que el laminador define como reales se pasan en `contextFromConfig` (floatKeys) y dividen como reales.
 *
 * La semántica no sale de documentación sino de contrastar con archivos reales: ver
 * `selfCheck` en assemble.ts y docs/VALIDACION.md.
 */

export type Scalar =
  | { k: 'i'; v: number }
  | { k: 'd'; v: number }
  | { k: 's'; v: string }
  | { k: 'b'; v: boolean };
export type Value = Scalar | { k: 'v'; v: Scalar[] };
export type Context = Map<string, Value>;

export class TemplateError extends Error {}

export const int = (v: number): Scalar => ({ k: 'i', v: Math.trunc(v) });
export const dbl = (v: number): Scalar => ({ k: 'd', v });
export const str = (v: string): Scalar => ({ k: 's', v });
export const bool = (v: boolean): Scalar => ({ k: 'b', v });
export const vec = (v: Scalar[]): Value => ({ k: 'v', v });

/** Convierte un valor de configuración (siempre texto en project_settings.config) en escalar. */
export function parseConfigScalar(s: string): Scalar {
  if (/^-?\d+$/.test(s)) return int(Number(s));
  if (/^-?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(s)) return dbl(Number(s));
  return str(s);
}

/**
 * Contexto a partir del JSON de project_settings.config. `floatKeys` son las opciones que el laminador define como
 * reales: su valor es real aunque se escriba sin punto («21»), como en el laminador; el resto se deduce del texto.
 */
export function contextFromConfig(config: Record<string, unknown>, floatKeys?: ReadonlySet<string>): Context {
  const ctx: Context = new Map();
  for (const [key, raw] of Object.entries(config)) {
    const scalar = (x: unknown): Scalar => {
      const s = parseConfigScalar(String(x));
      return floatKeys?.has(key) && s.k === 'i' ? dbl(s.v) : s;
    };
    if (Array.isArray(raw)) ctx.set(key, vec(raw.map(scalar)));
    else if (typeof raw === 'string') ctx.set(key, scalar(raw));
    else if (typeof raw === 'number') ctx.set(key, Number.isInteger(raw) ? int(raw) : dbl(raw));
    else if (typeof raw === 'boolean') ctx.set(key, bool(raw));
  }
  return ctx;
}

/** Como el `operator<<` de C++ con la precisión por defecto: 6 cifras significativas. */
export function formatDouble(v: number): string {
  if (!Number.isFinite(v)) throw new TemplateError(`Número no finito en la plantilla: ${v}`);
  if (v === 0) return '0';
  // Se mira ya redondeado: 999999,5 se escribiría «1e+06» (ostringstream, PlaceholderParser.cpp:278-281 de BS-2273; Orca y Prusa SIN VERIFICAR).
  const r = Number(v.toPrecision(6));
  const a = Math.abs(r);
  if (a >= 1e6 || a < 1e-4) throw new TemplateError(`Número fuera del rango admitido para formatear: ${v}`);
  return String(r);
}

export function formatScalar(s: Scalar): string {
  switch (s.k) {
    case 'i':
      return String(s.v);
    case 'd':
      return formatDouble(s.v);
    case 's':
      return s.v;
    case 'b':
      return s.v ? 'true' : 'false';
  }
}

/* ---------- Expresiones ---------- */

type Tok = { t: 'num'; v: number; isInt: boolean } | { t: 'str'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string };

const WORD_OPS: Record<string, string> = { and: '&&', or: '||', not: '!' };
const OPS = ['||', '&&', '=~', '!~', '==', '!=', '<=', '>=', '(', ')', '[', ']', ',', '?', ':', '<', '>', '+', '-', '*', '/', '%', '!'];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      const j = src.indexOf(c, i + 1);
      if (j < 0) throw new TemplateError(`Cadena sin cerrar en: ${src}`);
      out.push({ t: 'str', v: src.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    const num = /^(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?/.exec(src.slice(i));
    if (num) {
      out.push({ t: 'num', v: Number(num[0]), isInt: /^\d+$/.test(num[0]) });
      i += num[0].length;
      continue;
    }
    const prev = out[out.length - 1];
    if (c === '/' && prev?.t === 'op' && (prev.v === '=~' || prev.v === '!~')) {
      const j = src.indexOf('/', i + 1);
      if (j < 0) throw new TemplateError(`Expresión regular sin cerrar en: ${src}`);
      out.push({ t: 'str', v: src.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      out.push(id[0] in WORD_OPS ? { t: 'op', v: WORD_OPS[id[0]] } : { t: 'id', v: id[0] });
      i += id[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new TemplateError(`Símbolo no admitido "${c}" en: ${src}`);
    out.push({ t: 'op', v: op });
    i += op.length;
  }
  return out;
}

type Node =
  | { n: 'lit'; v: Scalar }
  | { n: 'var'; name: string }
  | { n: 'idx'; name: string; index: Node }
  | { n: 'un'; op: string; a: Node }
  | { n: 'bin'; op: string; a: Node; b: Node }
  | { n: 'tern'; c: Node; a: Node; b: Node }
  | { n: 'call'; fn: string; args: Node[] }
  | { n: 'interp'; x: Node; pts: [Node, Node][] };

const FUNCS = new Set(['max', 'min', 'ceil', 'floor', 'round', 'is_nil']);
const BIN_LEVELS = [['||'], ['&&'], ['==', '!=', '=~', '!~'], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];

function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = (v?: string) => {
    const t = toks[p];
    return t !== undefined && t.t === 'op' && (v === undefined || t.v === v) ? t : undefined;
  };
  const eat = (v: string) => {
    if (!peek(v)) throw new TemplateError(`Se esperaba "${v}" en: ${src}`);
    p++;
  };

  function ternary(): Node {
    const c = binary(0);
    if (peek('?')) {
      p++;
      const a = ternary();
      eat(':');
      const b = ternary();
      return { n: 'tern', c, a, b };
    }
    return c;
  }
  function binary(level: number): Node {
    if (level >= BIN_LEVELS.length) return unary();
    let a = binary(level + 1);
    for (;;) {
      const t = peek();
      if (!t || !BIN_LEVELS[level].includes(t.v)) return a;
      p++;
      a = { n: 'bin', op: t.v, a, b: binary(level + 1) };
    }
  }
  function unary(): Node {
    const t = peek();
    if (t && (t.v === '-' || t.v === '+' || t.v === '!')) {
      p++;
      return { n: 'un', op: t.v, a: unary() };
    }
    return primary();
  }
  function primary(): Node {
    const t = toks[p];
    if (t === undefined) throw new TemplateError(`Expresión incompleta: ${src}`);
    if (t.t === 'num') {
      p++;
      return { n: 'lit', v: t.isInt ? int(t.v) : dbl(t.v) };
    }
    if (t.t === 'str') {
      p++;
      return { n: 'lit', v: str(t.v) };
    }
    if (t.t === 'id') {
      p++;
      if (t.v === 'true' || t.v === 'false') return { n: 'lit', v: bool(t.v === 'true') };
      if (peek('(') && t.v === 'interpolate_table') {
        // interpolate_table(x, (x0, y0), (x1, y1), …) de PrusaSlicer y OrcaSlicer (PlaceholderParser.cpp:2192, 2216-2223).
        p++;
        // La gramática del laminador toma `unary_expression`, no una expresión completa: una operación como argumento
        // va entre paréntesis (PlaceholderParser.cpp:2216-2223).
        const x = unary();
        const pts: [Node, Node][] = [];
        while (peek(',')) {
          p++;
          if (peek(')')) break; // coma final
          eat('(');
          const px = unary();
          eat(',');
          const py = unary();
          eat(')');
          pts.push([px, py]);
        }
        eat(')');
        return { n: 'interp', x, pts };
      }
      if (peek('(')) {
        if (!FUNCS.has(t.v)) throw new TemplateError(`Función no admitida: ${t.v}()`);
        p++;
        const args: Node[] = [];
        if (!peek(')')) {
          args.push(ternary());
          while (peek(',')) {
            p++;
            args.push(ternary());
          }
        }
        eat(')');
        return { n: 'call', fn: t.v, args };
      }
      if (peek('[')) {
        p++;
        const index = ternary();
        eat(']');
        return { n: 'idx', name: t.v, index };
      }
      return { n: 'var', name: t.v };
    }
    if (t.v === '(') {
      p++;
      const e = ternary();
      eat(')');
      return e;
    }
    throw new TemplateError(`Símbolo inesperado "${t.v}" en: ${src}`);
  }

  const node = ternary();
  if (p !== toks.length) throw new TemplateError(`Sobra texto en la expresión: ${src}`);
  return node;
}

const isNum = (s: Scalar): s is { k: 'i' | 'd'; v: number } => s.k === 'i' || s.k === 'd';

function truthy(s: Scalar): boolean {
  if (s.k === 'b') return s.v;
  if (isNum(s)) return s.v !== 0;
  throw new TemplateError(`Se esperaba un valor lógico y hay la cadena "${s.v}"`);
}

function numOf(s: Scalar, what: string): number {
  if (isNum(s)) return s.v;
  if (s.k === 'b') return s.v ? 1 : 0;
  throw new TemplateError(`Se esperaba un número en ${what} y hay la cadena "${s.v}"`);
}

export interface EvalOpts {
  /** Índice que se usa cuando una variable vectorial aparece sin índice. */
  currentExtruder?: number;
}

/** ¿Es el árbol solo literales enteros y aritmética? Entonces su tipo es entero con seguridad (no depende de la configuración). */
function isIntConst(n: Node): boolean {
  if (n.n === 'lit') return n.v.k === 'i';
  if (n.n === 'un') return (n.op === '-' || n.op === '+') && isIntConst(n.a);
  if (n.n === 'bin') return ['+', '-', '*', '/', '%'].includes(n.op) && isIntConst(n.a) && isIntConst(n.b);
  return false;
}

function evalNode(node: Node, ctx: Context, o: EvalOpts): Scalar {
  const lookup = (name: string): Value => {
    const v = ctx.get(name);
    if (v === undefined) throw new TemplateError(`Variable desconocida en la plantilla: ${name}`);
    return v;
  };
  const scalarOf = (name: string): Scalar => {
    const v = lookup(name);
    if (v.k !== 'v') return v;
    const i = o.currentExtruder ?? 0;
    const el = v.v[i] ?? v.v[0];
    if (el === undefined) throw new TemplateError(`Vector vacío: ${name}`);
    return el;
  };

  switch (node.n) {
    case 'lit':
      return node.v;
    case 'var':
      return scalarOf(node.name);
    case 'idx': {
      const v = lookup(node.name);
      const i = evalNode(node.index, ctx, o);
      if (i.k !== 'i') throw new TemplateError(`Índice no entero en ${node.name}[…]`);
      if (v.k !== 'v') {
        if (i.v === 0) return v;
        throw new TemplateError(`${node.name} no es un vector y se indexa con ${i.v}`);
      }
      // Fuera de rango -> primer elemento, como ConfigOptionVector::get_at() del laminador.
      // Comprobado con un archivo real de H2D: nozzle_temperature_initial_layer[-1] da el valor del primero.
      const el = v.v[i.v] ?? v.v[0];
      if (el === undefined) throw new TemplateError(`Vector vacío: ${node.name}`);
      return el;
    }
    case 'un': {
      const a = evalNode(node.a, ctx, o);
      if (node.op === '!') return bool(!truthy(a));
      if (!isNum(a)) throw new TemplateError(`Operador unario ${node.op} sobre algo que no es un número`);
      return { k: a.k, v: node.op === '-' ? -a.v : a.v };
    }
    case 'tern':
      return truthy(evalNode(node.c, ctx, o)) ? evalNode(node.a, ctx, o) : evalNode(node.b, ctx, o);
    case 'interp': {
      // PlaceholderParser.cpp:1670-1708: primer tramo con x0 <= x <= x1, interpolación lineal; X crecientes; fuera de la
      // tabla solo se admite un margen EPSILON (1e-4); más allá, error. El resultado es real.
      const x = numOf(evalNode(node.x, ctx, o), 'interpolate_table()');
      const pts = node.pts.map(([a, b]) => [numOf(evalNode(a, ctx, o), 'interpolate_table()'), numOf(evalNode(b, ctx, o), 'interpolate_table()')]);
      if (pts.length === 0) throw new TemplateError('interpolate_table() sin ningún punto');
      const EPS = 1e-4;
      let out: number | undefined;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        if (x0 > x1) throw new TemplateError('Las X de interpolate_table() deben ser crecientes');
        if (out === undefined && x >= x0 && x <= x1) {
          if (x === x0) out = y0;
          else if (x === x1) out = y1;
          else if (Math.abs(x0 - x1) < EPS) out = 0.5 * (y0 + y1);
          else out = y0 + (y1 - y0) * ((x - x0) / (x1 - x0));
        }
      }
      if (out === undefined) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (x > first[0] - EPS && x < first[0]) out = first[1];
        else if (x > last[0] && x < last[0] + EPS) out = last[1];
        else throw new TemplateError('El valor de interpolate_table() queda fuera de la tabla');
      }
      return dbl(out);
    }
    case 'call': {
      const args = node.args.map((a) => evalNode(a, ctx, o));
      // PrusaSlicer escribe «nil» en la configuración para un valor anulable sin definir.
      if (node.fn === 'is_nil') {
        if (args.length !== 1) throw new TemplateError('is_nil() necesita un argumento');
        return bool(args[0].k === 's' && args[0].v === 'nil');
      }
      const nums = args.map((a) => numOf(a, `${node.fn}()`));
      const allInt = args.every((a) => a.k === 'i');
      if (node.fn === 'max' || node.fn === 'min') {
        if (nums.length !== 2) throw new TemplateError(`${node.fn}() necesita dos argumentos`);
        const r = node.fn === 'max' ? Math.max(nums[0], nums[1]) : Math.min(nums[0], nums[1]);
        return allInt ? int(r) : dbl(r);
      }
      if (nums.length !== 1) throw new TemplateError(`${node.fn}() necesita un argumento`);
      // round() como std::round, que aleja de cero las mitades (PlaceholderParser.cpp:355 de BS-2273; Orca y Prusa SIN VERIFICAR); «+ 0» quita el -0.
      const x = nums[0];
      return int(node.fn === 'ceil' ? Math.ceil(x) : node.fn === 'floor' ? Math.floor(x) : Math.sign(x) * Math.round(Math.abs(x)) + 0);
    }
    case 'bin': {
      if (node.op === '&&') return bool(truthy(evalNode(node.a, ctx, o)) && truthy(evalNode(node.b, ctx, o)));
      if (node.op === '||') return bool(truthy(evalNode(node.a, ctx, o)) || truthy(evalNode(node.b, ctx, o)));
      const a = evalNode(node.a, ctx, o);
      const b = evalNode(node.b, ctx, o);
      if (node.op === '=~' || node.op === '!~') {
        if (a.k !== 's' || b.k !== 's') throw new TemplateError(`Operador ${node.op} sobre algo que no es una cadena`);
        let whole: boolean;
        // Lista blanca: solo escapes con el mismo significado en boost::regex (perl) y en JavaScript, y sin clases POSIX ni
        // grupos especiales «(?…)». Lo demás (\p, \x{..}, \N, \A, \h…) JavaScript lo lee distinto: se rechaza.
        if (/\[\[:|\\[^dDwWsSbB.\\/[\](){}|*+?^$-]|\(\?/.test(b.v)) throw new TemplateError(`Expresión regular no admitida: /${b.v}/`);
        try {
          // Coincidencia COMPLETA: los tres laminadores usan boost::regex_match (Bambu Studio PlaceholderParser.cpp:647,
          // OrcaSlicer :774, PrusaSlicer :681). «/PLA|PETG/» no casa con «PLA-CF».
          whole = new RegExp(`^(?:${b.v})$`, 's').test(a.v);
        } catch {
          throw new TemplateError(`Expresión regular no admitida: /${b.v}/`);
        }
        return bool(node.op === '=~' ? whole : !whole);
      }
      if (node.op === '==' || node.op === '!=') {
        let eq: boolean;
        if (a.k === 's' || b.k === 's') {
          if (a.k !== b.k) throw new TemplateError('Comparación entre cadena y número');
          eq = a.v === b.v;
          // Con algún real, iguales si difieren menos de 1e-8 (PlaceholderParser.cpp:520-522 de BS-2273; en OrcaSlicer y PrusaSlicer, SIN VERIFICAR).
        } else if (a.k === 'd' || b.k === 'd') eq = Math.abs(numOf(a, node.op) - numOf(b, node.op)) < 1e-8;
        else eq = numOf(a, node.op) === numOf(b, node.op);
        return bool(node.op === '==' ? eq : !eq);
      }
      const x = numOf(a, node.op);
      const y = numOf(b, node.op);
      switch (node.op) {
        case '<':
          return bool(x < y);
        case '>':
          return bool(x > y);
        case '<=':
          return bool(x <= y);
        case '>=':
          return bool(x >= y);
      }
      const bothInt = a.k === 'i' && b.k === 'i';
      switch (node.op) {
        case '+':
          return bothInt ? int(x + y) : dbl(x + y);
        case '-':
          return bothInt ? int(x - y) : dbl(x - y);
        case '*':
          return bothInt ? int(x * y) : dbl(x * y);
        case '%':
          if (!bothInt) throw new TemplateError('Operador % con operandos no enteros');
          if (y === 0) throw new TemplateError('Módulo por cero');
          return int(x % y);
        case '/':
          if (y === 0) throw new TemplateError('División por cero en la plantilla');
          if (bothInt) {
            if (x % y === 0) return int(x / y);
            // Dos literales enteros (sin punto) dividen como enteros en C++ y truncan: «24/20» vale 1 (Bambu Studio
            // PlaceholderParser.cpp:472, OrcaSlicer :577, PrusaSlicer :486). Con una variable de por medio no se sabe si el
            // laminador la tiene como entera o real (una opción real escrita «15» llega como entera): se rechaza.
            if (isIntConst(node.a) && isIntConst(node.b)) return int(Math.trunc(x / y));
            throw new TemplateError(`División ambigua entre enteros (${x}/${y}): no se sabe si es entera o real`);
          }
          return dbl(x / y);
      }
      throw new TemplateError(`Operador no admitido: ${node.op}`);
    }
  }
}

export function evalExpression(src: string, ctx: Context, o: EvalOpts = {}): Scalar {
  return evalNode(parse(src), ctx, o);
}

/* ---------- Plantillas ---------- */

interface Frame {
  /** El bloque que lo contiene está activo. */
  parentActive: boolean;
  /** Alguna rama anterior de este if ya se tomó. */
  taken: boolean;
  /** La rama actual está activa. */
  active: boolean;
  sawElse: boolean;
}

/** Expande una plantilla. Lanza TemplateError ante cualquier cosa que no entienda. */
export function expandTemplate(template: string, ctx: Context, o: EvalOpts = {}): string {
  const out: string[] = [];
  const stack: Frame[] = [];
  const active = () => (stack.length === 0 ? true : stack[stack.length - 1].active);
  let i = 0;
  let lit = '';
  const flush = () => {
    if (lit && active()) out.push(lit);
    lit = '';
  };

  while (i < template.length) {
    const c = template[i];
    if (c === '{') {
      const j = template.indexOf('}', i + 1);
      if (j < 0) throw new TemplateError('Llave "{" sin cerrar en la plantilla');
      const body = template.slice(i + 1, j).trim();
      flush();
      i = j + 1;
      const kw = /^(if|elsif|else|endif)\b/.exec(body);
      if (kw) {
        const rest = body.slice(kw[1].length).trim();
        if (kw[1] === 'if') {
          const parentActive = active();
          const cond = parentActive ? truthy(evalExpression(rest, ctx, o)) : false;
          stack.push({ parentActive, taken: cond, active: parentActive && cond, sawElse: false });
        } else {
          const f = stack[stack.length - 1];
          if (!f) throw new TemplateError(`{${kw[1]}} sin {if}`);
          if (kw[1] === 'endif') stack.pop();
          else if (f.sawElse) throw new TemplateError(`{${kw[1]}} después de {else}`);
          else if (kw[1] === 'else') {
            f.active = f.parentActive && !f.taken;
            f.taken = true;
            f.sawElse = true;
          } else {
            const cond = f.parentActive && !f.taken ? truthy(evalExpression(rest, ctx, o)) : false;
            f.active = f.parentActive && !f.taken && cond;
            if (cond) f.taken = true;
          }
        }
        continue;
      }
      if (active()) out.push(formatScalar(evalExpression(body, ctx, o)));
      continue;
    }
    if (c === '[') {
      const m = /^\[([A-Za-z_][A-Za-z0-9_]*)\]/.exec(template.slice(i, i + 80));
      if (m) {
        flush();
        if (active()) {
          // Forma antigua [variable]: el laminador la expande con serialize() (PlaceholderParser.cpp, legacy_variable_expansion):
          // un booleano sale «1» o «0», no «true» o «false» (esas son de la forma {expresión}).
          const v = evalExpression(m[1], ctx, o);
          out.push(v.k === 'b' ? (v.v ? '1' : '0') : formatScalar(v));
        }
        i += m[0].length;
        continue;
      }
    }
    lit += c;
    i++;
  }
  flush();
  if (stack.length > 0) throw new TemplateError('{if} sin {endif} en la plantilla');
  return out.join('');
}
