import type { Action, Character, Offer } from '@metaville/shared';
import { createItem, createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { characterView, placesOf } from '../src/view';

function bakery() {
  const s = createWorld(4, 11, 'wild');
  const [owner, helper, customer] = Object.values(s.characters) as [Character, Character, Character];
  const shop = 'b555';
  s.buildings[shop] = {
    id: shop, kind: 'bakery', ownerId: owner.id, pos: { x: 41, y: 53 }, size: { w: 7, h: 5 }, condition: 95,
  };
  owner.pos = { x: 47, y: 49 };
  helper.pos = { x: 47, y: 52 };
  customer.pos = { ...helper.pos };
  const offer = (id: string, side: Offer['side'], item: string, qty: number, by = owner.id) => {
    s.offers[id] = {
      id, by, shop, side, item, qty, unitPrice: 12, coins: 0, items: [], postedTick: s.tick, expiresTick: s.tick + 5000,
    };
    if (side !== 'buy') createItem(s, { kind: 'offer', id }, item, qty);
  };
  offer('pies', 'sell', 'pie', 3);
  s.proposals.p1 = {
    id: 'p1', kind: 'work', from: helper.id, to: owner.id, job: { at: shop, recipe: null },
    give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 6 },
    items: [], coins: 6, expiresTick: s.tick + 3000,
  };
  const doing = (c: Character, action: Action) => {
    c.current = { action, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 };
    return characterView(s, c);
  };
  const job = () => doing(helper, { type: 'work_for', employerId: owner.id, wage: 6 });
  const place = () => placesOf(s).find(b => b.id === shop)!;
  return { s, shop, owner, helper, customer, offer, doing, job, place };
}

test('a paid sales shift puts the helper at the counter and a baking shift puts them at work inside', () => {
  const { s, shop, owner, helper, place, job } = bakery();
  const shift = job();
  expect(place().sale?.open).toBe(true);
  expect(shift).toMatchObject({ serves: shop, doing: `selling for ${owner.name}` });
  expect(shift.indoors).toBeUndefined();
  expect(shift.making).toBeUndefined();
  s.proposals.p1!.job!.recipe = 'bread';
  const baking = job();
  expect(baking).toMatchObject({ indoors: shop, making: { item: 'bread' } });
  expect(baking.serves).toBeUndefined();
  delete s.proposals.p1;
  expect(characterView(s, helper).serves).toBeUndefined();
});

test('buyers go to an open counter without diverting a player or a cancelled purchase', () => {
  const { s, shop, helper, customer, doing, job } = bakery();
  job();
  const buy = () => doing(customer, { type: 'take_offer', offerId: 'pies', qty: 3 });
  expect(buy()).toMatchObject({ buys: shop });
  customer.driver = 'human';
  expect(buy()).not.toHaveProperty('buys');
  customer.driver = 'routine';
  helper.current = null;
  expect(buy()).not.toHaveProperty('buys');
  job();
  delete s.offers.pies;
  expect(buy()).not.toHaveProperty('buys');
});

test('an approaching buyer calls an idle owner outside without interrupting the baker or a player', () => {
  const { s, shop, owner, customer, doing, place } = bakery();
  owner.pos = { x: 46, y: 52 };
  const minding = () => characterView(s, owner).serves;
  doing(owner, { type: 'wait', ticks: 240 });
  expect(place().sale?.open).toBe(true);
  expect(minding()).toBeUndefined();
  doing(customer, { type: 'take_offer', offerId: 'pies', qty: 1 });
  const trip = customer.current!;
  trip.phase = 'walking';
  customer.pos = { x: 47, y: 39 };
  trip.path = Array.from({ length: 13 }, (_, i) => ({ x: 47, y: 40 + i }));
  expect(characterView(s, customer).buys).toBeUndefined();
  expect(minding()).toBeUndefined();
  customer.pos = trip.path.shift()!;
  expect(characterView(s, customer).buys).toBe(shop);
  expect(minding()).toBe(shop);
  owner.driver = 'human';
  expect(minding()).toBeUndefined();
  owner.driver = 'routine';
  const baking = doing(owner, { type: 'craft', recipe: 'pie', targetId: shop });
  expect(baking).toMatchObject({ indoors: shop, making: { item: 'pie' } });
  expect(baking.serves).toBeUndefined();
  expect(characterView(s, customer).buys).toBe(shop);
});

test('a paid order can be picked up at a closed shop without going back on display', () => {
  const { customer, doing, offer, place, shop } = bakery();
  offer('waiting', 'kept', 'bread', 4, customer.id);
  expect(place().sale?.open).toBe(false);
  expect(doing(customer, { type: 'take_offer', offerId: 'waiting', qty: 4 }).buys).toBe(shop);
  expect(place().goods).toEqual([{ item: 'pie', qty: 3 }]);
});

test('shop displays count offers separately from private stock, buy orders and goods paid for already', () => {
  const { s, owner, customer, offer, place } = bakery();
  createItem(s, { kind: 'character', id: owner.id }, 'pie', 6);
  offer('more', 'sell', 'pie', 2);
  offer('timber', 'sell', 'plank', 1);
  offer('waiting', 'kept', 'bread', 4, customer.id);
  offer('wanted', 'buy', 'flour', 8);
  expect(place().stock).toContainEqual({ item: 'pie', qty: 11 });
  expect(place().goods).toHaveLength(2);
  expect(place().goods).toContainEqual({ item: 'pie', qty: 5 });
  expect(place().goods).toContainEqual({ item: 'plank', qty: 1 });
  for (const id of ['pies', 'more', 'timber']) delete s.offers[id];
  expect(place().goods).toEqual([]);
});

test('only actively gathering a ground pile tells the viewer which crate to use', () => {
  const s = createWorld(4, 11, 'wild');
  const c = Object.values(s.characters)[0]!;
  c.status = 'awake';
  s.piles.g750 = { id: 'g750', pos: { ...c.pos }, items: [], day: 7 };
  createItem(s, { kind: 'pile', id: 'g750' }, 'grain', 2);
  c.current = { action: { type: 'gather', targetId: 'g750' }, phase: 'walking', path: [], ticksLeft: 2, repaths: 0 };
  expect(characterView(s, c).takes).toBeUndefined();
  c.current.phase = 'doing';
  expect(characterView(s, c).takes).toBe('g750');
  c.status = 'asleep';
  expect(characterView(s, c).takes).toBeUndefined();
  c.status = 'awake';
  delete s.piles.g750;
  expect(characterView(s, c).takes).toBeUndefined();
  c.current.action = { type: 'gather', targetId: Object.keys(s.nodes)[0]! };
  expect(characterView(s, c).takes).toBeUndefined();
});
