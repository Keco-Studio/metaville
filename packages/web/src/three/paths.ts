import type { Pos } from '@metaville/shared';
import { roundAbout } from '../climb';
import { roundSleepers, SHOULDER } from './bedrolls';
import type { Thing } from './packing';
import { at, cell, dist, mix, tile, TILE, within, xyz, type Lot, type Point, type Position, type World } from './space';
import { Plan, STEP_COUNT, UP, type Stop } from './plan';

/** Use the game's existing visibility search on horizontal sections. A frame
 * of a stair flight, the landing and the final sit/lie transition are separate. */
function horizontal(a: Point, b: Point, clear: (point: Point) => boolean, spacing: number, margin: number) {
  const unit = 40;
  const path = roundAbout(
    [a.x * unit, a.z * unit],
    [b.x * unit, b.z * unit],
    (x, z) => clear(at(x / unit, z / unit)),
    unit * spacing,
    margin
  );
  return path?.map(([x, z]) => at(x / unit, z / unit));
}
function floor(
  plan: Plan,
  from: Point,
  to: Point,
  occupied: readonly Lot[],
  people: readonly Point[],
  ignoreSeat?: Stop
) {
  const pieces: Lot[] = plan.fittings.filter(
    (p) => !p.y && !(ignoreSeat && p.kind === 'chair' && dist(p, ignoreSeat) < 0.1)
  );
  pieces.push(...occupied);
  for (const tol of [0.356, 0.285, 0.18]) {
    const open = (p: Point) =>
      Math.abs(p.x) < plan.right - tol &&
      Math.abs(p.z) < plan.front - 0.201 &&
      !pieces.some((f) => within(p, f, tol)) &&
      !people.some((q) => dist(p, q) < Math.max(tol + 0.15, 0.45));
    if (!open(to)) continue;
    const spacing = Math.max(0.152, dist(from, to) / 70);
    const path = horizontal(from, to, open, spacing, Math.min(31, Math.ceil(Math.min(plan.d, plan.w) / 0.307)));
    if (path) return path.map((p) => xyz(p));
    if (Math.abs(to.x - from.x) > 8) {
      const corner = at(to.x, from.z);
      const first = horizontal(from, corner, open, 0.24, 14),
        last = horizontal(corner, to, open, 0.154, 17);
      if (first && last && open(corner)) return [...first, ...last].map((p) => xyz(p));
    }
  }
  // A long way round sleepers, or a narrow one between them.
  const clear = (a: Point, b: Point) => {
    const n = Math.ceil(dist(a, b) / 0.05);
    for (let i = 1; i < n; i++) {
      const p = at(mix(a.x, b.x, i / n), mix(a.z, b.z, i / n));
      if (pieces.some((f) => within(p, f, 0.2)) || people.some((q) => dist(p, q) < 0.44)) return false;
    }
    return true;
  };
  const crowd = people.map((p) => ({ ...p, w: SHOULDER * 2, d: SHOULDER * 2 }));
  return roundSleepers(at(plan.right, plan.front), [...pieces, ...crowd], from, to, clear)?.map((p) => xyz(p)) ?? null;
}
export function insidePath(plan: Plan, goal: Stop, mats: readonly Lot[] = []): Position[] | null {
  const others = (m?: Lot): m is Lot => !!m && m !== goal.mat;
  // Keep off free places as well. People leave by the way they came, and by
  // then somebody may lie there. Only a place to stand may be too close to one,
  // and not a bed upstairs that is right above it.
  const places = plan.rolls.map((r) => r.mat).filter(others);
  const free = !!goal.via.y || !places.some((m) => within(goal.via, m, 0.18));
  // The same goes for the cook and the places to stand. Walk past somebody
  // only where the room leaves no other way.
  const people = plan.posts.filter((p) => dist(p, goal) > 0.1 && !(goal === plan.oven && p === plan.work));
  const crowds = people.length ? [people, []] : [people];
  for (const beds of free ? [places, mats.filter(others)] : [mats.filter(others)])
    for (const crowd of crowds) {
      const way = enter(plan, goal, beds, crowd);
      if (way) return way;
    }
  return null;
}
function enter(plan: Plan, goal: Stop, occupied: readonly Lot[], people: readonly Point[]): Position[] | null {
  const start = xyz(plan.threshold),
    end = goal.via;
  const route = [xyz(at(0, plan.front + 0.57), -0.165), xyz(at(0, plan.front + 0.118)), start];
  if (end.y >= UP && plan.stairs) {
    const { x, top, bottom } = plan.stairs;
    const foot = at(x, Math.min(plan.front - 0.227, bottom + 0.396));
    const way = floor(plan, start, foot, occupied, people);
    if (!way) return null;
    route.push(...way);
    for (let i = 0; i <= STEP_COUNT; i++) {
      const t = i / STEP_COUNT;
      route.push({ x, z: bottom + (top - bottom) * t, y: UP * t });
    }
    // Turn along the clear aisle on the landing, past the feet of the
    // sleepers. Stay on that side of the railing while changing direction.
    route.push({ x, y: UP, z: end.z }, end);
  } else {
    // Enter a stool from the nearest free side. A chair itself is the
    // destination of a sitting motion, never a shortcut to the next stop.
    const seat = goal.pose === 'chair';
    const path =
      floor(plan, start, end, occupied, people, seat ? goal : undefined) ??
      (seat ? floor(plan, start, goal, occupied, people, goal) : null);
    if (!path) return null;
    route.push(...path);
  }
  if (dist(route.at(-1)!, goal) > 0.02 || Math.abs(route.at(-1)!.y - goal.y) > 0.01) route.push(goal);
  return route.map((p) => plan.toWorld(p));
}

