import { at, dist, mix, sites, smooth, type Point } from '../../../shared/src/willow/landmarks';
import { trade, type Resident, type Village } from '../../../shared/src/willow/village';
import { crates } from './set';

/** Metres a second along the counter, on the way and once they stand at it. */
const stroll = 2.3,
  sidestep = 1.8,
  hurry = 4.1;
/** The stall is turned a little towards the bridge. */
const yaw = -0.137;
/** How far from the counter people begin to make for their place at it. */
const near = 3.2;

/** Everybody has a lane of their own to the stall in the simulation. The five
 * lanes end in front of the five crates, so whoever trades is shown in the
 * lane of the goods in question, or next to it while somebody else is there. */
export class Counter {
  /** In front of each crate, from west to east. */
  readonly spots: Point[];
  /** From the place in the simulation to the one along the counter. */
  readonly shift: Point[];
  private homes: Point[];
  private taken: (number | null)[];
  /** The place along the counter that they make for, or come from. */
  private to: number[];
  /** Where each resident was in the last frame, and their way since the figure left it. */
  private was: Point[];
  private trails: Point[][];
  private lost: boolean[];
  constructor(private sim: Village) {
    this.homes = sim.people.map((c) => sim.destination(c, trade('sell', 'grain')));
    this.spots = [...this.homes].sort((a, b) => a.x - b.x);
    this.shift = this.homes.map(() => at(0, 0));
    this.taken = this.homes.map(() => null);
    this.was = sim.people.map((c) => at(c.at.x, c.at.z));
    this.trails = this.homes.map(() => []);
    this.lost = this.homes.map(() => false);
    this.to = this.homes.map((p) => this.spots.indexOf(p));
  }
  private own(c: Resident) {
    return this.spots.indexOf(this.homes[c.id]);
  }
  /** How far along the counter they should be when they have come to `p`. */
  aim(c: Resident, p: Point): Point {
    const home = this.homes[c.id],
      spot = this.spots[this.to[c.id]],
      // Nobody is moved along the counter while they come round the side of the stall.
      depth = (p.z - sites.market.z) * Math.cos(yaw) + (p.x - sites.market.x) * Math.sin(yaw),
      // Led by hand they go where they are led.
      f = c.moving && !c.walk.length ? 0 : smooth(near, 0.85, dist(p, home)) * smooth(1.52, 1.72, depth);
    return at((spot.x - home.x) * f, (spot.z - home.z) * f);
  }
  /** Where the figure ends up when the resident has come to `p`. */
  goal(c: Resident, p: Point): Point {
    const { x, z } = this.aim(c, p);
    return at(p.x + x, p.z + z);
  }
  /** One step of `dt` seconds towards it. */
  toward(c: Resident, from: Point, to: Point, dt: number): Point {
    const d = dist(from, to),
      f = d ? Math.min(1, ((c.moving || c.walk.length ? stroll : sidestep) * dt) / d) : 1;
    return at(mix(from.x, to.x, f), mix(from.z, to.z, f));
  }
  /** Which crate they stand before, once they are there. */
  place(c: Resident): number | null {
    if (c.moving || c.walk.length || dist(c.at, this.homes[c.id]) > 0.1) return null;
    const aim = this.aim(c, c.at);
    return dist(aim, this.shift[c.id]) < 0.02 ? this.to[c.id] : null;
  }
  /** From 0 to 1 as a figure comes up to the counter. */
  near(p: Point) {
    return smooth(1.05, 0.42, Math.min(...this.spots.map((s) => dist(p, s))));
  }
  occupied(i: number) {
    return this.taken.includes(i);
  }
  /** Who stands where, or is about to. */
  private allot() {
    const { people } = this.sim,
      way = (c: Resident) => dist(c.at, this.homes[c.id]),
      busy = (i: number) => this.taken.includes(i);
    const trading = (c: Resident) => (c.order?.site === 'market' ? crates.indexOf(c.order.item) : -1),
      there = (c: Resident) => !c.moving && !c.walk.length && way(c) < 0.1;
    for (const c of people) {
      if (trading(c) < 0) this.taken[c.id] = there(c) ? this.to[c.id] : null;
      if (this.taken[c.id] === null && (trading(c) < 0 || way(c) > near)) this.to[c.id] = this.own(c);
    }
    const looking = people.filter((c) => {
      const wish = trading(c);
      if (wish < 0) return there(c) && this.to[c.id] !== this.own(c);
      // Whoever found the right crate taken looks again while there is time for the trade.
      return (
        way(c) < near * 1.8 && (this.taken[c.id] === null || (this.to[c.id] !== wish && !(there(c) && c.left < 1)))
      );
    });
    // Those who have been served make room first, then whoever is nearest.
    const turn = (c: Resident) => (trading(c) < 0 ? -1 : way(c));
    for (const c of looking.sort((a, b) => turn(a) - turn(b))) {
      const own = this.own(c),
        now = this.to[c.id],
        wish = trading(c) < 0 ? own : trading(c);
      this.taken[c.id] = null;
      // One step to the side will do while there are others about.
      const far = people.some((o) => o !== c && !o.asleep && way(o) < near * 1.3) ? 1 : 4;
      let best = now,
        least = Infinity;
      for (let i = 0; i < this.spots.length; i++) {
        if (busy(i)) continue;
        // Nobody squeezes past the others along the counter.
        const from = Math.min(i, now) + 1,
          to = Math.max(i, now);
        const past = way(c) < 0.9 && this.spots.some((_, k) => k >= from && k < to && busy(k));
        // Without the right crate, their own lane is out of everybody's way.
        let cost = i === wish ? 0 : i === own ? 1 : 2 + Math.abs(i - own);
        if (i !== now && Math.abs(i - own) > far) cost += 10;
        if (past) cost += 20;
        if (cost < least) [best, least] = [i, cost];
      }
      this.to[c.id] = this.taken[c.id] = best;
    }
  }
  /** Adds a point to a trail, which only keeps its turns. */
  private mark(trail: Point[], { x, z }: Point) {
    const a = trail.at(-2),
      b = trail.at(-1);
    if (b && Math.hypot(x - b.x, z - b.z) < 0.001) return;
    if (a && b) {
      const u = at(b.x - a.x, b.z - a.z),
        v = at(x - b.x, z - b.z),
        along = u.x * v.x + u.z * v.z;
      if (along > 0 && Math.abs(u.x * v.z - u.z * v.x) < 0.001 * along) trail.pop();
    }
    trail.push(at(x, z));
  }
  /** Whether a step along the counter would bring them up against a neighbour. */
  private crowded(c: Resident, next: Point) {
    const now = this.shift[c.id];
    return this.sim.people.some((o) => {
      if (o === c || o.asleep) return false;
      const x = o.at.x + this.shift[o.id].x - c.at.x,
        z = o.at.z + this.shift[o.id].z - c.at.z,
        gap = Math.hypot(x - next.x, z - next.z);
      return gap < 0.64 && gap < Math.hypot(x - now.x, z - now.z);
    });
  }
  /** `clear` tells where there is room for a person, `direct` whether they can walk there straight. */
  update(dt: number, fresh: boolean, clear: (p: Point) => boolean, direct: (a: Point, b: Point) => boolean) {
    this.allot();
    for (const c of this.sim.people) {
      const shift = this.shift[c.id],
        trail = this.trails[c.id],
        was = this.was[c.id],
        from = at(was.x + shift.x, was.z + shift.z),
        aim = this.aim(c, c.at);
      this.was[c.id] = at(c.at.x, c.at.z);
      if (fresh) Object.assign(shift, aim);
      else if (shift.x || shift.z || aim.x || aim.z) {
        // Along the counter they can see each other, so the way there no longer matters.
        if (!this.lost[c.id] && !c.moving && !c.walk.length) trail.length = 0;
        this.mark(trail, c.at);
        let next = this.toward(c, shift, aim, dt);
        if (!c.moving && !c.walk.length && this.crowded(c, next)) next = at(shift.x, shift.z);
        if (this.lost[c.id]) this.lost[c.id] = !direct(from, c.at);
        else this.lost[c.id] = !clear(at(c.at.x + next.x, c.at.z + next.z)) && clear(c.at);
        if (!this.lost[c.id]) Object.assign(shift, next);
        else {
          // The resident is already round the corner of the stall. Walk after them.
          while (trail.length > 1 && direct(from, trail[1])) trail.shift();
          const d = dist(from, trail[0]),
            f = d ? Math.min(1, (hurry * dt) / d) : 1;
          Object.assign(shift, at(mix(from.x, trail[0].x, f) - c.at.x, mix(from.z, trail[0].z, f) - c.at.z));
        }
      }
      if (!shift.x && !shift.z) trail.length = 0;
    }
  }
}
