// The brushes every picture is painted with. Nothing here needs a browser, so all of it can be tested.

export type RGB = number[];
export type Ramp = RGB[];
/** Where a picture throws light after dark. */
export type Halo = [x: number, y: number, small: boolean];

export const hash = (x: number, y: number, s = 0): number => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** A steady number for a name or id. */
export const seedOf = (text: string): number => { let h = 7; for (const c of text) h = Math.imul(h, 31) + c.codePointAt(0)! | 0; return h >>> 0; };
export const fl = Math.floor;
export const cl = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Smooth noise from 0 to 1. With a period it repeats after that many cells. */
export function noise(x: number, y: number, s = 0, period = 0): number {
  const i = fl(x), j = fl(y), w = (n: number): number => (period ? ((n % period) + period) % period : n);
  let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return mix(mix(hash(w(i), w(j), s), hash(w(i + 1), w(j), s), u), mix(hash(w(i), w(j + 1), s), hash(w(i + 1), w(j + 1), s), u), v);
}
export const fbm = (x: number, y: number, s: number): number => noise(x, y, s) * 0.6 + noise(x * 2.1, y * 2.1, s + 1) * 0.28 + noise(x * 4.3, y * 4.3, s + 2) * 0.12;

/** The nearest of many scattered points: which one, where we are from it, and how near its border. */
export function cells(x: number, y: number, size: number, s: number, sy = size, period = 0): { dx: number; dy: number; id: number; edge: number } {
  const i = fl(x / size), j = fl(y / sy), w = (n: number): number => (period ? ((n % period) + period) % period : n);
  let a = 1e9, b = 1e9, dx = 0, dy = 0, id = 0;
  for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
    const I = w(i + p), J = w(j + q);
    const ux = x - (i + p + 0.2 + 0.6 * hash(I, J, s)) * size, uy = y - (j + q + 0.2 + 0.6 * hash(I, J, s + 9)) * sy, d = Math.hypot(ux, (uy * size) / sy);
    if (d < a) { b = a; a = d; dx = ux / size; dy = uy / sy; id = hash(I, J, s + 5); } else if (d < b) b = d;
  }
  return { dx, dy, id, edge: b - a };
}

