import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, own, type Building, type Character, type WorldState } from '@metaville/shared';
import { countItem, destroyItem } from './inventory';
import { holderOf } from './kinds';
import { isNewLand } from './needs';
import { distance, footprint } from './path';

/** What burns at home, and the hour the fire goes out. */
export const FUEL = 'wood';
const OUT = 5;
/** In a home without a fire people catch colds this many times as often. */
export const COLD_HEARTH = 2;

const homeOf = (s: WorldState, ch: Character): Building | undefined => { const b = own(s.buildings, ch.homeId); return b && !b.site && isNewLand(s) ? b : undefined; };
export const isLit = (b: Building): boolean => b.fire !== undefined;
/** Somebody who has a home and no wood for the fire tonight. */
export const lacksFuel = (s: WorldState, ch: Character): boolean => { const b = homeOf(s, ch); return !!b && !isLit(b) && countItem(s, holderOf(ch), FUEL) === 0; };
/** Whoever goes to bed at home puts a log on first, if they have one. It lasts the night. */
export function stoke(s: WorldState, ch: Character): void {
  const h = hourOf(s.tick), b = ch.status === 'asleep' && (h >= 21 || h < OUT) ? homeOf(s, ch) : undefined;
  if (!b || isLit(b) || distance(ch.pos, footprint(s.rules, b)) > 1 || !destroyItem(s, holderOf(ch), FUEL, 1)) return;
  const dawn = s.tick - (s.tick % TICKS_PER_DAY) + OUT * TICKS_PER_HOUR; b.fire = dawn > s.tick ? dawn : dawn + TICKS_PER_DAY;
}
/** At dawn, after it has kept them warm. */
export function burnOut(s: WorldState): void { for (const b of Object.values(s.buildings)) if (b.fire !== undefined && b.fire <= s.tick) delete b.fire; }
/** How much worse the night was without one. */
export const chill = (s: WorldState, ch: Character): number => { const b = homeOf(s, ch); return b && !isLit(b) ? COLD_HEARTH : 1; };
