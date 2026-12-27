import { own, type Character, type Id, type Offer, type WorldState } from '@metaville/shared';
import { note } from './effects';
import { num, type RuleContext } from './expr';
import { countItem, destroyItem, moveCoins, moveItem } from './inventory';
import { recentPrice } from './market';

/** What the town never spends, what counts as poor and as well off, and what it pays for a thing nobody has sold lately. */
const RESERVE = 100, POOR = 15, WELL_OFF = 100, MOST = 15;
const CARE = 2, PLANKS = 3, MENDS = 10, WORN = 90;

/** Each morning the town spends a share of its money at the market: medicine for the ill, food for the poor, planks for what everyone uses, and medicine to keep at home. */
export function townBuys(c: RuleContext): void {
  const s = c.state;
  let left = Math.floor((Math.max(0, s.treasury - RESERVE) * num(s.rules, 'town.spend_percent')) / 100);
  const people = Object.values(s.characters).filter(p => !p.lodged && p.status !== 'collapsed');
  const holds = (p: Character, item: string): number => countItem(s, { kind: 'character', id: p.id }, item);
  const buy = (items: string[], most: number, use: string, to?: Id): number => {
    const seller = (o: Offer): Character | undefined => own(s.characters, o.by);
    const fair = (o: Offer): boolean => o.unitPrice <= Math.max(MOST, (recentPrice(s, o.item) ?? 0) * 1.5) && o.unitPrice <= left;
    // The poorest seller first: this is also how the town helps those whose trade goes badly.
    const o = Object.values(s.offers).filter(x => x.side === 'sell' && items.includes(x.item) && x.by !== to && (seller(x)?.coins ?? WELL_OFF) < WELL_OFF && fair(x))
      .sort((a, b) => seller(a)!.coins - seller(b)!.coins || a.unitPrice - b.unitPrice)[0];
    if (!o) return 0;
    const qty = Math.min(most, o.qty, Math.floor(left / Math.max(1, o.unitPrice))), total = qty * o.unitPrice, held = { kind: 'offer' as const, id: o.id };
    if (to) moveItem(s, held, { kind: 'character', id: to }, o.item, qty); else destroyItem(s, held, o.item, qty);
    moveCoins(s, { kind: 'treasury' }, { kind: 'character', id: o.by }, total);
    o.qty -= qty; left -= total;
    if (o.qty === 0) delete s.offers[o.id];
    note({ ...c, actorId: o.by, ...(to ? { targetId: to } : {}) }, 'town_bought', { item: o.item, qty, total, use });
    return qty;
  };
  for (const p of people) if (p.illUntil !== undefined && holds(p, 'medicine') === 0) buy(['medicine'], 1, 'sick', p.id);
  for (const p of people.filter(x => x.coins < POOR).sort((a, b) => a.needs.fed - b.needs.fed)) if (holds(p, 'bread') + holds(p, 'meal') === 0) buy(['bread', 'meal'], 1, 'poor', p.id);
  const worst = Object.values(s.buildings).filter(b => b.ownerId === null && b.condition < WORN).sort((a, b) => a.condition - b.condition)[0];
  if (worst) worst.condition = Math.min(100, worst.condition + MENDS * buy(['plank'], Math.min(PLANKS, Math.ceil((100 - worst.condition) / MENDS)), 'repair'));
  // Few are ill on any one day. A healer who sold only to them had one customer in two days.
  let care = CARE;
  for (const p of [...people].sort((a, b) => a.coins - b.coins)) if (care > 0 && holds(p, 'medicine') === 0) care -= buy(['medicine'], 1, 'care', p.id);
}
