import type { Character, WorldState } from '@metaville/shared';
import { createItem, createWorld, routinePlan, FIRST_PRICE } from '../src/index';
import { expect, test } from 'vitest';
import { atStall } from './helpers';

function town() {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!; s.creatures = {}; s.nodes = {}; s.offers = {}; s.tick = 9 * 3000;
  const b = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...b, id: 'b900', kind: 'market', ownerId: null, pos: { x: 60, y: 60 }, condition: 100 }; s.buildings.b901 = { ...b, id: 'b901', kind: 'bakery', ownerId: of('baker').id, pos: { x: 66, y: 60 }, condition: 100 };
  for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.items = []; c.needs = { fed: 100, energy: 100, health: 100 }; c.pos = { x: 60 + all.indexOf(c), y: 66 }; } let n = 910;
  const sells = (c: Character, item: string, qty: number, unitPrice: number): string => { const id = `o${n++}`; s.nextId++; s.offers[id] = { id, by: c.id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(s, { kind: 'offer', id }, item, qty); if (c.job !== 'baker') atStall(s, c.id); return id; };
  const give = (c: Character, item: string, qty: number): void => createItem(s, { kind: 'character', id: c.id }, item, qty), next = (c: Character) => { c.driver = 'routine'; return routinePlan(s, c.id)[0]; }; return { s, of, sells, give, next };
}
// One cook sold all the proper food there was: in twenty-five days 2936 coins went there, and 25 to the farmer.
test('towns that begin with nothing know a pie of flour and berries, and the older ones do not', () => {
  const has = (s: WorldState): boolean => 'pie' in s.rules.items && 'pie' in s.rules.recipes; expect([has(createWorld(7, 11, 'wild')), has(createWorld(7, 11, 'settled')), has(createWorld(7, 11))]).toEqual([true, false, false]);
  const r = createWorld(7, 11, 'wild').rules, p = r.recipes.pie!; expect(p).toMatchObject({ building: 'bakery', skill: 'baking', out: 'pie' }); const cost = Object.entries(p.in).reduce((n, [i, q]) => n + FIRST_PRICE[i]! * q, 0); expect(cost * 1.3).toBeLessThan(FIRST_PRICE.pie! * p.qty);
});
test('the baker bakes bread while there is too little of it, then buys berries and bakes pies', () => {
  const t = town(), baker = t.of('baker'); t.give(baker, 'wood', 6); t.give(baker, 'flour', 4); t.give(baker, 'bread', 8); expect(t.next(baker)).toMatchObject({ type: 'post_offer', item: 'bread' }); baker.items = baker.items.filter(k => k.item !== 'bread'); t.sells(baker, 'bread', 8, 8);
  expect(t.next(baker)).toMatchObject({ type: 'craft', recipe: 'bread' }); t.sells(baker, 'bread', 8, 8); const id = t.sells(t.of('forager'), 'berries', 9, 3); expect(t.next(baker)).toMatchObject({ type: 'take_offer', offerId: id }); t.give(baker, 'berries', 4); expect(t.next(baker)).toMatchObject({ type: 'craft', recipe: 'pie', targetId: 'b901' });
});
test('whoever had a hot meal last has a pie next, the well-off too', () => {
  const eats = (coins: number, ate: string): string => { const t = town(), c = t.of('fisher'), meal = t.sells(t.of('cook'), 'meal', 5, 12), pie = t.sells(t.of('baker'), 'pie', 5, 11); t.of('baker').pos = { x: 66, y: 66 }; t.s.ledger.coins += coins - c.coins; c.coins = coins; c.needs.fed = 40; c.ate = ate; const a = t.next(c) as { offerId?: string }; return a.offerId === meal ? 'meal' : a.offerId === pie ? 'pie' : JSON.stringify(a); };
  expect([eats(100, 'meal'), eats(100, 'pie'), eats(400, 'meal'), eats(400, 'pie')]).toEqual(['pie', 'meal', 'pie', 'meal']);
});
