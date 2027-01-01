import { at, dist, mix, sites, smooth, type Point } from '../../../shared/src/willow/landmarks';
import type { Trails } from '../../../shared/src/willow/navigation';
import { speed, type Resident, type Village } from '../../../shared/src/willow/village';

/** Shoulders, elbows and a wide hat. */
const space = 0.68;
/** How far ahead people look, in seconds, and how finely. */
const ahead = 1.6,
  beat = 0.1,
  beats = ahead / beat;
/** Time between two guests on the doorstep of the inn. */
const turn = 0.34;

type Walker = {
  c: Resident;
  walking: boolean;
  /** The player's own villager with nothing to do, who makes way for anyone at work. */
  waits: boolean;
  /** Where they will be on each beat, or null once they are indoors. */
  route: (Point | null)[];
  /** How far they may leave the trail. Nobody at work or at rest is moved. */
  room: number;
  /** Behind the guest in front, back along the trail. */
  queue: Point;
  side: Point;
};
const toInn = (c: Resident) => c.asleep || c.order?.site === 'inn' || c.order?.site === 'sleep';
const none = at(0, 0);
const compass = Array.from({ length: 24 }, (_, i) => at(Math.sin((i * Math.PI) / 12), Math.cos((i * Math.PI) / 12)));
const dot = (a: Point, b: Point) => a.x * b.x + a.z * b.z;

/** Lets people on the trails see each other coming and pass shoulder to
 * shoulder. It only moves the figures; the simulation knows nothing of it. */
