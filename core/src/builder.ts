import type { Rect } from './types.ts';
import { extrusionLength, inflate, num, round, segIntersectsRect } from './geom.ts';

export interface BuilderOpts {
  filamentDiameter: number;
  /** Retracción por defecto, mm. */
  retractLen: number;
  retractSpeed: number;
  deretractSpeed?: number;
  travelSpeed: number;
  zSpeed: number;
  zHop: number;
  /** Los desplazamientos más largos que esto retraen y suben Z. */
  minRetractTravel: number;
  /** Holgura sobre lo ya impreso al pasar por encima, mm. */
  clearance: number;
  /** Z segura para el primer desplazamiento, cuando la posición aún es desconocida. */
  startZ: number;
}

export interface LineStyle {
  w: number;
  h: number;
  flow: number;
  speed: number;
}

export interface TravelOpts {
  /** Desplazamiento a la altura de capa, sin subir Z, con esta retracción (0 = sin retraer). */
  flat?: boolean;
  retractLen?: number;
  /** Altura mínima a la que debe quedar la boquilla tras el desplazamiento. */
  minZ?: number;
}

interface Obstacle {
  box: Rect;
  top: number;
}

/**
 * Escribe G-code con extrusión relativa y coordenadas absolutas, llevando la cuenta de
 * posición, retracción y de lo ya impreso (para pasar por encima con holgura).
 *
 * Invariantes:
 *  - nunca se extruye con filamento retraído;
 *  - toda desretracción devuelve exactamente lo retraído (mismo número emitido);
 *  - un desplazamiento nunca baja Z antes de moverse en XY.
 */
export class GcodeBuilder {
  readonly out: string[] = [];
  x = NaN;
  y = NaN;
  /** Z real de la boquilla (NaN = desconocida). */
  z = NaN;
  /** Z de la capa que se está imprimiendo. */
  layerZ: number;
  retracted = 0;
  filamentUsed = 0;
  private f = -1;
  private elem = 'none';
  private readonly obstacles = new Map<string, Obstacle>();
  readonly o: BuilderOpts;

  constructor(o: BuilderOpts) {
    this.o = o;
    this.layerZ = o.startZ;
  }

  raw(line: string): void {
    this.out.push(line);
  }

  comment(text: string): void {
    this.out.push(`; ${text}`);
  }

  /** Marca el elemento al que pertenecen las extrusiones siguientes. */
  /** Líneas extra al empezar un elemento (p. ej. el tipo de trazo que espera el visor del laminador). */
  onElement: (type: string) => string[] = () => [];

  element(type: string, id: string): void {
    this.elem = id;
    this.out.push(`;ELEM ${type} ${id}`);
    for (const l of this.onElement(type)) this.out.push(l);
  }

  setLayer(z: number): void {
    this.layerZ = round(z, 3);
  }

  private move(parts: string[], mmPerS: number): void {
    const F = Math.round(mmPerS * 60);
    if (!(F >= 1)) throw new Error(`Velocidad no válida: ${mmPerS} mm/s`);
    if (F !== this.f) {
      parts.push(`F${F}`);
      this.f = F;
    }
    this.out.push(`G1 ${parts.join(' ')}`);
  }

  private moveZ(z: number): void {
    z = round(z, 3);
    this.move([`Z${num(z)}`], this.o.zSpeed);
    this.z = z;
  }

  retract(len: number = this.o.retractLen): void {
    if (this.retracted > 0 || len <= 0) return;
    const e = round(len, 5);
    this.move([`E-${num(e, 5)}`], this.o.retractSpeed);
    this.retracted = e;
  }

  unretract(): void {
    if (this.retracted <= 0) return;
    this.move([`E${num(this.retracted, 5)}`], this.o.deretractSpeed ?? this.o.retractSpeed);
    this.retracted = 0;
  }

  /** Altura de lo ya impreso bajo el trayecto hasta (x,y). */
  private topAlong(x: number, y: number): number {
    let top = 0;
    for (const ob of this.obstacles.values()) {
      if (segIntersectsRect(this.x, this.y, x, y, inflate(ob.box, 2))) top = Math.max(top, ob.top);
    }
    return top;
  }

