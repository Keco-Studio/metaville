import type { Streets } from './paths';
import { clutter } from './shopfront';
import { pick } from './art';
import { at, dist, facing, seeded, TILE, tile, type Point } from './space';
import type { Ground } from './ground';

type Stone = { x: number; z: number; size: number; colour: string; turn: number; moss: boolean };
type Rush = { x: number; z: number; lean: number; h: number; bend: number; first: boolean };
const SIDES = [
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 0],
] as const;

/** Where a stone lies and how large it is, as it is drawn. */
export const lies = (s: Stone) => [s.x, -0.108, s.z, s.size, 0.14 + s.size * 0.51, s.size * 1.1, s.turn] as const;

/** What lies and grows along the edges of this tile of water. The landscape is
 * drawn from it, and whoever fishes looks for room between the stones. */
export function waterside(ground: Ground, x: number, y: number) {
  const r = seeded(x + y * 452 + 4711),
    stones: Stone[] = [],
    rushes: Rush[] = [],
    quays: { u: number; v: number }[] = [];
  for (const [u, v] of SIDES) {
    const near = ground.kind(x + u, y + v);
    if (!near || near === 'water') continue;
    if (near === 'path') {
      if (!ground.bridged(x + u, y + v)) quays.push({ u, v });
      continue;
    }
    for (let j = 0; j < 4; j++) {
      const off = (j + r()) / 4 - 0.5;
      const xx = (x + 0.5 + 0.5 * u + v * off) * TILE,
        zz = (y + 0.5 + 0.5 * v + u * off) * TILE;
      const size = 0.26 + r() ** 2 * 0.66;
      if (r() < 0.76) {
        const colour = pick(['#80847a', '#a1977a', '#8e8980', '#b7a989'], r),
          turn = r() * 0.15 + r() * Math.PI + r() * 0.18,
          moss = r() < 0.55;
        stones.push({ x: xx, z: zz, size, colour, turn: moss ? turn + r() * Math.PI : turn, moss });
      }
      if (r() < 0.23)
        for (let k = 0; k < 8; k++) {
          const px = xx - u * (0.14 + r() * 0.37) + v * (r() - 0.5) * 0.5,
            pz = zz - v * (0.14 + r() * 0.37) + u * (r() - 0.5) * 0.5,
            h = 0.12 + r() * 0.58;
          rushes.push({ x: px, z: pz, lean: (r() - 0.5) * 0.34, h: h + 0.2, bend: r() * 0.27, first: !k });
        }
    }
  }
  return { stones, rushes, quays, r };
}

/** Where somebody stands to fish, which way they look, and where their float or their hands go. */
export type Place = { spot: Point; yaw: number; aim: Point; pool: string; bare: boolean };
export type Angler = { id: string; pool: { x: number; y: number }; from: Point; bare: boolean };
/** From the edge of the water to the boots, and to where they fish. */
const BACK = 0.34,
  HANDS = 0.3,
  CAST = 1.3;
/** How far apart two who fish stand, and how near the rod and line of one may come to another. */
const APART = 1.1,
  CLEAR = 0.75;
const FAR = 5.2;

const nearest = (p: Point, { spot: a, aim: b }: Pick<Place, 'spot' | 'aim'>) => {
  const x = b.x - a.x,
    z = b.z - a.z,
    t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1)));
  return dist(p, at(a.x + x * t, a.z + z * t));
};
const crossed = (a: Place, b: Place) => {
  const side = (p: Point, q: Point, o: Point) => (q.x - p.x) * (o.z - p.z) - (q.z - p.z) * (o.x - p.x);
  return (
    side(a.spot, a.aim, b.spot) * side(a.spot, a.aim, b.aim) < 0 &&
    side(b.spot, b.aim, a.spot) * side(b.spot, b.aim, a.aim) < 0
  );
};
/** How near two who fish come to each other with everything they hold. */
const between = (a: Place, b: Place) =>
  crossed(a, b) ? 0 : Math.min(nearest(a.spot, b), nearest(a.aim, b), nearest(b.spot, a), nearest(b.aim, a));

/** Who fishes where. Several can work at the same pool, so they spread out along the
 * bank, and whoever has a place keeps it as long as they fish there. */
