import { FALL, RISE } from './art/angle';
import type { Room } from './art/rooms';
import { lengthOf, onTheWay, type Point } from './climb';

// How people go about in a building whose roof is off: in by the door, round what stands there, and up the stairs on their feet.
// A way once begun goes on by the clock, whether anybody looks or not. Whoever changes their mind on the stairs first gets to the end of them.

type Plan = Pick<Room, 'base' | 'floor' | 'climb'>;
/** Where somebody is going: a place on the floor, a bed upstairs with the place where one leaves the way along the upper floor for it, or out by the door. */
export type Goal = { at: Point; up?: true; aisle?: Point | undefined; out?: true };
export type Stand = { x: number; y: number; /** On their way, and so on their feet. */ walks: boolean; left: boolean; /** Behind the walls that stand. */ hidden: boolean; up: boolean };

/** Dots in a second. Whoever leaves makes haste, for the town does not wait for them. */
const PACE = 95, HASTE = 175;
/** Dots of the floor to a square of the map, how much ground around the house is on it, and how far from things people keep. */
const GRID = 3, AROUND = 60, CLEAR = 3;
/** Half of the doorway. */
const DOOR = 12;

/** The floor of a room as a map. */
export class Floor {
  readonly door: Point; readonly outside: Point;
  private readonly cols: number; private readonly rows: number; private readonly free: Uint8Array;
  constructor(private readonly plan: Plan & { floor: NonNullable<Plan['floor']> }) {
    const { W, D, taken, end } = plan.floor; this.cols = Math.ceil((W + 2 * AROUND) / GRID); this.rows = Math.ceil((D + 2 * AROUND) / GRID); this.free = new Uint8Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) {
      const x = i * GRID - AROUND, y = j * GRID - AROUND, within = x > 0 && x < W && y > 0 && y < D, gap = end ? Math.abs(y - D / 2) <= DOOR && x < 8 : Math.abs(x - W / 2) <= DOOR && y > D - 8;
      const wall = !gap && x > -7 && x < W + 7 && y > -7 && y < D + 7 && !(x > CLEAR && x < W - CLEAR && y > CLEAR && y < D - CLEAR);
      if (!wall && !(within && taken.some(([a, b, w, d]) => x > a - CLEAR && x < a + w + CLEAR && y > b - 1 && y < b + d + 1))) this.free[j * this.cols + i] = 1;
    }
    this.door = end ? this.seen(2, D / 2) : this.seen(W / 2, D - 2); this.outside = end ? this.seen(-12, D / 2) : this.seen(W / 2, D + 12);
  }
  /** From the floor to the picture, and back. */
  seen(x: number, y: number): Point { const { W, D } = this.plan.floor, a = x - W / 2, b = y - D / 2; return [this.plan.base[0] + a + b, this.plan.base[1] - a * RISE + b * FALL]; }
  on([X, Y]: Point): [number, number] { const { W, D } = this.plan.floor, dx = X - this.plan.base[0], dy = Y - this.plan.base[1], v = (dy + dx * RISE) / (RISE + FALL); return [dx - v + W / 2, v + D / 2]; }
  /** Whether somebody there stands behind the two walls that are left. */
  behind(p: Point): boolean { const { W } = this.plan.floor, [x, y] = this.on(p); return y < -2 || x > W + 2; }
  within([X, Y]: Point): boolean { const { W, D } = this.plan.floor, [x, y] = this.on([X, Y]); return x > 0 && x < W && y > 0 && y < D; }
  /** A square that is free, as near as can be. What is above the floor, like a pillow, looks as if it were behind the wall: for that, only squares in the room count. */
  private near([x, y]: [number, number], inside: boolean): number {
    const { W, D } = this.plan.floor;
    const i = Math.max(0, Math.min(this.cols - 1, Math.round((x + AROUND) / GRID))), j = Math.max(0, Math.min(this.rows - 1, Math.round((y + AROUND) / GRID)));
    let best = -1, least = Infinity;
    for (let far = 0; far < 24 && (best < 0 || far * far <= least); far++) for (let b = -far; b <= far; b++) for (let a = -far; a <= far; a++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== far) continue; const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= this.cols || q >= this.rows || !this.free[q * this.cols + p]) continue;
      if (inside) { const u = p * GRID - AROUND, v = q * GRID - AROUND; if (u <= 0 || u >= W || v <= 0 || v >= D) continue; }
      const d = a * a + b * b; if (d < least) { least = d; best = q * this.cols + p; }
    }
    return best;
  }
  private clear(a: number, b: number): boolean {
    const { cols } = this, x = a % cols, y = Math.floor(a / cols), dx = (b % cols) - x, dy = Math.floor(b / cols) - y, n = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
    for (let k = 0; k <= n; k++) if (!this.free[Math.round(y + (dy * k) / (n || 1)) * cols + Math.round(x + (dx * k) / (n || 1))]) return false; return true;
  }
  /** The way from one place in the picture to another. Whoever sits or stands close to something takes the last step past the edge of the map. */
  way(from: Point, to: Point, fromIn = false, toIn = false): Point[] {
    const start = this.near(this.on(from), fromIn), end = this.near(this.on(to), toIn); if (start < 0 || end < 0) return [from, to];
    const { cols, rows } = this, came = new Int32Array(cols * rows).fill(-1), next = [start]; came[start] = start;
    for (let h = 0; h < next.length && came[end] < 0; h++) { const c = next[h]!, x = c % cols, y = Math.floor(c / cols); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const p = x + a, q = y + b, n = q * cols + p; if (p >= 0 && q >= 0 && p < cols && q < rows && this.free[n] && came[n]! < 0) { came[n] = c; next.push(n); } } }
    if (came[end]! < 0) return [from, to];
    const all = [end]; while (all.at(-1) !== start) all.push(came[all.at(-1)!]!); all.reverse();
    // Straight on wherever nothing is in the way.
    const kept = [all[0]!]; for (let i = 0; i < all.length - 1;) { let k = all.length - 1; while (k > i + 1 && !this.clear(all[i]!, all[k]!)) k--; kept.push(all[k]!); i = k; }
    return [from, ...kept.map(c => this.seen((c % cols) * GRID - AROUND, Math.floor(c / cols) * GRID - AROUND)), to];
  }
}

