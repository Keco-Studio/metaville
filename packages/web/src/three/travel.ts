import { at, clamp, dist, facing, mix, turn, type Point, type Position } from './space';
import { drift, foresee } from './passing';
import type { Task } from './tasks';
import { insidePath, Streets } from './paths';
import type { House } from './places';
import type { Stop } from './plan';

type Visit = { home: House; goal: Stop; path: Position[] };
type Way = Position & { house?: House };
export type Destination = {
  task: Task;
  visit?: { home: House; goal: Stop };
  /** There is no need to run. */
  calm?: boolean;
  /** They go on from there. */
  passes?: boolean;
};
const length = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const same = (a: Position, b: Position) => length(a, b) < 0.014;
/** Is this on the straight stretch from one point to the other? */
const between = (p: Position, a: Position, b: Position) => length(a, p) + length(p, b) - length(a, b) < 0.0001;
/** An unhurried walk through a room. */
const INDOORS = 5.09;

export class Travel {
  /** Where they are seen. */
  pos: Position;
  /** On their own way, before they step aside for anyone. */
  private base: Position;
  /** From there to where they are seen. */
  lean: Point = at(0, 0);
  /** How far to the side they are going. */
  side = 0;
  chosen = 0;
  /** They slow down for somebody. */
  slow = 1;
  private pace = 1;
  /** How far they turn from it as they step aside. */
  private bend = 0;
  yaw = 0;
  /** The direction of their own way. */
  way = 0;
  scale = 1;
  stride = 0;
  idle = 0;
  moving = false;
  queue: Way[] = [];
  private crossed: Way[] = [];
  private going?: Visit;
  private home?: House;
  private target?: Destination;
  speed = 6.72;
  /** Rooms are crossed at a walk, even when the street is taken at a run. */
  private inside = INDOORS;
  private last = 0;
  /** They got up from the ground or from their knees for this walk. */
  private rose = false;
  private first = true;
  constructor(pos: Position) {
    this.pos = { ...pos };
    this.base = { ...pos };
  }
  get visit() {
    return this.home;
  }
  get destination() {
    return this.target;
  }
  get settled() {
    return !this.queue.length;
  }
  private mark(p: Way) {
    this.base = { x: p.x, z: p.z, y: p.y };
    if (p.house) {
      this.home = p.house;
      const prev = this.crossed.at(-2);
      if (prev && same(prev, p)) this.crossed.pop();
      else if (!this.crossed.length || !same(this.crossed.at(-1)!, p)) this.crossed.push(p);
    } else {
      this.home = undefined;
      this.crossed = [];
    }
  }
  private finish(to: Destination, path?: Position[]) {
    const v = to.visit;
    this.queue.length = 0;
    this.moving = false;
    this.crossed = [];
    this.home = v?.home;
    if (v && path) {
      this.going = { ...v, path };
      this.crossed = path.map((p) => ({ ...p, house: v.home }));
    } else this.going = undefined;
    this.base = { ...to.task.spot };
    this.yaw = to.task.yaw;
    this.scale = to.task.scale;
    this.settle();
  }
  /** They are where they are seen. */
  private settle() {
    this.lean = at(0, 0);
    this.side = 0;
    this.slow = this.pace = 1;
    this.pos = { ...this.base };
  }
  /** Replan from the last visible step, not the simulation tile. A cancelled
   * climb retraces the steps already taken, even halfway through a flight. */
  send(to: Destination, streets: Streets, now: number, still: boolean) {
    const old = this.target;
    this.target = to;
    const { visit: v, task: t } = to;
    // Whoever has something to do there goes straight to it from where they are seen.
    const aside = !to.passes && (this.lean.x || this.lean.z) && !this.home;
    if (aside) {
      this.base = { ...this.pos };
      this.settle();
    }
    if (
      !aside &&
      old &&
      same(old.task.spot, t.spot) &&
      old.visit?.home === v?.home &&
      old.visit?.goal.pose === v?.goal.pose
    ) {
      if (still && this.queue.length) this.finish(to, this.going?.path);
      return;
    }
    const path = v ? (insidePath(v.home.plan, v.goal, v.home.mats) ?? undefined) : undefined;
    const jump = this.first || still || dist(this.base, t.spot) > 31 || !!(v && !path);
    this.first = false;
    if (jump) {
      this.last = now;
      this.finish(to, path);
      return;
    }
    const gap = Math.max(0.17, Math.min(0.488, (now - this.last) * 0.001));
    this.last = now;
    const route: Way[] = [];
    let outside = this.base;
    // Only who is far behind walks faster indoors, and steps out more briskly.
    const late = Math.max(0, dist(this.base, t.spot) - 12);
    this.inside = Math.min(8, INDOORS + late * 0.3);
    if (this.home) {
      // A change inside a room takes only the section beyond the last
      // point shared by the return route and the new one.
      const back = [...this.crossed];
      const last = back.at(-1),
        previous = back.at(-2);
      // They may be part of the way back from the last point already. Then
      // they go on from where they are, or every new step of a long journey
      // would turn them round to it and they would never leave the house.
      const returning = !!last && !!previous && between(this.base, last, previous);
      if (path && v && v.home === this.home) {
        let common = 0;
        while (common < path.length && common < back.length && same(path[common], back[common])) common++;
        if (common) {
          const rest = back.slice(common - 1).reverse(),
            next = path[common];
          // The same goes for the way in, towards a point not reached yet.
          const along = common < back.length ? returning : !!last && !!next && between(this.base, last, next);
          route.push(...(along ? rest.slice(1) : rest), ...path.slice(common).map((p) => ({ ...p, house: v.home })));
          this.queue = route;
          this.going = { ...v, path };
          return;
        }
      }
      outside = back[0] ?? this.base;
      if (returning) back.pop();
      route.push(...back.reverse());
      route.push({ ...outside, y: 0, house: undefined });
    }
    const end = path?.[0] ?? t.spot;
    const way = streets.path(outside, end);
    if (!way) {
      // A world replacement or a new law can leave a door with no dry
      // approach. Never draw a straight line through a wall or across water.
      this.finish(to, path);
      return;
    }
    route.push(...way);
    // Whoever has fallen far behind, as when time runs fast, catches up
    // before the distance is too long to be walked at all.
    const behind = dist(outside, end),
      far = 12 + Math.max(0, behind - 16) * 0.7;
    // Who had to get up first is a few steps behind. They make up for that at a brisk walk, and run only when it is more.
    if (behind < 3) this.rose = false;
    const brisk = Math.min(18, 8 + Math.max(0, behind - 6) * 1.2),
      most = to.calm ? 6.72 : !this.rose ? far : behind > 16 ? Math.max(far, brisk) : brisk;
    if (v && path) route.push(...path.map((p) => ({ ...p, house: v.home })));
    // On the way into a house, or out of one, there is no single next step to
    // keep up with. They walk, and run only to make up for a long way.
    this.speed = this.home || v ? Math.min(most, INDOORS + late * 0.9) : Math.min(most, Math.max(4.62, behind / gap));
    this.going = v && path ? { ...v, path } : undefined;
    this.queue = route;
    this.idle = 0;
  }
  /** Somebody now stands in their way out of doors, where nobody stood when they set out. */
  reroute(streets: Streets, others: readonly Point[]) {
    const end = this.queue.at(-1);
    if (!end || this.home || this.target?.visit || this.queue.some((p) => p.house)) return;
    const blocked = this.queue.some((q, i) => {
      const p = this.queue[i - 1] ?? this.base,
        n = Math.ceil(dist(p, q) / 0.1);
      for (let j = 0; j <= n; j++)
        if (others.some((o) => dist(o, { x: mix(p.x, q.x, j / n), z: mix(p.z, q.z, j / n) }) < 0.42)) return true;
      return false;
    });
    if (blocked) this.queue = streets.path(this.base, end) ?? this.queue;
  }
  /** Nobody is in their way. */
  ease() {
    this.side = 0;
    this.slow = 1;
  }
  /** They walk in the street, or are between two steps of a longer way. */
  get abroad() {
    return (
      !this.home && !this.queue.some((p) => p.house) && (this.moving || (!!this.target?.passes && this.idle < 0.2))
    );
  }
  /** Where they will be if nobody is in their way. */
  get ahead() {
    return foresee(this.base, this.queue, this.way, this.speed, !!this.target?.passes);
  }
  /** Somebody is waiting for them. */
  hurry() {
    if (this.queue.length) this.speed = Math.max(this.speed, 12);
  }
  /** Out in the street everybody is as tall as the others. In the doorway
   * of a very small house they take on the measure of its rooms. */
  private size({ house }: Way) {
    if (!house) return this.target!.visit ? 1 : this.target!.task.scale;
    const { plan: p } = house,
      q = p.interior(this.base);
    if (p.scale === 1 || Math.abs(q.x) > 0.3) return p.scale;
    return mix(p.scale, 1, Math.max(0, Math.min(1, (q.z - p.threshold.z) / (p.front + 0.118 - p.threshold.z))));
  }
  /** Whoever is `held` has to get up first. */
  step(dt: number, still: boolean, held = false) {
    if (!this.target) return;
    if (still && this.queue.length) this.finish(this.target, this.going?.path);
    let distance = 0;
    this.pace = mix(this.pace, this.slow, 1 - Math.exp(-dt * 25));
    let left = held ? 0 : dt * this.pace;
    if (held && this.queue.length) this.rose = true;
    while (this.queue.length && left > 0) {
      const next = this.queue[0],
        d = length(this.base, next);
      const speed = this.home || next.house ? Math.min(this.inside, Math.max(INDOORS, this.speed)) : this.speed;
      const budget = speed * left;
      if (dist(this.base, next) > 0.043) this.yaw = this.way = facing(this.base, next);
      this.scale = this.size(next);
      if (d <= budget) {
        this.mark(next);
        this.queue.shift();
        distance += d;
        left -= d / speed;
      } else {
        const t = budget / d;
        this.base = { x: mix(this.base.x, next.x, t), y: mix(this.base.y, next.y, t), z: mix(this.base.z, next.z, t) };
        distance += budget;
        left = 0;
      }
    }
    const t = this.target.task;
    // Beside their way for others, but never where they have something to do.
    if (this.queue.some((p) => p.house) || this.home) this.lean = at(0, 0);
    else if (distance > 0) this.veer(distance, dt);
    this.moving = !!this.queue.length;
    this.stride += distance * 4.06;
    if (this.moving) this.idle = 0;
    else {
      this.rose = false;
      this.base = { ...t.spot };
      if (!this.target.passes) this.lean = at(0, 0);
      this.yaw = t.yaw;
      this.scale = t.scale;
      this.idle += dt;
      this.home = this.target.visit?.home;
      if (this.home && this.going && distance > 0)
        this.crossed = this.going.path.map((p) => ({ ...p, house: this.home }));
    }
    const from = this.pos;
    this.pos = { x: this.base.x + this.lean.x, y: this.base.y, z: this.base.z + this.lean.z };
    // They face the way they really go.
    const seen = dist(from, this.pos);
    const bend = this.lean.x || this.lean.z ? clamp(turn(this.way, facing(from, this.pos)), -0.4, 0.4) : 0;
    this.bend = seen > 0.03 ? mix(this.bend, bend, 1 - Math.exp(-dt * 9)) : 0;
    // Between two steps of a longer way as well.
    if (distance > 0 && this.abroad) this.yaw = this.way + this.bend;
    if (this.lean.x || this.lean.z) this.stride += Math.max(0, seen - distance) * 4.06;
  }
  /** Over to the side they chose, a little with every step. */
  private veer(distance: number, dt: number) {
    const end = this.queue.at(-1),
      left = this.target!.passes ? Infinity : end ? dist(this.base, end) : 0,
      side = Math.sign(this.side) * Math.min(Math.abs(this.side), left * 0.6),
      x = -Math.cos(this.way) * side - this.lean.x,
      z = Math.sin(this.way) * side - this.lean.z,
      far = Math.hypot(x, z);
    if (!far) return;
    // They step aside as fast as ever while they slow down for somebody.
    const most = Math.min(drift(this.speed) * dt, distance / Math.max(0.1, this.pace)),
      f = Math.min(1 - Math.exp(-dt * 12), most / far);
    this.lean = at(this.lean.x + x * f, this.lean.z + z * f);
    // Close to the end they have to be back on their way.
    const off = Math.hypot(this.lean.x, this.lean.z);
    if (off > left * 0.6) this.lean = at((this.lean.x * left * 0.6) / off, (this.lean.z * left * 0.6) / off);
  }
}
