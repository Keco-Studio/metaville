import { at, dist, mix, sites, smooth, type Point } from '../../../shared/src/willow/landmarks';
import { trade, type Resident, type Village } from '../../../shared/src/willow/village';
import { crates } from './set';

/** Metres a second along the counter, on the way and once they stand at it. */
const stroll = 2.3,
  sidestep = 1.8,
  hasty = 1.2,
  hurry = 4.1;
/** The stall is turned a little towards the bridge. */
const yaw = -0.137;
/** How far from the counter people begin to make for their place at it. */
const near = 3.2;
/** Shoulder to shoulder at the counter, and how far to the side they can take something from a crate. */
const shoulder = 0.68,
  sideways = 0.34;
/** How far those who have been served step back when somebody else is coming. */
const back = 0.72;
/** Along the stall and out from it, as seen from its middle. */
const local = ({ x, z }: Point) => {
  const dx = x - sites.market.x,
    dz = z - sites.market.z;
  return at(dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw));
};

/** Somebody in a row: where they are, where they want to be, and how much they insist on it. */
type Wish = { c: Resident; x: number; mid?: number; goods?: number; want: number; weight: number };
const fixed = 1e6;
/** Where they stand shoulder to shoulder in this order, as near as they can to where they want to. */
function line(order: Wish[]) {
  const blocks: { sum: number; weight: number; n: number }[] = [];
  order.forEach(({ want, weight }, i) => {
    blocks.push({ sum: (want - i * shoulder) * weight, weight, n: 1 });
    for (;;) {
      const a = blocks.at(-2),
        b = blocks.at(-1)!;
      if (!a || a.sum / a.weight <= b.sum / b.weight) break;
      blocks.pop();
      a.sum += b.sum;
      a.weight += b.weight;
      a.n += b.n;
    }
  });
  return blocks.flatMap(({ sum, weight, n }) => Array<number>(n).fill(sum / weight)).map((x, i) => x + i * shoulder);
}

/** Everybody has a lane of their own to the stall in the simulation. The five
 * lanes end in front of the five crates, but whoever trades is shown where
 * they reach the goods in question. Two can share a crate, one on either side. */
