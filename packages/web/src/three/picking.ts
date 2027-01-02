import type { CharacterView } from '@metaville/shared';
import type { NodeModel, Resources, Ripe } from './nature';
import type { Streets } from './paths';
import { clutter } from './shopfront';
import { along, at, dist, facing, mix, tile, turn, xyz, type Point, type Position } from './space';

/** How high somebody picks, how far from there they stand, and how far that is from the middle of the plant, if it is
 * not known what grows there. And how much there is to pick when little is left. */
const PLANTS: Record<string, { h: number; reach: number; radius: number; lasts: number }> = {
  berry_bush: { h: 0.753, reach: 0.685, radius: 0.57, lasts: 7 },
  herb_patch: { h: 0.386, reach: 0.701, radius: 0.256, lasts: 5 },
};
/** How far apart two stand who pick from the same plant, and their hands and heads. They come closer together only when
 * many come or there is little room. With the last one they keep to what is still there when little is left. */
const ROOM: readonly (readonly [spot: number, heads: number, lasting: boolean])[] = [
  [1.5, 0.5, true],
  [1.1, 0.5, true],
  [1.5, 0.5, false],
  [1.1, 0.5, false],
  [0.8, 0.45, true],
  [0.8, 0.45, false],
  [0.62, 0.36, false],
];
/** Further from their tile than the far side of a plant on the next one they no longer belong to it. */
const FAR = 4.5;

/** From their feet to what they pick. */
const NEAR: Record<string, number> = { berry_bush: 0.62, herb_patch: 0.66 };

/** With `ripe` they pick that flower or bunch of the plant, and else just somewhere at its edge. */
export type Pick = { node: string; spot: Point; yaw: number; aim: Position; ripe?: number };
/** How near two come to each other with their hands, or with their heads, which are almost above them. */
const apart = (a: Pick, b: Pick) => {
  const head = ({ spot: p, aim: q }: Pick) => at(mix(p.x, q.x, 0.75), mix(p.z, q.z, 0.75));
  return Math.min(dist(a.aim, b.aim), dist(head(a), head(b)));
};
export type Picker = { id: string; node: string; at: Point; from: Point };

/** The plant somebody picks from just now. */
export function picks(v: CharacterView): string | undefined {
  if (v.status !== 'awake' || v.making || v.felling || v.bowls || v.serves || v.atFire) return;
  return v.works && 'x' in v.works ? v.works.node : undefined;
}

/** All there is to pick from this plant, and where a hand goes for it. */
function ripe({ root, node }: NodeModel): { aim: Position; ripe: boolean }[] {
  const all: Ripe[] | undefined = root.userData?.ripe;
  // A plant of the town's own making does not say.
  if (!all) return [];
  const { x, z } = root.position,
    s = Math.sin(root.rotation.y),
    c = Math.cos(root.rotation.y);
  return all.map((p) => {
    const y = node.kind === 'berry_bush' ? p.y : p.ripe ? Math.max(0.46, p.y) : p.y * 0.6;
    return { aim: { x: x + p.x * c + p.z * s, y, z: z - p.x * s + p.z * c }, ripe: p.ripe };
  });
}

/** Who picks where. Several can come to the same plant, so they stand around it. Whoever is there first
 * stands as they would alone, and everybody keeps their place for as long as they pick there. */
