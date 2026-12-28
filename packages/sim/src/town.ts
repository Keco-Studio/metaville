import { TICKS_PER_HOUR, dayOf, hourOf, own, type Character, type Id, type Offer, type WorldEvent, type WorldState } from '@metaville/shared';
import { canCome, mostOf } from './actions';
import { note } from './effects';
import { RULE_WORK, num, type RuleContext } from './expr';
import { countItem, destroyItem, moveCoins, moveItem } from './inventory';
import { overCounter, putBy, recentPrice, thinkAgain } from './market';
import { isNewLand } from './needs';
import { RESERVE } from './principles';
import { isThere, sellerOf, shopOf } from './shops';
import { footprint } from './path';
import { mendsWith } from './trades';

/** How much of what the town keeps back is there even for the sick, what counts as poor and as well off, and what it pays for a thing nobody has sold lately. */
/** From when until when it buys. */
export const TOWN_SHOPS = 9;
const TOWN_HOME = 20;
const LAST = 20, POOR = 15, WELL_OFF = 100, MOST = 15;
/** So much a dish has to feed to be a meal for somebody who has nothing. */
const A_MEAL = 20;
/** What is made to be eaten, and still feeds people by today's laws. */
const dishes = (s: WorldState): string[] => [...new Set(Object.values(s.rules.recipes).map(r => r.out))].filter(i => (own(s.rules.items, i)?.feeds ?? 0) >= A_MEAL);
const PIECES = 3, MENDS = 10, WORN = 90;