export class Passing {
  /** From the place in the simulation to where the figure is drawn. */
  readonly aside: Point[];
  private heading: Point[];
  /** When each guest reaches the inn in the simulation, and when they go in. */
  private due: number[];
  private enter: number[];
  private filing = new Set<number>();
  /** Where the player's villager waits, beside anyone who stands or works there. */
  private spot: Point | null = null;
  private waited = { id: -1, x: 0, z: 0 };
  private fresh = true;
  private sides = new Map<number, Point>();
  constructor(
    private paths: Trails,
    private sim: Village
  ) {
    this.aside = sim.people.map(() => at(0, 0));
    this.heading = sim.people.map((c) => at(Math.sin(c.heading), Math.cos(c.heading)));
    this.due = sim.people.map(() => 0);
    this.enter = sim.people.map(() => -Infinity);
  }
  private pace(c: Resident) {
    return speed * (c === this.sim.control ? 1.24 : 0.83 + c.id * 0.023);
  }
  private look(c: Resident): Walker {
    const walking = c.moving || c.walk.length > 0,
      step = this.pace(c) * beat,
      heading = this.heading[c.id];
    if (c.moving) Object.assign(heading, at(Math.sin(c.heading), Math.cos(c.heading)));
    const route: (Point | null)[] = [c.at];
    let p = c.at,
      next = 0;
    for (let i = 1; i <= beats; i++) {
      let left = step;
      // Someone led by hand has no route, only a direction.
      if (walking && !c.walk.length) p = at(p.x + heading.x * left, p.z + heading.z * left);
      while (left > 0 && next < c.walk.length) {
        const goal = c.walk[next],
          d = dist(p, goal);
        if (d <= left) {
          p = goal;
          next++;
        } else p = at(mix(p.x, goal.x, left / d), mix(p.z, goal.z, left / d));
        left -= d;
      }
      route.push(c.walk.length && next === c.walk.length && toInn(c) ? null : p);
    }
    const end = c.walk.at(-1),
      mine = c === this.sim.control,
      stroll = mine && c.order?.site === 'walk';
    return {
      c,
      walking,
      waits: mine && !walking && (!c.order || stroll || c.order.site === 'eat') && !c.asleep,
      route,
      room: !walking ? 0 : end && !stroll ? smooth(0, 0.9, dist(c.at, end)) : 1,
      queue: at(0, 0),
      side: at(0, 0),
    };
  }
  /** One at a time through the door, in the order they arrive. */
  private file(walkers: Walker[], dt: number, time: number, last: number) {
    for (const { c, walking } of walkers) {
      const { x, z } = this.aside[c.id];
      if (!toInn(c)) this.filing.delete(c.id);
      else if (walking) this.filing.add(c.id);
      else if (!this.filing.has(c.id) && Math.hypot(x, z) > 0.03) {
        // The player asks for a bed from beside the doorstep.
        this.filing.add(c.id);
        this.due[c.id] = time - dt;
      }
    }
    const guests = walkers.filter(({ c }) => this.filing.has(c.id));
    const way = new Map<Walker, number>();
    for (const w of guests) {
      let d = 0,
        p = w.c.at;
      for (const q of w.c.walk) {
        d += dist(p, q);
        p = q;
      }
      way.set(w, d);
      if (w.walking) this.due[w.c.id] = time + d / this.pace(w.c);
    }
    guests.sort((a, b) => this.due[a.c.id] - this.due[b.c.id] || a.c.id - b.c.id);
    for (const w of guests) {
      const { id } = w.c,
        // Fast play can bring several guests to the door between two frames.
        due = w.walking ? this.due[id] : Math.max(time - dt, this.due[id]);
      last = this.enter[id] = Math.max(due, last + turn);
      const back = Math.max(0, last - Math.max(time, due)) * this.pace(w.c) * smooth(3, 1, way.get(w)!);
      const { x, z } = this.heading[id];
      w.queue = at(-x * back, -z * back);
    }
  }
  /** Whether a guest who has arrived still waits or walks the last steps to the door. */
  waiting(c: Resident, time: number) {
    const { x, z } = this.aside[c.id];
    return this.filing.has(c.id) && (this.enter[c.id] > time || Math.hypot(x, z) > 0.03);
  }
  /** When a guest who walked up to the door went in, or null for anyone else. */
  arrived(c: Resident, time: number) {
    return this.filing.delete(c.id) ? Math.min(time, this.enter[c.id]) : null;
  }
  /** The nearest free ground for the player's villager. It stays put while nobody needs the place. */
  private beside(me: Walker, walkers: Walker[], door: boolean) {
    const { c } = me,
      taken: Point[] = door ? [sites.inn.goal] : [];
    for (const w of walkers) {
      if (w === me) continue;
      const end = w.c.walk.at(-1);
      if (!w.walking) taken.push(w.c.at);
      else if (end && !w.route[beats]) taken.push(sites.inn.goal);
      else if (end && dist(end, w.route[beats]!) < 0.01) taken.push(end);
    }
    const here = at(c.at.x + this.aside[c.id].x, c.at.z + this.aside[c.id].z);
    const gap = (p: Point) => Math.min(Infinity, ...taken.map((q) => dist(p, q)));
    const free = (p: Point) => gap(p) > space - 0.02 && this.paths.clear(p.x, p.z, 0.232);
    if (this.spot && free(this.spot)) return this.spot;
    if (gap(here) > space - 0.02) return here;
    for (const through of [false, true])
      for (let d = 0.06; d < 1.6; d += 0.06)
        for (const n of compass) {
          const p = at(here.x + n.x * d, here.z + n.z * d);
          if (!free(p)) continue;
          // Walk round a neighbour or a wall, not through them.
          const least = Math.min(0.45, gap(here)) - 0.02;
          let open = true;
          for (let f = 0.1; f < 1 && open && !through; f += 0.1) {
            const q = at(mix(here.x, p.x, f), mix(here.z, p.z, f));
            open = gap(q) > least && this.paths.clear(q.x, q.z, 0.232);
          }
          if (open) return p;
        }
    return here;
  }
  /** How much further apart two people have to be along a line, already `dx, dz` off their trails. */
  private need(a: Walker, b: Walker, n: Point, { x: dx, z: dz }: Point) {
    let more = 0;
    for (let k = 0; k <= beats; k++) {
      const p = a.route[k],
        q = b.route[k];
      if (!p || !q) break;
      const x = p.x - q.x + dx,
        z = p.z - q.z + dz,
        along = x * n.z - z * n.x;
      if (Math.abs(along) >= space) continue;
      const apart = Math.sqrt(space * space - along * along) * smooth(ahead, 0.7, k * beat);
      more = Math.max(more, apart - x * n.x - z * n.z);
    }
    return more;
  }
  /** Their trails have changed sides while the figures have not: stay clear until one is well ahead. */
  private crossed(a: Walker, b: Walker, n?: Point) {
    const x = a.route[0]!.x - b.route[0]!.x,
      z = a.route[0]!.z - b.route[0]!.z;
    return !!n && x * n.x + z * n.z < 0 && Math.abs(x * n.z - z * n.x) < space;
  }
  /** What it costs to choose a side with a stall, a wall or the river in the way. */
  private blocked(a: Walker, b: Walker, n: Point, more: number) {
    const share = Number(a.walking) + Number(b.walking);
    let cost = 0;
    for (const [w, d] of [
      [a, more / share],
      [b, -more / share],
    ] as const) {
      if (!w.walking || !d) continue;
      for (let k = 0; k <= beats; k++) {
        const o = w.route[k],
          p = a.route[k],
          q = b.route[k];
        if (!o || !p || !q) break;
        if (dist(p, q) < space && !this.paths.clear(o.x + n.x * d, o.z + n.z * d, 0.232)) {
          cost += 1 / share;
          break;
        }
      }
    }
    return cost;
  }
  /** The line on which two people move apart: whichever takes the fewest
   * steps over the whole encounter, and the same one while they pass. */
  private line(a: Walker, b: Walker, key: number) {
    const u = this.heading[a.c.id],
      v = this.heading[b.c.id],
      p = this.aside[a.c.id],
      q = this.aside[b.c.id],
      before = this.sides.get(key),
      apart = Math.hypot(a.c.at.x + p.x - b.c.at.x - q.x, a.c.at.z + p.z - b.c.at.z - q.z),
      hold = mix(0.9, 0.25, smooth(1, 1.8, apart));
    let best = before ?? at(1, 0),
      least = Infinity;
    for (const n of before ? [before, ...compass] : compass) {
      // Head-on, both keep right.
      const right = (a.walking ? u.x * n.z - u.z * n.x : 0) - (b.walking ? v.x * n.z - v.z * n.x : 0);
      const more = this.need(a, b, n, none);
      let cost = more + (!before ? -0.04 * right : n === before ? 0 : hold * (1 - dot(n, before)) + 0.02);
      if (cost < least) cost += this.blocked(a, b, n, more);
      if (cost < least) [best, least] = [n, cost];
    }
    this.sides.set(key, best);
    return best;
  }
  /** `last` is when the latest guest went in; `door` is whether someone else is indoors. */
  update(dt: number, time: number, outside: Resident[], last: number, door: boolean) {
    const walkers = outside.map((c) => this.look(c));
    this.file(walkers, dt, time, last);
    const me = walkers.find((w) => w.waits);
    // The player can change villagers, or walk and stop, between two frames.
    const { id, x, z } = this.waited;
    if (!me || me.c.id !== id || me.c.at.x !== x || me.c.at.z !== z) this.spot = null;
    if (me) this.waited = { id: me.c.id, x: me.c.at.x, z: me.c.at.z };
    this.spot = me ? this.beside(me, walkers, door) : null;
    // Others walk round the place where the figure stands.
    if (me) me.route.fill(this.spot);
    const pairs: [Walker, Walker, Point][] = [];
    const met = new Set<number>();
    walkers.forEach((a, i) => {
      for (const b of walkers.slice(i + 1)) {
        if (!a.walking && !b.walking) continue;
        let near = Infinity;
        for (let k = 0; k <= beats; k++) {
          const p = a.route[k],
            q = b.route[k];
          if (!p || !q) break;
          near = Math.min(near, dist(p, q));
        }
        const key = a.c.id * 8 + b.c.id;
        if (near > space && !this.crossed(a, b, this.sides.get(key))) continue;
        met.add(key);
        pairs.push([a, b, this.line(a, b, key)]);
      }
    });
    for (const key of this.sides.keys()) if (!met.has(key)) this.sides.delete(key);
    // A few rounds let three people share a narrow way, and let one give
    // more room when the other has a wall or the river beside them.
    for (let round = 0; pairs.length && round < 6; round++) {
      for (const [a, b, n] of pairs) {
        const share = a.room + b.room;
        if (!share) continue;
        const more = this.need(
          a,
          b,
          n,
          at(a.queue.x + a.side.x - b.queue.x - b.side.x, a.queue.z + a.side.z - b.queue.z - b.side.z)
        );
        for (const [w, sign] of [
          [a, 1],
          [b, -1],
        ] as const) {
          const d = (more * sign * w.room) / share;
          w.side.x += n.x * d;
          w.side.z += n.z * d;
        }
      }
      for (const w of walkers) {
        const d = Math.hypot(w.side.x, w.side.z);
        if (d) this.fit(w.route, w.side, Math.min(1, (0.8 * w.room) / d));
      }
    }
    for (const w of walkers) this.ease(w, dt, time);
    this.fresh = false;
  }
  private ease({ c, walking, waits, queue, side }: Walker, dt: number, time: number) {
    const aside = this.aside[c.id],
      to = waits && this.spot ? at(this.spot.x - c.at.x, this.spot.z - c.at.z) : at(queue.x + side.x, queue.z + side.z),
      dx = to.x - aside.x,
      dz = to.z - aside.z,
      left = Math.hypot(dx, dz);
    if (left > 0) {
      // Drift on the way; walk the last steps to the door or the workplace.
      const pace = waits ? speed * 0.7 : this.pace(c);
      let f = walking ? Math.min(1 - Math.exp(-dt * 14), (dt * 1.3) / left) : Math.min(1, (dt * pace) / left);
      // Nobody has been drawn yet when a save opens.
      if (this.fresh) f = 1;
      aside.x += dx * f;
      aside.z += dz * f;
      if (!walking && this.filing.has(c.id) && f === 1)
        this.enter[c.id] = Math.max(this.enter[c.id], Math.min(time, time - dt + left / pace));
    }
    // Brush along a wall that comes up beside them, rather than jump back to the trail.
    const clear = (x: number, z: number) => this.paths.clear(c.at.x + x, c.at.z + z, 0.232);
    if (!left && !aside.x && !aside.z) return;
    for (let d = 0; d < 0.14; d += 0.02)
      for (const n of compass)
        if (clear(aside.x + n.x * d, aside.z + n.z * d)) {
          aside.x += n.x * d;
          aside.z += n.z * d;
          return;
        }
    this.fit([c.at], aside);
  }
  /** Shortens a step aside that would end in a wall, a tree or the river, now or in the next half second. */
  private fit(route: (Point | null)[], p: Point, most = 1) {
    const clear = (f: number) => {
      for (let k = 0; k < route.length && k <= 5; k++) {
        const o = route[k];
        if (o && !this.paths.clear(o.x + p.x * f, o.z + p.z * f, 0.232) && (!k || this.paths.clear(o.x, o.z, 0.232)))
          return false;
      }
      return true;
    };
    if ((p.x || p.z) && !clear(most)) {
      let low = 0;
      for (let f = most / 2; f > 0.01; f /= 2) if (clear(low + f)) low += f;
      most = low;
    }
    p.x *= most;
    p.z *= most;
  }
}
