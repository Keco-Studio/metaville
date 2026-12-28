import { TERRAINS, type Season, type Terrain } from '@metaville/shared';
import { TH, TW } from './angle';
import { rim, type Footways } from './footways';
import { blossom } from './nature';
import { P, at, blend, cells, cl, fl, hash, noise, rgb, type RGB, type Ramp } from './pixels';
import { GREENS, SNOW } from './season';

/** Borders between kinds of land are worked out on tiles this wide, then stretched to the view. */
const T = 32;
export const CHUNK = 256;
const N = 256, M = 40, SIZE = CHUNK + M * 2;
const ID = Object.fromEntries(TERRAINS.map((t, i) => [t, i])) as Record<Terrain, number>;
const LUSH = new Set([ID.grass, ID.forest, ID.tall_grass, ID.wall, ID.hill]);

/** A square of colour that repeats without a seam. */
class Cloth {
  readonly d = new Uint8ClampedArray(N * N * 3);
  px(x: number, y: number, c: RGB): void { const k = ((fl(y) & 255) * N + (fl(x) & 255)) * 3; this.d[k] = c[0]; this.d[k + 1] = c[1]; this.d[k + 2] = c[2]; }
  fill(f: (x: number, y: number) => RGB): this { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) this.px(x, y, f(x, y)); return this; }
}
const soft = (x: number, y: number, s: number): number => noise(x / 32, y / 32, s, 8) * 0.62 + noise(x / 16, y / 16, s + 1, 16) * 0.38;

/** Grass as thousands of small tufts, back to front, each with a dark foot and a sunlit tip. */
function turf(r: Ramp, seed: number, count: number, tall: number, bright: number): Cloth {
  const c = new Cloth().fill((x, y) => at(r, cl(bright - 0.14 + (soft(x, y, seed) - 0.5) * 0.4 + (hash(x, y, seed) - 0.5) * 0.12)));
  for (let i = 0; i < count; i++) {
    const y = (i / count) * N, x = hash(i, 1, seed) * N, h = tall * (0.6 + hash(i, 2, seed) * 0.8), t = bright + (soft(x, y, seed) - 0.5) * 0.4 + (hash(i, 3, seed) - 0.5) * 0.12;
    for (const [dx, k] of [[-1, 0.7], [0, 1], [1.4, 0.8]]) for (let j = 0; j < h * k; j++) c.px(x + dx * (1 + j / h), y - j, at(r, cl(t - 0.12 + (j / (h * k)) * 0.24)));
    if (hash(i, 4, seed) < 0.45) c.px(x, y + 1, at(r, cl(t - 0.22)));
  }
  return c;
}

