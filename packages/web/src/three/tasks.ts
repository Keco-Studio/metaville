import { own, type CharacterView } from '@metaville/shared';
import { busyWith, eaten, toolFor, type Tool } from './activity';
import { clumpsAt } from './flowerbeds';
import {
  along,
  at,
  clamp,
  direction,
  dist,
  facing,
  mix,
  tile,
  TILE,
  xyz,
  type Lot,
  type Point,
  type Position,
  within,
} from './space';
import { fetches, type Fetch } from './fetching';
import { Streets } from './paths';
import { customerSpot } from './shopfront';
import type { Places } from './places';
import type { Resources } from './nature';
import type { Place } from './shore';
import type { Pick as Picking } from './picking';

export type Task = {
  spot: Position;
  yaw: number;
  scale: number;
  aim?: Position;
  tool?: Tool;
  animal?: string;
  fire?: boolean;
  felling?: boolean;
  plot?: boolean;
  /** Their hands go to what they aim at, a flower, a bunch of berries or something in a crate. */
  picks?: boolean;
  /** How far they draw their hand back with it, if it comes out of a crate. */
  draws?: number;
  /** They catch fish with their hands. */
  wades?: boolean;
  object?: string;
  eat?: string;
  site?: string;
  counter?: string;
  /** The shop they buy or fetch something at. */
  buys?: string;
  /** There is no room to sit down. */
  stands?: boolean;
};
const tools: Record<string, Tool> = {
  wood: 'axe',
  stone: 'pick',
  ore: 'pick',
  fish: 'rod',
  grain: 'sickle',
  plank: 'hammer',
  tool: 'hammer',
  planks: 'hammer',
  tools: 'hammer',
};
export function implement(v: CharacterView): Tool | undefined {
  if (v.bare) return 'hands';
  if (v.making) {
    const { item, part } = v.making,
      t = toolFor(item, part);
    return t === 'peel' && !v.indoors ? 'hands' : t;
  }
  const [verb, what] = v.doing.split(' ');
  const ground = busyWith(v.doing);
  if (ground) return ground;
  if (verb === 'hunting') return 'bow';
  if (['repairing', 'building', 'laying', 'working', 'mending', 'extending'].includes(verb)) return 'hammer';
  if (verb === 'making' || verb === 'gathering') return own(tools, what) ?? 'hands';
  if (v.works || v.felling) return 'hands';
}
/** The tile of water somebody takes fish from just now. */
export function fishes(v: CharacterView) {
  const [verb, what] = v.doing.split(' ');
  return v.status === 'awake' &&
    verb === 'gathering' &&
    what === 'fish' &&
    !v.making &&
    !v.felling &&
    v.works &&
    'x' in v.works
    ? v.works
    : undefined;
}
export function fieldTask(
  v: CharacterView,
  streets: Streets,
  places: Pick<Places, 'all'>,
  resources: Pick<Resources, 'models'>,
  /** From the middle of their tile. */
  offset: Point | 0,
  side: number,
  shore?: Place,
  pick?: Picking,
  fetch?: Fetch
): Task {
  const pos = tile(v.pos),
    spot = offset ? at(pos.x + offset.x, pos.z + offset.z) : pos;
  const t: Task = { spot: xyz(streets.open(spot) ? spot : pos), yaw: direction[v.facing] ?? 0, scale: 1 };
  if (v.status !== 'awake') return t;
  if (v.bowls) {
    t.yaw = Math.PI * 0.5;
    return t;
  }
  const use = (target: Point, h: number, reach: number, radius = 0, approach = pos) => {
    const q = streets.beside(approach, target, reach + radius);
    t.spot = xyz(q);
    t.yaw = facing(q, target);
    t.aim = xyz(along(target, t.yaw, -radius), h);
  };
  const house = places.all.get(v.serves ?? '');
  const pitch = house?.pitch?.(streets, v.id, pos);
  if (pitch) {
    t.spot = { y: 0, ...pitch.spot };
    t.scale = pitch.scale;
    t.yaw = pitch.out;
    t.counter = house!.b.id;
    return t;
  }
  const fire = places.all.get(v.atFire ?? '')?.plan.stoveOutside;
  if (fire) {
    // Leave a clear view of the pot and room for the cook beside it.
    use(fire, 0.714, 1.136, 0, at(fire.x + 1, fire.z + 0.355));
    t.fire = true;
    t.object = v.making?.item ?? 'meal';
    t.tool = v.making?.item === 'bread' ? 'hands' : 'spoon';
    return t;
  }
  const tool = (t.tool = implement(v));
  // A carried-over gathering spot is not the bench for a new craft.
  const target = v.making ? undefined : v.works;
  if (!v.making && v.felling) {
    const obj = resources.models.get(v.felling.tree);
    if (obj) {
      const rock = v.felling.rock,
        trunk = obj.root.position;
      const gap = rock ? 1.658 : 1.431;
      const q = at(trunk.x + gap * Math.sin(side), trunk.z + gap * Math.cos(side));
      t.spot = xyz(streets.open(q) && !streets.crate(q, 0.2) ? q : streets.beside(pos, trunk, gap));
      t.yaw = facing(t.spot, trunk);
      t.aim = xyz(along(trunk, t.yaw, rock ? -0.571 : -0.176), rock ? 0.526 : 0.858);
      t.felling = true;
      return t;
    }
  }
  if (target && 'creature' in target) {
    t.animal = target.creature;
    t.tool = 'bow';
    return t;
  }
  if (target && 'building' in target) {
    const h = places.all.get(target.building);
    if (h) {
      const { plan: p, b } = h,
        { shell: s } = p;
      t.site = b.id;
      const q = at(clamp(pos.x, s.x - s.w / 2, s.x + s.w / 2), clamp(pos.z, s.z - s.d / 2, s.z + s.d / 2));
      if (target.flowers) {
        const clumps = clumpsAt(p.w / TILE, p.w / (2 * TILE), b.flowers?.n ?? 1);
        const flowers = clumps.map((v) => p.toWorld(xyz(at(p.left + v * TILE, p.front + 0.381))));
        const chosen = flowers.sort((a, b) => dist(a, pos) - dist(b, pos))[0] ?? q;
        use(chosen, 0.36, 1.42, 0, at(chosen.x + Math.sign(chosen.x - s.x || 1), chosen.z + 0.319));
      } else if (p.stall && (b.site || b.condition <= 0)) {
        // A stall takes up less than its plot: they work at a peg, and then at the counter.
        const step = b.site?.step ?? 5,
          part = step === 0 ? p.frame : { ...p.toWorld(xyz(p.counter!)), w: p.counter!.w, d: 0.81 };
        const aim = at(
          clamp(pos.x, part.x - part.w / 2, part.x + part.w / 2),
          clamp(pos.z, part.z - part.d / 2, part.z + part.d / 2)
        );
        if (step === 0) {
          aim.x = part.x + (Math.sign(pos.x - part.x || 1) * part.w) / 2;
          aim.z = part.z + (Math.sign(pos.z - part.z || 1) * part.d) / 2;
        }
        // From their own side, or from outside if their tile is under the stall.
        const from = within(pos, part, 0.3)
          ? at(aim.x + (step === 0 ? Math.sign(aim.x - part.x) : 0), aim.z + Math.sign(pos.z - part.z || 1))
          : pos;
        if (step !== 0 && within(pos, part)) aim.z = part.z + (Math.sign(pos.z - part.z || 1) * part.d) / 2;
        use(aim, [0.749, 0.24, 0.89, 1.04, 1.04, 0.62][step] ?? 1.04, 1.132, 0, from);
      } else if (p.stall) {
        // They mend it at an end of the counter, below the goods, or at a post behind it.
        // A small one has no such posts, so there it is the back of the counter.
        const c = p.counter!,
          ends = [-1, 1].map((u) => ({
            // The face of the hammer meets the wood, not its middle.
            ...p.toWorld(xyz(at(c.x + u * (c.w / 2 + 0.05), c.z))),
            face: (u * Math.PI) / 2,
            h: 0.62,
          }));
        // They swing in from their left, so there it is the corner with no goods on that side.
        const backs = p.small ? [p.toWorld(xyz(at(c.x + c.w / 2 + 0.02, c.z - c.d / 2)))] : p.rear;
        const parts = [...ends, ...backs.map(({ x, z }) => ({ x, z, face: Math.PI, h: p.small ? 0.54 : 1 }))];
        // Sellers, customers and the board beside a large stall need their places.
        const board = p.small || !b.sale ? [] : [p.toWorld(xyz(at(p.right - 0.15, p.front + 0.425)))];
        const taken = [h.pitch(streets)!, ...h.posts].flatMap((o) => [
          o.spot,
          customerSpot(o, (q) => streets.open(q, 0.25)) ?? o.spot,
        ]);
        let best = Infinity;
        for (const o of parts)
          // At the corner of a small counter there is only just room between the goods and the water.
          for (const turn of p.small && o.face === Math.PI
            ? [0.12]
            : [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
            const q = along(o, o.face + turn, 1.132);
            if (!streets.open(q, 0.25)) continue;
            // Straight on, the hammer stays clear of the goods.
            const room = Math.min(...taken.map((a) => dist(a, q)), ...board.map((a) => dist(a, q) + 0.15), 0.75),
              cost = 0.5 * dist(q, pos) + 1.5 * Math.abs(turn) + 8 * (0.75 - room);
            if (cost < best) {
              best = cost;
              t.spot = xyz(q);
              t.yaw = facing(q, o);
              t.aim = xyz(o, o.h);
            }
          }
        if (best === Infinity) use(ends[0], 0.62, 1.132);
      } else {
        const step = b.site?.step;
        if (step === 0) {
          q.x = s.x + ((pos.x < s.x ? -1 : 1) * s.w) / 2;
          q.z = s.z + ((pos.z < s.z ? -1 : 1) * s.d) / 2;
        }
        const from = at(q.x, q.z);
        if (pos.z >= s.z + s.d / 2 || pos.z <= s.z - s.d / 2) {
          from.x += Math.sign(q.x - s.x || 1);
          from.z += Math.sign(pos.z - s.z) * 0.846;
        } else {
          from.x += Math.sign(pos.x - s.x);
          from.z += 0.342;
        }
        use(q, step === 0 ? 0.749 : step === 1 ? 0.384 : 1.073, 1.132, 0, from);
      }
      return t;
    }
  }
  if (shore) {
    t.spot = xyz(shore.spot);
    t.yaw = shore.yaw;
    t.wades = shore.bare;
    t.aim = xyz(shore.aim, shore.bare ? -0.181 : -0.146);
    return t;
  }
  if (target && 'x' in target) {
    const n = resources.models.get(target.node ?? '');
    const q = n?.root.position ?? tile(target);
    if (tool === 'rod') {
      t.yaw = facing(t.spot, q);
      t.aim = xyz(q, -0.146);
    } else if (pick) {
      t.spot = xyz(pick.spot);
      t.yaw = pick.yaw;
      t.aim = { ...pick.aim };
      t.picks = pick.ripe !== undefined;
    } else {
      use(q, tool === 'sickle' ? 0.464 : 0.093, tool === 'hands' ? 0.786 : 1.105);
      // The server sends a tile within the field or garden, with no node id.
      t.plot = !target.node && (tool === 'spade' || tool === 'hoe' || tool === 'hands' || tool === 'sickle');
    }
    return t;
  }
  if (fetches(v)) {
    if (fetch) {
      t.spot = xyz(fetch.spot);
      t.yaw = fetch.yaw;
      t.aim = { ...fetch.aim };
      t.tool = 'hands';
      t.picks = true;
      // They draw their hand back a little with it, but not over the boards.
      t.draws = clamp(0.4 * (dist(fetch.spot, fetch.aim) - 0.43), 0, 0.05);
    } else t.tool = undefined;
    return t;
  }
  if (v.making) t.object = v.making.item;
  const eating = eaten(v.doing);
  if (eating) t.eat = eating;
  return t;
}

/** Keep the whole log and the patch being worked clear of other people.
 * Reserve only the working area, so the rest of a field stays walkable. */
export function workAreas(outside: Task[], streets: Streets): Lot[] {
  const workers = outside.filter((t) => !!t.object && !t.fire);
  const plots = outside.filter((t): t is Task & { aim: Position } => !!(t.plot && t.aim));
  const stops: Lot[] = [],
    areas: Lot[] = [];
  if (!workers.length && !plots.length) return areas;
  for (const { aim } of plots) areas.push({ ...aim, w: 0.86, d: 0.86 });
  stops.push(...areas);
  const bodies = new Map<Task, Lot>();
  for (const t of outside) {
    if (t.tool || t.object || t.counter) bodies.set(t, { ...t.spot, w: 0.82, d: 0.82 });
  }
  stops.push(...bodies.values());
  const clear = (p: Point, gap: number, skip?: Lot) =>
    streets.open(p, gap) && !streets.crate(p, gap * 0.6) && !stops.some((b) => b !== skip && within(p, b, gap));
  for (const t of workers) {
    const across = t.object === 'plank',
      body = bodies.get(t)!;
    const side = t.yaw < 0 ? -Math.PI / 2 : Math.PI / 2;
    // Keep the bench visible beside the worker. In a narrow space a
    // half-step to one side can keep the end of a log out of a tree.
    const inside = streets.crate(t.spot, 0.2),
      options = inside ? [] : [t.spot];
    for (const distance of inside ? [0.83, 1.2] : [0.54, 0.83])
      for (const dir of [side, -side, 0, Math.PI]) {
        const q = along(t.spot, dir, distance);
        if (clear(q, 0.371, body)) options.push(xyz(q));
      }
    const test = (p: Point, yaw: number) => {
      const q = along(p, yaw, 1.048);
      return across
        ? [-0.453, 0, 0.453].every((d) => clear(along(q, yaw + Math.PI / 2, d), 0.407, body))
        : clear(q, 0.554, body);
    };
    find: for (const turns of [
      [side, -side],
      [0, Math.PI],
    ])
      for (const p of options) {
        const yaw = turns.find((u) => test(p, u));
        if (yaw === undefined) continue;
        t.spot = p;
        t.yaw = yaw;
        body.x = p.x;
        body.z = p.z;
        break find;
      }
    t.aim = xyz(along(t.spot, t.yaw, 1.048), t.object === 'tool' ? 0.975 : 0.842);
    const tall = across && Math.abs(Math.sin(t.yaw)) > 0.5;
    const lot = { ...t.aim, w: across ? (tall ? 0.812 : 1.72) : 1.108, d: across ? (tall ? 1.72 : 0.812) : 1.108 };
    areas.push(lot);
    stops.push(lot);
  }
  for (const t of outside) {
    if (bodies.has(t)) continue;
    // Leave room for a seated visitor's outstretched boots as well as the blade.
    // Try either side of the furrow first, keeping a listener turned towards the worker.
    const worker = plots.find((p) => dist(p.aim, t.spot) < 1.21 || dist(p.spot, t.spot) < 0.83);
    if (worker) {
      const { aim, yaw, spot } = worker;
      const side = Math.sin(facing(aim, t.spot) - yaw) < 0 ? -1 : 1;
      const q = [0.5, -0.5, 0.7, -0.7, 0.3, -0.3, 0]
        .map((d) => along(aim, yaw + side * d * Math.PI, 1.42))
        .find((p) => clear(p, 0.39) && outside.every((o) => o === t || dist(o.spot, p) > 0.88));
      if (q) {
        if (Math.cos(t.yaw - facing(t.spot, spot)) > 0.7) t.yaw = facing(q, spot);
        t.spot = xyz(q);
        continue;
      }
    }
    if ((!worker && !workers.length) || clear(t.spot, 0.36)) continue;
    for (const d of [0.66, 1.09, 1.42]) {
      const empty = [0, 1, 2, 3, 4, 5, 6, 7]
        .map((i) => along(t.spot, (Math.PI * i) / 4, d))
        .find((q) => clear(q, 0.36));
      if (empty) {
        t.spot = xyz(empty);
        break;
      }
    }
  }
  return areas;
}

/** Somebody out of doors with nothing in hand. */
export type Guest = {
  task: Task;
  /** Where they are now. */
  from: Point;
  /** They may sit down there, with their legs out. */
  sits: boolean;
  /** They lie there. */
  lies?: boolean;
  /** Where they stood on this tile until now. */
  had?: Point;
};
/** The town lets people stop on a tile with a berry bush or a crate. They stand, or sit, beside it where there is room. */
export function besideBushes(guests: Guest[], outside: Task[], streets: Streets) {
  for (const { task: t, from, sits, lies, had } of guests) {
    const { spot, yaw } = t;
    const legs = lies ? [0.45, 0.9, -0.45, -0.9] : [0.45, 0.9];
    const leaves = (q: Point) => legs.map((d) => streets.soft(along(q, yaw, d), 0.05)).find(Boolean);
    const bush = streets.soft(spot, 0.28) ?? (sits || lies ? leaves(spot) : undefined);
    if (!bush) continue;
    const ok = (q: Point) =>
      streets.open(q, 0.25) &&
      !streets.soft(q, 0.28) &&
      !streets.workAreas.some((b) => within(q, b, 0.3)) &&
      !outside.some((o) => o !== t && dist(o.spot, q) < 0.65) &&
      // On the same side of a wall, a counter or the water.
      [0.2, 0.4, 0.6, 0.8].every((k) => streets.open(at(mix(spot.x, q.x, k), mix(spot.z, q.z, k)), 0.1));
    const room = (q: Point) => !leaves(q) && legs.every((d) => streets.open(along(q, yaw, d), 0.05));
    if (had && ok(had) && (!(sits || lies) || room(had))) {
      t.spot = xyz(had);
      continue;
    }
    let best = Infinity;
    for (const far of [0.95, 1.25])
      for (let i = 0; i < 16; i++) {
        const q = along(bush, (i * Math.PI) / 8, far),
          cost = dist(spot, q) + 0.35 * dist(from, q) + (room(q) ? 0 : sits || lies ? 2 : 0.4);
        if (cost < best && ok(q)) {
          best = cost;
          t.spot = xyz(q);
        }
      }
  }
}

/** Whoever comes along while two hand something over, or while others pick, stops beside them, not on the same spot or
 * between them. */
export function makeRoom(comers: Pick<Guest, 'task' | 'from' | 'had'>[], pairs: readonly Point[], streets: Streets) {
  // Halfway between two who stand together is taken as well.
  const taken = pairs.flatMap((p, i) => [
    p,
    ...pairs.slice(0, i).flatMap((q) => (dist(p, q) < 2.2 ? [at((p.x + q.x) / 2, (p.z + q.z) / 2)] : [])),
  ]);
  for (const { task: t, from, had } of comers) {
    const near = pairs.find((p) => dist(p, t.spot) < 0.62);
    if (!near || dist(from, t.spot) < 0.05) continue;
    const { spot } = t;
    const free = (q: Point) => streets.open(q, 0.25) && !streets.soft(q, 0.28) && taken.every((p) => dist(p, q) > 0.64);
    if (had && dist(had, spot) < 1.5 && free(had)) {
      t.spot = xyz(had);
      continue;
    }
    let best = Infinity;
    for (let i = 0; i < 16; i++) {
      const q = along(near, (i * Math.PI) / 8, 0.85),
        cost = dist(spot, q) + 0.35 * dist(from, q);
      if (cost < best && free(q)) {
        best = cost;
        t.spot = xyz(q);
      }
    }
  }
}
