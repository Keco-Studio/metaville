import type * as T from 'three';
import { Art, between, col, pick, tau, type Vec } from './art';
import { clamp, mix, seeded, tile, TILE } from './space';

/**
 * Dug soil for a field: one sculpted sheet of furrows over the old bed footprint.
 * The mesh, the crop roots and the footing all read the same analytic height,
 * so a boot on a furrow and the furrow it stands on always agree.
 * Coordinates are field-local, with the origin at the tile centre as in nature.ts.
 */
const HALF_X = 4.485,
  HALF_Z = 1.775,
  CENTRE_Z = 0.9,
  ROW = 0.39,
  COLS = 76,
  ROWS = 60;
const damp = '#4b2f1e',
  earth = '#7d5231',
  dry = '#a97c4e',
  turf = '#6a5a34',
  stones = ['#9a8260', '#ab946f', '#7f6a4e'],
  stalks = ['#cfae62', '#bb9a52', '#dcc27e'];

/** Seeded shape of each field variant. Fields of one variant share a template, so they share this. */
const shapes = [0, 1].map((v) => {
  const r = seeded(v * 7919 + 101);
  return {
    phase: Array.from({ length: 4 }, () => r() * tau),
    lattice: Float32Array.from({ length: 1024 }, () => r() * 2 - 1),
  };
});
type Shape = (typeof shapes)[number];

/** Smooth value noise between -1 and 1, one cell per metre. Cheap enough for every footstep. */
function lumpy({ lattice }: Shape, x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j;
  const s = u * u * (3 - 2 * u),
    t = v * v * (3 - 2 * v);
  const at = (a: number, b: number) => lattice[((a & 31) << 5) | (b & 31)];
  return mix(mix(at(i, j), at(i + 1, j), s), mix(at(i, j + 1), at(i + 1, j + 1), s), t);
}

/** The middle of the far edge is where the farmer stands to work. There the bank is firm and even: 0, and 1 elsewhere. */
const loose = (x: number, zl: number) => (zl < 0 ? clamp((Math.abs(x) - 0.3) / 0.6, 0, 1) : 1);

/** How far a point lies within the broken rim. The banks crumble inwards only, so the bed never leaves its tiles. */
function within(shape: Shape, x: number, zl: number) {
  const bite = 0.055 + 0.12 * lumpy(shape, 1.25 * x + 7, 1.25 * zl) + 0.055 * lumpy(shape, 5.3 * x, 5.3 * zl + 11);
  return Math.min(HALF_X - Math.abs(x), HALF_Z - Math.abs(zl)) - loose(x, zl) * Math.max(0, bite);
}

/**
 * Soil height in field-local metres. Below zero outside the bed, so the rough bank
 * sinks under the grass. Crests reach about 0.09 m and troughs about 0.03 m, close
 * to the band of the old boxes.
 */
export function soilLevel(variant: number, x: number, z: number) {
  const shape = shapes[variant],
    [a, b, c, d] = shape.phase;
  const zl = z - CENTRE_Z;
  const inside = within(shape, x, zl);
  if (inside <= 0) return Math.max(-0.025, inside * 0.6);
  // Steep where the spade cut, slumped where the bank gave way.
  const width = mix(0.17, 0.12 + 0.05 * lumpy(shape, 1.3 * x + 3, 1.3 * zl + 19), loose(x, zl));
  const s = Math.min(1, inside / width);
  const bank = s * (1 + s * (1 - s));
  // Furrows run along X, as the old boxes did. Their line wanders, and each slice leans over onto the last.
  const turn =
    (tau * zl) / ROW + 0.42 * Math.sin(0.9 * x + a) + 0.22 * Math.sin(2.7 * x + d) + 0.45 * lumpy(shape, 2.6 * x, zl);
  const ridge = Math.cos(turn + 0.38 * Math.sin(turn));
  const broken = 1 + 0.12 * Math.sin(0.6 * x + b) + 0.34 * lumpy(shape, 2.2 * x + 23, 2.6 * zl + c);
  // Creased rather than wavy, as where one sod broke off the next.
  const crumb =
    0.02 * (0.34 - Math.abs(lumpy(shape, 2.7 * x + 5, 3.9 * zl))) +
    0.013 * (0.34 - Math.abs(lumpy(shape, 5.9 * x, 6.7 * zl + 2)));
  return bank * (0.057 + 0.023 * broken * ridge + crumb);
}

/** Packs samples towards the ends of -1..1, where the banks are. */
const packed = (t: number, k: number) => t * (1 + k * (1 - t * t));

/** Damp in the furrows, dry on the crests and in patches, and trodden into the turf at the rim. */
function soilTone(variant: number, x: number, z: number, y: number) {
  const shape = shapes[variant],
    zl = z - CENTRE_Z;
  const patch = 0.34 * lumpy(shape, 0.8 * x + 13, 1.1 * zl) + 0.3 * lumpy(shape, 6.1 * x, 7.9 * zl + 29);
  const h = clamp((y - 0.022) / 0.07 + patch, 0, 1);
  const tone = h < 0.55 ? between(damp, earth, h / 0.55) : between(earth, dry, (h - 0.55) / 0.45);
  return tone.lerp(col(turf), 0.55 * clamp(1 - within(shape, x, zl) / 0.06, 0, 1));
}

