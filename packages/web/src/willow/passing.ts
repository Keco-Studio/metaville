import { at, dist, mix, sites, smooth, type Point } from '../../../shared/src/willow/landmarks';
import type { Trails } from '../../../shared/src/willow/navigation';
import { speed, type Resident, type Village } from '../../../shared/src/willow/village';
import { Counter } from './counter';

/** Shoulders, elbows and a wide hat. */
const space = 0.68;
/** As close as the player's villager comes to anyone while led by hand. */
const berth = 0.52;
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
  /** How far they may leave the trail. Nobody at work is moved. */
  room: number;
  /** Where their way ends, if they get there within that time. */
  end?: Point;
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
  /** Their places along the stall. */
  readonly counter: Counter;
  /** How far they step aside from their own way for others. */
  private drift: Point[];
  private heading: Point[];
  /** When each guest reaches the inn in the simulation, and when they go in. */
  private due: number[];
  private enter: number[];
  private filing = new Set<number>();
  /** Where the player's villager waits, beside anyone who stands or works there. */
  private spot: Point | null = null;
  private waited = { id: -1, x: 0, z: 0 };
  /** Where the player's villager was drawn last, and on which side they go round whom. */
  private led: { id: number; p: Point; round?: { id: number; way: number } } | null = null;
  private fresh = true;
  private sides = new Map<number, Point>();
  constructor(
    private paths: Trails,
    private sim: Village,
    stock?: ConstructorParameters<typeof Counter>[1]
  ) {
    this.aside = sim.people.map(() => at(0, 0));
    this.drift = sim.people.map(() => at(0, 0));
    this.counter = new Counter(sim, stock, this.drift);
    this.heading = sim.people.map((c) => at(Math.sin(c.heading), Math.cos(c.heading)));
    this.due = sim.people.map(() => 0);
    this.enter = sim.people.map(() => -Infinity);
  }
  /** On their own way, before they step aside for anyone. */
  private base(c: Resident) {
    const { x, z } = this.counter.shift[c.id];
    return at(c.at.x + x, c.at.z + z);
  }
  /** Behind the wall of the inn nobody is beside their way. */
  inside(c: Resident) {
    this.drift[c.id] = at(0, 0);
    this.aside[c.id] = at(0, 0);
  }
  private pace(c: Resident) {
    return speed * (c === this.sim.control ? 1.24 : 0.83 + c.id * 0.023);
  }
  private look(c: Resident): Walker {
    const walking = c.moving || c.walk.length > 0,
      step = this.pace(c) * beat,
      heading = this.heading[c.id];
    if (c.moving) Object.assign(heading, at(Math.sin(c.heading), Math.cos(c.heading)));
    const route: (Point | null)[] = [this.base(c)];
    let p = c.at,
      next = 0,
      along: Point = this.counter.shift[c.id];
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
      along = this.counter.toward(c, along, this.counter.aim(c, p), beat);
      route.push(c.walk.length && next === c.walk.length && toInn(c) ? null : at(p.x + along.x, p.z + along.z));
    }
    const end = c.walk.at(-1),
      mine = c === this.sim.control,
      stroll = mine && c.order?.site === 'walk';
    return {
      c,
      walking,
      waits: mine && !walking && (!c.order || stroll || c.order.site === 'eat') && !c.asleep,
      route,
      end: end && next === c.walk.length ? (route[beats] ?? undefined) : undefined,
      // Whoever has been served and stands behind the others can take a step as well.
      room: !walking
        ? !mine && this.counter.rests(c)
          ? 0.7
          : 0
        : end && !stroll
          ? smooth(0, 0.9, dist(route[0]!, this.counter.goal(c, end)))
          : 1,
      queue: at(0, 0),
      side: at(0, 0),
    };
  }
  /** One at a time through the door, in the order they arrive. */
  private file(walkers: Walker[], dt: number, time: number, last: number) {
    for (const { c, walking } of walkers) {
      const { x, z } = this.drift[c.id];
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
    const { x, z } = this.drift[c.id];
    return this.filing.has(c.id) && (this.enter[c.id] > time || Math.hypot(x, z) > 0.03);
  }
  /** Whether someone stands beside their own place to let another pass. */
  strays(c: Resident) {
    const { x, z } = this.drift[c.id];
    return Math.hypot(x, z) > 0.06;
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
      if (!w.walking) {
        const { x, z } = this.counter.aim(w.c, w.c.at);
        taken.push(at(w.c.at.x + x, w.c.at.z + z));
      } else if (w.c.walk.length && !w.route[beats]) taken.push(sites.inn.goal);
      else if (w.end) taken.push(w.end);
    }
    const base = this.base(c),
      here = at(base.x + this.drift[c.id].x, base.z + this.drift[c.id].z);
    const gap = (p: Point) => Math.min(Infinity, ...taken.map((q) => dist(p, q)));
    const free = (p: Point) => gap(p) > space - 0.02 && this.paths.clear(p.x, p.z, 0.232);
    for (const p of [this.spot, here]) {
      if (!p || (p === here ? gap(p) <= space - 0.02 : !free(p))) continue;
      const off = dist(p, base);
      if (off < 0.72) return p;
      // Led round somebody they can end up far from their place. They catch up as soon as there is room.
      for (let d = 0; d < off - 0.3; d += 0.06)
        for (const n of compass) {
          const q = at(base.x + n.x * d, base.z + n.z * d);
          if (free(q)) return q;
        }
      return p;
    }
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
    // Whoever arrives at the counter hardly gives way to somebody led by hand.
    const led = [a, b].some((w) => w.c === this.sim.control && w.c.moving && !w.c.walk.length),
      part = (w: Walker) => (led ? w.room : Number(w.walking)),
      share = part(a) + part(b);
    let cost = 0;
    for (const [w, d] of [
      [a, (more * part(a)) / share],
      [b, (-more * part(b)) / share],
    ] as const) {
      if (!part(w) || !d) continue;
      for (let k = 0; k <= beats; k++) {
        const o = w.route[k],
          p = a.route[k],
          q = b.route[k];
        if (!o || !p || !q) break;
        if (dist(p, q) < space && !this.paths.clear(o.x + n.x * d, o.z + n.z * d, 0.232)) {
          cost += led ? (1.5 * w.room) / share : 1 / share;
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
    this.counter.update(
      dt,
      this.fresh,
      (p) => this.paths.clear(p.x, p.z, 0.232),
      (a, b) => this.paths.direct(a, b)
    );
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
    this.part(walkers, dt);
    for (const w of walkers) {
      const { x, z } = this.counter.shift[w.c.id],
        { id } = w.c;
      Object.assign(this.aside[id], at(this.drift[id].x + x, this.drift[id].z + z));
    }
    this.lead(walkers, dt);
    this.fresh = false;
  }
  /** Their ways can change too late to pass at leisure. Whoever is not at work then makes room at once. */
  private part(walkers: Walker[], dt: number) {
    const place = ({ c }: Walker) => {
      const { x, z } = this.base(c);
      return at(x + this.drift[c.id].x, z + this.drift[c.id].z);
    };
    walkers.forEach((a, i) => {
      for (const b of walkers.slice(i + 1)) {
        const share = Number(a.room > 0) + Number(b.room > 0);
        if (!share) continue;
        const p = place(a),
          q = place(b),
          d = dist(p, q);
        if (d >= berth) continue;
        const u = this.heading[a.c.id],
          v = this.heading[b.c.id],
          // Past each other rather than back, if they meet head-on.
          ahead = at((a.walking ? u.x : 0) - (b.walking ? v.x : 0), (a.walking ? u.z : 0) - (b.walking ? v.z : 0)),
          speed = Math.hypot(ahead.x, ahead.z) || 1,
          across = at(ahead.z / speed, -ahead.x / speed),
          sign = dot(at(p.x - q.x, p.z - q.z), across) < 0 ? -1 : 1,
          n = at((p.x - q.x) / (d || 1) + across.x * sign, (p.z - q.z) / (d || 1) + across.z * sign),
          step = Math.min(berth - d, 2 * dt) / share / (Math.hypot(n.x, n.z) || 1);
        for (const [w, s] of [
          [a, step],
          [b, -step],
        ] as const) {
          const o = this.drift[w.c.id],
            base = this.base(w.c),
            to = at(o.x + n.x * s, o.z + n.z * s);
          if (w.room > 0 && this.paths.clear(base.x + to.x, base.z + to.z, 0.232)) Object.assign(o, to);
        }
      }
    });
  }
  /** The player can steer straight at somebody. The figure then walks round
   * them on the side with room for it, and catches up afterwards, also when
   * they are given something to do in the meantime. */
  private lead(walkers: Walker[], dt: number) {
    const back = (w: Walker) => this.led?.id === w.c.id && (w.walking || !toInn(w.c)) && this.strays(w.c);
    const me = walkers.find(
      (w) => w.c === this.sim.control && (w.waits || (w.c.moving && !w.c.walk.length) || back(w))
    );
    if (!me) {
      this.led = null;
      return;
    }
    const { c, side, queue } = me,
      base = this.base(c),
      drift = this.drift[c.id],
      most = (this.pace(c) + 1.3) * dt;
    const last = this.led?.id === c.id ? this.led : null;
    let p = at(base.x + drift.x, base.z + drift.z),
      round = last?.round;
    if (last && dist(last.p, p) < 1) {
      const from = last.p,
        goal = me.waits && this.spot ? this.spot : at(base.x + queue.x + side.x, base.z + queue.z + side.z),
        people = walkers
          .filter((w) => w !== me)
          .map(({ c: o, end }) => ({
            id: o.id,
            end,
            q: at(o.at.x + this.aside[o.id].x, o.at.z + this.aside[o.id].z),
          })),
        // Whoever is about to stand somewhere needs that place as well.
        others = people
          .flatMap(({ id, q, end }) =>
            end && dist(end, q) > 0.05
              ? [
                  { id, q },
                  { id: id + 8, q: end },
                ]
              : [{ id, q }]
          )
          .sort((a, b) => dist(a.q, p) - dist(b.q, p));
      if (round && !others.some((o) => o.id === round!.id && dist(o.q, p) < berth + 0.15)) round = undefined;
      for (const { id, q } of others.slice(0, 3)) {
        if (dist(q, p) >= berth) continue;
        const angle = Math.atan2(from.x - q.x, from.z - q.z),
          spot = (t: number) => at(q.x + Math.sin(t) * berth, q.z + Math.cos(t) * berth),
          turn = Math.atan2(goal.x - q.x, goal.z - q.z) - angle;
        // How far it is round either way, if there is no wall on it.
        const far = (way: number) => {
          const arc = (((turn * way) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
          for (let t = 0; t < Math.min(arc, 2.6); t += 0.2) {
            const s = spot(angle + way * t);
            if (!this.paths.clear(s.x, s.z, 0.212)) return Infinity;
          }
          return arc;
        };
        let way = round?.id === id ? round.way : 0;
        if (!way || far(way) === Infinity) way = far(1) < far(-1) ? 1 : -1;
        const arc = far(way);
        if (arc === Infinity) continue;
        round = { id, way };
        const to = spot(angle + way * Math.min(arc, most / berth)),
          d = dist(from, to);
        p = at(mix(from.x, to.x, d ? Math.min(1, most / d) : 1), mix(from.z, to.z, d ? Math.min(1, most / d) : 1));
      }
      // Rather wait, or step aside, than walk into someone who comes past.
      const gap = (o: Point) => Math.min(berth, ...others.map(({ q }) => dist(q, o))),
        clear = (o: Point) => this.paths.clear(o.x, o.z, 0.212);
      if ((gap(p) < berth - 0.01 && gap(p) <= gap(from)) || !clear(p)) {
        const worth = (o: Point) => gap(o) - 0.1 * dist(o, goal);
        let best = clear(from) ? worth(from) + 0.002 : -Infinity;
        p = from;
        for (const n of compass) {
          const o = at(from.x + n.x * most * 0.6, from.z + n.z * most * 0.6);
          if (worth(o) > best && clear(o)) [best, p] = [worth(o), o];
        }
      }
      Object.assign(drift, at(p.x - base.x, p.z - base.z));
      const { x, z } = this.counter.shift[c.id];
      Object.assign(this.aside[c.id], at(drift.x + x, drift.z + z));
    }
    this.led = { id: c.id, p, round };
  }
  /** Whether somebody would come closer to a neighbour than shoulder to shoulder, this far from their own way. */
  private against(c: Resident, drift: Point) {
    const own = this.base(c),
      now = this.drift[c.id];
    return this.sim.people.some((o) => {
      if (o === c || o.asleep) return false;
      const base = this.base(o),
        q = at(base.x + this.drift[o.id].x - own.x, base.z + this.drift[o.id].z - own.z),
        gap = dist(q, drift);
      return gap < space - 0.04 && gap < dist(q, now);
    });
  }
  private ease({ c, walking, waits, queue, side }: Walker, dt: number, time: number) {
    const aside = this.drift[c.id],
      base = this.base(c),
      to = waits && this.spot ? at(this.spot.x - base.x, this.spot.z - base.z) : at(queue.x + side.x, queue.z + side.z),
      dx = to.x - aside.x,
      dz = to.z - aside.z,
      left = Math.hypot(dx, dz);
    if (left > 0) {
      // Drift on the way; walk the last steps to the door or the workplace.
      const pace = waits ? speed * 0.7 : this.pace(c);
      let f = walking ? Math.min(1 - Math.exp(-dt * 14), (dt * 1.3) / left) : Math.min(1, (dt * pace) / left);
      // Nobody has been drawn yet when a save opens.
      if (this.fresh) f = 1;
      // At the counter they do not step back in against a neighbour. They go along it first.
      else if (!walking && c.order?.site === 'market' && this.against(c, at(aside.x + dx * f, aside.z + dz * f))) f = 0;
      aside.x += dx * f;
      aside.z += dz * f;
      if (!walking && this.filing.has(c.id) && f === 1)
        this.enter[c.id] = Math.max(this.enter[c.id], Math.min(time, time - dt + left / pace));
    }
    // Brush along a wall that comes up beside them, rather than jump back to the trail.
    const clear = (x: number, z: number) => this.paths.clear(base.x + x, base.z + z, 0.232);
    if (!left && !aside.x && !aside.z) return;
    for (let d = 0; d < 0.14; d += 0.02)
      for (const n of compass)
        if (clear(aside.x + n.x * d, aside.z + n.z * d)) {
          aside.x += n.x * d;
          aside.z += n.z * d;
          return;
        }
    this.fit([base], aside);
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
