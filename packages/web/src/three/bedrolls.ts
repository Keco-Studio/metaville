import { dist, within, type Lot, type Point } from './space';

/** Room a walker keeps on each side, and the squares of the floor map, in
 * metres: an easy way, and one where they have to squeeze past. */
const EASY = { margin: 0.29, net: 0.12 },
  TIGHT = { margin: 0.225, net: 0.08 };
type Gauge = typeof EASY;
/** Somebody standing still, from the middle to the shoulder and a bit. */
export const SHOULDER = 0.23;
/** More squares than any floor has. */
const FAR = 1e9;
const person = (p: Point): Lot => ({ x: p.x, z: p.z, w: SHOULDER * 2, d: SHOULDER * 2 });

/** Which squares of a floor can be walked with a given margin. Each square
 * counts what covers it, so that one mat can be lifted without a new map. */
class FloorMap {
  private cols: number;
  private rows: number;
  private cover: Uint8Array;
  /** The square each one was reached from, or -1. */
  private came: Int32Array;
  /** How many squares from the start. */
  private steps: Int32Array;
  /** Squares already looked at on the way out of a mat, by number of the search. */
  private been: Int32Array;
  private search = { n: 0 };
  private before?: Int32Array;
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
    this.steps = new Int32Array(size);
    this.queue = new Int32Array(size);
    this.been = new Int32Array(size);
    for (let k = 0; k < size; k++) {
      const p = this.point(k);
      if (Math.abs(p.x) >= half.x - margin || Math.abs(p.z) >= half.z - 0.201) this.cover[k] = 1;
    }
    for (const s of solids) this.put(s, 1);
  }
  /** Another map of the same floor. What a flood leaves behind is shared, so
   * read it before the next flood of either. */
  copy(): FloorMap {
    const map: FloorMap = Object.assign(Object.create(FloorMap.prototype), this);
    map.cover = this.cover.slice();
    return map;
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
    const { cols, rows, cover, net, half } = this,
      rx = box.w / 2 + this.margin,
      rz = box.d / 2 + this.margin;
    const x0 = Math.max(0, Math.ceil((box.x - rx + half.x) / net)),
      x1 = Math.min(cols - 1, Math.floor((box.x + rx + half.x) / net)),
      z0 = Math.max(0, Math.ceil((box.z - rz + half.z) / net)),
      z1 = Math.min(rows - 1, Math.floor((box.z + rz + half.z) / net));
    for (let z = z0; z <= z1; z++) for (let k = z * cols + x0, end = z * cols + x1; k <= end; k++) cover[k] += by;
  }
  /** Mark everything that can be walked to from here. */
  flood(from: Point) {
    const { cols, cover, came, steps, queue } = this;
    came.fill(-1);
    let n = 0;
    this.around(from, (k) => {
      if (cover[k]) return;
      came[k] = k;
      steps[k] = 0;
      queue[n++] = k;
    });
    // The squares along the walls are always covered, so this never leaves the map.
    for (let i = 0; i < n; i++) {
      const k = queue[i],
        next = steps[k] + 1;
      for (let side = 0; side < 4; side++) {
        const j = side === 0 ? k - 1 : side === 1 ? k + 1 : side === 2 ? k - cols : k + cols;
        if (cover[j] || came[j] >= 0) continue;
        came[j] = k;
        steps[j] = next;
        queue[n++] = j;
      }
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
  /** Whether something put here could cut the floor around it in two. */
  pinches(box: Lot) {
    const rx = box.w / 2 + this.margin,
      rz = box.d / 2 + this.margin,
      x0 = Math.ceil((box.x - rx + this.half.x) / this.net) - 1,
      x1 = Math.floor((box.x + rx + this.half.x) / this.net) + 1,
      z0 = Math.ceil((box.z - rz + this.half.z) / this.net) - 1,
      z1 = Math.floor((box.z + rz + this.half.z) / this.net) + 1;
    const free = (x: number, z: number) =>
      x >= 0 && z >= 0 && x < this.cols && z < this.rows && !this.cover[z * this.cols + x];
    const ring: boolean[] = [];
    for (let x = x0; x < x1; x++) ring.push(free(x, z0));
    for (let z = z0; z < z1; z++) ring.push(free(x1, z));
    for (let x = x1; x > x0; x--) ring.push(free(x, z1));
    for (let z = z1; z > z0; z--) ring.push(free(x0, z));
    return ring.filter((on, i) => on && !ring[(i + 1) % ring.length]).length > 1;
  }
  /** After a flood: metres along the squares to this place, or Infinity. */
  far(p: Point) {
    let least = Infinity;
    this.around(p, (k) => {
      if (this.came[k] >= 0) least = Math.min(least, this.steps[k]);
    });
    return least * this.net;
  }
  /** Remember how far everything is now. */
  note() {
    this.before = this.steps.map((n, k) => (this.came[k] < 0 ? FAR : n));
  }
  /** After a flood: whether the edge of a mat is about as near as it was then. */
  handy(mat: Lot, times: number, more: number) {
    const { before, came, steps, cols, rows, net, half } = this;
    if (!before) return true;
    let now = Infinity,
      then = Infinity;
    // The mat covers all but the outermost ring of these squares.
    const rx = mat.w / 2 + this.margin,
      rz = mat.d / 2 + this.margin;
    const x0 = Math.max(0, Math.ceil((mat.x - rx - net + half.x) / net)),
      x1 = Math.min(cols - 1, Math.floor((mat.x + rx + net + half.x) / net)),
      z0 = Math.max(0, Math.ceil((mat.z - rz - net + half.z) / net)),
      z1 = Math.min(rows - 1, Math.floor((mat.z + rz + net + half.z) / net));
    for (let z = z0; z <= z1; z++) {
      const jump = z > z0 + 1 && z < z1 - 1 ? x1 - 1 : 0;
      for (let x = x0; x <= x1; x++) {
        if (jump && x === x0 + 2) x = Math.max(x, jump);
        const k = z * cols + x;
        if (came[k] < 0) continue;
        if (steps[k] < now) now = steps[k];
        if (before[k] < then) then = before[k];
      }
    }
    if (then >= FAR) then = Infinity;
    return now * net <= then * net * times + more;
  }
  /** After a flood with this mat down: whether its own guest can get from
   * the middle of it to where the flood came, across nobody else's. */
  leaves(mat: Lot) {
    const { cols, cover, came, been, queue, net, half } = this,
      rim = this.margin + this.net,
      search = ++this.search.n;
    const x0 = Math.ceil((mat.x - mat.w / 2 - rim + half.x) / net),
      x1 = Math.floor((mat.x + mat.w / 2 + rim + half.x) / net),
      z0 = Math.ceil((mat.z - mat.d / 2 - rim + half.z) / net),
      z1 = Math.floor((mat.z + mat.d / 2 + rim + half.z) / net);
    this.put(mat, -1);
    // The flood is over, so its queue is free for this.
    let n = 0,
      out = false;
    const add = (k: number, x: number, z: number) => {
      if (x < x0 || x > x1 || z < z0 || z > z1 || cover[k] || been[k] === search) return;
      been[k] = search;
      queue[n++] = k;
    };
    this.around(mat, (k) => add(k, k % cols, Math.floor(k / cols)));
    while (n && !out) {
      const k = queue[--n],
        x = k % cols,
        z = (k - x) / cols;
      out = came[k] >= 0;
      add(k - 1, x - 1, z);
      add(k + 1, x + 1, z);
      add(k - cols, x, z - 1);
      add(k + cols, x, z + 1);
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
  private floors: { map: FloorMap; goals: Point[]; far: number[]; chairs: Lot[] }[] = [];
  private stand: Point[];
  private people: Point[] = [];
  constructor(
    half: Point,
    private door: Point,
    solids: readonly Lot[],
    goals: readonly Point[],
    visitors: readonly Point[],
    /** Let people squeeze past, for the sake of one more mat. */
    private squeeze = false
  ) {
    let left = [...goals];
    for (const gauge of squeeze ? [TIGHT] : [EASY, TIGHT]) {
      const map = new FloorMap(half, gauge, solids);
      map.flood(door);
      const here = left.filter((g) => map.reached(g));
      if (!this.floors.length || here.length)
        this.floors.push({ map, goals: here, far: here.map(() => Infinity), chairs: [] });
      left = left.filter((g) => !here.includes(g));
    }
    const { map } = this.floors[0];
    map.flood(door);
    this.stand = visitors.filter((p) => map.reached(p));
  }
  /** How much longer than the shortest a walk may become. */
  private get times() {
    return this.squeeze ? 1.7 : 1.35;
  }
  private get more() {
    return this.squeeze ? 1.5 : 0.8;
  }
  /** From here on nobody has to go a long way round to a goal, and every
   * chair that can be reached from some side stays within reach. */
  direct(chairs: readonly Lot[]) {
    let left = [...chairs];
    for (const floor of this.floors) {
      const { map } = floor;
      map.flood(this.door);
      floor.goals = floor.goals.filter((g) => map.reached(g));
      map.note();
      floor.far = floor.goals.map((g) => map.far(g) * this.times + this.more);
      floor.chairs = left.filter((c) => map.leaves(c));
      left = left.filter((c) => !floor.chairs.includes(c));
    }
  }
  /** After a flood: whether every goal can be reached without a long detour. */
  private handy({ map, goals, far, chairs }: (typeof this.floors)[number]) {
    const near = (g: Point, i: number) => {
      const way = map.far(g);
      return way < Infinity && way <= far[i];
    };
    return goals.every(near) && chairs.every((c) => map.leaves(c));
  }
  /** The same room with the same mats and people, to go on from separately. */
  copy(): Bedrolls {
    return Object.assign(Object.create(Bedrolls.prototype), this, {
      mats: [...this.mats],
      people: [...this.people],
      floors: this.floors.map((floor) => ({ ...floor, map: floor.map.copy() })),
    });
  }
  /** Put a mat down that is known to work here. */
  put(mat: Lot) {
    for (const { map } of this.floors) map.put(mat, 1);
    this.stand = this.stand.filter((p) => !within(p, mat, 0.392));
    this.mats.push(mat);
  }
  add(mat: Lot) {
    const all = [...this.mats, mat];
    const stand = this.stand.filter((p) => !within(p, mat, 0.392));
    if (this.stand.length && !stand.length) return false;
    for (const { map } of this.floors) map.put(mat, 1);
    const works = this.floors.every((floor, i) => {
      const { map } = floor;
      map.flood(this.door);
      return (
        this.handy(floor) &&
        (i > 0 ||
          (stand.every((p) => map.reached(p)) &&
            all.every((m) => map.leaves(m) && map.handy(m, this.times, this.more)) &&
            this.people.every((p) => map.leaves(person(p)))))
      );
    });
    if (works) {
      this.mats.push(mat);
      this.stand = stand;
    } else for (const { map } of this.floors) map.put(mat, -1);
    return works;
  }
  /** The same room with these mats already down. */
  spread(mats: readonly Lot[]) {
    for (const mat of mats) {
      for (const { map } of this.floors) map.put(mat, 1);
      this.mats.push(mat);
    }
    return this;
  }
  /** Keep a place for somebody to stand, if everybody can still get past them
   * to every goal, mat and other place, and they can get out themselves. */
  keep(p: Point) {
    const box = person(p),
      near = (q: Lot | Point) => within(p, { w: 0, d: 0, ...q }, 1);
    const check =
      this.mats.some(near) ||
      this.people.some(near) ||
      this.floors.some(({ map, goals, chairs }) => goals.some(near) || chairs.some(near) || map.pinches(box));
    for (const { map } of this.floors) map.put(box, 1);
    this.people.push(p);
    const works =
      !check ||
      this.floors.every((floor, i) => {
        const { map } = floor;
        map.flood(this.door);
        return (
          this.handy(floor) &&
          (i > 0 || (this.mats.every((m) => map.leaves(m)) && this.people.every((q) => map.leaves(person(q)))))
        );
      });
    if (!works) {
      this.people.pop();
      for (const { map } of this.floors) map.put(box, -1);
    }
    return works;
  }
  /** Everybody but the first few goes again. */
  leave(first: number) {
    for (const p of this.people.splice(first)) for (const { map } of this.floors) map.put(person(p), -1);
  }
  /** Which of these places can be walked to from the door with every mat taken. */
  reachable<P extends Point>(places: P[]): P[] {
    const { map } = this.floors[0];
    map.flood(this.door);
    return places.filter((p) => map.reached(p));
  }
}
