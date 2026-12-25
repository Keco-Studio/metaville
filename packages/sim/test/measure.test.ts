import { expect, test } from 'vitest';
import { applyTick, createItem, createWorld, giniOf, measure } from '../src/index';
import { marketWorld, testWorld } from './helpers';

test('the town in numbers', () => {
  const s = marketWorld(); s.tick = 100_000; s.characters.c1!.status = 'collapsed'; s.characters.c1!.needs = { fed: 10, energy: 40, health: 0 }; s.treasury = 7; s.ledger.coins += 7;
  createItem(s, { kind: 'character', id: 'c2' }, 'bread', 3);
  s.offers.o1 = { id: 'o1', by: 'c3', side: 'sell', item: 'bread', qty: 2, unitPrice: 9, items: [], coins: 0, postedTick: 0, expiresTick: 1 }; createItem(s, { kind: 'offer', id: 'o1' }, 'bread', 2);
  s.sales = [{ tick: 20_000, item: 'bread', qty: 1, unitPrice: 4 }, { tick: 90_000, item: 'bread', qty: 1, unitPrice: 8 }];
  expect(measure(s)).toMatchObject({ tick: 100_000, people: 3, collapsed: 1, fed: 70, energy: 80, coins: 307, treasury: 7, gini: 0, sales: 1, prices: { bread: 6 }, stocks: { bread: 5 } });
});
test('inequality runs from 0 to 1', () => {
  expect(giniOf([5, 5, 5])).toBe(0); expect(giniOf([0, 0, 0, 100])).toBeCloseTo(0.75, 9); expect(giniOf([])).toBe(0); expect(giniOf([0, 0])).toBe(0);
});
test('measuring changes nothing', () => { const s = createWorld(1, 10); applyTick(s, []); const was = JSON.stringify(s); measure(s); expect(JSON.stringify(s)).toBe(was); expect(measure({ ...testWorld(), characters: {} }).fed).toBe(0); });
