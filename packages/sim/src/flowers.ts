import { TICKS_PER_DAY, own, type ActionError, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { nearHouses } from './beasts';
import { isPlanted } from './garden';
import { usable } from './kinds';
import { distance, footprint, isRoad, isWalkable } from './path';

/** So many clumps stand before a house. From then on they are only watered. */
export const CLUMPS = 5;
/** How far from home they go for them. */
const FAR = 30;
/** Where flowers grow wild: in any grass, but not right by a house. */
const isMeadow = (s: WorldState, p: Pos): boolean => { const i = p.y * s.width + p.x; return ['grass', 'tall_grass'].includes(s.terrain[i]!) && !isRoad(s, i) && !isPlanted(s, p) && Object.values(s.buildings).every(b => distance(p, footprint(s.rules, b)) > 2); };
const day = (tick: number): number => Math.floor(tick / TICKS_PER_DAY);

/** Which piece of work comes next: a clump is dug up in the meadow, planted at home, and all of them watered. */
export const flowerWork = (ch: Pick<Character, 'posy'>, b: Pick<Building, 'flowers'>): 'dig' | 'plant' | 'water' => ((b.flowers?.n ?? 0) >= CLUMPS ? 'water' : ch.posy ? 'plant' : 'dig');
export const FLOWER_TICKS = { dig: 500, plant: 700, water: 500 };
export function flowerRefusal(s: WorldState, ch: Character, id: string): ActionError | null {
  const b = own(s.buildings, id); if (!s.posies) return 'invalid'; if (!b || id !== ch.homeId || b.ownerId !== ch.id) return 'bad_target';
  if (b.kind !== 'house' || !usable(s, b) || s.season === 'winter') return 'invalid';
  // Once a day is enough, and what was planted today has had its water.
  if (b.flowers && day(b.flowers.tick) >= day(s.tick)) return 'invalid';
  return flowerWork(ch, b) === 'dig' && !isMeadow(s, ch.pos) ? 'bad_target' : null;
}
/** Does it, and says what was done and how many stand there now. */
export function workFlowers(s: WorldState, ch: Character, b: Building): { what: 'dig' | 'plant' | 'water'; n: number } {
  const what = flowerWork(ch, b), n = b.flowers?.n ?? 0; if (what === 'dig') { ch.posy = true; return { what, n }; }
  delete ch.posy; b.flowers = { n: what === 'plant' ? n + 1 : n, tick: s.tick }; return { what, n: b.flowers.n };
}
/** The nearest place to go to for some, no further out than beasts keep away from. */
export function meadowNear(s: WorldState, from: Pos): Pos | undefined {
  for (let d = 1; d <= FAR; d++) for (let y = from.y - d; y <= from.y + d; y++) for (let x = from.x - d; x <= from.x + d; x += Math.abs(y - from.y) === d ? 1 : 2 * d) {
    const p = { x, y }; if (x >= 0 && y >= 0 && x < s.width && y < s.height && isWalkable(s, p) && nearHouses(s, p) && isMeadow(s, p)) return p;
  }
  return undefined;
}
/** The frost takes them, those in the hand as well. */
export function frost(s: WorldState): void { if (!s.posies) return; for (const b of Object.values(s.buildings)) delete b.flowers; for (const c of Object.values(s.characters)) delete c.posy; }