const cloths = new Map<string, Cloth>();
/** How much snow lies on trodden and dug ground, thicker in places. */
const dusted = (c: Cloth, seed: number): Cloth => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 3; c.px(x, y, blend([c.d[k]!, c.d[k + 1]!, c.d[k + 2]!], SNOW, 0.3 + cl((soft(x, y, seed) - 0.35) * 2.4) * 0.5)); } return c; };
/** What one kind of ground looks like in a season, painted the first time it is needed. */
function cloth(t: Terrain, season: Season): Cloth {
  if (t === 'wall') t = 'forest';
  const key = `${t} ${season}`, old = cloths.get(key);
  if (old) return old;
  const made = weave(t, season);
  cloths.set(key, made);
  return made;
}
/** Everything a season's ground is made of, in pieces small enough to paint between two frames. */
export const groundJobs = (season: Season): (() => void)[] => TERRAINS.map(t => () => void cloth(t, season));
function weave(t: Terrain, season: Season): Cloth {
  const g = GREENS[season], winter = season === 'winter';
  if (t === 'grass') return turf(g.grass, 1, 3000, 5, winter ? 0.7 : 0.58);
  if (t === 'tall_grass') return turf([...g.grass.slice(1), rgb(winter ? '#ffffff' : '#f4f49a')], 5, 5200, 9, 0.6);
  // The floor of the woods is under snow as well, not the color of the trees.
  if (t === 'forest') return turf(winter ? g.grass : g.leaf, 9, 3600, 5, winter ? 0.56 : 0.5);
  if (t === 'water') return new Cloth();
  if (t === 'hill') {
    const c = turf(g.olive, 13, 2600, 4, 0.62);
    for (let i = 0; i < 46; i++) { // stones showing through on the hills
      const cx = hash(i, 1, 14) * N, cy = hash(i, 2, 14) * N, r = 3 + hash(i, 3, 14) * 7;
      for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) { const v = y / (r * 0.66), u = x / r; if (u * u + v * v < 1) c.px(cx + x, cy + y, u * u + v * v > 0.8 && v > 0 ? g.olive[1]! : at(P.stone, cl(0.76 - u * 0.2 - v * 0.34 + (hash(fl(x / 3), fl(y / 2), i) - 0.5) * 0.2))); }
    }
    return c;
  }
  if (t === 'path') {
    const c = new Cloth().fill((x, y) => at(P.dirt, cl(0.62 + (soft(x, y, 21) - 0.5) * 0.4 + (noise(x / 8, y / 2, 22, 32) - 0.5) * (y % 2 ? 0.34 : 0.2))));
    for (let i = 0; i < 62; i++) { // flat stones trodden into the path
      const cx = hash(i, 1, 23) * N, cy = hash(i, 2, 23) * N, r = 3 + hash(i, 3, 23) * 6;
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const u = x / r, v = y / (r * 0.58), q = Math.abs(u) ** 2.6 + Math.abs(v) ** 2.6; if (q < 1) c.px(cx + x, cy + y, q > 0.72 && v > 0 ? P.dirt[0] : at(P.stone, cl(0.84 - u * 0.14 - v * 0.2))); }
    }
    return winter ? dusted(c, 25) : c;
  }
  const dug = new Cloth().fill((x, y) => {
    const k = (y + (noise(x / 16, y / 16, 31, 16) - 0.5) * 4 + 16) % 16, c = cells(x, y, 4, 32, 4, 64);
    return at(P.soil, cl(0.72 - Math.abs(k - 6) * 0.036 - (c.dx + c.dy) * 0.24 + (c.id - 0.5) * 0.22 - (k > 13 ? 0.08 : 0)));
  });
  return winter ? dusted(dug, 35) : dug;
}

/** Pushes the borders between kinds of land about, so none of them runs straight. */
let wobble: Int8Array | null = null;
const shove = (): Int8Array => wobble ??= Int8Array.from({ length: N * N * 2 }, (_, i) => {
  const k = i >> 1, x = k % N, y = fl(k / N), s = 41 + (i & 1) * 7;
  return (noise(x / 32, y / 32, s, 8) - 0.5) * 15 + (noise(x / 8, y / 8, s + 1, 32) - 0.5) * 8 + (hash(fl(x / 2), fl(y / 2), s) - 0.5) * 2.4;
});

export class Land {
  private readonly ids: Uint8Array;
  private readonly plain: Uint8Array;
  constructor(terrain: Terrain[], readonly w: number, readonly h: number, private readonly wear?: Footways) {
    this.ids = Uint8Array.from(terrain, (t, k) => ID[t === 'wall' ? rim(terrain, w, h, k % w, fl(k / w)) : t]);
    this.plain = Uint8Array.from(terrain, (_, k) => {
      const x = k % w, y = fl(k / w);
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (this.tile(x + i, y + j) !== this.ids[k]) return 0;
      return 1;
    });
  }
  private tile(x: number, y: number): number { return this.ids[cl(y, 0, this.h - 1) * this.w + cl(x, 0, this.w - 1)]; }

  /** What lies at a pixel, with rounded and ragged borders. */
  private kind(sx: number, sy: number, push: Int8Array): number {
    const x = (sx * T) / TW, y = (sy * T) / TH;
    const i = fl(x / T), j = fl(y / T);
    if (i >= 0 && j >= 0 && i < this.w && j < this.h && this.plain[j * this.w + i]) return this.ids[j * this.w + i];
    const k = ((sy & 255) * N + (sx & 255)) * 2, fx = (x + push[k]) / T - 0.5, fy = (y + push[k + 1]) / T - 0.5, a = fl(fx), b = fl(fy), u = fx - a, v = fy - b;
    const t = [this.tile(a, b), this.tile(a + 1, b), this.tile(a, b + 1), this.tile(a + 1, b + 1)], p = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
    let best = t[0], most = -1;
    for (let n = 0; n < 4; n++) { let sum = 0; for (let m = 0; m < 4; m++) if (t[m] === t[n]) sum += p[m]; if (sum > most) { most = sum; best = t[n]; } }
    return best;
  }