/** What stands about in the town. People can push through what is `soft`, but go round it where they can. */
export type Obstacle = Lot & { soft?: boolean };
/** A crate with things left on the ground. People keep out of it as they do of a bush. */
export type Crate = Lot & {
  id: string;
  /** What lies in it, from its middle. */ things?: readonly Thing[];
  /** How high it stands, as on the furrows of a field. */ y?: number;
};
/** How far somebody is from the leaves of a bush or the side of a crate. Less than nothing is in the middle of it. */
const edge = (p: Point, b: Lot | Crate) =>
  'id' in b ? Math.max(Math.abs(p.x - b.x) - b.w / 2, Math.abs(p.z - b.z) - b.d / 2) : dist(p, b) - BUSH;
/** How far the leaves of a berry bush reach. */
export const BUSH = 0.6;
/** How much further somebody goes to keep out of the bushes. */
const DETOUR = 2.5;
const walk = (from: Point, way: readonly Point[]) => way.reduce((sum, p, i) => sum + dist(way[i - 1] ?? from, p), 0);

/** A short walk through the town stays on its own side of a river or wall.
 * The simulation owns travel between tiles. This handles the extra distances
 * from those tiles to doors, work sites and the back of the counter. */
export class Streets {
  private solids = new Map<number, Lot[]>();
  private bushes = new Map<number, Lot[]>();
  private crates = new Map<number, Crate[]>();
  private heap: readonly Crate[] = [];
  private buildings: Plan[] = [];
  workAreas: Lot[] = [];
  /** Who stands in line at a counter. People go round them where they can. */
  waiting: Lot[] = [];
  version = 0;
  constructor(private world: World) {}
  update(plans: Plan[], extras: Obstacle[] = []) {
    this.buildings = plans;
    this.solids.clear();
    this.bushes.clear();
    this.version++;
    for (const extra of extras) this.insert(extra, extra.soft ? this.bushes : this.solids);
    for (const plan of plans) {
      if (plan.stall && plan.counter) {
        const pos = plan.toWorld(xyz(plan.counter));
        this.insert({ ...pos, w: plan.counter.w * plan.scale, d: plan.counter.d * plan.scale });
        for (const post of plan.rear) this.insert(post);
        continue;
      }
      this.insert(plan.shell);
      if (plan.stoveOutside) this.insert({ ...plan.stoveOutside, w: 0.71 * plan.scale, d: 0.71 * plan.scale });
    }
  }
  /** What lies about changes more often than what stands there. */
  litter(crates: readonly Crate[]) {
    if (crates === this.heap) return;
    this.heap = crates;
    this.crates.clear();
    for (const c of crates) this.insert(c, this.crates);
  }
  insert<B extends Lot>(box: B, into: Map<number, B[]> = this.solids as Map<number, B[]>) {
    const from = cell(at(box.x - box.w / 2 - 0.6, box.z - box.d / 2 - 0.6)),
      to = cell(at(box.x + box.w / 2 + 0.6, box.z + box.d / 2 + 0.6));
    for (let y = from.y; y <= to.y; y++)
      for (let x = from.x; x <= to.x; x++) {
        const k = x + y * this.world.width;
        if (!into.has(k)) into.set(k, []);
        into.get(k)!.push(box);
      }
  }
  dry(x: number, y: number) {
    const { width, height, terrain } = this.world;
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const k = terrain[y * width + x];
    return k !== 'water' && k !== 'wall';
  }
  open(p: Point, gap = 0.35) {
    const c = cell(p);
    if (!this.dry(c.x, c.y)) return false;
    if (this.solids.get(c.y * this.world.width + c.x)?.some((b) => within(p, b, gap))) return false;
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        if (!this.dry(Math.floor((p.x + u * gap) / TILE), Math.floor((p.z + v * gap) / TILE))) return false;
      }
    return true;
  }
  /** The bush somebody would stand in there, or closer to than this. */
  bush(p: Point, gap = 0): Lot | undefined {
    const c = cell(p);
    return this.bushes.get(c.y * this.world.width + c.x)?.find((b) => dist(p, b) < BUSH + gap);
  }
  /** The crate somebody would stand in there, or closer to than this. */
  crate(p: Point, gap = 0): Crate | undefined {
    if (!this.crates.size) return undefined;
    const c = cell(p);
    return this.crates.get(c.y * this.world.width + c.x)?.find((b) => edge(p, b) < gap);
  }
  /** What somebody would stand in there that they can push through, but would rather not. */
  soft(p: Point, gap = 0): Lot | Crate | undefined {
    return this.bush(p, gap) ?? this.crate(p, gap);
  }
  /** Is this right before the door of a building? */
  doorway(p: Point, gap = 0) {
    return this.buildings.some(({ door, shell, scale, stall, kind }) => {
      const out = p.z - shell.z - shell.d / 2;
      return !stall && kind !== 'well' && out > -gap && out < 1.3 + gap && Math.abs(p.x - door.x) < 0.5 * scale + gap;
    });
  }
  /** Tapping a roof means walking up to the door. Check full saved lots
   * here: a stall's side aisles are visual shortcuts for its keeper only.
   * The server still decides whether movement and the route are legal. */
  destination(press: Point, from: Point, building?: Plan): Pos | null {
    const usable = (p: Pos) => {
      const q = tile(p);
      return this.open(q, 0.115) && !this.buildings.some((b) => within(q, b.lot));
    };
    const target = cell(press);
    const selected = building ?? this.buildings.find((b) => within(press, b.lot));
    if (!selected && usable(target)) return target;
    if (!selected && !this.dry(target.x, target.y)) return null;
    const middle = selected?.lot ?? { ...tile(target), w: TILE, d: TILE };
    const x0 = Math.round((middle.x - middle.w / 2) / TILE),
      x1 = x0 + Math.round(middle.w / TILE);
    const y0 = Math.round((middle.z - middle.d / 2) / TILE),
      y1 = y0 + Math.round(middle.d / TILE);
    const options: Pos[] = [];
    for (let x = x0; x < x1; x++) options.push({ x, y: y0 - 1 }, { x, y: y1 });
    for (let y = y0; y < y1; y++) options.push({ x: x0 - 1, y }, { x: x1, y });
    const aim = selected?.door ?? press;
    const score = (p: Pos) => dist(aim, tile(p)) + 0.12 * dist(from, tile(p));
    return options.filter(usable).sort((a, b) => score(a) - score(b))[0] ?? null;
  }
  path(from: Point, to: Point): Position[] | null {
    if (dist(from, to) < 0.08) return [xyz(to)];
    const way = this.search(from, to);
    if (!way || !(this.bushes.size || this.crates.size)) return way;
    // If one end is among the leaves or in a crate, as before a door, they get there by the shortest way through them.
    const ends = [from, to].map((p) => ({ p, b: this.soft(p, 0.2) })),
      clear = (p: Point, gap: number) => {
        return [this.bush(p, gap), this.crate(p, gap)].every(
          (b) =>
            !b ||
            ends.some((e) => {
              const deep = e.b === b ? edge(e.p, b) : Infinity;
              return edge(p, b) > deep - 0.02 && dist(p, e.p) < 0.32 - deep;
            })
        );
      };
    const through = way.some((q, i) => {
      const p = way[i - 1] ?? from,
        n = Math.ceil(dist(p, q) / 0.1);
      for (let j = 0; j <= n; j++) if (!clear(at(mix(p.x, q.x, j / n), mix(p.z, q.z, j / n)), 0.12)) return true;
      return false;
    });
    if (!through) return way;
    // Close by it if there is no more room, as in a lane.
    const round = this.search(from, to, (p) => clear(p, 0.2)) ?? this.search(from, to, (p) => clear(p, 0.12));
    return round && walk(from, round) < walk(from, way) + DETOUR ? round : way;
  }
  private search(from: Point, to: Point, free?: (p: Point) => boolean): Position[] | null {
    // Look further to the side only if need be, as from behind a wide building.
    const people = this.waiting.filter((b) => !within(from, b, 0.12) && !within(to, b, 0.12));
    for (const [radius, margin, polite] of [
      ...(people.length ? [[0.232, 16, 1]] : []),
      [0.344, 16],
      [0.232, 16],
      [0.118, 16],
      [0.232, 30],
    ]) {
      if (free && margin > 16) break;
      const ok = (p: Point) =>
        this.open(p, radius) &&
        (!free || free(p)) &&
        !this.workAreas.some((b) => within(p, b, radius)) &&
        !(polite && people.some((b) => within(p, b, radius)));
      const nodes = horizontal(from, to, ok, 0.344, margin);
      if (nodes) return nodes.map((p) => xyz(p));
    }
    return null;
  }
  /** Closest reachable place around an obstacle. */
  beside(p: Point, target: Point, length = 1.18) {
    const face = Math.atan2(p.x - target.x, p.z - target.z);
    let other: Point | undefined;
    for (const d of [0, 0.37, -0.37, 0.72, -0.72, 1.15, -1.15, 1.57, -1.57, 2.32, -2.32, Math.PI]) {
      const q = at(target.x + Math.sin(face + d) * length, target.z + Math.cos(face + d) * length);
      if (!this.open(q)) continue;
      if (!this.crate(q, 0.2)) return q;
      // Only if there is no other place.
      other ??= q;
    }
    return other ?? p;
  }
}
