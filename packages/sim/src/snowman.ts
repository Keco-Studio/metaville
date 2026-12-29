import { own, type ActionError, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { gardenRect, isPlanted } from './garden';
import { usable } from './kinds';
import { distance, footprint, isRoad, isTucked, isWalkable, tile, type Rect } from './path';

/** The body, the chest, and the head with a face, a scarf and a hat. */
export const SNOWMAN = 3, SNOW_TICKS = 700;
/** Nobody makes one where another is to be seen this close by. */
const ONE_IN = 16;

/** They work on it, and look at it, from the side: whoever stands before it hides it. */
const beside = (s: WorldState, p: Pos): Pos | undefined => [{ x: p.x + 1, y: p.y }, { x: p.x - 1, y: p.y }].find(q => isWalkable(s, q) && !isPlanted(s, q));
/** Beside the house and level with its front: in nobody's way to the door, and on open snow. */
function spotFor(s: WorldState, b: Building): Pos | undefined {
  const r = footprint(s.rules, b), people = Object.values(s.characters);
  // It is as tall as two tiles, and would hide whatever is right behind it.
  const beds = Object.values(s.buildings).flatMap(o => (o.garden ? [gardenRect(o.garden)] : [])), hides = (p: Pos): boolean => beds.some(g => p.x >= g.x - 1 && p.x <= g.x + g.w && p.y >= g.y && p.y <= g.y + g.h + 1);
  return [[r.x - 2, r.y + r.h - 1], [r.x + r.w + 1, r.y + r.h - 1], [r.x - 2, r.y + r.h], [r.x + r.w + 1, r.y + r.h], [r.x - 2, r.y + r.h + 2], [r.x + r.w + 1, r.y + r.h + 2]].map(([x, y]) => ({ x: x!, y: y! })).find(p => {
    const i = p.y * s.width + p.x; return p.x > 0 && p.x < s.width - 1 && isWalkable(s, p) && ['grass', 'tall_grass'].includes(s.terrain[i]!) && !isRoad(s, i) && !isPlanted(s, p) && !isTucked(s, p) && !hides(p) && beside(s, p) !== undefined
      && Object.values(s.buildings).every(o => distance(p, footprint(s.rules, o)) > 1) && Object.values(s.nodes).every(n => n.amount === 0 || distance(p, tile(n.pos)) > 1) && !people.some(c => c.pos.x === p.x && c.pos.y === p.y);
  });
}
/** Where it stands, or would. */
export function snowmanAt(s: WorldState, id: string): Pos | null { const b = own(s.buildings, id); return (b && (b.snowman?.at ?? spotFor(s, b))) ?? null; }
/** Where they work on it. */
export function snowmanSide(s: WorldState, id: string): Rect | null { const at = snowmanAt(s, id), p = at && beside(s, at); return p ? tile(p) : null; }
export function snowmanRefusal(s: WorldState, ch: Character, id: string): ActionError | null {
  const b = own(s.buildings, id); if (!s.snowmen || s.season !== 'winter') return 'invalid'; if (!b || id !== ch.homeId || b.ownerId !== ch.id) return 'bad_target';
  return !usable(s, b) || (b.snowman?.step ?? 0) >= SNOWMAN || !snowmanSide(s, id) ? 'invalid' : null;
}
export function workSnowman(s: WorldState, b: Building): { step: number } | null {
  const at = b.snowman?.at ?? spotFor(s, b); if (!at) return null; b.snowman = { step: (b.snowman?.step ?? 0) + 1, at }; return { step: b.snowman.step };
}
/** Whether there is one to look at close by already, other than their own, or somebody is making it. */
export const snowmanNear = (s: WorldState, b: Building): boolean => Object.values(s.characters).some(c => [c.current?.action, ...c.plan].some(a => { const o = a?.type === 'build' && 'snowmanId' in a && a.snowmanId !== b.id ? own(s.buildings, a.snowmanId) : undefined; return o && distance(o.pos, footprint(s.rules, b)) <= ONE_IN + 4; })) || Object.values(s.buildings).some(o => o !== b && o.snowman && distance(o.snowman.at, footprint(s.rules, b)) <= ONE_IN);
export function thaw(s: WorldState): void { if (s.snowmen) for (const id in s.buildings) delete s.buildings[id]!.snowman; }