/** Adds the dug bed with its clods, stones and straw to `a`. Built once per template and shared. */
export function soilMesh(a: Art, variant: number) {
  const r = seeded(variant * 7919 + 3001);
  a.grid(
    COLS,
    ROWS,
    (u, v, i, j): [number, number, number, T.Color, number] => {
      // Uneven samples keep the facets out of step. The outline itself stays put.
      const shake = (k: number, n: number) => (k > 0 && k < n ? (r() - 0.5) * 0.46 : 0) / n;
      const x = HALF_X * packed(2 * (u + shake(i, COLS)) - 1, 0.3);
      const z = CENTRE_Z + HALF_Z * packed(1 - 2 * (v + shake(j, ROWS)), 0.2);
      const y = soilLevel(variant, x, z);
      return [x, y, z, soilTone(variant, x, z, y), 0.84 + 0.3 * r()];
    },
    false
  );
  /** A broken piece of earth: an uneven ridge over four corners, six triangles in all. */
  const clod = (x: number, z: number, s: number, flat = 1) => {
    const y = Math.max(0, soilLevel(variant, x, z)),
      yaw = tau * r(),
      c = Math.cos(yaw) * s,
      d = Math.sin(yaw) * s;
    const tone = soilTone(variant, x, z, Math.max(y, 0.045)).multiplyScalar(0.72 + 0.6 * r());
    const at = (u: number, v: number, h: number): Vec => [x + u * c - v * d, y + h, z + u * d + v * c];
    const corner = (u: number, v: number) => at(u * (0.4 + 0.22 * r()), v * (0.3 + 0.2 * r()), -0.008);
    const [p, q, m, n] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const top = (u: number) => at(u * (0.14 + 0.16 * r()), (r() - 0.5) * 0.3, s * flat * (0.34 + 0.24 * r()));
    const e = top(-1),
      f = top(1);
    a.quad(tone, e, f, q, p);
    a.quad(tone, f, e, n, m);
    a.tri(f, m, q, tone);
    a.tri(e, p, n, tone);
  };
  // Turned earth: mostly fine, with lumps that the harrow missed. Most of it lies on the slopes and in the furrows.
  for (let i = 0; i < 760; i++) clod((r() - 0.5) * 8.75, CENTRE_Z + (r() - 0.5) * 3.35, 0.032 + 0.088 * r() ** 2.8);
  // What came down the banks breaks up the line between soil and grass: slumped heaps, and crumbs beyond them.
  for (let i = 0; i < 250; i++) {
    const along = r() * (HALF_X + HALF_Z) * 2,
      side = r() < 0.5 ? -1 : 1,
      long = along < HALF_X * 2,
      heap = i < 60;
    const out = heap ? -0.02 - 0.08 * r() : 0.1 - 0.2 * r();
    const x = long ? along - HALF_X : side * (HALF_X + out),
      zl = long ? side * (HALF_Z + out) : along - HALF_X * 2 - HALF_Z;
    if (heap && zl < 0 && Math.abs(x) < 0.6) continue;
    clod(x, zl + CENTRE_Z, heap ? 0.1 + 0.11 * r() : 0.03 + 0.05 * r() ** 2, heap ? 0.6 : 1);
  }
  for (let i = 0; i < 18; i++) {
    const x = (r() - 0.5) * 8.5,
      z = CENTRE_Z + (r() - 0.5) * 3.2,
      s = 0.032 + 0.04 * r() ** 2;
    a.lump(pick(stones, r), x, soilLevel(variant, x, z) + 0.12 * s, z, s, 0.6 * s, 0.8 * s, tau * r(), 0, 0.3);
  }
  for (let i = 0; i < 26; i++) {
    const x = (r() - 0.5) * 8.4,
      z = CENTRE_Z + (r() - 0.5) * 3.2,
      yaw = tau * r(),
      len = 0.022 + 0.035 * r(),
      dx = Math.cos(yaw) * len,
      dz = Math.sin(yaw) * len;
    // Each end rests on the soil under it.
    const y = (s: number) => soilLevel(variant, x + s * dx, z + s * dz) + 0.006;
    a.beam(pick(stalks, r), [x - dx, y(-1), z - dz], [x + dx, y(1), z + dz], 0.009, 0.006);
  }
}

type Patch = { x: number; z: number; variant: number };
const cellKey = (x: number, y: number) => x * 1048576 + y;

/** Each town owns its height map. A field spans two rows of five tiles. */
export class Furrows {
  private cells = new Map<number, Patch>();
  private keys = new Map<string, number[]>();
  set(id: string, pos: { x: number; y: number }, variant: number) {
    this.drop(id);
    const patch = { ...tile(pos), variant };
    const cells: number[] = [];
    for (let dx = -2; dx <= 2; dx++)
      for (let dy = 0; dy <= 1; dy++) {
        const k = cellKey(pos.x + dx, pos.y + dy);
        cells.push(k);
        this.cells.set(k, patch);
      }
    this.keys.set(id, cells);
  }
  drop(id: string) {
    const cells = this.keys.get(id);
    if (!cells) return;
    for (const k of cells) this.cells.delete(k);
    this.keys.delete(id);
  }
  clear() {
    this.keys.clear();
    this.cells.clear();
  }
  groundAt(x: number, z: number) {
    const patch = this.cells.get(cellKey(Math.floor(x / TILE), Math.floor(z / TILE)));
    return patch ? Math.max(0, soilLevel(patch.variant, x - patch.x, z - patch.z)) : 0;
  }
}