/** Throws on anything but #rrggbb: a mistyped colour once gave everyone red eyes. */
export function rgb(h: string): RGB {
  if (!/^#[0-9a-f]{6}$/i.test(h)) throw new Error(`Not a colour: ${h}`);
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
export const ramp = (...c: string[]): Ramp => c.map(rgb);
export const at = (r: Ramp, t: number): RGB => r[cl(fl(t * r.length), 0, r.length - 1)];
export const blend = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Six tones around one colour: shadows lean violet and highlights lean yellow, like afternoon sun. */
export function tones(hex: string, fallback = '#8a6a5a'): Ramp {
  const c = rgb(/^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback), dark = rgb('#2d1a4a'), light = rgb('#fff0b8');
  return [blend(c, dark, 0.68), blend(c, dark, 0.42), blend(c, dark, 0.17), c, blend(c, light, 0.3), blend(c, light, 0.58)];
}

export const P = {
  grass: ramp('#33703f', '#4a9038', '#68ae36', '#8cc63c', '#b3da48', '#dcee74'),
  leaf: ramp('#173f45', '#1f5a42', '#35803b', '#5ea637', '#94c83c', '#d3e85e'),
  leaf2: ramp('#1b3d55', '#24595a', '#357a52', '#569b4c', '#8abd52', '#c0dc74'),
  olive: ramp('#2f4238', '#4a6331', '#6f8a30', '#9cb035', '#c8d04a', '#eeea80'),
  pink: ramp('#6b2f6b', '#a0447f', '#d2648f', '#ef8fa4', '#fcbcbc', '#ffe6da'),
  gold: ramp('#7a3a30', '#ab5a28', '#d9842a', '#f1ab38', '#fccf5c', '#fff09c'),
  pine: ramp('#132f4a', '#17464f', '#22634f', '#3a8050', '#66a350'),
  bark: ramp('#35203a', '#523141', '#774a43', '#9f6c4b', '#c79660'),
  stone: ramp('#443d5c', '#625a78', '#857b92', '#a89fa8', '#cbc1bb', '#eadfca'),
  dirt: ramp('#a9683f', '#c98648', '#e2a45c', '#f0bd76', '#fad69a'),
  soil: ramp('#3f2333', '#5a3339', '#774641', '#945d4b', '#ae7657'),
  plaster: ramp('#a8806f', '#cfa98a', '#ead0a6', '#f8e6bf', '#fff6dc'),
  wood: ramp('#38202f', '#5a3437', '#80503e', '#a87048', '#cd965c', '#eabd80'),
  red: ramp('#5a2140', '#8d3140', '#bd4a3c', '#dc6a44', '#f29560', '#fcc48a'),
  blue: ramp('#262c62', '#34498a', '#456aa8', '#5b8fc4', '#86b7dc', '#bce0ec'),
  teal: ramp('#173c5a', '#1f5f72', '#2c8288', '#48a595', '#80caa6', '#c4e8c4'),
  green: ramp('#1f3b4a', '#2c5c4c', '#437f4c', '#66a054', '#96c266', '#cde08c'),
  violet: ramp('#352559', '#523a83', '#7655aa', '#9b7ac8', '#c3a6e2', '#e8d5f2'),
  slate: ramp('#25203c', '#3b3657', '#565273', '#767390', '#9d9bb0', '#c9c8d0'),
  hay: ramp('#86492f', '#bb7a2e', '#e3a638', '#f7ca50', '#ffe67c', '#fff8bc'),
  water: ramp('#1c58a6', '#2272bd', '#2c8fd2', '#45abe0', '#7accea', '#c2edf4'),
  iron: ramp('#2b2947', '#454466', '#66688a', '#9093ae', '#c3c8d6', '#f0f3f2'),
};

export class Sprite {
  readonly d: Uint8ClampedArray;
  /** What shines after dark: the same size as the picture, and clear everywhere else. */
  glow: Sprite | null = null;
  readonly halos: Halo[] = [];
  readonly w: number;
  readonly h: number;
  constructor(w: number, h: number) { this.w = Math.max(1, Math.ceil(w)); this.h = Math.max(1, Math.ceil(h)); this.d = new Uint8ClampedArray(this.w * this.h * 4); }

  px(x: number, y: number, c: RGB, t = 1): void {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const k = (y * this.w + x) * 4, d = this.d;
    if (this.glow) this.glow.d[k + 3] = 0;
    if (t < 1 && d[k + 3]) { for (let n = 0; n < 3; n++) d[k + n] = mix(d[k + n], c[n], t); return; }
    d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
  }
  on(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[((y | 0) * this.w + (x | 0)) * 4 + 3] > 0; }
  rect(x: number, y: number, w: number, h: number, color: string | RGB): void {
    const c = typeof color === 'string' ? rgb(color) : color;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }
  color(x: number, y: number): RGB { const k = ((y | 0) * this.w + (x | 0)) * 4; return [this.d[k], this.d[k + 1], this.d[k + 2]]; }
  /** Makes part of the picture shine after dark. Anything painted over it later covers the light. */
  light(x: number, y: number, w: number, h: number, color: string): void {
    this.glow ??= new Sprite(this.w, this.h);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.on(i, j)) this.glow.px(i, j, blend(this.color(i, j), rgb(color), 0.76));
    this.halos.push([x + w / 2, y + h / 2, w * h < 90]);
  }
  /** Lays violet shade over what is already there. */
  shade(x: number, y: number, w: number, h: number, t: number): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.on(i, j)) this.px(i, j, [48, 24, 72], t);
  }
  ball(cx: number, cy: number, rx: number, ry: number, r: Ramp, b = 0.62): void {
    for (let y = fl(cy - ry); y <= cy + ry; y++) for (let x = fl(cx - rx); x <= cx + rx; x++) {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
      if (u * u + v * v <= 1) this.px(x, y, at(r, cl(b - u * 0.24 - v * 0.36)));
    }
  }
  /** A dark line around the shape, taking its tint from what it surrounds. */
  outline(f = 0.42): this {
    const add: [number, number, RGB][] = [], d = this.d;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.on(x, y)) continue;
      for (const [a, b] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (this.on(x + a, y + b)) {
        const k = ((y + b) * this.w + x + a) * 4;
        add.push([x, y, [d[k] * f + 12, d[k + 1] * f * 0.8 + 4, d[k + 2] * f + 24]]);
        break;
      }
    }
    for (const [x, y, c] of add) this.px(x, y, c);
    return this;
  }
  private column(o: Sprite, from: number, x: number, y: number, dim = 0): void {
    for (let j = 0; j < o.h; j++) {
      if (!o.on(from, j)) continue;
      this.px(x, y + j, dim ? blend(o.color(from, j), [52, 26, 92], dim) : o.color(from, j));
      if (o.glow?.on(from, j)) { this.glow ??= new Sprite(this.w, this.h); this.glow.px(x, y + j, o.glow.color(from, j)); }
    }
  }
  /** Stands a flat picture up along a wall seen at an angle: `slope` is how much lower each column sits than the last. */
  slant(o: Sprite, x: number, y: number, slope: number, dim = 0): void {
    for (let i = 0; i < o.w; i++) this.column(o, i, x + i, y + fl(i * slope), dim);
    for (const [a, b, small] of o.halos) this.halos.push([a + x, b + y + a * slope, small]);
  }
  /** Lays a flat picture onto any sloping surface: `u` and `v` say where one step across and one step down it lead. */
  lay(o: Sprite, x: number, y: number, [ux, uy]: number[], [vx, vy]: number[], keep: (u: number, v: number) => boolean = () => true): void {
    const det = ux * vy - uy * vx, xs = [0, ux * o.w, vx * o.h, ux * o.w + vx * o.h], ys = [0, uy * o.w, vy * o.h, uy * o.w + vy * o.h];
    for (let j = fl(Math.min(...ys)); j <= Math.max(...ys); j++) for (let i = fl(Math.min(...xs)); i <= Math.max(...xs); i++) {
      const u = ((i + 0.5) * vy - (j + 0.5) * vx) / det, v = ((j + 0.5) * ux - (i + 0.5) * uy) / det;
      if (u >= 0 && v >= 0 && o.on(fl(u), fl(v)) && u < o.w && v < o.h && keep(u, v)) this.px(x + i, y + j, o.color(u, v));
    }
  }
  stamp(o: Sprite, x: number, y: number): void {
    for (let i = 0; i < o.w; i++) this.column(o, i, x + i, y);
    for (const [a, b, small] of o.halos) this.halos.push([a + x, b + y, small]);
  }
}

