import { material as lit } from './surface';
import * as T from 'three';
import { Art, col, pi, tau, type Tint, type Vec } from './art';

/** One draw per joint. Roughness and translucence travel with the vertices,
 * so a buckle, a sleeve and a hand can all sit in the same buffer. */
const surfaces = {
  // highlight strength, sharpness, fibre, warmth
  straw: [0.097, 0.071, 0.95, 0.09],
  crust: [0.076, 0.046, 0, 0.349],
  wool: [0.08, 0.1, 1, 0],
  linen: [0.08, 0.18, 0.74, 0],
  leather: [0.21, 0.25, 0.18, 0],
  hair: [0.145, 0.23, 0.13, 0.035],
  fur: [0.08, 0.104, 0.23, 0.212],
  skin: [0.1, 0.135, 0, 1],
  lip: [0.155, 0.27, 0, 0.74],
  eye: [0.46, 0.98, 0, 0.01],
  cornea: [1, 0.5, 0, 0],
  brass: [0.86, 0.46, 0, 0],
  glass: [0.392, 0.94, 0, 0],
  lacquer: [0.32, 0.32, 0.08, 0],
  clay: [0.105, 0.101, 0, 0],
  ink: [0, 0.01, 0, 0],
};
export type Surface = keyof typeof surfaces;
export const characterMaterial = lit('figure', { vertexColors: true, side: T.DoubleSide });

export type Section = [height: number, radiusX: number, radiusZ?: number, z?: number, x?: number, light?: number];
export type Knot = [x: number, y: number, z: number, radius: number, thickness?: number];
export type Sample = [number, number, number, Tint, number?];
export const sin = Math.sin,
  cos = Math.cos;
export const sq = (x: number) => x * x;
export const ramp = (start: number, end: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return x * x * (3 - 2 * x);
};
export function shape(t: number) {
  return Math.max(0.00001, Math.sin(t * pi));
}
export function blend(a: number, b: number, u: number) {
  return a + (b - a) * u;
}

/** Catmull-Rom sections with linear end tangents. */
function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
export function curve(values: number[][], u: number) {
  const m = values.length - 1,
    s = u * m,
    j = Math.max(0, Math.min(m - 1, Math.floor(s))),
    t = s - j;
  const a = values[j - 1],
    b = values[j],
    c = values[j + 1],
    d = values[j + 2];
  return b.map((v, i) => cubic(a ? a[i] : 2 * v - c[i], v, c[i], d ? d[i] : 2 * c[i] - v, t));
}

/** Fit a ribbon or round stroke along a centre line. Transport the frame
 * from row to row so a lock of hair cannot flip where its tangent turns. */
export function stroke(a: Art, tone: Tint, points: Knot[], n = 7, steps = 2, axis: Vec = [0, 0, 1], grooves = 0) {
  const knots = points.map(([x, y, z, r, d = r]) => [x, y, z, r, d]);
  const count = (points.length - 1) * steps;
  const rows = Array.from({ length: count + 1 }, (_, i) => curve(knots, i / count));
  const tangent = new T.Vector3(),
    out = new T.Vector3(...axis),
    across = new T.Vector3();
  const base = col(tone);
  a.grid(n, count, (u, t, i, j) => {
    if (!i) {
      const b = rows[j + 1] ?? rows[j],
        c = rows[j - 1] ?? rows[j];
      tangent.set(b[0] - c[0], b[1] - c[1], b[2] - c[2]).normalize();
      across.crossVectors(tangent, out);
      if (across.lengthSq() < 1e-8) {
        // When the path starts along the reference normal, project a
        // transverse direction into the first ring's own plane.
        if (Math.abs(tangent.x) < 0.9) across.set(1, 0, 0);
        else across.set(0, 1, 0);
        across.addScaledVector(tangent, -across.dot(tangent));
      }
      across.normalize();
      out.crossVectors(across, tangent).normalize();
    }
    const [x, y, z, w, d] = rows[j];
    const v = u * tau,
      glint = grooves ? cos(v * grooves + 0.42 * sin(t * 5.2)) : 0;
    const h = 1 + 0.035 * glint;
    const r1 = Math.max(0.000001, w) * sin(v) * h,
      r2 = Math.max(0.000001, d) * cos(v) * h;
    return [
      x + r1 * across.x + r2 * out.x,
      y + r1 * across.y + r2 * out.y,
      z + r1 * across.z + r2 * out.z,
      base,
      0.934 + 0.093 * cos(v) + glint * 0.107,
    ];
  });
}
export function lathe(
  a: Art,
  tone: Tint,
  profile: Section[],
  n = 24,
  vary?: (p: Sample, angle: number, v: number, j: number) => void
) {
  const c = col(tone);
  a.grid(n, profile.length - 1, (u, v, _i, j) => {
    const angle = u * tau,
      [y, w, d = w, z = 0, x = 0, light = 1] = profile[j];
    const p: Sample = [x + w * sin(angle), y, z + d * cos(angle), c, light];
    vary?.(p, angle, v, j);
    return p;
  });
}

