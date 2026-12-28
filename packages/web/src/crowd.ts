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

/** Places in a room, by number: whoever had one keeps it, whoever comes in takes the first that is free. */
export function keepPlaces(had: ReadonlyMap<Id, number>, here: Id[]): Map<Id, number> {
  const out = new Map(here.flatMap(id => (had.has(id) ? [[id, had.get(id)!] as const] : []))), taken = new Set(out.values());
  for (const id of here) if (!out.has(id)) { let n = 0; while (taken.has(n)) n++; taken.add(n); out.set(id, n); }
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
