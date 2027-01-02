import type { CharacterView } from '@metaville/shared';
import type { Crate, Streets } from './paths';
import { along, clamp, dist, facing, tile, TILE, turn, xyz, type Point, type Position } from './space';

/** What the town calls it when somebody takes what is in a crate, on their tile or the next one. */
const FETCHES = 'gathering things left on the ground';
/** From the side of the crate to their feet, and from there to where they reach, if it is wide enough. */
const OFF = 0.34,
  REACH = 0.28;
/** As far as they can reach down into it from where they stand, with their boots outside. */
const FAR = 0.78;
/** How high they reach at most: below the rim. */
const HEIGHT = 0.38;
/** How far apart two stand who take from the same crate or from two side by side. */
const APART = [0.8, 0.62];

/** `out` is the way from the crate to them. */
export type Fetch = { crate?: Crate; spot: Point; out: number; yaw: number; aim: Position };
export type Fetcher = { id: string; crate: Crate; at: Point; from: Point };

/** Whether somebody takes what is in a crate just now. */
export const fetches = (v: CharacterView) => v.status === 'awake' && (!!v.takes || v.doing === FETCHES);
/** The crate they take it from. An older server does not say which, so then it is the nearest. */
export function crateOf(v: CharacterView, crates: readonly Crate[]): Crate | undefined {
  if (v.takes) return crates.find((c) => c.id === v.takes);
  const p = tile(v.pos);
  return crates
    .filter((c) => Math.abs(c.x - p.x) < 1.6 * TILE && Math.abs(c.z - p.z) < 1.6 * TILE)
    .sort((a, b) => dist(a, p) - dist(b, p))[0];
}

/** What they take hold of from there: the near side of what they reach best. */
function grab(spot: Point, out: number, c: Crate): { yaw: number; aim: Position; far: number } {
  const side = Math.round((2 * out) / Math.PI),
    turned = side % 2,
    half = (turned ? c.w : c.d) / 2,
    wide = (turned ? c.d : c.w) / 2,
    sin = Math.sin(out),
    cos = Math.cos(out);
  const up = c.y ?? 0;
  const all = (c.things ?? []).map((t) => {
    // Just over the edge of it, but never into the boards before it.
    const z = Math.min(t.x * sin + t.z * cos + Math.max(0, t.face[side] - 0.045), half - 0.18),
      // Both hands stay between the boards.
      room = Math.max(0, wide - 0.14),
      aside = clamp(t.x * cos - t.z * sin + t.aside[side], -room, room);
    const aim = xyz(
      along(along(c, out, z), out + Math.PI / 2, aside),
      up + Math.min(HEIGHT, t.low + Math.max(0.09, t.tall[side]) - 0.01)
    );
    return { aim, far: dist(spot, aim), yaw: facing(spot, aim), cost: dist(spot, aim) + (t.low > 0.3 ? 0.3 : 0) };
  });
  const best = all.sort((a, b) => a.cost - b.cost)[0];
  if (best) return { yaw: best.yaw, aim: best.aim, far: best.far };
  const yaw = facing(spot, along(spot, out, -1));
  return { yaw, aim: xyz(along(spot, yaw, OFF + Math.min(REACH, half)), up + HEIGHT), far: 0 };
}

/** Where at this side they stand right before one of the things. */
const before = (c: Crate, side: number) =>
  (c.things ?? []).map((t) => Math.round([t.x, -t.z, -t.x, t.z][side] * 100) / 100);

/** Who stands at which side of a crate. Two who take from the same one do not stand in each other, and everybody keeps
 * their place until they are done. */
export class Fetchers {
  private had = new Map<string, Fetch>();
  assign(here: Fetcher[], streets: Streets, others: readonly Point[] = []) {
    const out = new Map<string, Fetch>();
    for (const o of here) {
      const mine = this.had.get(o.id),
        c = mine?.crate;
      if (c?.id === o.crate.id && dist(c, o.crate) < 0.01 && streets.open(mine!.spot, 0.2))
        out.set(o.id, { ...mine!, crate: o.crate, ...grab(mine!.spot, mine!.out, o.crate) });
    }
    for (const o of here) {
      const place = out.has(o.id) ? undefined : this.find(o, [...out.values()], streets, others);
      if (place) out.set(o.id, place);
    }
    return (this.had = out);
  }
  private find({ crate: c, at: own, from }: Fetcher, taken: Fetch[], streets: Streets, others: readonly Point[]) {
    const all: { place: Fetch; cost: number }[] = [];
    for (const side of [0, 1, 2, 3])
      for (const off of new Set([0, -0.3, 0.3, ...before(c, side)])) {
        const out = (side * Math.PI) / 2,
          half = side % 2 ? c.w / 2 : c.d / 2,
          // Both hands have to fit in.
          aside = (side % 2 ? c.d : c.w) / 2 - 0.13,
          spot = along(along(c, out, half + OFF), out + Math.PI / 2, off);
        if (Math.abs(off) > Math.max(0, aside) || !streets.open(spot, 0.25) || streets.soft(spot, 0.2)) continue;
        const { far, ...hands } = grab(spot, out, c);
        const place = { crate: c, spot, out, ...hands };
        // Rather where they need not stretch, nor reach across it.
        const long = 8 * Math.max(0, far - FAR) + 2 * Math.abs(turn(hands.yaw, out + Math.PI));
        all.push({ place, cost: dist(spot, own) + 0.3 * dist(spot, from) + (off ? 0.5 : 0) + long });
      }
    all.sort((a, b) => a.cost - b.cost);
    for (const gap of APART)
      for (const { place } of all) {
        const { spot } = place;
        if (taken.some((t) => dist(t.spot, spot) < gap) || others.some((p) => dist(p, spot) < 0.6)) continue;
        const way = streets.path(from, spot);
        // Not on the far side of a wall or the water.
        const long = way?.reduce((sum, p, i) => sum + dist(way[i - 1] ?? from, p), 0) ?? Infinity;
        if (long < 2 * dist(from, spot) + 3) return place;
      }
    return undefined;
  }
}
