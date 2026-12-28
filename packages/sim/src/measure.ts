import { TICKS_PER_DAY, type Character, type WorldState } from '@metaville/shared';
import { recentPrice } from './market';

/** One moment of the town in numbers. Needs are averages from 0 to 100. */
export type Measures = {
  tick: number; people: number; collapsed: number; fed: number; energy: number; health: number;
  coins: number; treasury: number;
  /** 0 when everyone has the same number of coins, near 1 when one person has them all. */
  gini: number;
  /** Ill or wounded. Numbers kept from before this was counted lack it. */
  unwell?: number;
  /** In the last in-game day. */
  sales: number;
  prices: Record<string, number>;
  /** Everything people own, including what they have up for sale. */
  stocks: Record<string, number>;
};

export function giniOf(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b), total = sorted.reduce((a, b) => a + b, 0), n = sorted.length;
  return total === 0 ? 0 : sorted.reduce((sum, x, i) => sum + (2 * (i + 1) - n - 1) * x, 0) / (n * total);
}

const round = (n: number): number => Math.round(n * 1000) / 1000;

export const unwell = (c: Character): boolean => c.illUntil !== undefined || c.hurtUntil !== undefined;

/** How much of something can be had: for sale, or in the hands of somebody who is here and could give it. */
export const inTown = (s: WorldState, item: string): number => [...Object.values(s.characters).filter(c => !c.lodged && c.status !== 'collapsed'), ...Object.values(s.offers)].flatMap(h => h.items).reduce((n, i) => n + (i.item === item ? i.qty : 0), 0);
export const doses = (s: WorldState): number => inTown(s, 'medicine');

export function measure(s: WorldState): Measures {
  // Whoever is lodged cannot go hungry, and would make the town look better or worse off than it is.
  const all = Object.values(s.characters), up = all.filter(c => !c.lodged), mean = (of: 'fed' | 'energy' | 'health'): number => (up.length ? round(up.reduce((n, c) => n + c.needs[of], 0) / up.length) : 0);
  const stocks: Record<string, number> = {}, prices: Record<string, number> = {};
  for (const h of [...all, ...Object.values(s.offers)]) for (const k of h.items) stocks[k.item] = (stocks[k.item] ?? 0) + k.qty;
  for (const item of Object.keys(s.rules.items)) { const p = recentPrice(s, item); if (p !== null) prices[item] = round(p); }
  return {
    tick: s.tick, people: all.length, collapsed: all.filter(c => c.status === 'collapsed').length,
    fed: mean('fed'), energy: mean('energy'), health: mean('health'), coins: s.ledger.coins, treasury: s.treasury,
    unwell: up.filter(unwell).length, gini: round(giniOf(all.map(c => c.coins))), sales: s.sales.filter(x => x.tick > s.tick - TICKS_PER_DAY).length, prices, stocks,
  };
}
