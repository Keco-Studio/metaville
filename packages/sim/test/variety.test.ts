import type { WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, routinePlan } from '../src/index';
import { give, marketWorld, plan, run } from './helpers';

const eat = (s: WorldState, item: string): number => {
  const c = s.characters.c1!; give(s, 'c1', item, 1); c.needs.fed = 20; applyTick(s, [plan('c1', { type: 'eat', item })]); run(s, 60); return Math.round(c.needs.fed - 20);
};
test('a change of food does a quarter more good, and the same again does no less than ever', () => {
  const s = marketWorld(); for (const c of Object.values(s.characters)) c.driver = 'ai';
  expect([eat(s, 'bread'), eat(s, 'bread'), eat(s, 'meal'), eat(s, 'meal'), eat(s, 'bread')]).toEqual([30, 30, 56, 45, 37]);
  eat(s, 'medicine'); expect(eat(s, 'bread')).toBe(30); expect(audit(s)).toEqual([]);
});
test('whoever can afford it does not eat the same dish every time', () => {
  const s = marketWorld(), c = s.characters.c1!; c.coins = 200; s.ledger.coins += 100; c.job = 'miner'; c.needs.fed = 30;
  for (const [id, item, unitPrice] of [['o1', 'meal', 14], ['o2', 'bread', 6]] as const) s.offers[id] = { id, by: 'c2', side: 'sell', item, qty: 9, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 };
  expect(routinePlan(s, 'c1')[0]).toMatchObject({ type: 'take_offer', offerId: 'o1' });
  c.ate = 'meal'; expect(routinePlan(s, 'c1')[0]).toMatchObject({ type: 'take_offer', offerId: 'o2' });
  give(s, 'c1', 'bread', 2); expect(routinePlan(s, 'c1')[0]).toEqual({ type: 'eat', item: 'bread' });
  c.ate = 'bread'; expect(routinePlan(s, 'c1')[0]).toMatchObject({ type: 'take_offer', offerId: 'o1' });
});
