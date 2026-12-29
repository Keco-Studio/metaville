import type { Action, Character } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, bringUpToDate, countItem, createItem, createWorld, destroyItem, fee, isBuilder, routinePlan } from '../src/index';
import { SITE_STEPS } from '../src/sites';
import { inBed } from '../src/garden';
import { distance, tile } from '../src/path';
import { atStall } from './helpers';

const bag = (c: Character) => ({ kind: 'character' as const, id: c.id }), qty = { arg: 'qty' };
/** A dry morning at the market. Nobody but whom a test names does anything by habit. */
function market(flag = true) {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!; s.creatures = {}; s.offers = {}; s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; if (!flag) { delete s.trueTerms; delete s.trueLots; }
  s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: 47, y: 47 }, ownerId: null, condition: 100 } as never; for (const id in s.nodes) if (['rock', 'ore_vein'].includes(s.nodes[id]!.kind)) s.nodes[id]!.amount = 0;
  for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.needs = { fed: 100, energy: 100, health: 100 }; for (const k of new Set(c.items.map(i => i.item))) destroyItem(s, bag(c), k, countItem(s, bag(c), k)); createItem(s, bag(c), 'tool', 1); }
  const purse = (c: Character, n: number): void => { s.treasury += c.coins - n; c.coins = n; };
  return { s, of, purse, give: (c: Character, item: string, n: number): void => createItem(s, bag(c), item, n), law: (requires: object | true, coins: object | number = 0): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions, take_offer: { ...s.rules.actions.take_offer, requires: requires as never, coins: coins as never } } }; },
    sells: (c: Character, item: string, n: number, unitPrice: number): void => { const id = `s_${item}`; s.offers[id] = { id, by: c.id, side: 'sell', item, qty: n, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: 9e6 }; createItem(s, { kind: 'offer', id }, item, n); atStall(s, c.id); },
    wants: (c: Character, item: string, n: number, unitPrice: number): string => { const id = `b_${item}_${unitPrice}`; s.offers[id] = { id, by: c.id, side: 'buy', item, qty: n, unitPrice, items: [], coins: n * unitPrice, postedTick: s.tick, expiresTick: 9e6 }; c.coins -= n * unitPrice; return id; },
    first: (c: Character): Action | undefined => { c.driver = 'routine'; const a = routinePlan(s, c.id)[0]; return a; }, run: (n: number, ok = (): boolean => false) => { const seen = []; for (let i = 0; i < n && !ok(); i++) { seen.push(...applyTick(s, [])); } return seen; } };
}
function hungry(coins: number, goods: [string, number, number][], owing = false, flag = true) {
  const t = market(flag), c = t.of('miner'); t.purse(c, coins); c.needs = { fed: 45, energy: 95, health: 100 }; c.ate = 'berries'; c.pos = { x: 47, y: 52 }; for (const g of goods) t.sells(t.of('carpenter'), ...g);
  if (owing) { const b = Object.values(t.s.characters).find(x => isBuilder(x) && x !== c)!; t.s.buildings.h1 = { id: 'h1', kind: 'house', pos: { x: 58, y: 47 }, ownerId: c.id, condition: 100, site: { step: 0, has: {}, builder: b.id } } as never; }
  const picks = (): [string, number] | string => { const a = t.first(c); return a?.type === 'take_offer' ? [t.s.offers[a.offerId]!.item, a.qty] : a!.type; }; return { ...t, c, picks, keep: fee(t.s) * SITE_STEPS };
}
const least = (n: number): object => ({ cmp: '>=', a: qty, b: n }), most = (n: number): object => ({ cmp: '<=', a: qty, b: n });
test('what the builder is owed is not spent on more food than one meal, whatever the least is that the law allows', () => {
  const goods: [string, number, number][] = [['meal', 6, 12], ['bread', 6, 9]], t = hungry(40, goods, true); expect(t.keep).toBe(20); t.law(least(2)); expect(t.picks()).toEqual(['bread', 2]);
  const old = hungry(40, goods, true, false); old.law(least(2)); expect(old.picks()).toEqual(['meal', 2]);
  // One meal at any rate, as before. Two that would leave the builder short only for whoever starves.
  const one = hungry(24, [['meal', 6, 12]], true); expect(one.picks()).toEqual(['meal', 1]); const two = hungry(37, [['meal', 6, 12]], true); two.law(least(2)); expect(two.picks()).not.toEqual(['meal', 2]); two.c.needs.fed = 5; expect(two.picks()).toEqual(['meal', 2]);
});
test('price, fee and law are weighed for the very number they take', () => {
  // Fewer than three cost extra.
  const extra = (n: number): object => ({ op: '*', a: n, b: { op: 'min', a: 1, b: { op: 'max', a: 0, b: { op: '-', a: 3, b: qty } } } }), buys = (coins: number, tax: number, cap: number, flag = true) => { const t = hungry(coins, [['meal', 6, 18]], false, flag); t.law(most(cap), extra(tax)); return t.picks(); };
  expect(buys(162, 25, 2)).toEqual(['meal', 1]); expect(buys(162, 25, 2, false)).toEqual(['meal', 2]); expect(buys(162, 25, 3)).toEqual(['meal', 3]); expect(buys(162, 0, 3)).toEqual(['meal', 3]);
  // One alone would cost more than they have, or than three do.
  expect(buys(60, 60, 3)).toEqual(['meal', 3]); expect(buys(100, 60, 3)).toEqual(['meal', 3]); expect(buys(60, 60, 2)).not.toEqual(['meal', 1]);
  // More for more: a fee on each.
  const each = hungry(162, [['meal', 6, 18]]); each.law(true, { op: '*', a: 12, b: qty }); expect(each.picks()).toEqual(['meal', 1]);
});
test('when a purchase fails, whatever else they have to eat is eaten as planned', () => {
  for (const [item, fed] of [['bread', true], ['meal', true], [null, false]] as const) {
    const t = hungry(108, [['meal', 6, 18]]); if (item) t.give(t.c, item, 1); t.c.driver = 'ai' as never; applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [{ type: 'wait', ticks: 40 }, { type: 'take_offer', offerId: 's_meal', qty: 1 }, { type: 'eat', item: item ?? 'meal' }, { type: 'wait', ticks: 90 }] }]);
    destroyItem(t.s, { kind: 'offer', id: 's_meal' }, 'meal', 6); delete t.s.offers.s_meal; const seen = t.run(225); expect(seen.some(e => e.type === 'item_eaten' && e.actorId === t.c.id), String(item)).toBe(fed); expect(audit(t.s)).toEqual([]);
  }
});
/** Somebody has ordered two, a miner has two, and a hunter with a tool has time and a vein. */
function order(item: 'stone' | 'ore', price: number, flag = true, n = 2) {
  const t = market(flag), miner = t.of('miner'), c = t.of('fisher'); c.job = 'hunter'; t.s.nodes.v9 = { id: 'v9', kind: 'ore_vein', pos: { x: 46, y: 45 }, amount: 20, ownerId: null }; for (const x of [miner, c]) { t.purse(x, 40); t.give(x, 'wood', 1); t.give(x, 'bread', 4); } c.pos = { x: 48, y: 52 }; miner.pos = { x: 47, y: 52 }; t.purse(t.of('healer'), 300);
  for (const k in t.s.nodes) if (k !== 'v9') delete t.s.nodes[k]; t.give(c, 'fish', 20);
  t.give(miner, item, 2); const id = t.wants(t.of('healer'), item, n, price); miner.driver = 'routine'; return { ...t, miner, c, id };
}
test('stock that its owner would not part with at that price, or has promised elsewhere, does not count toward an order', () => {
  for (const item of ['stone', 'ore'] as const) {
    const digs = (t: ReturnType<typeof order>): number => (t.first(t.c), routinePlan(t.s, t.c.id).filter(a => a.type === 'gather' && a.targetId === 'v9').length);
    expect(digs(order(item, 1)), item).toBe(2); expect(digs(order(item, 1, false)), item).toBe(0); expect(digs(order(item, 6)), item).toBe(0);
    const banned = order(item, 6); banned.s.rules = { ...banned.s.rules, actions: { ...banned.s.rules.actions, take_offer: { ...banned.s.rules.actions.take_offer, requires: { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: 50 } as never } } }; banned.purse(banned.c, 60); expect(digs(banned), item).toBe(2);
    // What goes to a better paid order first is not there for this one.
    const both = order(item, 6); both.wants(both.of('healer'), item, 2, 8); expect(digs(both), item).toBe(2);
  }
});
test('whoever brings what was ordered brings as many as the law allows at once, and then the rest', () => {
  for (const item of ['stone', 'ore'] as const) { const t = order(item, 6); t.law(most(1)); expect(t.first(t.miner)).toEqual({ type: 'take_offer', offerId: t.id, qty: 1 }); t.run(4000, () => !t.s.offers[t.id]); expect(t.s.offers[t.id]).toBeUndefined(); const old = order(item, 6, false); old.law(most(1)); expect(old.first(old.miner)).toMatchObject({ qty: 2 }); }
});
test('what has come for them is fetched, and what they had up for sale taken back, in lots the law allows', () => {
  const t = market(), c = t.of('healer'); t.purse(c, 100); t.s.offers.k1 = { id: 'k1', by: c.id, side: 'kept', item: 'stone', qty: 3, unitPrice: 3, items: [], coins: 0, postedTick: t.s.tick, expiresTick: 9e6 }; createItem(t.s, { kind: 'offer', id: 'k1' }, 'stone', 3); t.law(most(2)); expect(t.first(c)).toEqual({ type: 'take_offer', offerId: 'k1', qty: 2 });
});
test('whoever waits for a worker or an answer does it beside the bed, within call', () => {
  const t = market(), [a, b] = [t.of('healer'), t.of('farmer')]; for (const id in t.s.nodes) delete t.s.nodes[id]; t.s.terrain = t.s.terrain.map(() => 'grass'); const h = t.s.buildings[a.homeId!]!; h.kind = 'house'; h.condition = 100; h.pos = { x: 20, y: 20 }; h.garden = { step: 3, at: { x: 27, y: 24 }, tick: t.s.tick }; t.s.buildings = { [h.id]: h, m1: t.s.buildings.m1! };
  a.pos = { x: 28, y: 24 }; b.pos = { x: 34, y: 24 }; expect(inBed(t.s, a.pos)).toBe(true); t.s.proposals.p1 = { id: 'p1', kind: 'trade', from: a.id, to: b.id, give: { item: null, qty: 0, coins: 1 }, want: { item: null, qty: 0, coins: 1 }, items: [], coins: 0, expiresTick: 9e6 } as never;
  const go = t.first(a)!; expect(go.type).toBe('move'); const to = (go as { to: { x: number; y: number } }).to; expect(inBed(t.s, to)).toBe(false); expect(distance(to, tile(b.pos))).toBeLessThanOrEqual(10); a.pos = to; expect(t.first(a)!.type).toBe('wait');
  const old = createWorld(7, 11, 'wild'); delete old.trueTerms; bringUpToDate(old); expect(old.trueTerms).toBe(true);
});
