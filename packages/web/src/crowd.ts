import type { Id } from '@metaville/shared';

const APART = 36, WIDEST = 80;

/** How far each stands to the side of the middle, in pixels, so that nobody on a shared spot hides another. */
export function spread(people: Iterable<{ id: Id; x: number; y: number }>): Map<Id, number> {
  const spots = new Map<string, Id[]>(), out = new Map<Id, number>();
  for (const p of people) { const k = `${p.x},${p.y}`, there = spots.get(k); if (there) there.push(p.id); else spots.set(k, [p.id]); }
  for (const ids of spots.values()) {
    const gap = ids.length > 1 ? Math.min(APART, WIDEST / (ids.length - 1)) : 0;
    ids.sort().forEach((id, n) => out.set(id, (n - (ids.length - 1) / 2) * gap));
  }
  return out;
}

/** Places in a room, by number: whoever had one keeps it, whoever comes in takes the first that is free. Of `most` that there are, whoever had to share one takes the next that is free. */
export function keepPlaces(had: ReadonlyMap<Id, number>, here: Id[], most = Infinity): Map<Id, number> {
  const out = new Map(here.flatMap(id => (had.has(id) && had.get(id)! < most ? [[id, had.get(id)!] as const] : []))), taken = new Set(out.values());
  for (const id of here) if (!out.has(id)) { let n = 0; while (taken.has(n)) n++; taken.add(n); out.set(id, n); }
  return out;
}

/** Who stands where: each at the place of their own number if it is free, or else at the next that is. Places in `shut` are not free. Where none is left they stand close beside each other, `aside` places over. */
export function standing(numbers: readonly number[], places: number, shut: ReadonlySet<number>): { at: number; aside: number }[] {
  const open = Array.from({ length: places }, (_, i) => i).filter(i => !shut.has(i)), use = open.length ? open : [0], got = new Map<number, number>(), out: { at: number; aside: number }[] = [];
  numbers.forEach((n, k) => { if (use.includes(n) && !got.has(n)) { got.set(n, 1); out[k] = { at: n, aside: 0 }; } });
  numbers.forEach((_, k) => { if (out[k]) return; const at = use.reduce((a, b) => ((got.get(b) ?? 0) < (got.get(a) ?? 0) ? b : a)), aside = got.get(at) ?? 0; got.set(at, aside + 1); out[k] = { at, aside }; });
  return out;
}

type Name = { id: Id; /** Its middle. */ x: number; /** Its lower edge. */ y: number; w: number; h: number; walks?: boolean };
/** How far each name goes up so that none lies over another. Those who stand keep theirs in place before those who walk by, and whoever is in front before those behind.
 * They keep clear of the faces of others too, unless that would take a name further up than `most`: then nobody could tell whose it is. */
export function stackNames(names: Name[], faces: Name[] = [], most = Infinity): Map<Id, number> {
  const set: Name[] = [], out = new Map<Id, number>();
  for (const n of [...names].sort((a, b) => Number(a.walks ?? false) - Number(b.walks ?? false) || b.y - a.y || (a.id < b.id ? -1 : 1))) {
    // Going up past one may bring it to another.
    const clear = (of: Name[]): number => { let y = n.y; for (let under: Name | undefined; (under = of.find(o => Math.abs(o.x - n.x) < (o.w + n.w) / 2 && y > o.y - o.h && o.y > y - n.h)); ) y = under.y - under.h; return y; };
    let y = clear([...set, ...faces.filter(f => f.id !== n.id)]);
    if (n.y - y > most) y = clear(set);
    set.push({ ...n, y }); out.set(n.id, n.y - y);
  }
  return out;
}

export type ByTree = { tree: Id; side: 'left' | 'right'; /** Which place on that side, the nearest first. */ n: number };
/** The places on one side of a trunk, in pixels from it: all within reach of an axe. */
const PLACES = [[24, 3], [44, 20], [44, -16], [22, 30]] as const;
export const placeByTree = (p: ByTree): { x: number; y: number } => { const [x, y] = PLACES[p.n % PLACES.length]!; return { x: p.side === 'left' ? -x : x, y }; };
/** Where each of those who cut a tree is drawn beside it. Whoever has a place keeps it as long as they cut, whoever else comes, goes or passes by. Those who stand at a side come before those from right behind it, who go where there is most room. When all are taken, places are shared. */
export function besideTrees(had: ReadonlyMap<Id, ByTree>, here: { id: Id; tree: Id; side?: 'left' | 'right' }[]): Map<Id, ByTree> {
  const out = new Map<Id, ByTree>(), at = (tree: Id, side: string): number[] => [...out.values()].flatMap(p => (p.tree === tree && p.side === side ? [p.n] : []));
  for (const c of here) { const p = had.get(c.id); if (p?.tree === c.tree) out.set(c.id, p); }
  for (const c of [...here].sort((a, b) => Number(!a.side) - Number(!b.side))) {
    if (out.has(c.id)) continue;
    const left = at(c.tree, 'left'), right = at(c.tree, 'right'), full = (c.side === 'left' ? left : right).length >= PLACES.length && (c.side === 'left' ? right : left).length < PLACES.length;
    const side = c.side && !full ? c.side : left.length < right.length ? 'left' : 'right', taken = side === 'left' ? left : right, n = [...taken, 0].findIndex((_, i) => !taken.includes(i));
    out.set(c.id, { tree: c.tree, side, n });
  }
  return out;
}
