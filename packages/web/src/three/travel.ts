import { dist, facing, mix, type Position } from './space';
import type { Task } from './tasks';
import { insidePath, Streets } from './paths';
import type { House } from './places';
import type { Stop } from './plan';

type Visit = { home: House; goal: Stop; path: Position[] };
type Way = Position & { house?: House };
export type Destination = { task: Task; visit?: { home: House; goal: Stop } };
const length = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const same = (a: Position, b: Position) => length(a, b) < 0.014;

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
  private last = 0;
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
    if (this.home) {
      // A change inside a room takes only the section beyond the last
      // point shared by the return route and the new one.
      const back = [...this.crossed];
      if (path && v && v.home === this.home) {
        let common = 0;
        while (common < path.length && common < back.length && same(path[common], back[common])) common++;
        if (common) {
          route.push(
            ...back.slice(common - 1).reverse(),
            ...path.slice(common).map((p) => ({ ...p, house: v.home }))
          );
          this.queue = route;
          this.going = { ...v, path };
          this.speed = 5.08;
          return;
        }
      }
      route.push(...back.reverse());
      outside = route.at(-1) ?? this.pos;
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
    if (v && path) route.push(...path.map((p) => ({ ...p, house: v.home })));
    this.speed = this.home || v ? 5.09 : Math.min(12, Math.max(4.62, dist(outside, end) / gap));
    this.going = v && path ? { ...v, path } : undefined;
    this.queue = route;
    this.idle = 0;
  }
  step(dt: number, still: boolean) {
    if (!this.target) return;
    if (still && this.queue.length) this.finish(this.target, this.going?.path);
    let distance = 0;
    let budget = this.speed * dt;
    while (this.queue.length && budget > 0) {
      const next = this.queue[0],
        d = length(this.pos, next);
      if (dist(this.pos, next) > 0.043) this.yaw = facing(this.pos, next);
      this.scale = next.house?.plan.scale ?? this.target.task.scale;
      if (d <= budget) {
        this.mark(next);
        this.queue.shift();
        distance += d;
        budget -= d;
      } else {
        const t = budget / d;
        this.pos = { x: mix(this.pos.x, next.x, t), y: mix(this.pos.y, next.y, t), z: mix(this.pos.z, next.z, t) };
        distance += budget;
        budget = 0;
      }
    }
    const t = this.target.task;
    this.moving = !!this.queue.length;
    this.stride += distance * 4.06;
    if (this.moving) this.idle = 0;
    else {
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
