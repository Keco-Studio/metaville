import { expect, test } from 'vitest';
import { countItem, createItem, createWorld, destroyItem } from '../src/index';
import { routinePlan } from '../src/routine';
import type { Action, WorldState } from '@metaville/shared';
import { atStall } from './helpers';

/** Somebody hungry with so many coins, what they carry and last ate, and what others have for sale. */
function hungry(coins: number, carries: Record<string, number>, ate: string, sold: Record<string, number>): { s: WorldState; next: () => Action | undefined } {
  const s = createWorld(3, 11, 'wild'), [c, seller] = Object.values(s.characters) as [WorldState['characters'][string], WorldState['characters'][string]], me = { kind: 'character' as const, id: c.id };
  for (const i of Object.keys(s.rules.items)) destroyItem(s, me, i, countItem(s, me, i)); for (const [i, n] of Object.entries(carries)) createItem(s, me, i, n);
  s.treasury += c.coins - coins; c.coins = coins; c.ate = ate; c.needs = { fed: 40, energy: 90, health: 100 }; s.offers = {};
  for (const [i, price] of Object.entries(sold)) { const id = `o9${i}`; s.offers[id] = { id, by: seller.id, side: 'sell', item: i, qty: 6, unitPrice: price } as WorldState['offers'][string]; createItem(s, { kind: 'offer', id }, i, 6); } s.nextId++;
  s.buildings.b900 = { ...Object.values(s.buildings)[0]!, id: 'b900', kind: 'market', ownerId: null, pos: { x: 50, y: 50 }, condition: 100 }; atStall(s, seller.id);
  return { s, next: () => routinePlan(s, c.id)[0] };
}
test('whoever has plenty eats a hot meal every time, and buys it although they carry bread', () => {
  expect(hungry(300, { bread: 3 }, 'meal', { meal: 12, bread: 8 }).next()).toMatchObject({ type: 'take_offer', offerId: 'o9meal' });
  expect(hungry(300, { meal: 2, bread: 3 }, 'meal', { bread: 8 }).next()).toEqual({ type: 'eat', item: 'meal' });
});
test('they do not heap up bread while no meal is to be had, nor pay any price', () => {
  expect(hungry(300, { bread: 3 }, 'bread', { bread: 8 }).next()).toEqual({ type: 'eat', item: 'bread' });
  expect(hungry(300, { bread: 3 }, 'meal', { meal: 40 }).next()).toEqual({ type: 'eat', item: 'bread' });
});
test('whoever has just enough goes on taking turns', () => { expect(hungry(100, { bread: 3 }, 'meal', { meal: 12 }).next()).toEqual({ type: 'eat', item: 'bread' }); });
