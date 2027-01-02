import type { ResourceNode } from '@metaville/shared';
import type { Crate, Streets } from './paths';
import { nodeOrigin } from './nature';
import { clutter } from './shopfront';
import { along, at, dist, tile, within, type Point } from './space';

/** A whole crate. */
export const CRATE = { w: 1.15, d: 0.93 };
/** Between two crates side by side. */
const GAP = 0.1;
/** And between two that share a place. */
const SLIT = 0.03;
/** As much room as somebody needs to walk past one. */
const PASS = 0.56;
/** Rather than so far away, or where somebody stands, it shares the place of another one. */
const FAR = 2.4;

/** From the middle of a plant to its outermost leaves. */
const PATCH: Partial<Record<ResourceNode['kind'], Point>> = { herb_patch: at(1, 0.8), berry_bush: at(0.8, 0.8) };

/** A crate as it is drawn. Until it has been `put` somewhere it stands in the middle of its tile. */
export type Heap = Crate & {
  home: Point;
  put: boolean;
  /** Where there is no room for more, narrow ones stand side by side in the place of one: in which place, and where in the row. */
  row?: { at: Point; n: number; of: number; deep: boolean };
};
/** Somebody who lies on the ground. */
export type Sleeper = { pos: Point; yaw: number };

const under = (c: Crate, { pos, yaw }: Sleeper) =>
  [-0.8, -0.4, 0, 0.4, 0.8].some((d) => within(along(pos, yaw, d), c, 0.2));
const meets = (a: Crate, b: Crate) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + GAP / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + GAP / 2;
/** Does this plant grow where the crate would stand? */
const grows = (c: Crate, n: ResourceNode) => {
  const size = PATCH[n.kind];
  if (!size) return false;
  const p = nodeOrigin(n),
    sin = Math.abs(Math.sin(p.yaw)),
    cos = Math.abs(Math.cos(p.yaw)),
    { x: w, z: d } = size,
    x = c.x - p.x,
    z = c.z - p.z;
  // No line along a side of the crate or of the patch runs between the two.
  return (
    Math.abs(x) < c.w / 2 + w * cos + d * sin &&
    Math.abs(z) < c.d / 2 + w * sin + d * cos &&
    Math.abs(x * Math.cos(p.yaw) - z * Math.sin(p.yaw)) < w + (c.w / 2) * cos + (c.d / 2) * sin &&
    Math.abs(x * Math.sin(p.yaw) + z * Math.cos(p.yaw)) < d + (c.w / 2) * sin + (c.d / 2) * cos
  );
};
/** At which of its sides there is room for somebody: in front, to the right, behind and to the left. */
const sides = (c: Crate, all: readonly Crate[], streets: Streets) =>
  [0, 1, 2, 3].filter((k) => {
    const p = along(c, (k * Math.PI) / 2, (k % 2 ? c.w : c.d) / 2 + 0.34);
    return streets.open(p, 0.25) && !all.some((o) => within(p, o, 0.2));
  });
const order = (a: Heap, b: Heap) => a.id.length - b.id.length || (a.id < b.id ? -1 : 1);

/** Several heaps of things can lie on one tile of the town. The first stands in the middle and the others beside it.
 * Where there is no room for that they share the place of one crate, side by side, so that everybody can see and reach
 * what is in each. A crate stays where it is, unless somebody lies there or one more has to fit in beside it.
 * Returns those that have to be drawn somewhere else, or in another size. */
export function arrange(
  heaps: readonly Heap[],
  streets: Streets,
  nodes: readonly ResourceNode[],
  asleep: readonly Sleeper[],
  standing: readonly Point[]
): Heap[] {
  const fixed = heaps.filter((h) => h.put && !asleep.some((s) => under(h, s)));
  let taken: Heap[] = [...fixed];
  for (const h of heaps.filter((h) => !fixed.includes(h)).sort(order)) {
    const place = find(h, taken, streets, nodes, asleep, standing);
    taken = place ? [...taken, place] : share(h, taken, streets);
  }
  return taken.filter((h) => !heaps.includes(h));
}

/** In a lane with walls or water on both sides it stands close to one of them, so that people can get past. */
function aside(c: Heap, streets: Streets): Point {
  for (const k of [1, 0]) {
    const [side, ahead] = [(k * Math.PI) / 2, ((1 - k) * Math.PI) / 2],
      half = (k ? c.w : c.d) / 2;
    const passes = (p: Point, s: number) =>
      [-0.5, 0, 0.5].every((v) => streets.open(along(along(p, side, s * (half + PASS / 2)), ahead, v), PASS / 2));
    // Nobody walks past at the end of it.
    const through = [-1.2, 1.2].every((v) => streets.open(along(c, ahead, v), 0.25));
    if (!through || passes(c, 1) || passes(c, -1)) continue;
    for (const s of [-1, 1])
      for (let off = 0.05; off < 0.4; off += 0.05) {
        const p = along(c, side, s * off);
        const ground = [-1, 0, 1].every((u) => streets.open(along(along(p, side, s * half), ahead, u * 0.45), 0.02));
        if (ground && passes(p, -s)) return p;
      }
  }
  return c;
}

