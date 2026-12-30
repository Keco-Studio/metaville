import { FALL, RISE } from './art/angle';
import type { Room } from './art/rooms';
import { lengthOf, onTheWay, type Point } from './climb';

// How people go about in a building whose roof is off: in by the door, round what stands there, and up the stairs on their feet.
// A way once begun goes on by the clock, whether anybody looks or not. Whoever changes their mind on the stairs first gets to the end of them.

type Plan = Pick<Room, 'base' | 'floor' | 'climb'>;
/** Where somebody is going: a place on the floor, a bed upstairs with the place where one leaves the way along the upper floor for it, or out by the door. */
export type Goal = { at: Point; /** To lie down there: they stop beside it and get in, and get out beside it again. */ bed?: true; up?: true; aisle?: Point | undefined; out?: true };
export type Stand = { x: number; y: number; /** On their way, and so on their feet. */ walks: boolean; left: boolean; /** Behind the walls that stand. */ hidden: boolean; up: boolean };

/** Dots in a second. Whoever leaves makes haste, for the town does not wait for them. */
const PACE = 95, HASTE = 175;
/** Dots of the floor to a square of the map, how much ground around the house is on it, and how far from things people keep. */
const GRID = 3, AROUND = 60, CLEAR = 3;
/** Half of the doorway. */
const DOOR = 12;

type Rect4 = [x: number, y: number, w: number, d: number];
/** The floor of a room as a map. */
export class Floor {
  readonly door: Point; readonly outside: Point;
  private readonly cols: number; private readonly rows: number; /** With nobody on the floor, and as it is now. */ private readonly bare: Uint8Array; private free: Uint8Array; private lying: readonly Rect4[] = [];
  constructor(private readonly plan: Plan & { floor: NonNullable<Plan['floor']> }) {
    const { W, D, taken, end } = plan.floor; this.cols = Math.ceil((W + 2 * AROUND) / GRID); this.rows = Math.ceil((D + 2 * AROUND) / GRID); this.bare = this.free = new Uint8Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) {
      const x = i * GRID - AROUND, y = j * GRID - AROUND, within = x > 0 && x < W && y > 0 && y < D, gap = end ? Math.abs(y - D / 2) <= DOOR && x < 8 : Math.abs(x - W / 2) <= DOOR && y > D - 8;
      const wall = !gap && x > -7 && x < W + 7 && y > -7 && y < D + 7 && !(x > CLEAR && x < W - CLEAR && y > CLEAR && y < D - CLEAR);
      if (!wall && !(within && taken.some(([a, b, w, d]) => x > a - CLEAR && x < a + w + CLEAR && y > b - 1 && y < b + d + 1))) this.free[j * this.cols + i] = 1;
    }
    this.door = end ? this.seen(2, D / 2) : this.seen(W / 2, D - 2); this.outside = end ? this.seen(-12, D / 2) : this.seen(W / 2, D + 12);
  }
  /** Where people lie on the floor now. */
  lie(rects: readonly Rect4[]): void {
    this.lying = rects; this.free = rects.length ? this.bare.slice() : this.bare;
    for (const [a, b, w, d] of rects) for (let j = Math.ceil((b - 1 + AROUND) / GRID); j * GRID - AROUND < b + d + 1; j++) for (let i = Math.ceil((a - 2 + AROUND) / GRID); i * GRID - AROUND < a + w + 2; i++) if (i >= 0 && j >= 0 && i < this.cols && j < this.rows) this.free[j * this.cols + i] = 0;
  }
  isFree(x: number, y: number): boolean { return this.free[Math.round((y + AROUND) / GRID) * this.cols + Math.round((x + AROUND) / GRID)] === 1; }
  /** Whether that way leads over somebody. To brush past the very edge is nothing. */
  treads(way: Point[]): boolean { return this.lying.length > 0 && way.some((p, k) => { const q = way[k + 1] ?? p, n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4) || 1; for (let i = 0; i < n; i++) { const [x, y] = this.on([p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]); if (this.lying.some(([a, b, w, d]) => x > a + 1 && x < a + w - 1 && y > b + 1 && y < b + d - 1)) return true; } return false; }); }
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
    const all = this.squares(from, to, fromIn, toIn);
    // Shut in by sleepers, one steps over them.
    if (!all) { if (this.free === this.bare) return [from, to]; const now = this.free; this.free = this.bare; const over = this.way(from, to, fromIn, toIn); this.free = now; return over; }
    // Straight on wherever nothing is in the way.
    const { cols } = this, kept = [all[0]!]; for (let i = 0; i < all.length - 1;) { let k = all.length - 1; while (k > i + 1 && !this.clear(all[i]!, all[k]!)) k--; kept.push(all[k]!); i = k; }
    return [from, ...kept.map(c => this.seen((c % cols) * GRID - AROUND, Math.floor(c / cols) * GRID - AROUND)), to];
  }
  /** Whether there is a way that leads through nothing. */
  reaches(from: Point, to: Point): boolean { return this.squares(from, to, false, true) !== null; }
  private squares(from: Point, to: Point, fromIn: boolean, toIn: boolean): number[] | null {
    const start = this.near(this.on(from), fromIn), end = this.near(this.on(to), toIn); if (start < 0 || end < 0) return null;
    const { cols, rows } = this, came = new Int32Array(cols * rows).fill(-1), next = [start]; came[start] = start;
    for (let h = 0; h < next.length && came[end] < 0; h++) { const c = next[h]!, x = c % cols, y = Math.floor(c / cols); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const p = x + a, q = y + b, n = q * cols + p; if (p >= 0 && q >= 0 && p < cols && q < rows && this.free[n] && came[n]! < 0) { came[n] = c; next.push(n); } } }
    if (came[end]! < 0) return null;
    const all = [end]; while (all.at(-1) !== start) all.push(came[all.at(-1)!]!); return all.reverse();
  }
}

