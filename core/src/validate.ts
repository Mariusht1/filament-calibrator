import type { MaterialDef, PrinterDef, Rect, Warning } from './types.ts';
import { filamentArea, pointInRect, segIntersectsRect } from './geom.ts';

export const BODY_START_MARK = 'CALIB_BODY_START';
export const BODY_END_MARK = 'CALIB_BODY_END';

export type SegKind = 'extrude' | 'travel' | 'z' | 'retract' | 'unretract';

export interface Segment {
  kind: SegKind;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  e: number;
  /** mm/min */
  f: number;
  line: number;
  inBody: boolean;
  elemType: string;
  elemId: string;
}

export interface Issue {
  code: string;
  line: number;
  message: string;
}

export interface ValidationContext {
  printer: PrinterDef;
  material: MaterialDef;
  firstLayerH: number;
  /** Z mínima del primer desplazamiento del cuerpo, cuando XY aún no se conoce. */
  safeStartZ?: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: Issue[];
  warnings: Warning[];
  segments: Segment[];
  stats: {
    filamentMm: number;
    /** Suma de longitud/velocidad: sin aceleraciones ni esperas de temperatura. */
    timeS: number;
    maxZ: number;
    bbox: Rect | null;
    maxNozzleTemp: number;
    maxBedTemp: number;
    maxVolumetric: number;
    maxSpeed: number;
  };
}

// Una letra suelta es un indicador sin valor (p. ej. «M104 S0 A» de Bambu); en G0/G1 no se admite.
const CHECKED = new Set(['G0', 'G1', 'M104', 'M109', 'M140', 'M190']);
const MAX_ISSUES = 60;
const CELL = 0.5;
const STEP = 0.25;
const EPS = 1e-6;

/** Órdenes que el simulador conoce y que no mueven ejes. M84 (motores) y G4 (pausa) no: dentro del cuerpo no tienen sitio. */
const PASSIVE = new Set(['M107', 'M106', 'M400', 'M900', 'M572', 'M73', 'M204', 'G21', 'M991', 'SET_PRESSURE_ADVANCE', 'SET_VELOCITY_LIMIT']);

/**
 * Simula el G-code y comprueba que es seguro. Trabaja sobre el texto final, no sobre el plan:
 * valida lo que realmente se va a imprimir.
 *
 * Solo se comprueba geométricamente el tramo entre CALIB_BODY_START y CALIB_BODY_END
 * (el inicio y el fin son de la máquina); las temperaturas se comprueban en todo el archivo.
 */