/** One more fits in where another one stands, in the row with the fewest. */
function share(h: Heap, taken: readonly Heap[], streets: Streets): Heap[] {
  const rows = new Map<string, Heap[]>();
  for (const o of taken) {
    const p = o.row?.at ?? o;
    if (dist(o.home, h.home) > 0.01 && dist(p, h.home) > 0.01) continue;
    const key = p.x + ',' + p.z;
    rows.set(key, [...(rows.get(key) ?? []), o]);
  }
  const best = [...rows.values()].sort((a, b) => a.length - b.length || order(a[0], b[0]))[0];
  const whole = { ...h, ...CRATE, ...(best ? (best[0].row?.at ?? at(best[0].x, best[0].z)) : h.home), put: true };
  if (!best) return [...taken, { ...whole, row: undefined }];
  const { row } = best[0];
  // Somebody has to get at every one of them, so their ends face the side where there is room.
  const others = taken.filter((o) => !best.includes(o)),
    free = row ? [] : sides(whole, others, streets),
    deep = row ? row.deep : !free.length || free.some((k) => k % 2 === 0);
  const fit = (o: Heap, n: number, of: number): Heap => {
    const long = deep ? CRATE.w : CRATE.d,
      size = (long - SLIT * (of - 1)) / of,
      off = (n + 0.5) * size + n * SLIT - long / 2;
    return {
      ...o,
      x: whole.x + (deep ? off : 0),
      z: whole.z + (deep ? 0 : off),
      w: deep ? size : CRATE.w,
      d: deep ? CRATE.d : size,
      put: true,
      row: { at: at(whole.x, whole.z), n, of, deep },
    };
  };
  // Where one has been taken away the others need not move.
  const gap = row
    ? Array.from({ length: row.of }, (_, n) => n).find((n) => best.every((o) => o.row!.n !== n))
    : undefined;
  if (gap !== undefined) return [...taken, fit(h, gap, row!.of)];
  const all = [...best].sort((a, b) => (a.row?.n ?? 0) - (b.row?.n ?? 0));
  return [...others, ...[...all, h].map((o, n) => fit(o, n, best.length + 1))];
}

function find(
  h: Heap,
  taken: readonly Heap[],
  streets: Streets,
  nodes: readonly ResourceNode[],
  asleep: readonly Sleeper[],
  standing: readonly Point[]
): Heap | undefined {
  const on = ({ x, z }: Point): Heap => ({ ...h, ...CRATE, x, z, put: true, row: undefined });
  const free = (c: Heap) => !taken.some((o) => meets(c, o)) && !asleep.some((s) => under(c, s));
  const near = nodes.filter((n) => dist(tile(n.pos), h.home) < 5);
  const middle = on(aside(on(h.home), streets));
  // Nobody puts one down on herbs or in a bush if there is room beside them.
  if (free(middle) && !near.some((n) => grows(middle, n))) return middle;
  let best: Heap | undefined,
    least = Infinity;
  const w = CRATE.w + GAP,
    d = CRATE.d + GAP;
  for (const i of [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2])
    for (const j of [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]) {
      const c = on(at(h.home.x + i * w, h.home.z + j * d));
      if (!free(c)) continue;
      const much = clutter(c, near);
      const ground = [-1, 0, 1].every((u) =>
        [-1, 0, 1].every((v) => streets.open(at(c.x + (u * c.w) / 2, c.z + (v * c.d) / 2), 0.05))
      );
      if (!ground || much > 1 || streets.bush(c, 0.5) || near.some((n) => grows(c, n))) continue;
      // Somebody can still get at it, and at those around it.
      const all = [...taken, c];
      if (!all.every((o) => dist(o, c) > 2.5 || sides(o, all, streets).length)) continue;
      const cost =
        dist(c, h.home) +
        0.5 * much +
        (streets.open(c, 1.1) ? 0 : 0.6) +
        (standing.some((p) => within(p, c, 0.25)) ? 1.5 : 0);
      if (cost < least - 0.001) {
        least = cost;
        best = c;
      }
    }
  if (!best || least >= FAR) return undefined;
  const by = on(aside(best, streets)),
    all = [...taken, by];
  return free(by) &&
    !near.some((n) => grows(by, n)) &&
    all.every((o) => dist(o, by) > 2.5 || sides(o, all, streets).length)
    ? by
    : best;
}
