import { TICKS_PER_HOUR, own, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { relate } from './effects';
import { gardenOf, gardenRect, isPlanted } from './garden';
import { nearHouses } from './beasts';
import { distance, footprint, isTucked, isWalkable, tile, type Rect } from './path';
import { atInn } from './shelter';
import { SNOWMAN } from './snowman';

/** What there is to see at a place: flowers before a house, a bed with something growing in it, or somebody at work on a new building. */
export type Sight = { at: Building; what: 'flowers' | 'garden' | 'building' | 'snowman'; /** What they turn to. */ to: Pos; /** Whose work it is. */ by: Character };
/** From here on there is more to a bed than earth. */
const GREEN = 3;
/** How long somebody sits before they get up to see something; how far they go; and how much better they come to like people by it. */
const SPELL = TICKS_PER_HOUR, FAR = 30, FOND = 20;

const middle = (r: Rect): Pos => ({ x: r.x + (r.w >> 1), y: r.y + r.h - 1 });
/** All there is to see at this building, for somebody other than whose it is, and from where. */
function sightsOf(s: WorldState, c: Character, b: Building): { sight: Sight; from: (p: Pos) => boolean }[] {
  const r = footprint(s.rules, b), out: { sight: Sight; from: (p: Pos) => boolean }[] = [];
  if (b.site) {
    const by = Object.values(s.characters).find(o => o !== c && o.id !== c.id && o.current?.phase === 'doing' && o.current.action.type === 'build' && 'siteId' in o.current.action && o.current.action.siteId === b.id);
    return by && b.ownerId !== c.id ? [{ sight: { at: b, what: 'building', to: middle(r), by }, from: p => distance(p, r) === 2 }] : [];
  }
  const by = own(s.characters, b.ownerId); if (!by || by.id === c.id || b.id === c.homeId) return out;
  if (b.flowers) out.push({ sight: { at: b, what: 'flowers', to: middle(r), by }, from: p => p.y === r.y + r.h + 1 && p.x >= r.x && p.x < r.x + r.w });
  const m = b.snowman; if (m && m.step >= SNOWMAN) out.push({ sight: { at: b, what: 'snowman', to: m.at, by }, from: p => p.y === m.at.y && Math.abs(p.x - m.at.x) === 1 });
  const g = s.snowmen && s.season === 'winter' ? undefined : gardenOf(s, b); if (g && g.step >= GREEN) { const bed = gardenRect(g); out.push({ sight: { at: b, what: 'garden', to: middle(bed), by }, from: p => distance(p, bed) === 1 }); }
  return out;
}
/** What somebody who stands here has before them, if anything. */
export function sightAt(s: WorldState, c: Character): Sight | undefined {
  if (!s.outings) return undefined;
  for (const id in s.buildings) { const b = s.buildings[id]!; if (Math.abs(b.pos.x - c.pos.x) < 14 && Math.abs(b.pos.y - c.pos.y) < 14) for (const x of sightsOf(s, c, b)) if (x.from(c.pos)) return x.sight; }
  return undefined;
}
/** Whether they have sat about for long enough to want to see something else. */
export const restless = (s: WorldState, c: Character): boolean => s.outings === true && (!c.saw || s.tick - c.saw.tick >= SPELL);
/** The places from which something can be seen that they did not look at last time, with nobody standing there. */
export function views(s: WorldState, c: Character): Pos[] {
  const people = Object.values(s.characters).filter(o => o.id !== c.id && !o.lodged), out: Pos[] = [];
  for (const id in s.buildings) {
    const b = s.buildings[id]!, r = footprint(s.rules, b); if (id === c.saw?.id || distance(c.pos, r) > FAR) continue;
    for (const { from } of sightsOf(s, c, b)) {
      const spots: Pos[] = []; for (let y = r.y - 9; y < r.y + r.h + 9; y++) for (let x = r.x - 9; x < r.x + r.w + 9; x++) { const p = { x, y }; if (from(p) && isWalkable(s, p) && nearHouses(s, p) && !isPlanted(s, p) && !atInn(s, p) && !isTucked(s, p) && !people.some(o => o.pos.x === x && o.pos.y === y)) spots.push(p); }
      // One for each thing, so that a large one is not seen the more often for it.
      const at = spots.sort((p, q) => distance(c.pos, tile(p)) - distance(c.pos, tile(q)))[0]; if (at) out.push(at);
    }
  }
  return out;
}
/** They have looked at it for a while. Whoever made it is a little dearer to them, up to a point: the rest takes more than flowers. */
export function haveSeen(s: WorldState, c: Character): void {
  const x = restless(s, c) ? sightAt(s, c) : undefined; if (!x) return;
  if (x.at.id !== c.saw?.id && (own(c.relationships, x.by.id) ?? 0) < FOND) relate(c.relationships, x.by.id, 1); c.saw = { id: x.at.id, tick: s.tick };
}
