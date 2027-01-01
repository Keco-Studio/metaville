import { dist, within, type Lot, type Point } from './space';

/** Room a walker keeps on each side, and the squares of the floor map, in
 * metres: an easy way, and one where they have to squeeze past. */
const EASY = { margin: 0.29, net: 0.12 },
  TIGHT = { margin: 0.225, net: 0.08 };
type Gauge = typeof EASY;

/** Which squares of a floor can be walked with a given margin. Each square
 * counts what covers it, so that one mat can be lifted without a new map. */
class FloorMap {
  private cols: number;
  private rows: number;
  private cover: Uint8Array;
  /** The square each one was reached from, or -1. */
  private came: Int32Array;
  private margin: number;
  private net: number;
  private queue: Int32Array;
  constructor(
    private half: Point,
    { margin, net }: Gauge,
    solids: readonly Lot[]
  ) {
    this.margin = margin;
    this.net = net;
    this.cols = Math.floor((half.x * 2) / net) + 1;
    this.rows = Math.floor((half.z * 2) / net) + 1;
    const size = this.cols * this.rows;
    this.cover = new Uint8Array(size);
    this.came = new Int32Array(size);
    this.queue = new Int32Array(size);
    for (let k = 0; k < size; k++) {
      const p = this.point(k);
      if (Math.abs(p.x) >= half.x - margin || Math.abs(p.z) >= half.z - 0.201) this.cover[k] = 1;
    }
    for (const s of solids) this.put(s, 1);
  }
  private point(k: number): Point {
    return {
      x: (k % this.cols) * this.net - this.half.x,
      z: Math.floor(k / this.cols) * this.net - this.half.z,
    };
  }
  private squares(p: Point, reach: { x: number; z: number }, visit: (k: number) => void) {
    const x0 = Math.max(0, Math.ceil((p.x - reach.x + this.half.x) / this.net)),
      x1 = Math.min(this.cols - 1, Math.floor((p.x + reach.x + this.half.x) / this.net));
    const z0 = Math.max(0, Math.ceil((p.z - reach.z + this.half.z) / this.net)),
      z1 = Math.min(this.rows - 1, Math.floor((p.z + reach.z + this.half.z) / this.net));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) visit(z * this.cols + x);
  }
  put(box: Lot, by: 1 | -1) {
    this.squares(box, { x: box.w / 2 + this.margin, z: box.d / 2 + this.margin }, (k) => (this.cover[k] += by));
  }
  /** Mark everything that can be walked to from here. */
  flood(from: Point) {
    const { cols, rows, cover, came, queue } = this;
    came.fill(-1);
    let n = 0;
    const add = (k: number, by = k) => {
      if (cover[k] || came[k] >= 0) return;
      came[k] = by;
      queue[n++] = k;
    };
    this.around(from, (k) => add(k));
    for (let i = 0; i < n; i++) {
      const k = queue[i],
        x = k % cols;
      if (x > 0) add(k - 1, k);
      if (x < cols - 1) add(k + 1, k);
      if (k >= cols) add(k - cols, k);
      if (k < cols * (rows - 1)) add(k + cols, k);
    }
  }
  /** The squares next to a place. */
  private around(p: Point, visit: (k: number) => void) {
    this.squares(p, { x: this.net, z: this.net }, visit);
  }
  /** After a flood: the way it took to this place. */
  way(p: Point): Point[] | null {
    let end = -1,
      best = Infinity;
    this.around(p, (k) => {
      const d = dist(p, this.point(k));
      if (this.came[k] >= 0 && d < best) [end, best] = [k, d];
    });
    if (end < 0) return null;
    const way = [this.point(end)];
    for (let k = end; this.came[k] !== k; ) way.push(this.point((k = this.came[k])));
    return way.reverse();
  }
  /** After a flood: whether it came to this place. */
  reached(p: Point) {
    let yes = false;
    this.around(p, (k) => (yes ||= this.came[k] >= 0));
    return yes;
  }
  /** After a flood with this mat down: whether its own guest can get from
   * the middle of it to where the flood came, across nobody else's. */
  leaves(mat: Lot) {
    const { cols, cover, came } = this,
      rim = 2 * (this.margin + this.net),
      near = { ...mat, w: mat.w + rim, d: mat.d + rim };
    this.put(mat, -1);
    const todo: number[] = [],
      been = new Set<number>();
    const add = (k: number) => {
      if (cover[k] || been.has(k) || !within(this.point(k), near)) return;
      been.add(k);
      todo.push(k);
    };
    this.around(mat, add);
    let out = false;
    while (todo.length && !out) {
      const k = todo.pop()!,
        x = k % cols;
      out = came[k] >= 0;
      if (x > 0) add(k - 1);
      if (x < cols - 1) add(k + 1);
      if (k >= cols) add(k - cols);
      if (k + cols < cover.length) add(k + cols);
    }
    this.put(mat, 1);
    return out;
  }
}

