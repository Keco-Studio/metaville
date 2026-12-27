import { expect, test } from 'vitest';
import { createItem, createWorld, routinePlan } from '../src/index';

test('what is for sale is seen as it is now, though offers come and go between two plans', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters).find(x => x.job === 'healer')!, by = Object.values(s.characters).find(x => x !== c)!;
  s.offers = {}; c.items = []; c.coins = 100; c.needs = { fed: 10, energy: 90, health: 100 };
  const post = (id: string, unitPrice: number): void => { s.nextId++; s.offers[id] = { id, by: by.id, side: 'sell', item: 'bread', qty: 3, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: 9e6 }; createItem(s, { kind: 'offer', id }, 'bread', 3); };
  const bought = (): unknown => routinePlan(s, c.id).flatMap(a => (a.type === 'take_offer' ? [a.offerId] : []))[0];
  post('o1', 5); expect(bought()).toBe('o1'); post('o2', 3); expect(bought()).toBe('o2'); delete s.offers.o2; expect(bought()).toBe('o1'); delete s.offers.o1; expect(bought()).toBeUndefined();
});
