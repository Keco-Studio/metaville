import type { World } from './space';
import { at, clamp, dist, tile, TILE, within, xyz, type Lot, type Point } from './space';
import type { Streets } from './paths';
import type { Plan } from './plan';

/** A place outside a shop to sell at: where the seller stands, which way they
 * look, how far in front of them a customer stops, and perhaps a table. At a stall a
 * customer can also come to the ends of the counter, and nothing lies on it at `gap`. */
export type Pitch = {
  spot: Point;
  out: number;
  reach: number;
  scale: number;
  table?: Lot;
  ends?: Point[];
  gap?: number;
};
type Nodes = Pick<World['nodes'][number], 'kind' | 'pos'>[];

const ahead = (p: Point, out: number, far: number, aside = 0): Point =>
  at(p.x + Math.sin(out) * far + Math.cos(out) * aside, p.z + Math.cos(out) * far - Math.sin(out) * aside);

/** How near this is to the straight way from one point to another. */
function besideWay(p: Point, from: Point, to: Point) {
  const x = to.x - from.x,
    z = to.z - from.z,
    t = clamp(((p.x - from.x) * x + (p.z - from.z) * z) / (x * x + z * z || 1), 0, 1);
  return dist(p, at(from.x + t * x, from.z + t * z));
}

/** How much is growing or lying where somebody would stand. */
export function clutter(p: Point, nodes: Nodes) {
  let much = 0;
  for (const { kind, pos } of nodes) {
    const q = tile(pos);
    if (kind === 'field') {
      if (within(p, { x: q.x, z: q.z + TILE / 2, w: 5 * TILE, d: 2 * TILE }, 0.2)) much = Math.max(much, 1);
    } else if (dist(p, q) < 0.8)
      much = Math.max(much, kind === 'tree' || kind === 'rock' || kind === 'ore_vein' ? 4 : 1);
  }
  return much;
}

/** Where people can sell outside this building, the best place first: beside
 * the front door, or at another wall if water, a building or a field is there.
 * Everything is in metres, however small the building is. */
export function pitches(plan: Plan, streets: Streets, nodes: Nodes = [], table = false): Pitch[] {
  const { x, z, w, d } = plan.shell;
  const all: (Pitch & { rank: number })[] = [];
  const walls = [
    { out: 0, half: w / 2, deep: d / 2, rank: 0 },
    { out: Math.PI / 2, half: d / 2, deep: w / 2, rank: 2 },
    { out: -Math.PI / 2, half: d / 2, deep: w / 2, rank: 2 },
    { out: Math.PI, half: w / 2, deep: d / 2, rank: 3 },
  ];
  for (const { out, half, deep, rank } of walls) {
    const wall = ahead(at(x, z), out, deep);
    // Leave the way to the door free.
    const near = Math.min(half, Math.max(1.62 * plan.scale, 0.8)),
      // On the right a sign hangs out over the front.
      right = Math.min(near, Math.max(0.8, (Math.min(plan.w * 0.34, 2.474) - 0.48) * plan.scale - 0.25));
    for (const aside of rank ? [0, -half * 0.6, half * 0.6] : [-near, right, -half * 0.8, half * 0.8]) {
      const spot = ahead(wall, out, 0.62, aside);
      const free = [0, 0.4, 0.8, 1.1].every((far) => streets.open(ahead(spot, out, far), 0.25));
      if (!free) continue;
      const much = Math.max(clutter(spot, nodes), clutter(ahead(spot, out, 1.1), nodes));
      const lot = table ? beside(wall, out, aside, half, streets, nodes) : undefined;
      // Rather round the corner with a table than in front without one.
      const bare = table && !lot ? 2.5 : 0;
      all.push({ spot, out, reach: 1.1, scale: 1, table: lot, rank: rank + much + bare });
    }
  }
  return all.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...pitch }) => pitch);
}

/** A table along the wall, from the seller to the corner. It stays within the
 * strip between the wall and the next tiles, so that these can still be walked. */
