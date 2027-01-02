import { spread } from '../crowd';
import { along, at, dist, type Point } from './space';

/** Where somebody stands on their tile, from its middle. */
export type Place = { x: number; y: number; off: Point };
type Comer = {
  id: string;
  x: number;
  y: number;
  /** They only walk over it. */
  passes: boolean;
  /** Where they come from, from the middle. */
  from: Point;
  had?: Place;
};
/** From a distance in the flat town to one in this. */
const SCALE = 0.0287;
/** Two who stand side by side. */
const APART = 0.7;
/** In the middle, and all round it. */
const FREE = [at(0, 0), ...Array.from({ length: 8 }, (_, i) => along(at(0, 0), (i * Math.PI) / 4, 0.74))];

/** Everybody keeps their place for as long as they are on a tile, also when somebody comes or goes. Whoever stops there
 * as well takes a free one. Those who only walk over it need none, and nobody makes way for them. */
export function share(people: readonly Comer[], open: (p: Comer, off: Point) => boolean): Map<string, Point> {
  const places = new Map<string, Point>(),
    tiles = new Map<string, Comer[]>();
  for (const p of people) {
    const here = p.had?.x === p.x && p.had.y === p.y;
    if (p.passes && !here) continue;
    const key = p.x + ',' + p.y,
      there = tiles.get(key);
    if (there) there.push(p);
    else tiles.set(key, [p]);
  }
  for (const all of tiles.values()) {
    const stay = all.filter((p) => p.had?.x === p.x && p.had.y === p.y),
      taken = stay.map((p) => p.had!.off);
    const come = all.filter((p) => !stay.includes(p)).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const p of stay) places.set(p.id, p.had!.off);
    if (!come.length) continue;
    const found = new Map<string, Point>();
    if (stay.length)
      for (const p of come) {
        const off = FREE.filter((o) => taken.every((t) => dist(t, o) >= APART) && open(p, o)).sort(
          (a, b) => dist(a, p.from) - dist(b, p.from)
        )[0];
        if (!off) break;
        found.set(p.id, off);
        taken.push(off);
      }
    // The first ones there, or too many for that, share it out evenly.
    if (found.size < come.length) for (const [id, off] of spread(all)) places.set(id, at(off * SCALE, 0));
    else for (const [id, off] of found) places.set(id, off);
  }
  return places;
}
