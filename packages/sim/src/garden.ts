import { TICKS_PER_DAY, own, type ActionError, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { countItem, destroyItem } from './inventory';
import { bedsClear, holderOf } from './kinds';
import { distance, footprint, inField, isRoad, type Rect } from './path';
import { roadComing } from './roads';
import { fieldRect } from './plan';

/** Dug, sown, green, and in full growth: from then on it is only looked after. */
export const GROWN = 4;
/** What is sown in it. */
export const SEED = 'berries';
/** How long somebody is busy there. */
export const GARDEN_TICKS = 900;
type Garden = NonNullable<Building['garden']>;
export const gardenRect = (g: Pick<Garden, 'at'>): Rect => ({ x: g.at.x, y: g.at.y, w: 3, h: 2 });
const meet = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The ground a building takes, with a step all round it where people come to work or to trade. */
function roomFor(s: WorldState, b: Building): Rect { const r = footprint(s.rules, b); return s.clearDoors && !['house', 'hut'].includes(b.kind) ? { x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 } : r; }
/** Open grass that nothing else stands or grows on. */
function free(s: WorldState, home: Building, at: Pos): boolean {
  const r = gardenRect({ at });
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (x < 0 || y < 0 || x >= s.width || y >= s.height || s.terrain[y * s.width + x] !== 'grass' || (bedsClear(s) && isRoad(s, y * s.width + x))) return false;
  if (bedsClear(s) && roadComing(s, r)) return false;
  for (const id in s.buildings) { const b = s.buildings[id]!; if (meet(r, roomFor(s, b)) || (b !== home && b.garden && meet(r, gardenRect(b.garden)))) return false; }
  for (const id in s.nodes) { const n = s.nodes[id]!; if (n.kind === 'field' ? meet(r, fieldRect(n.pos)) : distance(n.pos, r) === 0) return false; }
  return true;
}
/** Their garden, unless a road or a building has taken the ground since. */
export const gardenOf = (s: WorldState, b: Building): Garden | undefined => (b.garden && free(s, b, b.garden.at) ? b.garden : undefined);
export const inBed = (s: WorldState, p: Pos): boolean => { for (const id in s.buildings) { const b = s.buildings[id]!; if (b.garden && distance(p, gardenRect(b.garden)) === 0 && gardenOf(s, b)) return true; } return false; };
/** Where a snowman stands. */
const bySnow = (s: WorldState, p: Pos): boolean => { for (const id in s.buildings) { const at = s.buildings[id]!.snowman?.at; if (at && at.x === p.x && at.y === p.y) return true; } return false; };
/** Where something is growing, so that nobody stands about there. */
export const isPlanted = (s: WorldState, p: Pos): boolean => inField(s, p) || (!!s.offBeds && inBed(s, p)) || (s.season === 'winter' && bySnow(s, p));
/** Beside the house, or before it with room to walk. */
function spotFor(s: WorldState, b: Building): Pos | undefined {
  const r = footprint(s.rules, b);
  return [[r.x + r.w + 1, r.y + 1], [r.x - 4, r.y + 1], [r.x + 1, r.y + r.h + 2], [r.x + r.w + 1, r.y - 1], [r.x - 4, r.y - 1]].map(([x, y]) => ({ x: x!, y: y! })).find(p => free(s, b, p));
}
/** Where they would work in it. */
export function gardenAt(s: WorldState, id: string): Rect | null { const b = own(s.buildings, id), at = b && (gardenOf(s, b)?.at ?? spotFor(s, b)); return at ? gardenRect({ at }) : null; }
const day = (tick: number): number => Math.floor(tick / TICKS_PER_DAY);

export function gardenRefusal(s: WorldState, ch: Character, id: string): ActionError | null {
  const b = own(s.buildings, id); if (!b || id !== ch.homeId || b.ownerId !== ch.id) return 'bad_target';
  if (!s.ownGardens || b.kind !== 'house' || b.site || b.condition <= 0 || (s.snowmen && s.season === 'winter')) return 'invalid';
  const g = gardenOf(s, b); if (!g) return spotFor(s, b) ? null : 'invalid';
  // What was done today has to grow first.
  return day(g.tick) >= day(s.tick) ? 'invalid' : g.step === 1 && countItem(s, holderOf(ch), SEED) === 0 ? 'no_item' : null;
}
/** One piece of work in it. Says how far it is now. */
export function workGarden(s: WorldState, ch: Character, b: Building): number {
  const g = gardenOf(s, b); if (!g) { b.garden = { step: 1, at: spotFor(s, b)!, tick: s.tick }; return 1; }
  if (g.step === 1) destroyItem(s, holderOf(ch), SEED, 1);
  g.step = Math.min(GROWN, g.step + 1); g.tick = s.tick; return g.step;
}
/** What the next piece of work there is. */
export const gardenWork = (s: WorldState, b: Building): 'dig' | 'sow' | 'tend' => { const g = gardenOf(s, b); return !g ? 'dig' : g.step === 1 ? 'sow' : 'tend'; };
/** Beds whose ground has been taken are gone for good. Looked at when something is marked out or laid. */
export function clearBeds(s: WorldState): void { if (bedsClear(s)) for (const id in s.buildings) { const b = s.buildings[id]!; if (b.garden && !free(s, b, b.garden.at)) delete b.garden; } }
/** For a town from before gardens were dug by hand: its houses were shown with one, so they have it. */
export function useGardens(s: WorldState): void {
  if (s.ownGardens) return clearBeds(s);
  if (own(s.rules.buildings, 'hut') === undefined) return;
  s.ownGardens = true;
  for (const b of Object.values(s.buildings)) { const at = b.kind === 'house' && !b.site && !b.garden ? spotFor(s, b) : undefined; if (at) b.garden = { step: GROWN, at, tick: s.tick }; }
}