export function validateGcode(gcode: string, ctx: ValidationContext): ValidationResult {
  const { printer, material } = ctx;
  const bed = printer.bed;
  const safeStartZ = ctx.safeStartZ ?? 1;
  const errors: Issue[] = [];
  const warnings: Warning[] = [];
  const segments: Segment[] = [];
  let suppressed = 0;
  const err = (code: string, line: number, message: string) => {
    if (errors.length < MAX_ISSUES) errors.push({ code, line, message });
    else suppressed++;
  };

  // Mapa de alturas de lo ya impreso.
  const nx = Math.ceil((bed.x1 - bed.x0) / CELL) + 1;
  const ny = Math.ceil((bed.y1 - bed.y0) / CELL) + 1;
  const hm = new Float64Array(nx * ny);
  const cellOf = (x: number, y: number): number => {
    const i = Math.floor((x - bed.x0) / CELL);
    const j = Math.floor((y - bed.y0) / CELL);
    if (i < 0 || j < 0 || i >= nx || j >= ny) return -1;
    return j * nx + i;
  };
  let globalTop = 0;
  // Rejilla gruesa para la holgura del cabezal.
  const COARSE = 4;
  const cnx = Math.ceil((bed.x1 - bed.x0) / COARSE) + 1;
  const cny = Math.ceil((bed.y1 - bed.y0) / COARSE) + 1;
  const coarse = new Float64Array(cnx * cny);

  let x = NaN;
  let y = NaN;
  let z = NaN;
  let f = 0;
  let absXYZ = true;
  let relE = false;
  let lastE = 0;
  let retracted = 0;
  let nozzleTarget = 0;
  let inBody = false;
  let bodySeen = false;
  let bodyClosed = false;
  let elemType = '';
  let elemId = '';
  const fArea = filamentArea(material.filamentDiameter);
  const stats = { filamentMm: 0, timeS: 0, maxZ: 0, bbox: null as Rect | null, maxNozzleTemp: 0, maxBedTemp: 0, maxVolumetric: 0, maxSpeed: 0 };

  const lines = gcode.split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    const lineNo = li + 1;
    const rawLine = lines[li];
    const sc = rawLine.indexOf(';');
    const code = (sc >= 0 ? rawLine.slice(0, sc) : rawLine).trim();
    const comment = sc >= 0 ? rawLine.slice(sc + 1).trim() : '';

    if (comment) {
      if (comment.startsWith(BODY_START_MARK)) {
        if (bodySeen) err('marker-duplicate', lineNo, `Marcador ${BODY_START_MARK} repetido.`);
        inBody = true;
        bodySeen = true;
        // El inicio de máquina deja la boquilla en un sitio que no conocemos.
        x = NaN;
        y = NaN;
        z = NaN;
        retracted = 0;
      } else if (comment.startsWith(BODY_END_MARK)) {
        if (!inBody) err('marker-duplicate', lineNo, `Marcador ${BODY_END_MARK} sin cuerpo abierto o repetido.`);
        if (Math.abs(retracted) > EPS) err('retract-unbalanced', lineNo, `El cuerpo termina con ${retracted.toFixed(5)} mm retraídos sin recuperar.`);
        inBody = false;
        bodyClosed = true;
      } else if (comment.startsWith('ELEM ')) {
        const parts = comment.split(/\s+/);
        elemType = parts[1] ?? '';
        elemId = parts[2] ?? '';
      }
    }
    if (!code) continue;
    // Un número mal calculado se escribe como "NaN" o "Infinity"; ninguna orden válida los lleva.
    if (/NaN|Infinity/.test(code)) err('not-a-number', lineNo, `La orden lleva un valor que no es un número: "${code}".`);

    const tokens = code.split(/\s+/);
    const c = tokens[0].toUpperCase();
    const args: Record<string, number> = {};
    for (let t = 1; t < tokens.length; t++) {
      const m = /^([A-Za-z])(-?(?:\d+(?:\.\d+)?|\.\d+))$/.exec(tokens[t]);
      if (m) {
        const letter = m[1].toUpperCase();
        // Aquí gana el último argumento y Marlin toma el primero: con uno repetido no se sabe qué valor se aplica.
        if (CHECKED.has(c) && letter in args) err('bad-arg', lineNo, `Argumento repetido "${letter}" en ${c}.`);
        args[letter] = Number(m[2]);
      }
      else if (CHECKED.has(c) && !(c !== 'G0' && c !== 'G1' && /^[A-Za-z]$/.test(tokens[t]))) err('bad-arg', lineNo, `Argumento ilegible "${tokens[t]}" en ${c}.`);
    }

    if (c === 'G90') absXYZ = true;
    else if (c === 'G91') {
      absXYZ = false;
      if (inBody) err('relative-xyz', lineNo, 'Coordenadas relativas (G91) dentro del cuerpo.');
    } else if (c === 'M82') {
      relE = false;
      if (inBody) err('absolute-e', lineNo, 'Extrusión absoluta (M82) dentro del cuerpo.');
    } else if (c === 'M83') relE = true;
    else if (c === 'G92') {
      if ('E' in args) lastE = args.E;
      if ('X' in args || 'Y' in args || 'Z' in args) err('g92-xyz', lineNo, 'G92 sobre X/Y/Z no admitido.');
      else if (inBody && !('E' in args)) err('g92-no-e', lineNo, 'G92 sin E dentro del cuerpo: puede fijar la posición de todos los ejes.');
    } else if (c === 'G28') {
      x = NaN;
      y = NaN;
      z = NaN;
      if (inBody) err('home-in-body', lineNo, 'G28 dentro del cuerpo.');
    } else if (c === 'M104' || c === 'M109') {
      const tN = c === 'M109' ? Math.max(args.S ?? -Infinity, args.R ?? -Infinity) : args.S;
      if (tN !== undefined && tN > -Infinity) {
        // Marlin: M109 R fija el objetivo cuando no hay S.
        const target = args.S ?? (c === 'M109' ? args.R : undefined);
        if (target !== undefined) nozzleTarget = target;
        stats.maxNozzleTemp = Math.max(stats.maxNozzleTemp, tN);
        if (printer.maxNozzleTemp !== null && tN > printer.maxNozzleTemp)
          err('nozzle-temp', lineNo, `Boquilla a ${tN} °C: supera el máximo del modelo (${printer.maxNozzleTemp} °C).`);
        // Sin máximo del modelo, el del filamento, como en el plan (solo en el cuerpo: el inicio es de la máquina).
        else if (inBody && printer.maxNozzleTemp === null && tN > material.tempMax)
          err('nozzle-over-material', lineNo, `Boquilla a ${tN} °C: supera el máximo del filamento (${material.tempMax} °C) y no se conoce el del modelo.`);
      }
    } else if (c === 'M140' || c === 'M190') {
      const tB = c === 'M190' ? Math.max(args.S ?? -Infinity, args.R ?? -Infinity) : args.S;
      if (tB !== undefined && tB > -Infinity) {
        stats.maxBedTemp = Math.max(stats.maxBedTemp, tB);
        if (printer.maxBedTemp !== null && tB > printer.maxBedTemp)
          err('bed-temp', lineNo, `Cama a ${tB} °C: supera el máximo del modelo (${printer.maxBedTemp} °C).`);
      }
    } else if (bodyClosed && !inBody && (c === 'G0' || c === 'G1' || c === 'G2' || c === 'G3')) {
      // Final de máquina: no se simula entero (lleva arcos y tramos relativos), pero ningún
      // movimiento puede dejar la boquilla por debajo de lo impreso.
      if ('Z' in args && !Number.isNaN(z)) {
        const target = absXYZ ? args.Z : z + args.Z;
        if (target < globalTop - EPS)
          err('end-z-below-print', lineNo, `El final de máquina baja a Z=${target.toFixed(3)} con piezas impresas hasta Z=${globalTop.toFixed(3)}.`);
        z = target;
      }
    } else if (c === 'G0' || c === 'G1') {
      if ('F' in args) f = args.F;
      if (!absXYZ) {
        if (inBody) err('relative-xyz', lineNo, 'Movimiento en coordenadas relativas dentro del cuerpo: no se simula.');
        continue;
      }
      const nxp = 'X' in args ? args.X : x;
      const nyp = 'Y' in args ? args.Y : y;
      const nzp = 'Z' in args ? args.Z : z;
      let e = 0;
      if ('E' in args) {
        e = relE ? args.E : args.E - lastE;
        if (!relE) lastE = args.E;
      }
      const movesXY = ('X' in args || 'Y' in args) && !(nxp === x && nyp === y);
      const movesZ = 'Z' in args && nzp !== z;
      // Ni extrusión (sin XY no se mide el caudal) ni retracción (no se lleva la cuenta): no se simula.
      if (inBody && !movesXY && movesZ && e !== 0) err('z-with-e', lineNo, 'Movimiento solo en Z con extrusión o retracción: no se simula.');
      const kind: SegKind = movesXY ? (e > EPS ? 'extrude' : 'travel') : movesZ ? 'z' : e < 0 ? 'retract' : 'unretract';
      const seg: Segment = { kind, x0: x, y0: y, z0: z, x1: nxp, y1: nyp, z1: nzp, e, f, line: lineNo, inBody, elemType, elemId };
      if (movesXY || movesZ || e !== 0) segments.push(seg);

      // --- Retracción ---
      if (!movesXY && !movesZ && e !== 0) {
        // Nunca más rápido que lo que pide el perfil: un filamento flexible se atasca.
        const top = e < 0 ? printer.retractSpeed : (printer.deretractSpeed ?? printer.retractSpeed);
        if (inBody && f > Math.round(top * 60) + EPS) err('retract-speed', lineNo, `${e < 0 ? 'Retracción' : 'Desretracción'} a ${f / 60} mm/s: el perfil pide ${top}.`);
        if (e < 0) retracted += -e;
        else {
          if (inBody && e > retracted + EPS)
            err('unretract-excess', lineNo, `Desretracción de ${e} mm con solo ${retracted.toFixed(5)} mm retraídos.`);
          retracted = Math.max(0, retracted - e);
        }
        if (f > 0) stats.timeS += Math.abs(e) / (f / 60);
      } else if (movesXY && e < -EPS && inBody) {
        err('negative-e-move', lineNo, 'Movimiento en XY con extrusión negativa.');
      }

      if (inBody && (movesXY || movesZ)) {
        checkMove(seg, movesXY, movesZ);
      }
      if (movesXY && e > EPS) stats.filamentMm += e;
      x = nxp;
      y = nyp;
      z = nzp;
    } else if (inBody && (c === 'M220' || c === 'M221')) {
      if (args.S !== 100) err('speed-factor', lineNo, `${c} con S distinto de 100 (o sin S): cambia velocidad o caudal sin que se simule.`);
    } else if (inBody && !PASSIVE.has(c)) {
      // Fuera del cuerpo (inicio y fin de máquina) hay decenas de órdenes propias del firmware.
      err('unsupported-command', lineNo, `Orden "${c}" no simulada dentro del cuerpo.`);
    }
  }

  function checkMove(s: Segment, movesXY: boolean, movesZ: boolean): void {
    const zKnown = !Number.isNaN(s.z1);
    if (movesXY && !zKnown) {
      err('z-unknown', s.line, 'Movimiento en XY sin haber fijado antes la altura Z.');
      return;
    }
    if (zKnown) {
      if (s.z1 < ctx.firstLayerH - EPS) err('z-too-low', s.line, `Z=${s.z1} por debajo de la primera capa (${ctx.firstLayerH}).`);
      if (s.z1 > printer.maxZ + EPS) err('z-too-high', s.line, `Z=${s.z1} supera la altura imprimible (${printer.maxZ}).`);
      stats.maxZ = Math.max(stats.maxZ, s.z1);
    }
    if (!movesXY) {
      // Solo Z: comprobar que no baja dentro de algo impreso.
      if (!Number.isNaN(s.x1) && !Number.isNaN(s.y1)) {
        const ci = cellOf(s.x1, s.y1);
        if (ci >= 0 && s.z1 < hm[ci] - EPS) err('collision', s.line, `Baja a Z=${s.z1} sobre material impreso hasta Z=${hm[ci].toFixed(3)}.`);
      }
      if (s.f > 0 && s.f / 60 > printer.maxSpeedZ + EPS) err('speed-z', s.line, `Velocidad en Z ${(s.f / 60).toFixed(1)} mm/s supera ${printer.maxSpeedZ}.`);
      if (s.f > 0 && !Number.isNaN(s.z0)) stats.timeS += Math.abs(s.z1 - s.z0) / (s.f / 60);
      return;
    }

    // Destino dentro de la cama y fuera de zonas excluidas.
    if (!pointInRect(s.x1, s.y1, bed, 1e-6)) {
      err('out-of-bed', s.line, `Destino (${s.x1}, ${s.y1}) fuera del área imprimible.`);
      return;
    }
    const speed = s.f / 60;
    stats.maxSpeed = Math.max(stats.maxSpeed, speed);
    if (speed > printer.maxSpeedXY + EPS) err('speed-xy', s.line, `Velocidad ${speed.toFixed(1)} mm/s supera el máximo del modelo (${printer.maxSpeedXY}).`);
    if (s.f <= 0) err('no-feedrate', s.line, 'Movimiento sin velocidad (F) definida.');

    const startKnown = !Number.isNaN(s.x0) && !Number.isNaN(s.y0);
    if (!startKnown) {
      // Primer desplazamiento del cuerpo: no conocemos el origen, solo exigimos ir alto.
      if (s.kind === 'extrude') err('extrude-unknown-pos', s.line, 'Extrusión sin posición de origen conocida.');
      if (s.z1 < safeStartZ - EPS) err('first-travel-low', s.line, `El primer desplazamiento va a Z=${s.z1}; debe ir a Z≥${safeStartZ}.`);
      for (const ex of printer.exclude) {
        if (pointInRect(s.x1, s.y1, ex, -1e-6)) err('exclude-zone', s.line, 'Destino dentro de una zona excluida.');
      }
      return;
    }
    if (movesZ && s.kind === 'extrude') err('extrude-z-change', s.line, 'Extrusión con cambio de Z en el mismo movimiento.');

    for (const ex of printer.exclude) {
      if (segIntersectsRect(s.x0, s.y0, s.x1, s.y1, ex)) {
        err('exclude-zone', s.line, 'El movimiento cruza una zona excluida.');
        break;
      }
    }

    const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
    if (speed > 0) stats.timeS += len / speed;

    if (s.kind === 'extrude') {
      if (Math.abs(retracted) > EPS) err('extrude-retracted', s.line, `Extrusión con ${retracted.toFixed(5)} mm aún retraídos.`);
      if (!relE) err('absolute-e', s.line, 'Extrusión en modo absoluto.');
      if (nozzleTarget < material.tempMin) err('cold-extrusion', s.line, `Extrusión con la boquilla a ${nozzleTarget} °C, por debajo del mínimo del material (${material.tempMin} °C).`);
      const q = len > 0 ? ((s.e * fArea) / len) * speed : 0;
      stats.maxVolumetric = Math.max(stats.maxVolumetric, q);
      if (printer.maxVolumetric !== null && q > printer.maxVolumetric * 1.001)
        err('volumetric', s.line, `Caudal ${q.toFixed(1)} mm³/s supera el máximo del hotend (${printer.maxVolumetric}).`);
      const bb = stats.bbox;
      if (!bb) stats.bbox = { x0: Math.min(s.x0, s.x1), y0: Math.min(s.y0, s.y1), x1: Math.max(s.x0, s.x1), y1: Math.max(s.y0, s.y1) };
      else {
        bb.x0 = Math.min(bb.x0, s.x0, s.x1);
        bb.y0 = Math.min(bb.y0, s.y0, s.y1);
        bb.x1 = Math.max(bb.x1, s.x0, s.x1);
        bb.y1 = Math.max(bb.y1, s.y0, s.y1);
      }
    }

    // Choque de la punta con lo ya impreso, muestreando el trayecto.
    const steps = Math.max(1, Math.ceil(len / STEP));
    let hit = false;
    for (let i = 0; i <= steps && !hit; i++) {
      const t = i / steps;
      const px = s.x0 + (s.x1 - s.x0) * t;
      const py = s.y0 + (s.y1 - s.y0) * t;
      const pz = s.z0 + (s.z1 - s.z0) * t;
      const ci = cellOf(px, py);
      if (ci >= 0 && pz < hm[ci] - EPS) {
        err('collision', s.line, `Pasa a Z=${pz.toFixed(3)} sobre material impreso hasta Z=${hm[ci].toFixed(3)} en (${px.toFixed(1)}, ${py.toFixed(1)}).`);
        hit = true;
      }
    }

    // Holgura del cabezal: nada más alto que la punta + nozzle_height dentro del radio de holgura.
    const zMin = Math.min(s.z0, s.z1);
    if (globalTop > zMin + printer.nozzleHeight + EPS) {
      const R = printer.clearanceRadius;
      const cells = Math.ceil(R / COARSE);
      const probe = (px: number, py: number): boolean => {
        const ci = Math.floor((px - bed.x0) / COARSE);
        const cj = Math.floor((py - bed.y0) / COARSE);
        for (let dj = -cells; dj <= cells; dj++) {
          for (let di = -cells; di <= cells; di++) {
            const i = ci + di;
            const j = cj + dj;
            if (i < 0 || j < 0 || i >= cnx || j >= cny) continue;
            if (Math.hypot(di, dj) * COARSE > R) continue;
            if (coarse[j * cnx + i] > zMin + printer.nozzleHeight + EPS) return true;
          }
        }
        return false;
      };
      const n = Math.max(1, Math.ceil(len / COARSE));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        if (probe(s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t)) {
          err('head-clearance', s.line, `El cabezal pasa a Z=${zMin} a menos de ${R} mm de algo ${printer.nozzleHeight} mm más alto que la punta.`);
          break;
        }
      }
    }

    if (s.kind === 'extrude') {
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = s.x0 + (s.x1 - s.x0) * t;
        const py = s.y0 + (s.y1 - s.y0) * t;
        const ci = cellOf(px, py);
        if (ci >= 0 && s.z1 > hm[ci]) hm[ci] = s.z1;
        const gi = Math.floor((px - bed.x0) / COARSE);
        const gj = Math.floor((py - bed.y0) / COARSE);
        if (gi >= 0 && gj >= 0 && gi < cnx && gj < cny && s.z1 > coarse[gj * cnx + gi]) coarse[gj * cnx + gi] = s.z1;
      }
      globalTop = Math.max(globalTop, s.z1);
    }
  }

  if (!bodySeen) err('no-body', 0, `Falta el marcador ${BODY_START_MARK}.`);
  else if (!bodyClosed) err('no-body-end', 0, `Falta el marcador ${BODY_END_MARK}.`);
  if (suppressed > 0) errors.push({ code: 'more-errors', line: 0, message: `…y ${suppressed} errores más.` });
  if (printer.maxNozzleTemp === null) warnings.push({ code: 'nozzle-limit-unverified', message: 'No se ha comprobado la temperatura máxima de boquilla (límite SIN VERIFICAR).' });
  if (printer.maxBedTemp === null) warnings.push({ code: 'bed-limit-unverified', message: 'No se ha comprobado la temperatura máxima de cama (límite SIN VERIFICAR).' });
  if (printer.maxVolumetric === null) warnings.push({ code: 'flow-limit-unverified', message: 'No se ha comprobado el caudal máximo del hotend (límite SIN VERIFICAR).' });

  return { ok: errors.length === 0, errors, warnings, segments, stats };
}
