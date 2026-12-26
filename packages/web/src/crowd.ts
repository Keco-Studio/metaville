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