export class Pickers {
  private had = new Map<string, Pick>();
  assign(here: Picker[], streets: Streets, models: Resources['models'], others: readonly Point[] = []) {
    const out = new Map<string, Pick>();
    for (const o of here) {
      const mine = this.had.get(o.id);
      const model = models.get(o.node);
      if (mine?.node !== o.node || !model || dist(mine.spot, o.at) > FAR || !streets.open(mine.spot, 0.2)) continue;
      out.set(o.id, mine.ripe === undefined ? mine : this.next(mine, mine.ripe, ripe(model), [...out.values()]));
    }
    for (const o of here) {
      if (out.has(o.id)) continue;
      const place = this.find(o, [...out.values()], streets, models, others);
      if (place) out.set(o.id, place);
    }
    return (this.had = out);
  }
  /** When what they picked is gone they turn to something else within reach, without a step. Else they take the leaves. */
  private next(mine: Pick, i: number, goods: ReturnType<typeof ripe>, taken: Pick[]): Pick {
    const { spot, yaw } = mine,
      old = goods[i];
    if (old?.ripe) return { ...mine, yaw: facing(spot, old.aim), aim: old.aim };
    const near = goods
      .map(({ aim, ripe }, i) => ({
        aim,
        ripe,
        i,
        far: dist(spot, aim),
        round: Math.abs(turn(yaw, facing(spot, aim))),
      }))
      .filter(
        (g) => g.ripe && g.far > 0.45 && g.far < 0.8 && g.round < 1.2 && taken.every((t) => dist(t.aim, g.aim) > 0.3)
      )
      .sort((a, b) => a.round - b.round)[0];
    if (near) return { ...mine, yaw: facing(spot, near.aim), aim: near.aim, ripe: near.i };
    return old ? { ...mine, aim: old.aim } : mine;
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
    const alone = streets.beside(own, middle, far),
      face = facing(middle, alone);
    const nodes = [...models.values()].flatMap((m) =>
      m.node.id !== node && dist(tile(m.node.pos), middle) < 4 ? [m.node] : []
    );
    const all: { pick: Pick; cost: number; lasts: boolean }[] = [];
    const add = (pick: Pick, extra: number, lasts = true) => {
      const { spot } = pick,
        much = clutter(spot, nodes);
      if (much > 1 || !streets.open(spot, 0.25) || streets.soft(spot, 0.2)) return;
      const round = Math.abs(turn(face, facing(middle, spot)));
      all.push({ pick, cost: 0.5 * dist(spot, from) + dist(spot, alone) + 0.3 * round + much + extra, lasts });
    };
    const edge = (spot: Point): Pick => {
      const yaw = facing(spot, middle);
      return { node, spot, yaw, aim: xyz(along(middle, yaw, -plant.radius), plant.h) };
    };
    const goods = ripe(model),
      near = NEAR[model.node.kind];
    for (let k = 0; k < 24; k++) {
      const way = face + (k * Math.PI) / 12;
      if (!goods.length) add(edge(along(middle, way, far)), 0);
      for (const [i, { aim, ripe }] of goods.entries()) {
        const spot = along(aim, way, near);
        // Not in the middle of the plant, nor with their boots on the rest of it.
        const tread = plant.h > 0.5 ? 0 : Math.min(...goods.map((g) => dist(g.aim, spot)));
        const extra =
          3 * Math.max(0, (plant.h > 0.5 ? 1.05 : 0.75) - dist(spot, middle)) +
          (plant.h > 0.5 ? 0 : 3 * Math.max(0, 0.34 - tread)) +
          (ripe ? 0 : 1) +
          2 * Math.max(0, 0.42 - aim.y);
        add({ node, spot, yaw: facing(spot, aim), aim, ripe: i }, extra, ripe && i < plant.lasts);
      }
    }
    all.sort((a, b) => a.cost - b.cost);
    for (const [gap, heads, lasting] of ROOM)
      for (const { pick, lasts } of all) {
        if ((lasting && !lasts) || taken.some((t) => dist(t.spot, pick.spot) < gap || apart(t, pick) < heads)) continue;
        const { spot } = pick;
        if (others.some((p) => dist(p, spot) < 0.6)) continue;
        const way = streets.path(from, spot);
        // Not on the far side of a wall or the water.
        const long = way?.reduce((sum, p, i) => sum + dist(way[i - 1] ?? from, p), 0) ?? Infinity;
        if (long < 2 * dist(from, spot) + 3) return pick;
      }
    // No room at all, so where it is the least crowded.
    const room = (p: Pick) => Math.min(9, ...taken.flatMap((t) => [dist(t.spot, p.spot), 1.5 * apart(t, p)]));
    return all.reduce<Pick>((best, { pick }) => (room(pick) > room(best) + 0.01 ? pick : best), edge(alone));
  }
}