  /** Desplazamiento sin extruir. No baja Z: la bajada se hace al empezar a extruir (`land`). */
  travel(x: number, y: number, opts: TravelOpts = {}): void {
    x = round(x, 3);
    y = round(y, 3);
    const unknown = Number.isNaN(this.x) || Number.isNaN(this.z);
    const dist = unknown ? Infinity : Math.hypot(x - this.x, y - this.y);

    if (opts.flat && !unknown && this.z <= this.layerZ + 1e-9) {
      if (dist < 1e-9) return;
      if (this.z < this.layerZ - 1e-9) this.moveZ(this.layerZ);
      this.retract(opts.retractLen ?? this.o.retractLen);
      this.move([`X${num(x)}`, `Y${num(y)}`], this.o.travelSpeed);
      this.x = x;
      this.y = y;
      return;
    }

    const lifted = unknown || this.z > this.layerZ + 1e-9;
    const short = !unknown && dist <= this.o.minRetractTravel && opts.minZ === undefined && !lifted;
    if (short) {
      if (dist < 1e-9) return;
      if (this.z < this.layerZ - 1e-9) this.moveZ(this.layerZ);
      this.move([`X${num(x)}`, `Y${num(y)}`], this.o.travelSpeed);
      this.x = x;
      this.y = y;
      return;
    }

    this.retract();
    let target = this.layerZ + this.o.zHop;
    if (unknown) target = Math.max(target, this.o.startZ);
    else target = Math.max(target, this.topAlong(x, y) + this.o.clearance);
    if (opts.minZ !== undefined) target = Math.max(target, opts.minZ);
    if (Number.isNaN(this.z) || target > this.z + 1e-9) this.moveZ(target);
    if (unknown || dist >= 1e-9) this.move([`X${num(x)}`, `Y${num(y)}`], this.o.travelSpeed);
    this.x = x;
    this.y = y;
  }

  /** Baja a la altura de capa y desretrae. */
  land(): void {
    if (Number.isNaN(this.z) || Math.abs(this.z - this.layerZ) > 1e-9) this.moveZ(this.layerZ);
    this.unretract();
  }

  /** Extruye en línea recta hasta (x,y). */
  line(x: number, y: number, s: LineStyle): void {
    x = round(x, 3);
    y = round(y, 3);
    if (Number.isNaN(this.x)) throw new Error('line() sin posición conocida');
    const len = Math.hypot(x - this.x, y - this.y);
    if (len < 1e-9) return;
    const e = round(extrusionLength(s.flow, s.w, s.h, len, this.o.filamentDiameter), 5);
    if (e <= 0) {
      this.travel(x, y, { flat: true, retractLen: 0 });
      return;
    }
    this.land();
    const x0 = this.x;
    const y0 = this.y;
    this.move([`X${num(x)}`, `Y${num(y)}`, `E${num(e, 5)}`], s.speed);
    this.x = x;
    this.y = y;
    this.filamentUsed += e;
    this.note(x0, y0, x, y);
  }

  private note(x0: number, y0: number, x1: number, y1: number): void {
    const ob = this.obstacles.get(this.elem);
    if (!ob) {
      this.obstacles.set(this.elem, {
        box: { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) },
        top: this.layerZ,
      });
      return;
    }
    ob.box.x0 = Math.min(ob.box.x0, x0, x1);
    ob.box.y0 = Math.min(ob.box.y0, y0, y1);
    ob.box.x1 = Math.max(ob.box.x1, x0, x1);
    ob.box.y1 = Math.max(ob.box.y1, y0, y1);
    ob.top = Math.max(ob.top, this.layerZ);
  }

  /** Altura máxima impresa hasta ahora. */
  maxTop(): number {
    let top = 0;
    for (const ob of this.obstacles.values()) top = Math.max(top, ob.top);
    return top;
  }

  /** Retrae y sube a `z` (para el final). */
  liftTo(z: number): void {
    this.retract();
    if (Number.isNaN(this.z) || z > this.z + 1e-9) this.moveZ(z);
  }

  toString(): string {
    return this.out.join('\n') + '\n';
  }
}
