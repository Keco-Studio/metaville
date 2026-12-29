import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { bringUpToDate, countItem, createItem, createWorld, destroyItem, routinePlan } from '../src/index';
import { atStall } from './helpers';

/** A hungry miner with this many coins and nothing to eat, and one kind of food on sale at the market. */
function hungry(coins: number, item: string, unitPrice: number, flag = true): { s: WorldState; c: Character; buys: () => number } {
  const s = createWorld(7, 11, 'wild'), [c, o] = [Object.values(s.characters).find(x => x.job === 'miner')!, Object.values(s.characters).find(x => x.job === 'carpenter')!], me = { kind: 'character' as const, id: c.id }; s.creatures = {}; s.offers = {}; s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: c.pos.x + 3, y: c.pos.y + 3 }, ownerId: null, condition: 100 } as never; for (const k of new Set(c.items.map(i => i.item))) if (k !== 'tool') destroyItem(s, me, k, countItem(s, me, k));
  s.offers.o1 = { id: 'o1', by: o.id, side: 'sell', item, qty: 6, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: 9e6 }; createItem(s, { kind: 'offer', id: 'o1' }, item, 6); atStall(s, o.id);
  s.treasury += c.coins - coins; c.coins = coins; c.needs = { fed: 45, energy: 95, health: 100 }; c.driver = 'routine'; c.plan = []; c.current = null; if (!flag) delete s.forLater;
  return { s, c, buys: () => { const a = routinePlan(s, c.id)[0]; return a?.type === 'take_offer' ? a.qty : 0; } };
}
test('one meal is bought for now, and more for later for a third of what they have at most', () => {
  expect([67, 108, 200].map(c => hungry(c, 'meal', 18).buys())).toEqual([1, 2, 3]); expect([6, 30, 36, 60].map(c => hungry(c, 'bread', 6).buys())).toEqual([1, 1, 2, 3]);
});
test('nobody buys less for having more', () => {
  for (const [item, price] of [['fish', 4], ['bread', 6], ['pie', 12], ['meal', 18]] as const) { const n = Array.from({ length: 60 }, (_, k) => hungry(price + k * 4, item, price).buys()); expect(n, item).toEqual([...n].sort((a, b) => a - b)); expect(n[0], item).toBe(1); expect(n.at(-1), item).toBe(3); }
});
test('a town from before buys as it did until it is brought up to date', () => {
  const t = hungry(67, 'meal', 18, false); expect(t.buys()).toBe(3); bringUpToDate(t.s); expect(t.buys()).toBe(1);
});
/** The same miner in the afternoon, fed, with a cold hearth at home and logs on sale. */
function cold(coins: number, price = 6, flag = true): number {
  const t = hungry(coins, 'wood', price), at = { x: t.c.pos.x + 6, y: t.c.pos.y }; t.s.tick = 72000 + 14 * 3000; t.c.needs = { fed: 95, energy: 95, health: 100 }; for (const id in t.s.nodes) if (t.s.nodes[id]!.ownerId) delete t.s.nodes[id]; if (!flag) delete t.s.logByLog;
  t.s.buildings.h9 = { id: 'h9', kind: 'house', pos: at, ownerId: t.c.id, condition: 100 } as never; t.c.homeId = 'h9'; return t.buys();
}
test('a log is bought for tonight, and more for later nights for a third of what they have at most', () => {
  // From 150 coins on they have a week's logs fetched instead.
  expect([20, 25, 36, 60, 149].map(c => cold(c))).toEqual([1, 1, 2, 3, 3]); const n = Array.from({ length: 44 }, (_, k) => cold(20 + k * 3, 5)); expect(n).toEqual([...n].sort((a, b) => a - b));
  expect(cold(25, 6, false)).toBe(3); const old = createWorld(7, 11, 'wild'); delete old.logByLog; bringUpToDate(old); expect(old.logByLog).toBe(true);
});