export class Sculpt extends Art {
  private ranges: [number, Surface, number?][] = [];
  constructor(readonly fine = true) {
    super();
  }
  use(surface: Surface) {
    this.ranges.push([this.vertices, surface]);
    return this;
  }
  // Store the interpupillary half-distance as part of this surface.
  // The shader can then resolve the iris even in a full-screen portrait.
  cornea(centre: number) {
    this.ranges.push([this.vertices, 'cornea', Math.round((255 * (centre - 24)) / 25)]);
    return this;
  }
  count(n: number, minimum = 5) {
    return this.fine ? n : Math.max(minimum, Math.round(n * 0.56));
  }
  form(tone: Tint, profile: Section[], n = 26, vary?: (p: Sample, angle: number, v: number, j: number) => void) {
    lathe(this, tone, profile, this.count(n), vary);
  }
  line(tone: Tint, points: Knot[], n = 7, steps = 2, axis: Vec = [0, 0, 1], grooves = 0) {
    stroke(
      this,
      tone,
      points,
      this.count(n),
      this.fine ? steps : Math.max(1, Math.round(steps * 0.56)),
      axis,
      grooves
    );
  }
  oval(tone: Tint, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, n = 16, rotation: Vec = [0, 0, 0]) {
    const [pitch, yaw, roll] = rotation,
      m = new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')),
      p = new T.Vector3();
    const c = col(tone);
    this.grid(this.count(n, 8), this.count(Math.ceil(n * 0.605), 5), (u, v) => {
      const h = (v - 0.5) * pi,
        t = u * tau;
      p.set(rx * cos(h) * sin(t), ry * sin(h), rz * cos(h) * cos(t)).applyMatrix4(m);
      return [x + p.x, y + p.y, z + p.z, c, 0.933 + 0.114 * sin(h)];
    });
  }
  /** A horizontal rolled edge, closed round the back. */
  piping(tone: Tint, y: number, w: number, d: number, r: number, z = 0, x = 0, n = 36, warp?: (u: number) => number) {
    const c = col(tone);
    this.grid(this.count(n), this.fine ? 7 : 5, (u, v) => {
      const t = u * tau,
        q = v * tau,
        dr = r * cos(q);
      return [
        x + sin(t) * (w + dr),
        y + r * sin(q) + (warp?.(t) ?? 0),
        z + cos(t) * (d + dr),
        c,
        0.91 + 0.132 * sin(q),
      ];
    });
  }
  override mesh(parent: T.Object3D, material: T.Material = characterMaterial, cast = true, receive = true) {
    const vertices = this.vertices,
      ranges = this.ranges;
    const m = super.mesh(parent, material, cast, receive);
    const data = new Uint8Array(vertices * 4);
    ranges.unshift([0, 'clay']);
    for (let i = 0; i < ranges.length; i++) {
      const [from, surface, radius] = ranges[i],
        to = ranges[i + 1]?.[0] ?? vertices;
      const [a, b, c, d] = surfaces[surface].map((v) => Math.round(v * 255));
      for (let j = from * 4; j < to * 4; j += 4) {
        data[j] = a;
        data[j + 1] = radius ?? b;
        data[j + 2] = c;
        data[j + 3] = d;
      }
    }
    m.geometry.setAttribute('finish', new T.BufferAttribute(data, 4, true));
    this.ranges = [];
    return m;
  }
}