/** A third larger, still on whole pixels: grown four times with its corners rounded, then thinned to every third. */
export function enlarge(s: Sprite): Sprite {
  const twice = (a: Sprite): Sprite => {
    const o = new Sprite(a.w * 2, a.h * 2), code = (x: number, y: number): number => { if (!a.on(x, y)) return -1; const [r, g, b] = a.color(x, y); return (r << 16) | (g << 8) | b; };
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
      const me = code(x, y), up = code(x, y - 1), left = code(x - 1, y), right = code(x + 1, y), down = code(x, y + 1);
      const four = up !== down && left !== right ? [left === up ? up : me, up === right ? right : me, left === down ? down : me, down === right ? right : me] : [me, me, me, me];
      four.forEach((c, k) => { if (c >= 0) o.px(x * 2 + (k & 1), y * 2 + (k >> 1), [c >> 16, (c >> 8) & 255, c & 255]); });
    }
    return o;
  };
  const big = twice(twice(s)), out = new Sprite(Math.floor(big.w / 3), Math.floor(big.h / 3));
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) if (big.on(x * 3 + 1, y * 3 + 1)) out.px(x, y, big.color(x * 3 + 1, y * 3 + 1));
  return out;
}

/** Overlapping balls of leaves. Every leaf catches its own bit of sun. */
export function foliage(s: Sprite, balls: number[][], r: Ramp, seed: number, size = 5): void {
  const R = Math.max(...balls.map(b => b[2])), xs = balls.map(b => b[0]), ys = balls.map(b => b[1]);
  const x0 = Math.min(...xs) - R, x1 = Math.max(...xs) + R, y0 = Math.min(...ys) - R, y1 = Math.max(...ys) + R;
  for (const [cx, cy, rad] of balls) for (let y = fl(cy - rad - 3); y <= cy + rad + 3; y++) for (let x = fl(cx - rad - 3); x <= cx + rad + 3; x++) {
    const u = x - cx, v = (y - cy) * 1.12, L = cells(x, y, size, seed, size * 0.8);
    if (Math.hypot(u, v) > rad + (L.id - 0.5) * 4.5 - (L.edge < 0.7 ? 1 : 0)) continue;
    let t = 0.8 - ((x - x0) / (x1 - x0)) * 0.2 - ((y - y0) / (y1 - y0)) * 0.42 - (u / rad) * 0.18 - (v / rad) * 0.3 - (L.dx + L.dy) * 0.26 + (L.id - 0.5) * 0.2;
    if (L.edge < 0.8) t -= 0.12;
    s.px(x, y, at(r, cl(t)));
  }
}