function beside(wall: Point, out: number, aside: number, half: number, streets: Streets, nodes: Nodes) {
  const side = aside < 0 ? -1 : 1,
    from = Math.abs(aside) + 0.43,
    // The board with what is for sale stands at the right corner of the front.
    to = Math.min(from + 1.9, half - (out === 0 && side > 0 ? 0.7 : 0.1)),
    long = to - from;
  if (long < 0.5) return undefined;
  for (const along of [from, (from + to) / 2, to]) {
    const p = ahead(wall, out, 0.37, side * along);
    if (!streets.open(p, 0.06) || !streets.open(ahead(p, out, 0.3), 0.06) || clutter(p, nodes)) return undefined;
  }
  const p = ahead(wall, out, 0.37, side * ((from + to) / 2)),
    across = Math.abs(Math.sin(out)) > 0.5;
  return { ...p, w: across ? 0.5 : long, d: across ? long : 0.5 };
}

/** Where along the counter each of the keepers stands. */
function keeperAt(plan: Plan, n: number, count: number) {
  const c = plan.counter!;
  // On a very short counter one keeper stands at the end, and the goods beside them.
  if (count === 1) return c.w < 2 ? outermost(plan) : 0;
  if (plan.small) return (n / (count - 1) - 0.5) * Math.min(2 * outermost(plan), 1.25 * (count - 1));
  // Near enough to each other to leave as much for the goods at the ends as between them.
  const even = (c.w - EDGE + gapWidth(plan, count)) / (count + 1),
    apart = Math.min((c.w - 0.911) / (count - 1), 1.25, Math.max(1.1, even));
  return (n - (count - 1) / 2) * apart;
}
/** As far along a small counter as both arms still reach over it. */
const outermost = (plan: Plan) => plan.counter!.w / 2 - 0.3;
/** A stretch of the counter, in the measure of the stall. */
export type Gap = { x: number; w: number };
/** What the goods leave free of the length of a counter. */
const EDGE = 0.413;
/** There is always room for the elbows of both, unless so many sell there that nothing could be displayed. */
const gapWidth = (plan: Plan, count: number) => {
  const { w } = plan.counter!,
    wide = Math.min(0.72, Math.max(0.66, (0.3 * w) / count));
  return plan.small ? wide : Math.min(wide, (w - EDGE - 1.2) / count);
};
/** Nothing is displayed right before a keeper, so that there is room for
 * the hands of both and for what they pass to each other. */
export function gaps(plan: Plan, keepers: Pitch[]): Gap[] {
  const w = gapWidth(plan, keepers.length);
  const all: Gap[] = [];
  for (const { gap: x = 0 } of keepers) if (all.every((o) => Math.abs(o.x - x) >= w - 0.001)) all.push({ x, w });
  return all;
}

/** Behind the counter of a stall. */
export function behind(plan: Plan, n: number, count: number, shift = 0): Pitch {
  return behindAt(plan, keeperAt(plan, n, count) + shift);
}
function behindAt(plan: Plan, x: number): Pitch {
  const c = plan.counter!;
  // Near enough to reach over the counter, with room to get there.
  const back = c.d / 2 + 0.4;
  const spot = plan.toWorld(xyz(at(x, c.z - back), -0.165));
  // The nearer end first, then further back along the side of the stall.
  const sides = spot.x > plan.toWorld(xyz(at(c.x, c.z))).x + 0.1 ? [1, -1] : [-1, 1];
  const ends = [0, 0.5, 1].flatMap((back) =>
    sides.flatMap((side) => {
      const p = plan.toWorld(xyz(at(c.x + (side * c.w) / 2, c.z - back * 1.229)));
      return [0.6, 0.9].map((far) => at(p.x + side * far, p.z));
    })
  );
  return { spot, out: 0, reach: back + c.d / 2 + 0.42, scale: 1, ends, gap: x };
}
/** Behind one end of the counter, looking out past it. The next one stands further back. */
function atEnd(plan: Plan, side: number, row: number, count: number): Pitch {
  const c = plan.counter!,
    { z } = plan.interior(xyz(behind(plan, 0, 1).spot)),
    gap = side * Math.max(0.32, (c.w - EDGE - gapWidth(plan, count)) / 2);
  return {
    spot: plan.toWorld(xyz(at(gap, z - row * 1.1), -0.165)),
    out: (side * Math.PI) / 2,
    reach: c.w / 2 - Math.abs(gap) + 0.45,
    scale: 1,
    gap,
  };
}
/** Where the keepers of a stall stand so that customers can come up to them: in
 * the middle, or else further along, or at an end if there is water all along the front. */
