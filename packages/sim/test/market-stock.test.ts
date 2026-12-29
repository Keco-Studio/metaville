import type { Offer } from '@metaville/shared';
import { expect, test } from 'vitest';
import { createWorld, marketStock } from '../src/index';

test('what lies on the counters is what is for sale at the market, and no more', () => {
  const s = createWorld(1, 11, 'settled'), [a, b] = Object.keys(s.characters) as [string, string], market = Object.values(s.buildings).find(x => x.kind === 'market')!; s.offers = {}; expect(marketStock(s)).toEqual({});
  const put = (id: string, by: string, side: Offer['side'], item: string, qty: number): void => { s.offers[id] = { id, by, side, item, qty, unitPrice: 1, items: [], coins: 0, postedTick: 0, expiresTick: 1e9 }; };
  put('o1', a, 'sell', 'fish', 3); put('o2', b, 'sell', 'fish', 2); put('o3', a, 'sell', 'grain', 8); put('o4', b, 'buy', 'tool', 1); put('o5', b, 'kept', 'bread', 4);
  expect(marketStock(s)).toEqual({ [market.id]: [{ item: 'grain', qty: 8 }, { item: 'fish', qty: 5 }] });
});
