import { own, type Building, type Character, type WorldState } from '@metaville/shared';
import { countItem, destroyItem } from './inventory';
import { holderOf } from './kinds';

// Whatever people build begins as marked ground and goes up a step at a time, from what is carried there.

/** Foundation, frame, walls, roof, and the last touches. */
export const SITE_STEPS = 5;
const costOf = (s: WorldState, b: Building): [string, number][] => Object.entries(own(s.rules.buildings, b.kind)?.cost ?? {});
/** What still has to be brought. */
export const missing = (s: WorldState, b: Building): [string, number][] =>
  costOf(s, b).map(([i, n]): [string, number] => [i, n - (own(b.site?.has ?? {}, i) ?? 0)]).filter(([, n]) => n > 0);
/** Whether enough is there for the next step, with what they carry. */
function ready(s: WorldState, b: Building, by?: Character): boolean {
  const cost = costOf(s, b), all = cost.reduce((t, [, n]) => t + n, 0);
  const there = cost.reduce((t, [i, n]) => t + Math.min(n, (own(b.site!.has, i) ?? 0) + (by ? countItem(s, holderOf(by), i) : 0)), 0);
  return there >= Math.ceil((all * (b.site!.step + 1)) / SITE_STEPS);
}
/** Whether they can do anything there: bring something, or go on with what is there. */
export const canWorkOn = (s: WorldState, b: Building, by: Character): boolean => ready(s, b) || missing(s, b).some(([i]) => countItem(s, holderOf(by), i) > 0);

/** Puts down what they carry for it, and does the next step if there is enough. */
export function workOn(s: WorldState, b: Building, by: Character): { brought: number; stepped: boolean } {
  let brought = 0;
  for (const [i, n] of missing(s, b)) {
    const qty = Math.min(n, countItem(s, holderOf(by), i));
    if (qty === 0) continue;
    destroyItem(s, holderOf(by), i, qty); b.site!.has[i] = (own(b.site!.has, i) ?? 0) + qty; brought += qty;
  }
  const stepped = ready(s, b);
  if (stepped) b.site!.step++;
  return { brought, stepped };
}