/** The way through a room on the same map that the bedrolls were laid out
 * with, so that whatever they left open is found. `clear` tells whether a
 * straight line will do. */
export function roundSleepers(
  half: Point,
  solids: readonly Lot[],
  from: Point,
  to: Point,
  clear: (a: Point, b: Point) => boolean
): Point[] | null {
  for (const gauge of [EASY, TIGHT]) {
    const map = new FloorMap(half, gauge, solids);
    map.flood(from);
    const way = map.way(to);
    if (!way) continue;
    const all = [from, ...way, to],
      kept: Point[] = [];
    for (let i = 0; i < all.length - 1; ) {
      let k = all.length - 1;
      while (k > i + 1 && !clear(all[i], all[k])) k--;
      kept.push(all[k]);
      i = k;
    }
    return kept;
  }
  return null;
}

/** Lays out bedrolls one by one, each only if the room still works with all
 * of them taken: every goal, every sleeper and every place left to stand can
 * be reached from the door without crossing anybody else. Since any smaller
 * number of guests only leaves more floor, this holds for every mixture. */
export class Bedrolls {
  readonly mats: Lot[] = [];
  private floors: { map: FloorMap; goals: Point[] }[] = [];
  private stand: Point[];
  constructor(
    half: Point,
    private door: Point,
    solids: readonly Lot[],
    goals: readonly Point[],
    visitors: readonly Point[],
    /** Let people squeeze past, for the sake of one more mat. */
    squeeze = false
  ) {
    let left = [...goals];
    for (const gauge of squeeze ? [TIGHT] : [EASY, TIGHT]) {
      const map = new FloorMap(half, gauge, solids);
      map.flood(door);
      const here = left.filter((g) => map.reached(g));
      if (!this.floors.length || here.length) this.floors.push({ map, goals: here });
      left = left.filter((g) => !here.includes(g));
    }
    const { map } = this.floors[0];
    map.flood(door);
    this.stand = visitors.filter((p) => map.reached(p));
  }
  add(mat: Lot) {
    const all = [...this.mats, mat];
    const stand = this.stand.filter((p) => !within(p, mat, 0.392));
    if (this.stand.length && !stand.length) return false;
    for (const { map } of this.floors) map.put(mat, 1);
    const works = this.floors.every(({ map, goals }, i) => {
      map.flood(this.door);
      return (
        goals.every((g) => map.reached(g)) &&
        (i > 0 || (stand.every((p) => map.reached(p)) && all.every((m) => map.leaves(m))))
      );
    });
    if (works) {
      this.mats.push(mat);
      this.stand = stand;
    } else for (const { map } of this.floors) map.put(mat, -1);
    return works;
  }
  /** Which of these places can be walked to from the door with every mat taken. */
  reachable<P extends Point>(places: P[]): P[] {
    const { map } = this.floors[0];
    map.flood(this.door);
    return places.filter((p) => map.reached(p));
  }
}