const same = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5;

/** Somebody in a room. All places are counted from the corner of its picture. */
export class Indoors {
  private leg: { /** The way over open ground to the door, which leads round water. */ outside?: true; /** The bed they get into at the end of it. */ into?: Point | undefined; way: Point[]; at: number; ms: number; up: boolean; stairs: boolean; fromIn: boolean; toIn: boolean } | null = null; private last = -Infinity;
  private constructor(private readonly plan: Plan, private readonly floor: Floor | null, private pos: Point, private up: boolean, private within: boolean) {}
  /** Somebody who has been here for some time, or who just came from that place outside: straight to the door, or by the way that `round` gives from there to it. */
  static at(plan: Plan, goal: Goal, from?: Point, round?: (from: Point, door: Point) => Point[] | null): Indoors {
    const floor = plan.floor ? new Floor(plan as Plan & { floor: NonNullable<Plan['floor']> }) : null, who = new Indoors(plan, floor, from ?? goal.at, !from && !!goal.up, !from); who.lies = !from && !!goal.bed; if (who.lies) who.side = goal.up ? undefined : goal.aisle;
    if (from && floor) { const way = round?.(from, floor.outside); if (way && way.length > 1) who.before = [from, ...way]; } return who;
  }
  /** The same person after the room has become another: where they were on the floor, or where they were going if that was no place to stand. */
  static again(plan: Plan, goal: Goal, here: Point | null): Indoors { const who = Indoors.at(plan, goal, here ?? undefined); if (here) who.within = !!who.floor?.within(here); return who; }
  /** Whether that is the room they are in, by what matters to whoever walks there. */
  isIn(plan: Plan): boolean { const key = (p: Plan): string => JSON.stringify([p.base, p.floor?.W, p.floor?.D, p.climb]); return this.plan === plan || key(this.plan) === key(plan); }
  private lies = false; /** Where they got into the bed on the ground floor that they lie in. */ private side: Point | undefined; private before: Point[] | null = null;
  private around = '';
  /** Others lie on the floor there now. Whoever was about to walk over one of them goes round. */
  lie(rects: readonly Rect4[], now: number): void {
    const key = rects.join(';'); if (key === this.around || !this.floor) return; this.around = key; this.floor.lie(rects); const l = this.leg; if (!l || l.stairs || l.outside || !this.floor.treads(l.way)) return;
    this.halt(l, now);
  }
  /** They stop where they are, and look for another way from there. */
  private halt(l: { way: Point[]; at: number; ms: number }, now: number): void { const p = onTheWay(l.way, (now - l.at) / l.ms); this.within = this.aloft([p.x, p.y]) || !!this.floor?.within([p.x, p.y]); this.pos = [p.x, p.y]; this.leg = null; this.lies = false; }
  /** Where they go when they leave. */
  get exit(): Goal { return { at: this.floor?.outside ?? this.plan.base, out: true }; }
  /** Whether that place on the way is at one end of it, where they get into a bed or out of it, and not on the floor. */
  private aloft(p: Point): boolean {
    const l = this.leg; if (!l || l.way.length < 2) return false; const near = (a: Point, b: Point): boolean => Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(p[0] - b[0], p[1] - b[1]) < Math.hypot(a[0] - b[0], a[1] - b[1]) + 1;
    return (l.fromIn && near(l.way[0]!, l.way[1]!)) || (l.toIn && near(l.way.at(-2)!, l.way.at(-1)!));
  }
  /** The next leg on the way there, or null if they are there. */
  private next(goal: Goal): { outside?: true; way: Point[]; up: boolean; stairs: boolean; into?: Point | undefined } | null {
    if (this.before) { const way = this.before; this.before = null; return { outside: true, way, up: false, stairs: false }; }
    const n = this.walk(goal); if (!n) return null;
    // Nobody treads on a pillow. They get up beside the bed, and lie down from there.
    const way = this.lies && !this.side && n.way.length > 2 ? n.way.slice(1) : n.way, ends = goal.bed && same(way.at(-1)!, goal.at) && way.length > 2, foot = goal.bed && !goal.up && goal.aisle && same(way.at(-1)!, goal.aisle); return { ...n, way: ends ? way.slice(0, -1) : way, into: ends || foot ? goal.at : undefined };
  }
  private walk(goal: Goal): { way: Point[]; up: boolean; stairs: boolean } | null {
    const foot = this.plan.climb?.[0], climb = this.plan.climb ?? [], along = goal.aisle ? [goal.aisle] : [];
    if (this.up) return goal.up && same(this.pos, goal.at) ? null : { way: [this.pos, ...this.from, ...[...climb].reverse()], up: false, stairs: true };
    if (goal.up && foot) return same(this.pos, foot) ? { way: [...climb, ...along, goal.at], up: true, stairs: true } : { way: this.floor?.way((this.lies && this.side) || this.pos, foot, this.within, true) ?? [this.pos, foot], up: false, stairs: false };
    if (same(this.pos, goal.at)) return null; const from = (this.lies && this.side) || this.pos, to = (goal.bed && !goal.up && goal.aisle) || goal.at;
    return { way: this.floor?.way(from, to, this.within, !goal.out) ?? [from, to], up: false, stairs: false };
  }
  /** Where they left the way along the upper floor for the bed they are in. */
  private from: Point[] = [];
  private goal: Goal | null = null;
  step(now: number, goal: Goal, still = false): Stand {
    const moved = !this.goal || !same(this.goal.at, goal.at) || !!this.goal.up !== !!goal.up, unseen = now - this.last > 500; this.last = now;
    // What changed while nobody looked has happened.
    if (still || (moved && unseen && this.goal)) { this.leg = null; this.pos = goal.at; this.up = !!goal.up; this.within = !goal.out; this.lies = !!goal.bed; this.side = goal.up ? undefined : goal.aisle; this.before = null; if (goal.up) this.from = goal.aisle ? [goal.aisle] : []; }
    // On the way round water they first get to the door, for from anywhere else a straight line may lead through it.
    else if (moved && this.leg && !this.leg.stairs && !this.leg.outside) this.halt(this.leg, now);
    this.goal = goal;
    if (this.up && !this.leg && this.from.length === 0 && goal.up && goal.aisle) this.from = [goal.aisle];
    // A few legs at most lie between two pictures. More would mean that there is no such place, and nobody goes on looking for ever.
    for (let at = now, legs = 0; legs < 12; legs++) {
      if (!this.leg) { const n = this.next(goal); if (!n) break; this.leg = { ...n, fromIn: this.within, toIn: n.stairs || !goal.out || !n.way.at(-1) || !same(n.way.at(-1)!, goal.at), at, ms: Math.max(1, (lengthOf(n.way) / (goal.out ? HASTE : PACE)) * 1000) }; if (n.up) this.from = goal.aisle ? [goal.aisle] : []; }
      const { way, ms, up } = this.leg; if (now < this.leg.at + ms) { const p = onTheWay(way, (now - this.leg.at) / ms); return { ...p, walks: true, hidden: !this.leg.stairs && !this.aloft([p.x, p.y]) && !!this.floor?.behind([p.x, p.y]), up: this.leg.stairs }; }
      at = this.leg.at + ms; this.lies = !!this.leg.into || (!!goal.bed && same(way.at(-1)!, goal.at)); if (this.lies) this.side = goal.up ? undefined : goal.aisle; this.pos = this.leg.into ?? way.at(-1)!; this.up = up; this.within = this.leg.toIn; this.leg = null;
    }
    return { x: this.pos[0], y: this.pos[1], walks: false, left: false, hidden: false, up: this.up };
  }
}