export function keeperPitches(plan: Plan, count: number, streets: Streets): Pitch[] {
  if (plan.small) return addKeepers(plan, [], count, streets);
  const c = plan.counter!,
    all = Array.from({ length: count }, (_, n) => n);
  const reached = (k: Pitch) =>
    !!opposite(k, (p) => streets.open(p, 0.25) && !!streets.path(k.spot, p), 0.85) && streets.open(k.spot, 0.118);
  const middle = all.map((n) => behind(plan, n, count));
  if (middle.every(reached)) return middle;
  const most = (c.w - 0.911) / 2 - Math.abs(keeperAt(plan, 0, count));
  for (let far = 0.5; far <= most; far += 0.5)
    for (const shift of [-far, far]) {
      const along = all.map((n) => behind(plan, n, count, shift));
      if (along.every(reached)) return along;
    }
  // Rather at the end that has more room for those who wait.
  const ends = [-1, 1].map((side) => {
    const posts = all.map((row) => atEnd(plan, side, row, count)).filter(reached);
    const room = posts.flatMap((k) => [1, 2].filter((far) => streets.open(ahead(k.spot, k.out, k.reach + far), 0.25)));
    return { posts, room: room.length };
  });
  const posts = ends.sort((a, b) => b.room - a.room).flatMap((e) => e.posts);
  if (posts.length) return all.map((n) => posts[n] ?? middle[n]);
  // With water on three sides they meet behind the stall.
  const back = middle.map((k) => ({ ...k, out: Math.PI, reach: 1.1, ends: undefined }));
  return back.some(reached) ? back : middle;
}

/** No two people stand nearer to each other than this at a small stall. */
const ELBOWS = 0.62;
/** The same at a small stall, for as many as there are places for side by side.
 * The others stand beside the counter or behind it. Those who are there keep their places. */
export function addKeepers(plan: Plan, there: Pitch[], count: number, streets: Streets): Pitch[] {
  const c = plan.counter!,
    most = outermost(plan),
    { z } = plan.interior(xyz(behindAt(plan, 0).spot));
  type Post = { k: Pitch; buyer: Point };
  const buyerOf = (k: Pitch, posts: Post[]) =>
    opposite(
      k,
      (p) =>
        posts.every((o) => dist(o.buyer, p) >= ELBOWS && dist(o.k.spot, p) >= ELBOWS) &&
        streets.open(p, 0.25) &&
        !!streets.path(k.spot, p),
      0.85
    );
  const add = (posts: Post[], k: Pitch, apart = ELBOWS) => {
    if (posts.some((o) => dist(o.k.spot, k.spot) < apart || dist(o.buyer, k.spot) < ELBOWS)) return false;
    const buyer = streets.open(k.spot, 0.118) ? buyerOf(k, posts) : undefined;
    if (buyer) posts.push({ k, buyer });
    return !!buyer;
  };
  let posts: Post[] = [];
  for (const k of there) posts.push({ k, buyer: buyerOf(k, posts) ?? ahead(k.spot, k.out, k.reach) });
  if (!there.length) {
    // Behind the counter, all in the middle or all a little further along.
    const row0 = (n: number) => Array.from({ length: n }, (_, i) => keeperAt(plan, i, n));
    // Most of the counter is for the goods, or they would be too small to see.
    const fits = (n: number) => {
      const all = gaps(
        plan,
        row0(n).map((x) => behindAt(plan, x))
      );
      const end = (c.w - EDGE) / 2;
      const taken = all.reduce((sum, { x, w }) => sum + Math.min(end, x + w / 2) - Math.max(-end, x - w / 2), 0);
      return all.length === n && 2 * end - taken > 0.55;
    };
    const row = (n: number) => {
      const from = row0(n),
        room = most - Math.abs(from[0]);
      const shifts = [0, -2 * from[0] * Number(n === 1)];
      for (let far = 0.5; far <= room; far += 0.5) shifts.push(-far, far);
      for (const shift of shifts) {
        const all: Post[] = [];
        if (from.every((x) => add(all, behindAt(plan, Math.max(-most, Math.min(most, x + shift)))))) return all;
      }
      return undefined;
    };
    for (let n = Math.min(count, 4); n && !posts.length; n--) if (n === 1 || fits(n)) posts = row(n) ?? [];
  }
  const place = (x: number, z: number, out: number): Pitch => ({
    spot: plan.toWorld(xyz(at(x, z), -0.165)),
    out,
    reach: 1.1,
    scale: 1,
  });
  const beside = c.w / 2 + 0.52,
    sides = [-1, 1];
  // At the end with more room for those who wait comes first.
  const ends = sides
    .map((side) => atEnd(plan, side, 0, count))
    .map((k) => ({ k, room: [1, 2].filter((far) => streets.open(ahead(k.spot, k.out, k.reach + far), 0.25)).length }))
    .sort((a, b) => b.room - a.room)
    .map(({ k }) => k);
  const front = sides.map((s) => place(s * beside, c.z, 0));
  const others = [
    // The goods stay where they are for those who join the keepers at the front.
    ...(posts.length ? [...front, ...ends.map((k) => ({ ...k, gap: undefined }))] : [...ends, ...front]),
    ...sides.map((s) => place(s * beside, c.z, (s * Math.PI) / 2)),
    // With water on three sides they meet behind the stall.
    ...(count > 1 ? [-1, 1, 0] : [0]).map((s) => place(s * Math.min(most, 0.625), z, Math.PI)),
    ...sides.map((s) => place(s * (beside + 0.1), z - 0.7, Math.PI)),
    ...[1, 2].flatMap((row) => sides.map((s) => atEnd(plan, s, row, count))),
  ];
  for (const k of others) if (posts.length < count) add(posts, k);
  const all = posts.map(({ k }) => k);
  // With no room for another customer they still do not stand on each other's feet.
  for (const clear of [ELBOWS, 0])
    for (let row = 0; row < 4; row++)
      for (const x of [0, 0.7, -0.7, 1.4, -1.4]) {
        const k = place(x, z - row * 0.7, Math.PI);
        if (all.length >= count || !streets.open(k.spot, 0.118)) continue;
        if (all.some((o) => dist(o.spot, k.spot) < ELBOWS) || posts.some((o) => dist(o.buyer, k.spot) < clear))
          continue;
        all.push(k);
      }
  while (all.length < count) all.push(behind(plan, all.length, count));
  // Whoever does not sell across the counter shares the money box of those who do.
  const box = all.find((k) => k.gap !== undefined)?.gap ?? (c.w < 2 ? most : 0);
  return all.map((k) => ({ ...k, gap: k.gap ?? box }));
}

