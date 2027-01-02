import type { Terrain } from '@metaville/shared';
import { topOf } from './riverbank';
import { lies, waterside } from './shore';
import { seeded, TILE, type Things, type World } from './space';

/** How far the meadow falls where none to all four of the spots around a corner of its mesh are in the water. */
const FALL = [0, 0.018, 0.186, 0.32, 0.44];
/** The top of the planks across a stream, and of the stones along a quay. */
const DECK = 0.0595,
  QUAY = 0.051;
/** The top of the bed of a road, before any stones are laid. */
const BED = 0.028;
/** Whoever has part of a sole on the edge of a stone stands on it, and does not kick into the side of a quay. */
const SOLE = 0.1,
  TOE = 0.09;
/** How far from the water the stones along a quay reach. */
const KERB = 0.3;
type Rock = ReturnType<typeof topOf>;
type Stone = { x: number; z: number; h: number; shade: number; turn: number };
/** The stones of a paved tile, from its middle. Some of them are missing once it is worn. */
export function paving(i: number, worn: boolean): Stone[] {
  const r = seeded(8172 + i),
    stones: Stone[] = [];
  for (let j = 0; j < 4; j++)
    for (let k = 0; k < 3; k++) {
      if (worn && r() > 0.45) continue;
      const shade = r() * 0.44 + 0.77,
        h = 0.059 + r() * 0.024;
      stones.push({ x: (k - 1) * 0.6, z: (j - 1.5) * 0.45, h, shade, turn: r() * 0.051 });
    }
  return stones;
}
/** The middle of each stone lies this high. */
export const STONE = 0.045;

/** The height of what is drawn underfoot outdoors: the meadow, which slopes
 * down to the water, bridges, roads and quays. The landscape is built from it. */
export class Ground {
  private bridge = new Set<number>();
  private road = new Map<number, Stone[]>();
  /** The stones along the water: those of each tile of it, and those that reach into a tile. */
  private rocks = new Map<number, Rock[]>();
  private near = new Map<number, Rock[]>();
  constructor(private world: World) {
    world.terrain.forEach((kind, i) => {
      if (kind === 'path' && this.across(i % world.width, Math.floor(i / world.width))) this.bridge.add(i);
    });
    this.roads(world.road);
  }
  roads(road: Things['road']) {
    const worn = new Set(road?.worn);
    this.road.clear();
    for (const i of road?.coming ?? []) this.road.set(i, []);
    for (const i of road?.laid ?? []) this.road.set(i, paving(i, worn.has(i)));
  }
  kind(x: number, y: number): Terrain | undefined {
    const w = this.world;
    return x < 0 || x >= w.width || y < 0 || y >= w.height ? undefined : w.terrain[y * w.width + x];
  }
  /** Which way a tile of path crosses a stream, and how many tiles away the water is on either side. */
  across(x: number, y: number): { u: number; v: number; l: number; r: number } | undefined {
    // A band of path across a stream can be several tiles wide.
    for (const [u, v] of [
      [1, 0],
      [0, 1],
    ]) {
      const edge = (s: number) => {
        for (let n = 1; n <= 4; n++) {
          const k = this.kind(x + s * n * u, y + s * n * v);
          if (k !== 'path') return k === 'water' ? n : 0;
        }
        return 0;
      };
      const l = edge(-1),
        r = edge(1);
      if (l && r && l + r <= 5) return { u, v, l, r };
    }
    return undefined;
  }
  bridged(x: number, y: number) {
    return this.bridge.has(y * this.world.width + x);
  }
  /** The meadow at a corner of its mesh, in tiles. There is one every half tile. */
  corner(x: number, y: number) {
    let wet = 0;
    for (const dx of [-0.245, 0.245])
      for (const dy of [-0.245, 0.245]) if (this.kind(Math.floor(x + dx), Math.floor(y + dy)) === 'water') wet++;
    return -FALL[wet];
  }
  /** The stones along the water that reach into this tile. */
  private beside(col: number, row: number) {
    const key = row * this.world.width + col;
    let near = this.near.get(key);
    if (!near) {
      near = [];
      for (const i of [-1, 0, 1])
        for (const j of [-1, 0, 1]) {
          const [u, v] = [col + i, row + j];
          if (this.kind(u, v) !== 'water') continue;
          const k = v * this.world.width + u;
          if (!this.rocks.has(k))
            this.rocks.set(
              k,
              waterside(this, u, v).stones.map((s) => topOf(...lies(s)))
            );
          for (const o of this.rocks.get(k)!)
            if (o.east > col * TILE && o.west < (col + 1) * TILE && o.south > row * TILE && o.north < (row + 1) * TILE)
              near.push(o);
        }
      this.near.set(key, near);
    }
    return near;
  }
  /** One of them is within a step of there. */
  stony(x: number, z: number, step = 0.5) {
    const near = this.beside(Math.floor(x / TILE), Math.floor(z / TILE));
    return near.some((o) => x > o.west - step && x < o.east + step && z > o.north - step && z < o.south + step);
  }
  /** `even` leaves out the gaps in a worn road and the stones along the water: feet find them, but the body does not
   * bob over each one.
   * `bare` is for who looks at the whole sole: each edge is where it is drawn, without room for a boot. */
  at(x: number, z: number, even = false, bare = false) {
    const col = Math.floor(x / TILE),
      row = Math.floor(z / TILE),
      level = this.level(x, z, col, row, even, bare);
    if (even) return level;
    return this.beside(col, row).reduce((high, o) => Math.max(high, o.top(x, z)), level);
  }
  private level(x: number, z: number, col: number, row: number, even: boolean, bare: boolean) {
    if (this.bridged(col, row)) return DECK;
    const dx = x - (col + 0.5) * TILE,
      dz = z - (row + 0.5) * TILE,
      sole = bare ? 0 : SOLE,
      reach = TILE / 2 - KERB - (bare ? 0 : TOE);
    const quay =
      this.kind(col, row) === 'path' &&
      ((Math.abs(dx) > reach && this.kind(col + Math.sign(dx), row) === 'water') ||
        (Math.abs(dz) > reach && this.kind(col, row + Math.sign(dz)) === 'water'));
    const stones = this.road.get(row * this.world.width + col);
    if (stones) {
      if (even && stones.length) return (BED + STONE + 0.035) / 2;
      let top = quay ? QUAY : BED;
      for (const o of stones)
        if (Math.abs(dx - o.x) < 0.287 + sole && Math.abs(dz - o.z) < 0.21 + sole) top = Math.max(top, STONE + o.h / 2);
      return top;
    }
    if (quay) return QUAY;
    // The two triangles of this square of the mesh.
    const u = (x / TILE) * 2,
      v = (z / TILE) * 2,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    const corner = (di: number, dj: number) => this.corner((i + di) / 2, (j + dj) / 2);
    const right = corner(1, 0),
      near = corner(0, 1);
    if (a + b < 1) {
      const o = corner(0, 0);
      return o + a * (right - o) + b * (near - o);
    }
    const o = corner(1, 1);
    return o + (1 - a) * (near - o) + (1 - b) * (right - o);
  }
}
