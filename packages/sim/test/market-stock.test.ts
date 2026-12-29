import type { Offer } from '@metaville/shared';
import { expect, test } from 'vitest';
import { createWorld, marketStock } from '../src/index';

test('what lies on the counters is what is for sale at the market, and no more', () => {
  const s = createWorld(1, 11, 'settled'), [a, b] = Object.keys(s.characters) as [string, string], market = Object.values(s.buildings).find(x => x.kind === 'market')!; s.offers = {}; expect(marketStock(s)).toEqual({});
  const put = (id: string, by: string, side: Offer['side'], item: string, qty: number): void => { s.offers[id] = { id, by, side, item, qty, unitPrice: 1, items: [], coins: 0, postedTick: 0, expiresTick: 1e9 }; };
  put('o1', a, 'sell', 'fish', 3); put('o2', b, 'sell', 'fish', 2); put('o3', a, 'sell', 'grain', 8); put('o4', b, 'buy', 'tool', 1); put('o5', b, 'kept', 'bread', 4);
  expect(marketStock(s)).toEqual({ [market.id]: [{ item: 'grain', qty: 8 }, { item: 'fish', qty: 5 }] });
});
test('in a settled town every market shows what is for sale, wherever the seller stands, for it can be bought at any of them', () => {
  const s = createWorld(1, 11, 'settled'), [a] = Object.keys(s.characters) as [string], first = Object.values(s.buildings).find(x => x.kind === 'market')!; s.offers = {};
  s.buildings.b900 = { ...structuredClone(first), id: 'b900', pos: { x: 2, y: 2 } }; s.buildings.b901 = { ...structuredClone(first), id: 'b901', pos: { x: 2, y: 9 }, site: { step: 1, has: {}, builder: null } as never };
  s.offers.o1 = { id: 'o1', by: a, side: 'sell', item: 'fish', qty: 5, unitPrice: 1, items: [], coins: 0, postedTick: 0, expiresTick: 1e6 };
  const all = { [first.id]: [{ item: 'fish', qty: 5 }], b900: [{ item: 'fish', qty: 5 }] }; expect(marketStock(s)).toEqual(all); s.characters[a]!.pos = { x: 3, y: 5 }; expect(marketStock(s)).toEqual(all);
});