/** Where a customer can stand before a seller: right in front, or as near to
 * that as there is room. */
export function customerSpot(pitch: Pitch, free: (p: Point) => boolean): Point | undefined {
  return opposite(pitch, free) ?? opposite(pitch, free, 1.7, 0.9) ?? pitch.ends?.find(free);
}
function opposite(pitch: Pitch, free: (p: Point) => boolean, most = 1.7, row = 0) {
  for (const aside of [0, -0.25, 0.25, -0.85, 0.85, -1.7, 1.7]) {
    const p = ahead(pitch.spot, pitch.out, pitch.reach + row + Math.abs(aside) * 0.1, aside);
    if (Math.abs(aside) <= most && free(p)) return p;
  }
  return undefined;
}

/** Where somebody waits while another is served: beside the counter or a step
 * behind, out of the way of those who come and go. `front` is where they will
 * be served, `away` where the one who is there now goes afterwards. */
export function waitingSpot(
  pitch: Pitch,
  from: Point,
  front: Point,
  away: Point | undefined,
  taken: Point[],
  free: (p: Point) => boolean,
  nodes: Nodes
): Point | undefined {
  let best: Point | undefined,
    least = Infinity;
  for (const [row, asides] of [
    [0.1, [1, 1.9, 2.8]],
    [1, [0.75, 1.6, 2.5]],
    [1.9, [0.6, 1.5]],
  ] as const)
    for (const far of asides)
      for (const aside of [-far, far]) {
        const p = ahead(pitch.spot, pitch.out, pitch.reach + row, aside);
        if (dist(p, front) < 0.8 || taken.some((o) => dist(o, p) < 0.8)) continue;
        let bad = dist(p, front) * 0.5 + dist(from, p) * 0.1 + clutter(p, nodes) * 4;
        for (const o of [front, ...taken]) if (besideWay(o, from, p) < 0.55) bad += 1.5;
        for (const o of taken) if (besideWay(o, p, front) < 0.55) bad += 1;
        if (away && besideWay(p, front, away) < 0.6) bad += 1.5;
        if (bad < least && free(p)) {
          least = bad;
          best = p;
        }
      }
  return best;
}