  /** One square of the map, as pixels. Water is left clear so that moving water shows from below. */
  chunk(cx: number, cy: number, season: Season = 'summer'): Uint8ClampedArray {
    const { leaf, grass } = GREENS[season], glare = season === 'winter' ? SNOW : rgb('#fff2a0'), push = shove(), out = new Uint8ClampedArray(CHUNK * CHUNK * 4), X0 = cx * CHUNK, Y0 = cy * CHUNK;
    const kinds = new Uint8Array(SIZE * SIZE), far = new Float32Array(SIZE * SIZE);
    let wet = false;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const k = this.kind(X0 + x - M, Y0 + y - M, push); kinds[y * SIZE + x] = k; if (k === ID.water) wet = true; }
    if (wet) { // how far each bit of water is from land
      for (let k = 0; k < far.length; k++) far[k] = kinds[k] === ID.water ? 99 : 0;
      for (let y = 1; y < SIZE; y++) for (let x = 1; x < SIZE - 1; x++) { const k = y * SIZE + x; far[k] = Math.min(far[k], far[k - 1] + 1, far[k - SIZE] + 1, far[k - SIZE - 1] + 1.4, far[k - SIZE + 1] + 1.4); }
      for (let y = SIZE - 2; y >= 0; y--) for (let x = SIZE - 2; x > 0; x--) { const k = y * SIZE + x; far[k] = Math.min(far[k], far[k + 1] + 1, far[k + SIZE] + 1, far[k + SIZE + 1] + 1.4, far[k + SIZE - 1] + 1.4); }
    }
    const put = (x: number, y: number, c: RGB, a = 255): void => { const k = (y * CHUNK + x) * 4; out[k] = c[0]; out[k + 1] = c[1]; out[k + 2] = c[2]; out[k + 3] = a; };
    const violet = rgb('#3a2258');
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const wx = X0 + x, wy = Y0 + y, q = (y + M) * SIZE + x + M, id = kinds[q];
      if (id === ID.water) {
        let up = 1; while (up < 20 && kinds[q - up * SIZE] === ID.water) up++;
        const deep = 7 + noise(wx / 9, 1, 51) * 5, d = far[q];
        if (up < deep) { const c = cells(wx, wy, 11, 52, 8); put(x, y, blend(c.edge < 1.2 ? P.stone[0] : at(P.stone, cl(0.62 - (c.dx + c.dy) * 0.4 - up * 0.026)), violet, up < 3 ? 0.4 : 0.12)); }
        else if (d < 3 || up < deep + 2) put(x, y, rgb('#eafaf2'), 220);
        else if (d < 24) put(x, y, P.water[d < 9 + noise(wx / 6, wy / 6, 53) * 5 ? 5 : 4], fl(cl(0.62 - d / 40) * 255));
        continue;
      }
      const m = ((wy & 255) * N + (wx & 255)) * 3, d = cloth(TERRAINS[id]!, season).d;
      let c: RGB = [d[m], d[m + 1], d[m + 2]];
      const broad = noise(wx / 150, wy / 120, 61) + (hash(wx, wy, 62) - 0.5) * 0.08;
      if (broad < 0.36) c = blend(c, violet, 0.1); else if (broad > 0.66) c = blend(c, glare, 0.1);
      if (this.wear && (id === ID.grass || id === ID.tall_grass)) {
        const offset = ((wy & 255) * N + (wx & 255)) * 2;
        const worn = this.wear.at((wx + push[offset] * 0.7) / TW, (wy + push[offset + 1] * 0.7) / TH);
        if (worn > 0) {
          const fleck = hash(wx, wy, 201), dust = at(P.dirt, cl(0.51 + (broad - 0.5) * 0.36 + (fleck - 0.5) * 0.46));
          c = blend(c, season === 'winter' ? blend(dust, SNOW, 0.68) : dust, cl(worn * 1.16 - (fleck < 0.08 ? 0.34 : 0.06)));
        }
      }
      const above = kinds[q - 4 * SIZE], below = kinds[q + 2 * SIZE];
      if (!LUSH.has(id)) { if (LUSH.has(above)) c = blend(c, violet, LUSH.has(kinds[q - 2 * SIZE]) ? 0.42 : 0.24); }
      else if (!LUSH.has(below)) c = leaf[LUSH.has(kinds[q + SIZE]!) ? 2 : 1]!;
      else if (!LUSH.has(kinds[q + 6 * SIZE]) || !LUSH.has(kinds[q - 3 * SIZE])) c = blend(c, grass[5]!, hash(fl(wx / 2), fl(wy / 3), 63) * 0.6);
      put(x, y, c);
    }
    this.scatter(cx, cy, push, season, (x, y, c) => { const i = fl(x) - X0, j = fl(y) - Y0; if (i >= 0 && j >= 0 && i < CHUNK && j < CHUNK && LUSH.has(kinds[(j + M) * SIZE + i + M])) put(i, j, c); });
    return out;
  }

  /** Small flowers in drifts, pebbles, and toadstools under the trees. */
  private scatter(cx: number, cy: number, push: Int8Array, season: Season, px: (x: number, y: number, c: RGB) => void): void {
    const per = CHUNK / T, { leaf } = GREENS[season], petals = season === 'autumn' ? FALLEN : PETALS, more = season === 'spring' ? 0.12 : 0;
    for (let j = cy * per - 1; j <= (cy + 1) * per; j++) for (let i = cx * per - 1; i <= (cx + 1) * per; i++) {
      const id = this.kind(i * T + 16, j * T + 16, push);
      if (!LUSH.has(id)) continue;
      const drift = noise(i / 4.2, j / 3.6, 71), n = season === 'winter' ? 0 : id === ID.forest || id === ID.wall ? 1 : id === ID.hill ? 1 : drift > 0.6 - more ? 6 : drift > 0.5 - more ? 2 : 0;
      for (let k = 0; k < n; k++) {
        const x = i * T + hash(i * 31 + k, j, 72) * T, y = j * T + hash(i * 31 + k, j, 73) * T, f = petals[fl(noise(i / 7, j / 6, 74) * 5 + hash(i, j * 9 + k, 75) * 1.5) % 5];
        if (this.wear && this.wear.at(x / TW, y / TH) > 0.35) continue;
        if (season !== 'autumn') { px(x, y + 2, leaf[1]!); px(x, y + 3, leaf[1]!); px(x + 1, y + 3, leaf[1]!); }
        if (season !== 'autumn' && hash(i + k, j, 76) < 0.4) blossom({ px }, x, y, f); else { const c = rgb(f[0]); for (const [a, b] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) px(x + a, y + b, c); px(x, y, rgb(f[1])); }
      }
      if (hash(i, j, 77) < 0.1) {
        const x = i * T + 16, y = j * T + 16;
        if (id === ID.forest) { for (let a = -3; a < 4; a++) for (let b = -3; b < 1; b++) if (a * a * 0.8 + b * b * 1.2 < 9) px(x + a, y + b, P.red[a < 0 ? 4 : 2]); px(x - 1, y - 2, P.plaster[4]); px(x + 2, y - 1, P.plaster[4]); for (let b = 1; b < 4; b++) { px(x, y + b, P.plaster[4]); px(x + 1, y + b, P.plaster[1]); } }
        else for (let a = -5; a < 6; a++) for (let b = -3; b < 4; b++) if ((a * a) / 25 + (b * b) / 9 < 1) px(x + a, y + b, at(P.stone, cl(0.76 - a * 0.04 - b * 0.12)));
      }
    }
  }
}
const PETALS = [['#fffaf0', '#f7bd3e'], ['#fbb0c0', '#fff1c0'], ['#b9b6fa', '#fff6d6'], ['#ffe264', '#e08a34'], ['#f2787a', '#ffe08a']];

/** Leaves on the ground. */
const FALLEN = [['#d9742c', '#7a3030'], ['#f0a03a', '#b04a2c'], ['#b04a2c', '#7a3030'], ['#fcd468', '#d9742c'], ['#d05a40', '#7c2a3c']];

/** Two sheets of water that slide over each other. */
export function waterSheet(top: boolean): Uint8ClampedArray {
  const out = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = noise(x / 16, y / 8, top ? 85 : 81, 16), b = noise(x / 8, y / 4, top ? 86 : 82, 32), k = (y * N + x) * 4;
    if (top) { const line = Math.abs(a - b) < 0.035 && a > 0.45; if (!line) continue; out.set([...P.water[a > 0.62 ? 5 : 4], a > 0.62 ? 235 : 150], k); }
    else out.set([...at(P.water, cl(0.2 + a * 0.36 + (b - 0.5) * 0.14)), 255], k);
  }
  return out;
}
