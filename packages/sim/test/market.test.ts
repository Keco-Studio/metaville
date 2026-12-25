import { TICKS_PER_DAY, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, recentPrice } from '../src/index';
import { C, field, give, marketWorld, plan, run } from './helpers';

const sell = (s: WorldState, item: string, qty: number, unitPrice: number) => {
  give(s, 'c1', item, qty);
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'sell', item, qty, unitPrice })]); run(s, 100);
  expect(Object.values(s.offers)).toHaveLength(1);
  return Object.values(s.offers)[0]!;
};

test('a sale moves goods, coins and tax', () => {
  const s = marketWorld(), o = sell(s, 'bread', 10, 4);
  expect(countItem(s, C('c1'), 'bread')).toBe(0);
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: 10 })]); const ev = run(s, 100);
  expect(countItem(s, C('c2'), 'bread')).toBe(10);
  expect(s.characters.c1!.coins).toBe(138); // 100 + 40 - 5%
  expect(s.characters.c2!.coins).toBe(60);
  expect(s.treasury).toBe(2);
  expect(recentPrice(s, 'bread')).toBe(4);
  expect(recentPrice(s, 'fish')).toBeNull();
  expect(ev).toContainEqual(expect.objectContaining({ type: 'item_sold', actorId: 'c1', targetId: 'c2', data: { item: 'bread', qty: 10, unitPrice: 4, total: 40 } }));
  expect(s.offers).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('part of an offer can be taken', () => {
  const s = marketWorld(), o = sell(s, 'bread', 10, 4);
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: 3 })]); run(s, 100);
  expect(Object.values(s.offers)).toMatchObject([{ qty: 7 }]);
  expect(countItem(s, C('c2'), 'bread')).toBe(3);
});
test('a buy offer holds the coins until someone sells', () => {
  const s = marketWorld(); give(s, 'c2', 'fish', 5);
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'buy', item: 'fish', qty: 5, unitPrice: 6 })]); run(s, 100);
  expect(s.characters.c1!.coins).toBe(70);
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: Object.keys(s.offers)[0]!, qty: 5 })]); run(s, 100);
  expect(countItem(s, C('c1'), 'fish')).toBe(5);
  expect(s.characters.c2!.coins).toBe(129); // 100 + 30 - 5%
  expect(audit(s)).toEqual([]);
});
test('two buyers finishing on the same tick cannot both get the last one', () => {
  const s = marketWorld(), o = sell(s, 'bread', 1, 4);
  s.characters.c2!.pos = { x: 5, y: 6 }; s.characters.c3!.pos = { x: 5, y: 7 };
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: 1 }), plan('c3', { type: 'take_offer', offerId: o.id, qty: 1 })]); run(s, 50);
  expect(countItem(s, C('c2'), 'bread')).toBe(1);
  expect(s.characters.c3).toMatchObject({ coins: 100, items: [], lastError: 'bad_target' });
  expect(audit(s)).toEqual([]);
});
test('nobody can take their own offer or overspend', () => {
  const s = marketWorld(), o = sell(s, 'bread', 10, 40);
  applyTick(s, [plan('c1', { type: 'take_offer', offerId: o.id, qty: 1 }), plan('c2', { type: 'take_offer', offerId: o.id, qty: 5 })]); run(s, 100);
  expect(s.characters.c1!.lastError).toBe('bad_target');
  expect(s.characters.c2).toMatchObject({ lastError: 'no_coins', coins: 100 });
});
test('an expired offer returns its goods', () => {
  const s = marketWorld(); s.rules.values['offer.days'] = 2; sell(s, 'bread', 10, 4);
  s.tick += 2 * TICKS_PER_DAY; run(s, 1);
  expect(countItem(s, C('c1'), 'bread')).toBe(10);
  expect(s.offers).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('a barter swaps both sides at once', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 2); give(s, 'c2', 'fish', 3);
  const none = { item: null, qty: 0, coins: 0 };
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 5 }, want: { item: 'fish', qty: 3, coins: 0 } })]); run(s, 20);
  const id = Object.keys(s.proposals)[0]!;
  expect(countItem(s, C('c1'), 'bread')).toBe(0);
  applyTick(s, [plan('c3', { type: 'trade', accept: id })]); run(s, 20);
  expect(s.characters.c3!.lastError).toBe('bad_target');
  applyTick(s, [plan('c2', { type: 'trade', accept: id })]); run(s, 20);
  expect([countItem(s, C('c1'), 'fish'), countItem(s, C('c2'), 'bread'), s.characters.c2!.coins]).toEqual([3, 2, 105]);
  expect(s.sales).toEqual([]);
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: none, want: none })]); run(s, 20);
  expect(s.characters.c1!.lastError).toBe('invalid');
  expect(audit(s)).toEqual([]);
});
test('a barter needs both sides', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 2);
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 0 }, want: { item: 'fish', qty: 3, coins: 0 } })]); run(s, 20);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 20);
  expect(s.characters.c2!.lastError).toBe('no_item');
  run(s, 300);
  expect(countItem(s, C('c1'), 'bread')).toBe(2);
  expect(s.proposals).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('goods for coins face to face counts as a sale', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 2);
  applyTick(s, [plan('c1', { type: 'trade', targetId: 'c2', give: { item: 'bread', qty: 2, coins: 0 }, want: { item: null, qty: 0, coins: 20 } })]); run(s, 20);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 20);
  expect(recentPrice(s, 'bread')).toBe(10);
  expect(s.characters.c1!.coins).toBe(119);
});
test('hired work is agreed, done and paid', () => {
  const s = marketWorld(); s.nodes.n1 = { ...field('n1', 2, 5, 5), ownerId: 'c2' };
  applyTick(s, [plan('c1', { type: 'work_for', employerId: 'c2', wage: 6 })]); run(s, 20);
  expect(countItem(s, C('c2'), 'grain')).toBe(0);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 20);
  expect(s.characters.c2!.coins).toBe(94);
  run(s, 1700);
  expect(countItem(s, C('c2'), 'grain')).toBe(3);
  expect(s.nodes.n1.amount).toBe(2);
  expect(s.characters.c1!.coins).toBe(106);
  expect(s.proposals).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('a worker who wanders off is not paid', () => {
  const s = marketWorld(); s.nodes.n1 = { ...field('n1', 11, 11, 5), ownerId: 'c2' };
  applyTick(s, [plan('c1', { type: 'work_for', employerId: 'c2', wage: 6 })]); run(s, 20);
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 12);
  applyTick(s, [plan('c1', { type: 'move', to: { x: 0, y: 0 } })]); run(s, 6000);
  expect([s.characters.c1!.coins, s.characters.c2!.coins]).toEqual([100, 100]);
  expect(audit(s)).toEqual([]);
});
test('the town pays for public work while it can', () => {
  const s = marketWorld(); s.buildings.b1!.condition = 40; s.treasury = 5; s.ledger.coins += 5;
  const work = { type: 'work_for' as const, employerId: 'treasury', wage: 1 };
  applyTick(s, [plan('c1', work, work)]); run(s, 3200);
  expect(s.buildings.b1!.condition).toBe(50);
  expect([s.characters.c1!.coins, s.treasury]).toEqual([104, 1]);
  expect(s.characters.c1!.lastError).toBe('no_coins');
  expect(audit(s)).toEqual([]);
});
test('banning trade returns what was set aside', () => {
  const s = marketWorld(); sell(s, 'bread', 10, 4); give(s, 'c2', 'fish', 1);
  applyTick(s, [plan('c2', { type: 'trade', targetId: 'c3', give: { item: 'fish', qty: 1, coins: 9 }, want: { item: 'bread', qty: 1, coins: 0 } })]); run(s, 20);
  const r = structuredClone(s.rules); r.actions.post_offer.enabled = false; r.actions.trade.enabled = false;
  applyTick(s, [{ kind: 'set_rules', rules: r }]);
  expect(s.offers).toEqual({}); expect(s.proposals).toEqual({});
  expect(countItem(s, C('c1'), 'bread')).toBe(10);
  expect([countItem(s, C('c2'), 'fish'), s.characters.c2!.coins]).toEqual([1, 100]);
  expect(audit(s)).toEqual([]);
});
