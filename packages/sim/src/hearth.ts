import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, own, type Action, type Building, type Character, type WorldState } from '@metaville/shared';
import { countItem, destroyItem } from './inventory';
import { frontReach, holderOf } from './kinds';
import { isNewLand } from './needs';
import { distance, footprint } from './path';

/** What burns at home, and the hour the fire goes out. */
export const FUEL = 'wood';
const OUT = 5;
/** In a home without a fire people catch colds this many times as often. */
export const COLD_HEARTH = 2;

const homeOf = (s: WorldState, ch: Character): Building | undefined => { const b = own(s.buildings, ch.homeId); return b && !b.site && isNewLand(s) ? b : undefined; };
/** Food that takes no workshop, but a fire. */
export const needsFire = (s: WorldState, recipe: string): boolean => { const r = own(s.rules.recipes, recipe); return !!s.homeFires && !!r && !r.building && !!own(s.rules.items, r.out)?.feeds; };
/** The home whose fire they make this over. Whoever has no home, or may not walk there, lays a fire where they are. A few twigs do for a loaf: the logs are for the nights. */
export const cooksAt = (s: WorldState, ch: Character, a: { recipe: string }): Building | undefined => (needsFire(s, a.recipe) && s.rules.actions.move.enabled && !(ch.current?.anywhere && ch.current.action === a) ? homeOf(s, ch) : undefined);
/** The same, once they stand before it. A home may have become theirs while they were at it somewhere else. */
export function atHearth(s: WorldState, ch: Character, a: { recipe: string }): Building | undefined {
  const b = cooksAt(s, ch, a), r = b && frontReach(s, b.id); return r && distance(ch.pos, r.rect) <= r.range ? b : undefined;
}
/** What takes no workshop is made in none, whichever building was named with it. */
export const byHand = <T extends Action>(s: WorldState, a: T): T => (s.homeFires && a.type === 'craft' && a.targetId !== null && own(s.rules.recipes, a.recipe)?.building === null ? { ...a, targetId: null } : a);
/** From here on food is made at home. For a town saved before that, once its past has been replayed as it was. What is being made is finished where it is; what was only planned is let go, for nobody agreed to the walk home. */
export function useHomeFires(s: WorldState): void {
  if (s.homeFires || !isNewLand(s)) return;
  s.homeFires = true;
  const food = (a: Action): boolean => a.type === 'craft' && needsFire(s, a.recipe);
  for (const c of Object.values(s.characters)) {
    if (c.current && food(c.current.action)) { if (c.current.phase === 'doing') c.current.anywhere = true; else c.current = null; }
    c.plan = c.plan.filter(a => !food(a)).map(a => byHand(s, a));
  }
}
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
