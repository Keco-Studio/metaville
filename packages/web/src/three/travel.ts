import { dist, facing, mix, type Point, type Position } from './space';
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
};
const length = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const same = (a: Position, b: Position) => length(a, b) < 0.014;
/** Is this on the straight stretch from one point to the other? */
const between = (p: Position, a: Position, b: Position) => length(a, p) + length(p, b) - length(a, b) < 0.0001;
/** An unhurried walk through a room. */
const INDOORS = 5.09;

export class Travel {
  pos: Position;
  yaw = 0;
  scale = 1;
  stride = 0;
  idle = 0;
  moving = false;
  queue: Way[] = [];
  private crossed: Way[] = [];
  private going?: Visit;
  private home?: House;
  private target?: Destination;
  private speed = 6.72;
  /** Rooms are crossed at a walk, even when the street is taken at a run. */
  private inside = INDOORS;
  private last = 0;
  /** They got up from the ground or from their knees for this walk. */
  private rose = false;
  private first = true;
  constructor(pos: Position) {
    this.pos = { ...pos };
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
    this.pos = { x: p.x, z: p.z, y: p.y };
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
    this.pos = { ...to.task.spot };
    this.yaw = to.task.yaw;
    this.scale = to.task.scale;
  }
  /** Replan from the last visible step, not the simulation tile. A cancelled
   * climb retraces the steps already taken, even halfway through a flight. */
  send(to: Destination, streets: Streets, now: number, still: boolean) {
    const old = this.target;
    this.target = to;
    const { visit: v, task: t } = to;
    if (old && same(old.task.spot, t.spot) && old.visit?.home === v?.home && old.visit?.goal.pose === v?.goal.pose) {
      if (still && this.queue.length) this.finish(to, this.going?.path);
      return;
    }
    const path = v ? (insidePath(v.home.plan, v.goal, v.home.mats) ?? undefined) : undefined;
    const jump = this.first || still || dist(this.pos, t.spot) > 31 || !!(v && !path);
    this.first = false;
    if (jump) {
      this.last = now;
      this.finish(to, path);
      return;
    }
    const gap = Math.max(0.17, Math.min(0.488, (now - this.last) * 0.001));
    this.last = now;
    const route: Way[] = [];
    let outside = this.pos;
    // Only who is far behind walks faster indoors, and steps out more briskly.
    const late = Math.max(0, dist(this.pos, t.spot) - 12);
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
      const returning = !!last && !!previous && between(this.pos, last, previous);
      if (path && v && v.home === this.home) {
        let common = 0;
        while (common < path.length && common < back.length && same(path[common], back[common])) common++;
        if (common) {
          const rest = back.slice(common - 1).reverse(),
            next = path[common];
          // The same goes for the way in, towards a point not reached yet.
          const along = common < back.length ? returning : !!last && !!next && between(this.pos, last, next);
          route.push(...(along ? rest.slice(1) : rest), ...path.slice(common).map((p) => ({ ...p, house: v.home })));
          this.queue = route;
          this.going = { ...v, path };
          return;
        }
      }
      outside = back[0] ?? this.pos;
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
      const p = this.queue[i - 1] ?? this.pos,
        n = Math.ceil(dist(p, q) / 0.1);
      for (let j = 0; j <= n; j++)
        if (others.some((o) => dist(o, { x: mix(p.x, q.x, j / n), z: mix(p.z, q.z, j / n) }) < 0.42)) return true;
      return false;
    });
    if (blocked) this.queue = streets.path(this.pos, end) ?? this.queue;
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
      q = p.interior(this.pos);
    if (p.scale === 1 || Math.abs(q.x) > 0.3) return p.scale;
    return mix(p.scale, 1, Math.max(0, Math.min(1, (q.z - p.threshold.z) / (p.front + 0.118 - p.threshold.z))));
  }
  /** Whoever is `held` has to get up first. */
  step(dt: number, still: boolean, held = false) {
    if (!this.target) return;
    if (still && this.queue.length) this.finish(this.target, this.going?.path);
    let distance = 0;
    let left = held ? 0 : dt;
    if (held && this.queue.length) this.rose = true;
    while (this.queue.length && left > 0) {
      const next = this.queue[0],
        d = length(this.pos, next);
      const speed = this.home || next.house ? Math.min(this.inside, Math.max(INDOORS, this.speed)) : this.speed;
      const budget = speed * left;
      if (dist(this.pos, next) > 0.043) this.yaw = facing(this.pos, next);
      this.scale = this.size(next);
      if (d <= budget) {
        this.mark(next);
        this.queue.shift();
        distance += d;
        left -= d / speed;
      } else {
        const t = budget / d;
        this.pos = { x: mix(this.pos.x, next.x, t), y: mix(this.pos.y, next.y, t), z: mix(this.pos.z, next.z, t) };
        distance += budget;
        left = 0;
      }
    }
    const t = this.target.task;
    this.moving = !!this.queue.length;
    this.stride += distance * 4.06;
    if (this.moving) this.idle = 0;
    else {
      this.rose = false;
      this.pos = { ...t.spot };
      this.yaw = t.yaw;
      this.scale = t.scale;
      this.idle += dt;
      this.home = this.target.visit?.home;
      if (this.home && this.going && distance > 0)
        this.crossed = this.going.path.map((p) => ({ ...p, house: this.home }));
    }
  }
}