/** By day the town looks in at the shops every hour, since it can only buy where somebody is there to sell; but it spends no more than its share for the day, and helps nobody twice in one. */
export const townIsOut = (s: WorldState): boolean => { const h = hourOf(s.tick); return h === TOWN_SHOPS || (isNewLand(s) && h > TOWN_SHOPS && h < TOWN_HOME); };
/** On the hour, after all else that the clock brings. */
export function townShops(s: WorldState, events: WorldEvent[]): void { if (s.tick % TICKS_PER_HOUR === 0 && townIsOut(s)) townBuys({ state: s, events, args: {}, work: { left: RULE_WORK }, depth: 0 }); }
/** Each day the town spends a share of its money at the market: medicine for the ill and wounded who cannot pay, food for the poor, planks and stone for what everyone uses. */
export function townBuys(c: RuleContext): void {
  const s = c.state;
  const share = num(s.rules, 'town.spend_percent'), spare = (): number => Math.floor((Math.max(0, s.treasury - RESERVE) * share) / 100);
  // The sick come first, and for them the town goes below what it keeps back.
  const now = isNewLand(s), today = dayOf(s.tick), first = !now || s.shopping?.day !== today; if (now && first) s.shopping = { day: today, spent: 0, done: [] };
  const done = (what: string): boolean => now && s.shopping!.done.includes(what), did = (what: string, n: number): number => { if (now && n > 0) s.shopping!.done.push(what); return n; };
  let left = share > 0 ? Math.max(0, s.treasury - LAST) : 0;
  // Guests have their own purse, and are gone before they could come for anything.
  const people = Object.values(s.characters).filter(p => !p.lodged && !(now && p.visit) && p.status !== 'collapsed');
  /** Whether somebody is there to sell it now. */
  const onSale = (o: Offer): boolean => { const by = own(s.characters, o.by); return o.side === 'sell' && (!now || (!!by && sellerOf(s, o, by) !== undefined)); };
  /** What they have, and what waits for them. */
  const holds = (p: Character, item: string): number => countItem(s, { kind: 'character', id: p.id }, item) + Object.values(s.offers).reduce((n, o) => (o.side === 'kept' && o.by === p.id && o.item === item ? n + o.qty : n), 0);
  const buy = (items: string[], most: number, use: string, to?: Id): number => {
    const seller = (o: Offer): Character | undefined => own(s.characters, o.by);
    const fair = (o: Offer): boolean => o.unitPrice <= Math.max(MOST, (recentPrice(s, o.item) ?? 0) * 1.5) && o.unitPrice <= left;
    const canHave = (o: Offer): boolean => { const b = now && to ? shopOf(s, o, seller(o)!) : undefined, p = to ? s.characters[to]! : undefined; return !b || !p || isThere(s, p, b) || canCome(s, p, o, footprint(s.rules, b)); };
    // The poorest seller first: this is also how the town helps those whose trade goes badly. But there may be one healer only, and the sick cannot wait for a poorer one.
    const o = Object.values(s.offers).filter(x => items.includes(x.item) && x.by !== to && onSale(x) && (use === 'sick' || (seller(x)?.coins ?? WELL_OFF) < WELL_OFF) && fair(x))
      .sort((a, b) => seller(a)!.coins - seller(b)!.coins || a.unitPrice - b.unitPrice).find(canHave);
    if (!o) return 0;
    const qty = Math.min(most, o.qty, Math.floor(left / Math.max(1, o.unitPrice))), total = qty * o.unitPrice, held = { kind: 'offer' as const, id: o.id }, shop = now ? shopOf(s, o, seller(o)!) : undefined, keeper = shop && sellerOf(s, o, seller(o)!);
    // Nobody carries it across the town: whoever is not at that counter comes for it.
    const stays = shop && to && !isThere(s, s.characters[to]!, shop) ? shop.id : undefined;
    if (now && to && !stays) thinkAgain(s, s.characters[to]!, o.item);
    if (to) moveItem(s, held, stays ? putBy(s, to, o.item, qty, o.unitPrice, stays) : { kind: 'character', id: to }, o.item, qty); else destroyItem(s, held, o.item, qty);
    moveCoins(s, { kind: 'treasury' }, { kind: 'character', id: o.by }, total);
    o.qty -= qty; o.sold = (o.sold ?? 0) + qty; left -= total;
    if (o.qty === 0) delete s.offers[o.id];
    note({ ...c, actorId: o.by, ...(to ? { targetId: to } : {}) }, 'town_bought', { item: o.item, qty, total, use, ...(stays ? { kept: 1 } : {}), ...(shop ? overCounter(s, o, shop, keeper, total) : {}) });
    return qty;
  };
  // Asked anew for each: the cheapest may have gone to the one before.
  // Whoever can get there and pay for it, with all that the laws take, buys their own.
  const canBuy = (p: Character): boolean => Object.values(s.offers).some(o => o.item === 'medicine' && o.by !== p.id && onSale(o) && (now ? mostOf(s, p, 1, qty => ({ type: 'take_offer', offerId: o.id, qty })) > 0 : p.coins >= o.unitPrice));
  for (const p of people) if ((p.illUntil ?? p.hurtUntil) !== undefined && holds(p, 'medicine') === 0 && !done('sick ' + p.id) && !canBuy(p)) did('sick ' + p.id, buy(['medicine'], 1, 'sick', p.id));
  // The share is what the law says now, of what there would be had nothing been spent today.
  const gone = now ? s.shopping!.spent : 0; left = now ? Math.max(0, Math.min(s.treasury - RESERVE, Math.floor((Math.max(0, s.treasury + gone - RESERVE) * share) / 100) - gone)) : spare(); const before = left; const food = dishes(s);
  for (const p of people.filter(x => x.coins < POOR).sort((a, b) => a.needs.fed - b.needs.fed)) if (!food.some(i => holds(p, i) > 0) && !done('poor ' + p.id)) did('poor ' + p.id, buy(food, 1, 'poor', p.id));
  const worst = Object.values(s.buildings).filter(b => b.ownerId === null && b.condition < WORN).sort((a, b) => a.condition - b.condition)[0];
  if (worst && !done('repair')) worst.condition = Math.min(100, worst.condition + MENDS * did('repair', buy(mendsWith(s, worst), Math.min(PIECES, Math.ceil((100 - worst.condition) / MENDS)), 'repair')));
  if (now) s.shopping!.spent += before - left;
}
