import { type Action, type Character, type Pos, type WorldState } from '@metaville/shared';
import { isPlanted } from './garden';
import type { Reach } from './kinds';
import { distance, isTucked, isWalkable, pathTo, tile } from './path';
import { atInn, isWet, shelterOf } from './shelter';

/** How far somebody moves over for another. */
const OVER = 2;
/** What people stay in one place for, in the open. In a workshop or at an inn they are seen in the room. */
const stays = (a: Action): boolean => a.type === 'gather' || (a.type === 'wait' && !a.skittles && !a.flute) || (a.type === 'craft' && a.targetId === null);
/** The way to a free spot beside this one, if somebody is busy here already. Whatever they came to do can be done there too. */
export function moveOver(s: WorldState, ch: Character, a: Action, reach: Reach | null): Pos[] | null {
  const walk = s.rules.actions.move;
  if (!s.elbowRoom || ch.driver === 'human' || !stays(a) || !walk.enabled || walk.requires !== true || walk.coins !== 0 || walk.effects.length > 0) return null;
  const others = Object.values(s.characters).filter(c => c !== ch && c.status === 'awake' && !c.lodged);
  if (!others.some(c => c.current?.phase === 'doing' && c.pos.x === ch.pos.x && c.pos.y === ch.pos.y) || atInn(s, ch.pos) || (isWet(s) && shelterOf(s, ch))) return null;
  // Not where somebody stands, nor where somebody is about to.
  const taken = new Set(others.flatMap(c => [c.pos, ...(c.current?.path.slice(-1) ?? [])]).map(p => p.y * s.width + p.x)), spots: Pos[] = [];
  for (let y = ch.pos.y - OVER; y <= ch.pos.y + OVER; y++) for (let x = ch.pos.x - OVER; x <= ch.pos.x + OVER; x++) {
    const p = { x, y }; if (isWalkable(s, p) && !taken.has(y * s.width + x) && (!reach || distance(p, reach.rect) <= reach.range) && (!isPlanted(s, p) || isPlanted(s, ch.pos)) && !atInn(s, p) && !isTucked(s, p)) spots.push(p);
  }
  const far = (p: Pos): number => Math.abs(p.x - ch.pos.x) + Math.abs(p.y - ch.pos.y);
  for (const p of spots.sort((p, q) => far(p) - far(q))) { const path = pathTo(s, ch.pos, tile(p), 0); if (path && path.length > 0 && path.length <= 2 * OVER) return path; }
  return null;
}