export class Shore {
  private had = new Map<string, Place>();
  constructor(private ground: Ground) {}
  assign(
    here: Angler[],
    streets: Streets,
    others: Point[] = [],
    nodes: Parameters<typeof clutter>[1] = []
  ): Map<string, Place> {
    const out = new Map<string, Place>();
    for (const o of here) {
      const mine = this.had.get(o.id);
      if (mine?.pool === key(o) && mine.bare === o.bare && streets.open(mine.spot, 0.2)) out.set(o.id, mine);
    }
    for (const o of here) {
      if (out.has(o.id)) continue;
      const place = this.find(o, [...out.values()], streets, others, nodes);
      if (place) out.set(o.id, place);
    }
    return (this.had = out);
  }
  private wet(p: Point, gap: number) {
    return [-gap, gap].every((u) =>
      [-gap, gap].every((v) => this.ground.kind(Math.floor((p.x + u) / TILE), Math.floor((p.z + v) / TILE)) === 'water')
    );
  }
  private find(
    o: Angler,
    taken: Place[],
    streets: Streets,
    others: Point[],
    nodes: Parameters<typeof clutter>[1]
  ): Place | undefined {
    const pool = tile(o.pool),
      all: { place: Place; cost: number }[] = [];
    for (let y = o.pool.y - 3; y <= o.pool.y + 3; y++)
      for (let x = o.pool.x - 3; x <= o.pool.x + 3; x++) {
        if (this.ground.kind(x, y) !== 'water') continue;
        const sides = SIDES.filter(([u, v]) => streets.dry(x + u, y + v) && !this.ground.bridged(x + u, y + v));
        if (!sides.length) continue;
        const { stones, rushes } = waterside(this.ground, x, y);
        for (const [u, v] of sides)
          for (let off = -0.75; off <= 0.76; off += 0.15) {
            const edge = at((x + 0.5 + 0.5 * u) * TILE + v * off, (y + 0.5 + 0.5 * v) * TILE + u * off),
              ahead = (far: number) => at(edge.x - u * far, edge.z - v * far);
            const spot = ahead(-BACK),
              aim = ahead(o.bare ? HANDS : CAST),
              away = dist(spot, o.from);
            if (away > FAR || !streets.open(spot, 0.25)) continue;
            // All the way from the bank to the float there is water.
            if (!(o.bare ? [HANDS] : [0.35, 0.8, CAST]).every((far) => this.wet(ahead(far), 0.22))) continue;
            const much = clutter(spot, nodes);
            if (much > 1 || others.some((p) => dist(p, spot) < 0.8)) continue;
            let cost = away + 0.5 * dist(aim, pool) + much;
            // Boots and hands go where there is no stone.
            for (const s of stones) {
              const feet = s.size / 2 + 0.2 - dist(s, ahead(-BACK + 0.06)),
                hands = s.size / 2 + 0.24 - dist(s, ahead(HANDS));
              cost += 4 * Math.max(0, feet) + (o.bare ? 6 * Math.max(0, hands) : 0);
            }
            if (rushes.some((q) => dist(q, aim) < 0.3)) cost += 0.5;
            if (streets.crate(spot, 0.25)) cost += 8;
            if (o.bare && this.ground.kind(x + u, y + v) === 'path') cost += 1.5;
            all.push({ place: { spot, yaw: facing(spot, aim), aim, pool: key(o), bare: o.bare }, cost });
          }
      }
    all.sort((a, b) => a.cost - b.cost);
    // Closer together only if the bank is too short for all of them.
    for (const near of [1, 0.8, 0.62])
      for (const { place } of all) {
        if (taken.some((t) => dist(t.spot, place.spot) < APART * near || between(t, place) < CLEAR * near)) continue;
        const way = streets.path(o.from, place.spot);
        if (!way) continue;
        let long = 0;
        way.forEach((p, i) => (long += i ? dist(way[i - 1], p) : dist(o.from, p)));
        if (long < 2 * dist(o.from, place.spot) + 2) return place;
      }
    return undefined;
  }
}
const key = (o: Angler) => `${o.pool.x},${o.pool.y}`;