export class Counter {
  /** From the place in the simulation to the one along the counter. */
  readonly shift: Point[];
  private homes: Point[];
  /** Where the lanes end along the stall, by resident and from west to east. */
  private lanes: number[];
  private spots: number[];
  /** Who has a place at the counter, or is about to. */
  private row: boolean[];
  /** The place along the stall that they make for, or come from, and how far back from the counter. */
  private to: Point[];
  /** What the places were given out for. */
  private settled = '';
  /** Where each resident was in the last frame, and their way since the figure left it. */
  private was: Point[];
  private trails: Point[][];
  private lost: boolean[];
  constructor(
    private sim: Village,
    /** The pieces in the crates, in the order in which they are piled up. */
    private stock?: Map<string, { userData: { home?: Point } }[]>,
    /** How far each of them has stepped aside for others. */
    private drift: Point[] = sim.people.map(() => at(0, 0))
  ) {
    this.homes = sim.people.map((c) => sim.destination(c, trade('sell', 'grain')));
    this.lanes = this.homes.map((p) => local(p).x);
    this.spots = [...this.lanes].sort((a, b) => a - b);
    this.shift = this.homes.map(() => at(0, 0));
    this.row = this.homes.map(() => false);
    this.was = sim.people.map((c) => at(c.at.x, c.at.z));
    this.trails = this.homes.map(() => []);
    this.lost = this.homes.map(() => false);
    this.to = this.lanes.map((x) => at(x, 0));
  }
  /** How far along the counter they should be when they have come to `p`. */
  aim(c: Resident, p: Point): Point {
    const home = this.homes[c.id],
      { x, z } = this.to[c.id],
      along = x - this.lanes[c.id],
      // Nobody is moved along the counter while they come round the side of the stall.
      depth = (p.z - sites.market.z) * Math.cos(yaw) + (p.x - sites.market.x) * Math.sin(yaw),
      // Led by hand they go where they are led.
      f =
        c.moving && !c.walk.length
          ? 0
          : smooth(c.order?.site === 'market' ? near : 1.4, 0.85, dist(p, home)) * smooth(1.52, 1.72, depth);
    return at((along * Math.cos(yaw) + z * Math.sin(yaw)) * f, (z * Math.cos(yaw) - along * Math.sin(yaw)) * f);
  }
  /** Where the figure ends up when the resident has come to `p`. */
  goal(c: Resident, p: Point): Point {
    const { x, z } = this.aim(c, p);
    return at(p.x + x, p.z + z);
  }
  /** One step of `dt` seconds towards it. */
  toward(c: Resident, from: Point, to: Point, dt: number): Point {
    const walks = c.moving || c.walk.length > 0,
      // The player's villager walks faster already.
      pace = walks && c === this.sim.control ? hasty : walks || c.order ? stroll : sidestep,
      d = dist(from, to),
      f = d ? Math.min(1, (pace * dt) / d) : 1;
    return at(mix(from.x, to.x, f), mix(from.z, to.z, f));
  }
  /** Where along the stall they stand, once they are there. */
  place(c: Resident): number | null {
    if (!this.there(c) || this.to[c.id].z) return null;
    return dist(this.aim(c, c.at), this.shift[c.id]) < 0.02 ? this.to[c.id].x : null;
  }
  /** Where along the stall they make for. */
  goes(c: Resident) {
    return this.to[c.id].x;
  }
  /** From 0 to 1 as a figure comes up to the counter. */
  near(p: Point) {
    const { x, z } = local(p);
    return smooth(1.05, 0.42, Math.hypot(Math.max(0, Math.abs(x) - 2.1), z - local(this.homes[0]).z));
  }
  /** Whether they have stepped back from the counter. */
  rests(c: Resident) {
    return this.there(c) && this.to[c.id].z > 0;
  }
  /** On which side of them somebody else stands: -1, 1, or 0 for neither or both. */
  beside(c: Resident) {
    const { x } = this.to[c.id];
    const on = (sign: number) =>
      this.to.some((o, i) => i !== c.id && this.row[i] && (o.x - x) * sign > 0 && (o.x - x) * sign < 1);
    return Number(on(1)) - Number(on(-1));
  }
  /** Whether there is enough left for them after those who are served before them. */
  enough(c: Resident) {
    const q = c.order;
    if (q?.site !== 'market' || q.side === 'sell') return true;
    let left = this.sim.stock[q.item];
    const first = this.sim.people
      .filter((o) => o !== c && this.there(o) && (o.left < c.left || (o.left === c.left && o.id < c.id)))
      .sort((a, b) => a.left - b.left || a.id - b.id);
    for (const { order: o } of first)
      if (o?.site === 'market' && o.side === 'buy' && o.item === q.item && o.qty <= left) left -= o.qty;
    return left >= q.qty;
  }
  private there(c: Resident) {
    return !c.moving && !c.walk.length && dist(c.at, this.homes[c.id]) < 0.1;
  }
  /** Where along the stall the pieces lie that they come for. */
  private pieces({ order }: Resident) {
    if (order?.site !== 'market') return 0;
    const { item, side, qty } = order,
      mid = (crates.indexOf(item) - 2) * 0.821,
      stack = this.stock?.get(item) ?? [],
      n = this.sim.stock[item];
    const own = stack.slice(...(side === 'buy' ? [Math.max(0, n - qty), n] : [n, n + qty]));
    return own.length ? own.reduce((sum, o) => sum + (o.userData.home?.x ?? mid), 0) / own.length : mid;
  }
  /** Who stands where, or is about to: those who trade at the counter, and
   * behind them those who have been served, as long as there is company. */
  private allot() {
    const { people } = this.sim,
      way = (c: Resident) => dist(c.at, this.homes[c.id]),
      crate = (c: Resident) => (c.order?.site === 'market' ? crates.indexOf(c.order.item) : -1),
      now = (c: Resident) => local(at(c.at.x + this.shift[c.id].x, c.at.z + this.shift[c.id].z));
    const trading: Resident[] = [],
      served: Resident[] = [];
    for (const c of people) {
      const { id } = c,
        sells = crate(c) >= 0;
      this.row[id] = sells ? this.row[id] || way(c) < near * 1.8 : this.there(c);
      if (this.row[id]) (sells ? trading : served).push(c);
      // On their way again they need no room behind them.
      else this.to[id] = at(sells || way(c) > near ? this.lanes[id] : this.to[id].x, 0);
    }
    const depth = local(this.homes[0]).z,
      leaving = (c: Resident) => now(c).z < depth + 0.5;
    const key = [
      ...trading.map((c) => [c.id, crate(c), c.left > 1, c.left > 1.15, this.there(c), now(c).z > depth + 0.2].join()),
      ...served.map((c) => [c.id, leaving(c)].join()),
    ].join(';');
    if (key === this.settled) return;
    this.settled = key;
    const company = trading.length + served.length > 1;
    const wish = (c: Resident): Wish => {
      const { x } = now(c),
        set = this.to[c.id].x;
      if (crate(c) < 0) return { c, x, want: x, weight: 1 };
      const mid = (crate(c) - 2) * 0.821,
        there = this.there(c),
        goods = this.pieces(c);
      // Nobody is moved while their hands are in the crate, or too late for another one.
      if (there && (c.left < 1 || (c.left < 1.15 && Math.abs(set - mid) < 0.45 && Math.abs(x - set) < 0.02)))
        return { c, x, mid, goods, want: set, weight: fixed };
      const shared = trading.some((o) => o !== c && crate(o) === crate(c)),
        // In company they leave half of the crate to the next one. From beside it a step or two will do.
        half = Math.max(Math.max(mid, goods) - sideways, Math.min(Math.min(mid, goods) + sideways, x));
      const want = shared ? mid + 0.02 : there || company ? half : this.spots[crate(c)];
      return { c, x, mid, goods, want, weight: there ? 4 : 1 };
    };
    let best: number[] = [],
      least = Infinity,
      chosen: Wish[] = [];
    // Nobody squeezes past the others along the counter. Those who are still coming go where there is room.
    const extend = (order: Wish[], rest: Wish[]) => {
      if (rest.length) {
        for (let i = 0; i <= order.length; i++)
          extend([...order.slice(0, i), rest[0], ...order.slice(i)], rest.slice(1));
        return;
      }
      const places = line(order);
      let cost = 0;
      order.forEach(({ c, want, mid, goods, weight }, i) => {
        const x = places[i];
        cost += (x - want) ** 2 + 0.01 * Math.abs(x - this.to[c.id].x);
        if (mid !== undefined && Math.abs(x - mid) > 0.45) cost += 5;
        if (goods !== undefined) cost += Math.max(0, Math.abs(x - goods) - sideways) * 2;
        // They leave without crossing if they stand as their lanes do.
        if (i && this.lanes[order[i - 1].c.id] > this.lanes[c.id]) cost += 0.1;
        if (weight === fixed && Math.abs(x - want) > 0.01) cost += 100;
      });
      if (cost < least) [best, least, chosen] = [places, cost, order];
    };
    const wishes = trading.map(wish),
      // Until they have stepped back they are in the way.
      still = served.filter(leaving).map((c) => ({ ...wish(c), weight: fixed }));
    extend(
      [...wishes.filter((w) => way(w.c) < 0.9), ...still].sort((a, b) => a.x - b.x),
      wishes.filter((w) => way(w.c) >= 0.9)
    );
    chosen.forEach(({ c, mid }, i) => {
      if (mid !== undefined) this.to[c.id] = at(best[i], 0);
    });
    // Those behind also leave a way through for whoever is still coming.
    const behind = [
      ...served.map(wish),
      ...trading
        .filter((c) => now(c).z > depth + 0.2)
        .map((c) => {
          const want = this.to[c.id].x,
            { x } = now(c);
          // They make way on the side that somebody is on already, not across their path.
          return { c, x: Math.abs(x - want) < 1 ? x : want, want, weight: fixed };
        }),
    ].sort((a, b) => a.x - b.x);
    line(behind).forEach((x, i) => {
      const { id } = behind[i].c;
      if (crate(behind[i].c) < 0) this.to[id] = at(company ? x : this.lanes[id], company ? back : 0);
    });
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
    const now = this.shift[c.id],
      mine = this.drift[c.id];
    return this.sim.people.some((o) => {
      if (o === c || o.asleep) return false;
      // Where they are seen, which may be beside their own way.
      const x = o.at.x + this.shift[o.id].x + this.drift[o.id].x - c.at.x - mine.x,
        z = o.at.z + this.shift[o.id].z + this.drift[o.id].z - c.at.z - mine.z,
        gap = Math.hypot(x - next.x, z - next.z);
      return gap < shoulder - 0.04 && gap < Math.hypot(x - now.x, z - now.z);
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
        if (!c.moving && !c.walk.length && this.crowded(c, next)) {
          // Then only along the counter, or only to or from it.
          const dx = next.x - shift.x,
            dz = next.z - shift.z,
            along = dx * Math.cos(yaw) - dz * Math.sin(yaw),
            out = dx * Math.sin(yaw) + dz * Math.cos(yaw);
          next =
            [
              at(shift.x + along * Math.cos(yaw), shift.z - along * Math.sin(yaw)),
              at(shift.x + out * Math.sin(yaw), shift.z + out * Math.cos(yaw)),
            ].find((p) => !this.crowded(c, p)) ?? at(shift.x, shift.z);
        }
        if (this.lost[c.id]) this.lost[c.id] = !direct(from, c.at);
        else this.lost[c.id] = !clear(at(c.at.x + next.x, c.at.z + next.z)) && clear(c.at);
        if (!this.lost[c.id]) Object.assign(shift, next);
        else {
          // The resident is already round the corner of the stall. Walk after them.
          while (trail.length > 1 && direct(from, trail[1])) trail.shift();
          // Not back to the last turn, if they can join their way further on.
          if (trail.length > 1)
            for (let f = 0.95; f > 0; f -= 0.05) {
              const p = at(mix(trail[0].x, trail[1].x, f), mix(trail[0].z, trail[1].z, f));
              if (!direct(from, p)) continue;
              trail[0] = p;
              break;
            }
          const d = dist(from, trail[0]),
            f = d ? Math.min(1, (hurry * dt) / d) : 1;
          Object.assign(shift, at(mix(from.x, trail[0].x, f) - c.at.x, mix(from.z, trail[0].z, f) - c.at.z));
        }
      }
      if (!shift.x && !shift.z) trail.length = 0;
    }
  }
}
