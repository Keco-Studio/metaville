import type { Action, Character, Offer, WorldState } from '@metaville/shared';
import { plain, pursesThere, remains } from './actions';
import { mayNow, unrestricted } from './costs';
import { coinsAfter, moreToPay } from './foresee';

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
const lots = (s: WorldState, ch: Character, o: Offer, keep: number, there: number[]): number[] => Array.from({ length: (s.trueLots ? plain(s, ch, some(o, 1)) : unrestricted(s, 'take_offer')) ? 1 : o.qty }, (_, i) => ({ qty: i + 1, left: leftFor(s, ch, o, i + 1, there, none) }))
  .filter((x): x is { qty: number; left: number } => x.left !== null && x.left >= keep).sort((a, b) => b.left - a.left || a.qty - b.qty).map(x => x.qty);
/** Whether there is any number of it that they could pay for and are let take. */
export const anyLot = (s: WorldState, ch: Character, o: Offer, purses: number[]): boolean => lots(s, ch, o, 0, purses).length > 0;
/** The number that costs them least, where the law or a fee makes a single one impossible or dear. 0 if none leaves this much. */
export function cheapestLot(s: WorldState, ch: Character, o: Offer, keep = 0): number {
  const there = pursesThere(s, ch, some(o, 1));
  // What a law takes only at the sale does not show at first sight: so each number is tried.
  if (s.trueLots && moreToPay(s, some(o, 1), ch.id)) { let best = 0, most = -1; for (let qty = 1; qty <= o.qty; qty++) { const left = leftFor(s, ch, o, qty, there); if (left !== null && left >= keep && left > most) { best = qty; most = left; } } return best; }
  return lots(s, ch, o, keep, there).find(qty => { const left = leftFor(s, ch, o, qty, there); return left !== null && left >= keep; }) ?? 0;
}
/** Which lot to fetch first of so many, if each lot costs something and the purse has to last: the largest after which the rest can still be paid for. If all of it is too much, as many as they can pay for, and rather so that the rest can go another time. 0 if there is no lot for them. */
export function inTurn(total: number, coins: number, cost: (qty: number) => number | null): number {
  const lots = Array.from({ length: total }, (_, i) => ({ qty: i + 1, cost: cost(i + 1) })).filter((x): x is { qty: number; cost: number } => x.cost !== null), least = [0], can = (n: number): boolean => least[n]! <= coins;
  for (let n = 1; n <= total; n++) least[n] = Math.min(Infinity, ...lots.filter(x => x.qty <= n).map(x => x.cost + least[n - x.qty]!));
  const some = Array.from({ length: total }, (_, i) => total - i).filter(can), aim = some.find(n => least[total - n]! < Infinity) ?? some[0]; if (aim === undefined) return 0;
  return lots.filter(x => x.qty <= aim && x.cost + least[aim - x.qty]! <= coins).at(-1)?.qty ?? 0;
}
/** What has to go in lots of which only some are any good: the largest for now that leaves a rest which can go as well. If no way uses all of it up, the largest there is; 0 if there is none. */
export function split(total: number, most: number, good: (qty: number) => boolean): number {
  const fit = Array.from({ length: total }, (_, i) => i + 1).filter(good), ends = [true]; for (let n = 1; n <= total; n++) ends[n] = fit.some(q => q <= n && ends[n - q]);
  const now = fit.filter(q => q <= most).reverse(); return now.find(q => ends[total - q]) ?? now[0] ?? 0;
}
