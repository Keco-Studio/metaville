import type { CharacterView } from '@metaville/shared';
import type { Crate, Streets } from './paths';
import { along, dist, facing, tile, TILE, xyz, type Point, type Position } from './space';

/** What the town calls it when somebody takes what is in a crate, on their tile or the next one. */
const FETCHES = 'gathering things left on the ground';
/** From the side of the crate to their feet, and from there to where they reach, if it is wide enough. */
const OFF = 0.34,
  REACH = 0.28;
/** On top of what lies in it, below the rim. */
const HEIGHT = 0.38;
/** How far apart two stand who take from the same crate or from two side by side. */
const APART = [0.8, 0.62];

export type Fetch = { crate?: Crate; spot: Point; yaw: number; aim: Position };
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
        out.set(o.id, { ...mine!, crate: o.crate, aim: mine!.aim });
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
      for (const off of [0, -0.3, 0.3]) {
        const out = (side * Math.PI) / 2,
          half = side % 2 ? c.w / 2 : c.d / 2,
          // Both hands have to fit in.
          aside = (side % 2 ? c.d : c.w) / 2 - 0.13,
          spot = along(along(c, out, half + OFF), out + Math.PI / 2, off);
        if (Math.abs(off) > Math.max(0, aside) || !streets.open(spot, 0.25) || streets.soft(spot, 0.2)) continue;
        const yaw = facing(spot, along(spot, out, -1));
        const place = { crate: c, spot, yaw, aim: xyz(along(spot, yaw, OFF + Math.min(REACH, half)), HEIGHT) };
        all.push({ place, cost: dist(spot, own) + 0.3 * dist(spot, from) + (off ? 0.5 : 0) });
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
