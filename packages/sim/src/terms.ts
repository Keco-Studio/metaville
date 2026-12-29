import type { Action, Character, Offer, WorldState } from '@metaville/shared';
import { pursesThere, remains } from './actions';
import { mayNow, unrestricted } from './costs';
import { coinsAfter } from './foresee';

/** So many of what is on offer. */
export const some = (o: Offer, qty: number): Action => ({ type: 'take_offer', offerId: o.id, qty });
const none = { quick: true };
/** What is left in the purse once they have taken, or brought, exactly this many: with the way there, the price, the fee and whatever else the laws take. Null if the law forbids that number or they cannot pay for it. `quick` leaves out what only shows when it is tried out in a copy of the town. */
export function leftFor(s: WorldState, ch: Character, o: Offer, qty: number, purses = pursesThere(s, ch, some(o, 1)), how?: { quick: boolean }): number | null {
  const a = some(o, qty), r = remains(s, ch, a, purses, x => unrestricted(s, 'take_offer') || mayNow(s, x, a)); if (r === null || how?.quick) return r;
  const after = coinsAfter(s, ch.id, a); return after === undefined ? r : after;
}
/** The most of it, up to what they want, that leaves this much. 0 if no such number does. */
export function mostWith(s: WorldState, ch: Character, o: Offer, want: number, keep = 0): number {
  const there = pursesThere(s, ch, some(o, 1));
  for (let qty = Math.min(want, o.qty); qty > 0; qty--) {
    const known = leftFor(s, ch, o, qty, there, none); if (known === null || known < keep) continue;
    const left = leftFor(s, ch, o, qty, there); if (left !== null && left >= keep) return qty;
  }
  return 0;
}
/** The numbers they could take, those that cost least first. Where nothing depends on the number, one is the least there is. */
const lots = (s: WorldState, ch: Character, o: Offer, keep: number, there: number[]): number[] => Array.from({ length: unrestricted(s, 'take_offer') ? 1 : o.qty }, (_, i) => ({ qty: i + 1, left: leftFor(s, ch, o, i + 1, there, none) }))
  .filter((x): x is { qty: number; left: number } => x.left !== null && x.left >= keep).sort((a, b) => b.left - a.left || a.qty - b.qty).map(x => x.qty);
/** Whether there is any number of it that they could pay for and are let take. */
export const anyLot = (s: WorldState, ch: Character, o: Offer, purses: number[]): boolean => lots(s, ch, o, 0, purses).length > 0;
/** The number that costs them least, where the law or a fee makes a single one impossible or dear. 0 if none leaves this much. */
export function cheapestLot(s: WorldState, ch: Character, o: Offer, keep = 0): number {
  const there = pursesThere(s, ch, some(o, 1)); return lots(s, ch, o, keep, there).find(qty => { const left = leftFor(s, ch, o, qty, there); return left !== null && left >= keep; }) ?? 0;
}
