import { own, type Character, type Id, type Offer, type WorldState } from '@metaville/shared';
import { note } from './effects';
import { num, type RuleContext } from './expr';
import { countItem, destroyItem, moveCoins, moveItem } from './inventory';
import { recentPrice } from './market';
import { mendsWith } from './trades';

/** What the town keeps back, how much of that even for the sick, what counts as poor and as well off, and what it pays for a thing nobody has sold lately. */
export const RESERVE = 100;
const LAST = 20, POOR = 15, WELL_OFF = 100, MOST = 15;
/** So much a dish has to feed to be a meal for somebody who has nothing. */
const A_MEAL = 20;
/** What is made to be eaten, and still feeds people by today's laws. */
const dishes = (s: WorldState): string[] => [...new Set(Object.values(s.rules.recipes).map(r => r.out))].filter(i => (own(s.rules.items, i)?.feeds ?? 0) >= A_MEAL);
const PIECES = 3, MENDS = 10, WORN = 90;

/** Each morning the town spends a share of its money at the market: medicine for the ill and wounded who cannot pay, food for the poor, planks and stone for what everyone uses. */
export function townBuys(c: RuleContext): void {
  const s = c.state;
  const share = num(s.rules, 'town.spend_percent'), spare = (): number => Math.floor((Math.max(0, s.treasury - RESERVE) * share) / 100);
  // The sick come first, and for them the town goes below what it keeps back.
  let left = share > 0 ? Math.max(0, s.treasury - LAST) : 0;
  const people = Object.values(s.characters).filter(p => !p.lodged && p.status !== 'collapsed');
  const holds = (p: Character, item: string): number => countItem(s, { kind: 'character', id: p.id }, item);
  const buy = (items: string[], most: number, use: string, to?: Id): number => {
    const seller = (o: Offer): Character | undefined => own(s.characters, o.by);
    const fair = (o: Offer): boolean => o.unitPrice <= Math.max(MOST, (recentPrice(s, o.item) ?? 0) * 1.5) && o.unitPrice <= left;
    // The poorest seller first: this is also how the town helps those whose trade goes badly. But there may be one healer only, and the sick cannot wait for a poorer one.
    const o = Object.values(s.offers).filter(x => x.side === 'sell' && items.includes(x.item) && x.by !== to && (use === 'sick' || (seller(x)?.coins ?? WELL_OFF) < WELL_OFF) && fair(x))
      .sort((a, b) => seller(a)!.coins - seller(b)!.coins || a.unitPrice - b.unitPrice)[0];
    if (!o) return 0;
    const qty = Math.min(most, o.qty, Math.floor(left / Math.max(1, o.unitPrice))), total = qty * o.unitPrice, held = { kind: 'offer' as const, id: o.id };
    if (to) moveItem(s, held, { kind: 'character', id: to }, o.item, qty); else destroyItem(s, held, o.item, qty);
    moveCoins(s, { kind: 'treasury' }, { kind: 'character', id: o.by }, total);
    o.qty -= qty; o.sold = (o.sold ?? 0) + qty; left -= total;
    if (o.qty === 0) delete s.offers[o.id];
    note({ ...c, actorId: o.by, ...(to ? { targetId: to } : {}) }, 'town_bought', { item: o.item, qty, total, use });
    return qty;
  };
  // Asked anew for each: the cheapest may have gone to the one before.
  const costs = (p: Character): number => Math.min(...Object.values(s.offers).filter(o => o.side === 'sell' && o.item === 'medicine' && o.by !== p.id).map(o => o.unitPrice));
  for (const p of people) if ((p.illUntil ?? p.hurtUntil) !== undefined && p.coins < costs(p) && holds(p, 'medicine') === 0) buy(['medicine'], 1, 'sick', p.id);
  left = spare(); const food = dishes(s);
  for (const p of people.filter(x => x.coins < POOR).sort((a, b) => a.needs.fed - b.needs.fed)) if (!food.some(i => holds(p, i) > 0)) buy(food, 1, 'poor', p.id);
  const worst = Object.values(s.buildings).filter(b => b.ownerId === null && b.condition < WORN).sort((a, b) => a.condition - b.condition)[0];
  if (worst) worst.condition = Math.min(100, worst.condition + MENDS * buy(mendsWith(s, worst), Math.min(PIECES, Math.ceil((100 - worst.condition) / MENDS)), 'repair'));
}
