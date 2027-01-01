import { tau, pi, tint, between, type Tint, type Vec } from './art';
import { Sculpt } from './sculpt';

export type Surf = (u: number, v: number) => Vec;
export type Hue = (p: Vec, u: number, v: number) => Tint;
export type Kind = 'fur' | 'feather' | 'scale' | 'oak' | 'ear';
export type Cladding = {
  v0: number;
  v1: number;
  rows: number;
  cols: number;
  u0: number;
  u1: number;
  len: number;
  wid: number;
  lift: number;
  kind: Kind;
  flow?: number;
  scatter?: number;
  m?: number;
  k?: number;
  cup?: number;
  curve?: number;
};

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const ease = (lo: number, hi: number, x: number) => {
  const q = clamp((x - lo) / (hi - lo));
  return q * q * (3 - 2 * q);
};
export const noise = (i: number) => {
  const q = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return q - Math.floor(q);
};
export const bell = (x: number, w: number) => Math.exp(-(x * x) / (w * w));
export const plus = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const size = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec): Vec => {
  const l = size(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// Each key is [y, z, half width, half height, section tilt].
export function skin(keys: number[][], relief: (c: number, s: number, v: number) => number = () => 1): Surf {
  const sign = keys[keys.length - 1][1] < keys[0][1] ? -1 : 1;
  return (u, v) => {
    const x = clamp(v, 0, 0.99999) * (keys.length - 1),
      i = Math.floor(x),
      f = x - i;
    const at = (j: number) => {
      const b = keys[i][j] ?? 0,
        c = keys[i + 1][j] ?? 0;
      const a = keys[Math.max(0, i - 1)][j] ?? 0,
        d = keys[Math.min(keys.length - 1, i + 2)][j] ?? 0;
      return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    };
    const c = Math.cos(tau * u),
      s = Math.sin(tau * u),
      r = relief(c, s, v),
      q = at(4);
    const h = s * Math.max(0.001, at(3)) * r;
    return [sign * c * Math.max(0.001, at(2)) * r, at(0) + h * Math.cos(q), at(1) - h * Math.sin(q)];
  };
}

export function cover(a: Sculpt, surf: Surf, n: number, m: number, hue: Hue): void {
  a.grid(n, m, (u, v, col, row) => {
    const p = surf(u, v);
    return [p[0], p[1], p[2], hue(p, u, v), 0.94 + 0.1 * noise(col * 17 + row * 53)];
  });
}

export function profile(kind: Kind, v: number): number {
  if (kind === 'fur') return (1 - v) * (0.6 + 1.4 * v);
  if (kind === 'feather')
    return Math.sqrt(Math.max(0, 1 - v ** 4)) * (0.45 + 0.55 * Math.sin((Math.min(1, v * 1.6) * pi) / 2));
  if (kind === 'scale') return Math.min(1, Math.max(0, 1 - v) / 0.48) ** 0.75 * (0.86 + 0.14 * v);
  if (kind === 'ear') return Math.max(0, 1 - v) ** 0.75 * (0.75 + 0.6 * v);
  const lobe = Math.abs(2 * ((v * 4) % 1) - 1);
  return Math.max(0, Math.sin(pi * v ** 0.8)) * (0.5 + 0.5 * lobe) + 0.04 * (1 - v);
}

// A ribbed sheet growing along d, its outer face towards n.
export function blade(
  a: Sculpt,
  p: Vec,
  d: Vec,
  n: Vec,
  len: number,
  wid: number,
  kind: Kind,
  tone: Tint,
  tip: Tint,
  curve = 0,
  cup = 0.25,
  m = 4,
  k = 6
): void {
  const dir = unit(d),
    side = unit(cross(dir, n)),
    up = cross(side, dir);
  const ramp = Array.from({ length: k + 1 }, (_, i) => between(tone, tip, ease(0.25, 1, i / k)));
  a.grid(
    m,
    k,
    (u, v, _col, row) => {
      const s = u * 2 - 1,
        w = Math.max(0.015, profile(kind, v)) * wid;
      const along = len * v + (kind === 'oak' ? Math.abs(s) * w * 0.45 : 0);
      const out = curve * len * v * v + cup * wid * (1 - s * s) * (1 - 0.55 * v);
      let q = plus(plus(p, dir, along), side, s * w);
      q = plus(q, up, out);
      const rib = 1 - Math.abs(s);
      const light =
        kind === 'scale'
          ? 0.78 + 0.2 * (row % 2) + 0.15 * rib
          : kind === 'oak'
            ? 0.8 + 0.38 * rib ** 3
            : kind === 'feather'
              ? 0.84 + 0.24 * rib * rib + 0.06 * (row % 2)
              : 0.88 + 0.16 * v;
      return [q[0], q[1], q[2], ramp[row], light];
    },
    false
  );
}

export function clad(a: Sculpt, surf: Surf, o: Cladding, hue: Hue, tip: (base: Tint) => Tint): void {
  const e = 0.004;
  for (let r = 0; r < o.rows; r++)
    for (let c = 0; c < o.cols; c++) {
      const id = r * 71 + c * 13,
        loose = o.scatter ?? (o.kind === 'scale' ? 0 : 0.3);
      const v = o.v0 + ((o.v1 - o.v0) * (r + 0.5 + loose * (noise(id) - 0.5))) / o.rows;
      const u = o.u0 + ((o.u1 - o.u0) * (c + (r % 2 ? 0.75 : 0.25) + loose * (noise(id + 5) - 0.5))) / o.cols;
      const p = surf(u, v),
        du = plus(surf(u + e, v), p, -1),
        dv = plus(surf(u, v + e), p, -1);
      const n = unit(cross(du, dv)),
        girth = size(du) / e;
      const d = plus(unit([dv[0] * (o.flow ?? 1), dv[1] * (o.flow ?? 1), dv[2] * (o.flow ?? 1)]), n, o.lift);
      const base = tint(hue(p, u, v), 0.84 + 0.3 * noise(id + 9));
      blade(
        a,
        plus(p, n, 0.001),
        d,
        n,
        o.len * (0.5 + 0.5 * Math.min(1, girth)) * (0.9 + 0.2 * noise(id + 3)),
        (o.wid * girth * (o.u1 - o.u0)) / o.cols,
        o.kind,
        base,
        tip(base),
        o.curve ?? 0,
        o.cup ?? 0.25,
        o.m ?? 2,
        o.k ?? 3
      );
    }
}
