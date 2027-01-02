import type { CharacterView } from '@metaville/shared';
import type { Resources } from './nature';
import type { Streets } from './paths';
import { clutter } from './shopfront';
import { along, dist, facing, tile, turn, xyz, type Point, type Position } from './space';

/** How high somebody picks, how far from there they stand, and how far that is from the middle of the plant. */
const PLANTS: Record<string, { h: number; reach: number; radius: number }> = {
  berry_bush: { h: 0.753, reach: 0.685, radius: 0.57 },
  herb_patch: { h: 0.386, reach: 0.701, radius: 0.256 },
};
/** How far apart two stand who pick from the same plant, so that their hands do not meet, and closer together only
 * when many come or there is little room. */
const APART = [1.5, 1.1, 0.8, 0.62];
/** Further from their tile than the far side of a plant on the next one they no longer belong to it. */
const FAR = 4.5;

export type Pick = { node: string; spot: Point; yaw: number; aim: Position };
export type Picker = { id: string; node: string; at: Point; from: Point };

/** The plant somebody picks from just now. */
export function picks(v: CharacterView): string | undefined {
  if (v.status !== 'awake' || v.making || v.felling || v.bowls || v.serves || v.atFire) return;
  return v.works && 'x' in v.works ? v.works.node : undefined;
}

/** Who picks where. Several can come to the same plant, so they stand around it. Whoever is there first
 * stands as they would alone, and everybody keeps their place for as long as they pick there. */
export class Pickers {
  private had = new Map<string, Pick>();
  assign(here: Picker[], streets: Streets, models: Resources['models'], others: readonly Point[] = []) {
    const out = new Map<string, Pick>();
    for (const o of here) {
      const mine = this.had.get(o.id);
      if (mine?.node === o.node && models.has(o.node) && dist(mine.spot, o.at) < FAR && streets.open(mine.spot, 0.2))
        out.set(o.id, mine);
    }
    for (const o of here) {
      if (out.has(o.id)) continue;
      const place = this.find(o, [...out.values()], streets, models, others);
      if (place) out.set(o.id, place);
    }
    return (this.had = out);
  }
  private find(
    { node, at: own, from }: Picker,
    taken: Pick[],
    streets: Streets,
    models: Resources['models'],
    others: readonly Point[]
  ): Pick | undefined {
    const model = models.get(node),
      plant = model && PLANTS[model.node.kind];
    if (!plant) return;
    const middle = model.root.position,
      far = plant.reach + plant.radius;
    const place = (spot: Point): Pick => {
      const yaw = facing(spot, middle);
      return { node, spot, yaw, aim: xyz(along(middle, yaw, -plant.radius), plant.h) };
    };
    const alone = streets.beside(own, middle, far);
    const free = (p: Point, gap: number) => taken.every((t) => dist(t.spot, p) > gap);
    if (free(alone, APART[0])) return place(alone);
    const nodes = [...models.values()].flatMap((m) => (m.node.id === node ? [] : [m.node])),
      face = facing(middle, alone);
    const all = Array.from({ length: 24 }, (_, i) => {
      const spot = along(middle, face + (i * Math.PI) / 12, far),
        much = clutter(spot, nodes);
      return { spot, much, cost: dist(spot, from) + 0.4 * Math.abs(turn(face, facing(middle, spot))) + much };
    })
      .filter(({ spot, much }) => much <= 1 && streets.open(spot, 0.25) && !streets.bush(spot, 0.2))
      .sort((a, b) => a.cost - b.cost);
    for (const gap of APART)
      for (const { spot } of all) {
        if (!free(spot, gap) || others.some((p) => dist(p, spot) < 0.6)) continue;
        const way = streets.path(from, spot);
        // Not on the far side of a wall or the water.
        const long = way?.reduce((sum, p, i) => sum + dist(way[i - 1] ?? from, p), 0) ?? Infinity;
        if (long < 2 * dist(from, spot) + 3) return place(spot);
      }
    // No room at all, so where it is the least crowded.
    const room = (p: Point) => Math.min(...taken.map((t) => dist(t.spot, p)));
    return place(all.reduce((best, { spot }) => (room(spot) > room(best) + 0.01 ? spot : best), alone));
  }
}