const same = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5;

/** Somebody in a room. All places are counted from the corner of its picture. */
export class Indoors {
  private leg: { way: Point[]; at: number; ms: number; up: boolean; stairs: boolean; fromIn: boolean; toIn: boolean } | null = null; private last = -Infinity;
  private constructor(private readonly plan: Plan, private readonly floor: Floor | null, private pos: Point, private up: boolean, private within: boolean) {}
  /** Somebody who has been here for some time, or who just came from that place outside. */
  static at(plan: Plan, goal: Goal, from?: Point): Indoors { return new Indoors(plan, plan.floor ? new Floor(plan as Plan & { floor: NonNullable<Plan['floor']> }) : null, from ?? goal.at, !from && !!goal.up, !from); }
  /** Where they go when they leave. */
  get exit(): Goal { return { at: this.floor?.outside ?? this.plan.base, out: true }; }
  /** Whether that place on the way is at one end of it, where they get into a bed or out of it, and not on the floor. */
  private aloft(p: Point): boolean {
    const l = this.leg; if (!l || l.way.length < 2) return false; const near = (a: Point, b: Point): boolean => Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(p[0] - b[0], p[1] - b[1]) < Math.hypot(a[0] - b[0], a[1] - b[1]) + 1;
    return (l.fromIn && near(l.way[0]!, l.way[1]!)) || (l.toIn && near(l.way.at(-2)!, l.way.at(-1)!));
  }
  /** The next leg on the way there, or null if they are there. */
  private next(goal: Goal): { way: Point[]; up: boolean; stairs: boolean } | null {
    const foot = this.plan.climb?.[0], climb = this.plan.climb ?? [], along = goal.aisle ? [goal.aisle] : [];
    if (this.up) return goal.up && same(this.pos, goal.at) ? null : { way: [this.pos, ...this.from, ...[...climb].reverse()], up: false, stairs: true };
    if (goal.up && foot) return same(this.pos, foot) ? { way: [...climb, ...along, goal.at], up: true, stairs: true } : { way: this.floor?.way(this.pos, foot, this.within, true) ?? [this.pos, foot], up: false, stairs: false };
    return same(this.pos, goal.at) ? null : { way: this.floor?.way(this.pos, goal.at, this.within, !goal.out) ?? [this.pos, goal.at], up: false, stairs: false };
  }
  /** Where they left the way along the upper floor for the bed they are in. */
  private from: Point[] = [];
  private goal: Goal | null = null;
  step(now: number, goal: Goal, still = false): Stand {
    const moved = !this.goal || !same(this.goal.at, goal.at) || !!this.goal.up !== !!goal.up, unseen = now - this.last > 500; this.last = now;
    // What changed while nobody looked has happened.
    if (still || (moved && unseen && this.goal)) { this.leg = null; this.pos = goal.at; this.up = !!goal.up; this.within = !goal.out; if (goal.up) this.from = goal.aisle ? [goal.aisle] : []; }
    else if (moved && this.leg && !this.leg.stairs) { const p = onTheWay(this.leg.way, (now - this.leg.at) / this.leg.ms); this.within = this.aloft([p.x, p.y]) || !!this.floor?.within([p.x, p.y]); this.pos = [p.x, p.y]; this.leg = null; }
    this.goal = goal;
    if (this.up && !this.leg && this.from.length === 0 && goal.up && goal.aisle) this.from = [goal.aisle];
    for (let at = now; ;) {
      if (!this.leg) { const n = this.next(goal); if (!n) break; this.leg = { ...n, fromIn: this.within, toIn: n.stairs || !goal.out || !n.way.at(-1) || !same(n.way.at(-1)!, goal.at), at, ms: Math.max(1, (lengthOf(n.way) / (goal.out ? HASTE : PACE)) * 1000) }; if (n.up) this.from = goal.aisle ? [goal.aisle] : []; }
      const { way, ms, up } = this.leg; if (now < this.leg.at + ms) { const p = onTheWay(way, (now - this.leg.at) / ms); return { ...p, walks: true, hidden: !this.leg.stairs && !this.aloft([p.x, p.y]) && !!this.floor?.behind([p.x, p.y]), up: this.leg.stairs }; }
      at = this.leg.at + ms; this.pos = way.at(-1)!; this.up = up; this.within = this.leg.toIn; this.leg = null;
    }
    return { x: this.pos[0], y: this.pos[1], walks: false, left: false, hidden: false, up: this.up };
  }
}
