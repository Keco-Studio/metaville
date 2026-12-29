import type { Action, Character } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, bringUpToDate, countItem, createItem, createWorld, destroyItem, fee, isBuilder, routinePlan } from '../src/index';
import { coinsAfter } from '../src/foresee';
import { SITE_STEPS } from '../src/sites';
import { split } from '../src/terms';
import { atStall } from './helpers';

const bag = (c: Character) => ({ kind: 'character' as const, id: c.id }), qty = { arg: 'qty' };
const least = (n: number): object => ({ cmp: '>=', a: qty, b: n }), most = (n: number): object => ({ cmp: '<=', a: qty, b: n }), over = (n: number, take: number): object => ({ op: '*', a: take, b: { op: 'max', a: 0, b: { op: '-', a: qty, b: n } } }), under = (n: number, take: number): object => ({ op: '*', a: take, b: { op: 'max', a: 0, b: { op: '-', a: n, b: qty } } });
const from = (who: string, amount: number | object): object => ({ do: 'transfer_coins', from: who, to: 'treasury', amount });
/** A dry morning at the market. Nobody but whom a test names does anything by habit. */
function market(flag = true) {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!; s.creatures = {}; s.offers = {}; s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; if (!flag) delete s.trueLots;
  s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: 47, y: 47 }, ownerId: null, condition: 100 } as never; for (const id in s.nodes) if (['rock', 'ore_vein'].includes(s.nodes[id]!.kind)) s.nodes[id]!.amount = 0;
  for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.needs = { fed: 100, energy: 100, health: 100 }; for (const k of new Set(c.items.map(i => i.item))) destroyItem(s, bag(c), k, countItem(s, bag(c), k)); createItem(s, bag(c), 'tool', 1); }
  const purse = (c: Character, n: number): void => { s.treasury += c.coins - n; c.coins = n; };
  return { s, all, of, purse, give: (c: Character, item: string, n: number): void => createItem(s, bag(c), item, n),
    law: (requires: object | true, coins: object | number = 0, effects: object[] = []): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions, take_offer: { ...s.rules.actions.take_offer, requires: requires as never, coins: coins as never, effects: effects as never } } }; },
    onSale: (when: object | true, effect: object): void => { s.rules = { ...s.rules, triggers: [...s.rules.triggers, { id: 'extra', on: 'item_sold', when, effects: [effect] } as never] }; },
    walk: (coins: number): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins } } }; },
    sells: (c: Character, item: string, n: number, unitPrice: number): string => { const id = `s_${item}`; s.offers[id] = { id, by: c.id, side: 'sell', item, qty: n, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: 9e6 }; s.nextId++; createItem(s, { kind: 'offer', id }, item, n); atStall(s, c.id); return id; },
    wants: (c: Character, item: string, n: number, unitPrice: number): string => { const id = `b_${item}_${unitPrice}`; s.offers[id] = { id, by: c.id, side: 'buy', item, qty: n, unitPrice, items: [], coins: n * unitPrice, postedTick: s.tick, expiresTick: 9e6 }; s.nextId++; s.treasury -= Math.max(0, n * unitPrice - c.coins); c.coins = Math.max(0, c.coins - n * unitPrice); return id; },
    first: (c: Character): Action | undefined => { c.driver = 'routine'; return routinePlan(s, c.id)[0]; }, run: (n: number, ok = (): boolean => false) => { const seen = []; for (let i = 0; i < n && !ok(); i++) seen.push(...applyTick(s, [])); return seen; } };
}
/** Two at the stall ask for three of the four that are left, one a little later than the other. */
function race(driver: 'human' | 'routine', law: (t: ReturnType<typeof market>) => void, flag = true) {
  const t = market(flag), [a, b] = [t.of('miner'), t.of('woodcutter')], id = t.sells(t.of('carpenter'), 'meal', 4, 18); for (const c of [a, b]) { t.purse(c, 162); c.pos = { x: 47, y: 50 }; c.ate = 'berries'; } law(t);
  const buy: Action = { type: 'take_offer', offerId: id, qty: 3 }, seen = [...applyTick(t.s, [{ kind: 'plan', characterId: a.id, actions: [buy] }])]; seen.push(...t.run(3), ...applyTick(t.s, [{ kind: 'plan', characterId: b.id, actions: [buy] }])); if (driver === 'routine') { b.driver = 'routine'; b.needs.fed = 45; }
  seen.push(...t.run(60)); return { ...t, b, got: seen.filter(e => e.type === 'item_sold' && e.targetId === b.id).map(e => e.data.qty), paid: 162 - b.coins, failed: seen.filter(e => e.type === 'action_failed').map(e => e.data.error) };
}
test('whoever comes second is held to the law and the fee for what is really left', () => {
  const one = race('human', t => t.law(least(2))); expect(one.got).toEqual([]); expect(one.failed).toEqual(['not_allowed']); expect(race('human', t => t.law(least(2)), false).got).toEqual([1]); expect(actionError(one.s, one.b.id, { type: 'take_offer', offerId: 's_meal', qty: 3 })).toBe('not_allowed');
  // What there is, for what one costs: less than they had said yes to. If it came to more, they would be asked again.
  const fee_ = race('human', t => t.law(true, under(2, 25))); expect([fee_.got, fee_.paid]).toEqual([[1], 43]); const dear = race('human', t => t.law(true, under(2, 60))); expect([dear.got, dear.paid, dear.failed]).toEqual([[], 0, ['no_reason']]);
  expect(race('human', () => {})).toMatchObject({ got: [1], paid: 18, failed: [] });
  // By habit they look for something else, and nothing went wrong.
  const habit = race('routine', t => t.law(least(2))); expect(habit.got).toEqual([]); expect(habit.failed).toEqual([]); expect(race('routine', () => {})).toMatchObject({ got: [1], paid: 18, failed: [] });
});
test('an order that has shrunk is filled as far as the law lets them, and not at a loss', () => {
  const bring = (law: (t: ReturnType<typeof market>) => void, driver: 'human' | 'routine' = 'human', flag = true) => { const t = market(flag), c = t.of('miner'); t.purse(c, 40); t.give(c, 'stone', 3); c.pos = { x: 47, y: 52 }; const id = t.wants(t.of('healer'), 'stone', 3, 5); law(t); applyTick(t.s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'take_offer', offerId: id, qty: 3 }] }]); c.driver = driver; t.s.offers[id]!.qty = 1; t.s.offers[id]!.coins = 5; t.of('healer').coins += 10; t.run(40, () => !t.s.offers[id]); return c.coins; };
  expect(bring(() => {})).toBe(45); expect(bring(t => t.law(least(2)))).toBe(40); expect(bring(t => t.law(least(2)), 'human', false)).toBe(45); expect(bring(t => t.law(true, under(2, 9)), 'routine')).toBe(40);
});
test('nobody pays to give away what they have, whichever way the laws take it', () => {
  const two = (law: (t: ReturnType<typeof market>) => void, flag = true): number => { const t = market(flag), c = t.of('miner'); t.purse(c, 40); t.give(c, 'stone', 2); c.pos = { x: 48, y: 50 }; t.wants(t.of('healer'), 'stone', 2, 3); law(t); c.driver = 'routine'; t.run(200); return c.coins; };
  expect(two(() => {})).toBe(46);
  const bulk = (t: ReturnType<typeof market>): void => t.onSale(least(2), from('actor', 7)), flat = (t: ReturnType<typeof market>): void => t.law(true, 0, [from('actor', 7)]); expect([two(bulk, false), two(flat, false)]).toEqual([39, 39]); expect([two(bulk), two(flat)]).toEqual([46, 40]); expect(two(t => t.law(true, 0, [from('actor', over(1, 7))]))).toBe(46);
  // Nothing they could bring would pay.
  expect(two(t => t.onSale(true, from('actor', 9)))).toBe(40); expect(two(t => t.law(true, 0, [from('actor', 9)]))).toBe(40);
  // The fee is asked for of the purse they come with.
  const poorer = { op: '*', a: 7, b: { op: 'max', a: 0, b: { op: '-', a: 40, b: { stat: 'coins', of: 'actor' } } } }, walked = (flag: boolean): string | undefined => { const t = market(flag), c = t.of('miner'); t.purse(c, 40); t.give(c, 'stone', 2); c.pos = { x: 45, y: 48 }; t.wants(t.of('healer'), 'stone', 2, 3); t.walk(1); t.law(true, poorer); return t.first(c)?.type; }; expect(walked(false)).toBe('take_offer'); expect(walked(true)).not.toBe('take_offer');
});
function hungry(coins: number, goods: [string, number, number][], flag = true) {
  const t = market(flag), c = t.of('miner'); t.purse(c, coins); c.needs = { fed: 45, energy: 95, health: 100 }; c.ate = 'berries'; c.pos = { x: 47, y: 52 }; for (const g of goods) t.sells(t.of('carpenter'), ...g);
  return { ...t, c, picks: (): [string, number] | string => { const a = t.first(c); return a?.type === 'take_offer' ? [a.offerId, a.qty] : a!.type; } };
}
test('of the numbers they could buy, the one that costs least in the end, whether the law takes its share as a fee or at the sale', () => {
  for (const flag of [true, false]) { const t = hungry(70, [['meal', 6, 18]], flag); t.onSale({ cmp: '<', a: qty, b: 2 }, from('target', 42)); expect(t.picks()).toEqual(['s_meal', flag ? 2 : 1]); }
  // The same for any number, or the smaller of two that come to the same.
  const flat = hungry(70, [['meal', 6, 18]]); flat.onSale(true, from('target', 5)); expect(flat.picks()).toEqual(['s_meal', 1]);
});
test('bread at the next stall leaves the builder paid, though a loaf far off has the lower price', () => {
  const shop = (flag: boolean, step: number) => { const t = hungry(30, [['meal', 6, 12], ['bread', 6, 9]], flag), b = t.all.find(x => isBuilder(x) && x !== t.c)!, baker = t.of('baker'); expect(fee(t.s) * SITE_STEPS).toBe(20); t.walk(step);
    t.s.buildings.h1 = { id: 'h1', kind: 'house', pos: { x: 60, y: 47 }, ownerId: t.c.id, condition: 100, site: { step: 0, has: {}, builder: b.id } } as never; t.s.buildings.k1 = { id: 'k1', kind: 'bakery', pos: { x: 47, y: 60 }, ownerId: baker.id, condition: 100 } as never; baker.pos = { x: 47, y: 63 }; t.c.pos = { x: 47, y: 50 };
    t.s.offers.far = { id: 'far', by: baker.id, side: 'sell', item: 'bread', qty: 6, unitPrice: 6, items: [], coins: 0, postedTick: t.s.tick, expiresTick: 9e6, shop: 'k1' }; t.s.nextId++; createItem(t.s, { kind: 'offer', id: 'far' }, 'bread', 6); baker.current = { action: { type: 'wait', shopId: 'k1', ticks: 9e6 }, path: [], phase: 'doing', ticksLeft: 9e6, repaths: 0 }; return t.picks(); };
  expect(shop(true, 1)).toEqual(['s_bread', 1]); expect(shop(false, 1)).toEqual(['s_meal', 1]); expect(shop(true, 0)).toEqual(['far', 1]);
});
test('four in lots of two or three are two and two, and nobody comes back for what the law will not let them have', () => {
  const law = { all: [least(2), most(3)] }, among = (...l: number[]) => (n: number): boolean => l.includes(n);
  expect([split(4, 4, among(2, 3)), split(5, 5, among(2, 3)), split(4, 3, among(2, 3)), split(5, 5, among(2)), split(3, 3, among(2)), split(3, 3, among(4)), split(7, 7, among(1, 2, 3, 4, 5, 6, 7))]).toEqual([2, 3, 2, 2, 2, 0, 7]);
  const bring = (flag: boolean): number => { const t = market(flag), c = t.of('miner'); t.purse(c, 40); t.give(c, 'stone', 4); const id = t.wants(t.of('healer'), 'stone', 4, 3); t.of('healer').pos = { x: 90, y: 90 }; t.law(law); c.driver = 'routine'; t.run(600, () => !t.s.offers[id]); return t.s.offers[id]?.qty ?? 0; };
  expect(bring(false)).toBe(1); expect(bring(true)).toBe(0);
  const fetch = (n: number, flag = true) => { const t = market(flag), c = t.of('miner'); c.pos = { x: 47, y: 52 }; t.s.offers.k = { id: 'k', by: c.id, side: 'kept', item: 'stone', qty: n, unitPrice: 3, items: [], coins: 0, postedTick: t.s.tick, expiresTick: 9e6 }; t.s.nextId++; createItem(t.s, { kind: 'offer', id: 'k' }, 'stone', n); t.law(law); c.driver = 'routine'; const no = t.run(900).filter(e => e.type === 'action_failed').length; return [t.s.offers.k?.qty ?? 0, no]; };
  expect(fetch(4)).toEqual([0, 0]); expect(fetch(1)).toEqual([1, 0]); expect(fetch(4, false)[0]).toBe(1); expect(fetch(4, false)[1]).toBeGreaterThan(0);
});
test('stones on the way to one order are not set aside for it a second time, and nobody digs for what others have', () => {
  const digs = (stock: number[], flag = true): boolean => { const t = market(flag), miner = t.of('miner'), other = t.of('farmer'), idle = t.of('fisher'), by = t.of('healer'); idle.job = 'hunter'; for (const k in t.s.nodes) delete t.s.nodes[k]; t.s.nodes.v9 = { id: 'v9', kind: 'ore_vein', pos: { x: 46, y: 45 }, amount: 20, ownerId: null };
    for (const c of [miner, other, idle]) { t.purse(c, 40); t.give(c, 'wood', 1); t.give(c, 'bread', 4); } t.give(idle, 'fish', 20); idle.pos = { x: 48, y: 52 }; t.purse(by, 300); t.wants(by, 'ore', 2, 6); const high = t.wants(by, 'ore', 2, 8);
    [miner, other].forEach((c, i) => { if (stock[i]) t.give(c, 'ore', stock[i]!); c.pos = { x: 47, y: 52 }; c.driver = 'routine'; }); if (stock.length === 1) miner.current = { action: { type: 'take_offer', offerId: high, qty: 2 }, path: [{ x: 47, y: 51 }], phase: 'walking', ticksLeft: 5, repaths: 0 };
    idle.driver = 'routine'; return routinePlan(t.s, idle.id).some(a => a.type === 'gather' && a.targetId === 'v9'); };
  expect(digs([4], false)).toBe(true); expect(digs([4])).toBe(false); expect(digs([2])).toBe(true); expect(digs([3])).toBe(true);
  // Two people with two each see to both orders between them.
  expect(digs([2, 2])).toBe(false); expect(digs([2, 0])).toBe(true);
});
test('what the builder is owed does not go into wood for the workshop', () => {
  const wood = (coins: number, flag = true) => { const t = market(flag), c = t.of('carpenter'), b = t.of('miner'); t.purse(c, coins); delete c.skills.building; c.late = { at: t.s.tick, for: 'plank' }; b.skills.building = 100; b.pos = { x: 20, y: 20 }; for (const k in t.s.nodes) if (['tree', 'field'].includes(t.s.nodes[k]!.kind)) delete t.s.nodes[k]; c.pos = { x: 47, y: 52 }; destroyItem(t.s, bag(c), 'tool', 1); t.s.buildings.w0 = { id: 'w0', kind: 'workshop', pos: { x: 66, y: 60 }, ownerId: b.id, condition: 100 } as never; t.sells(t.of('woodcutter'), 'wood', 8, 4); t.s.buildings.w1 = { id: 'w1', kind: 'workshop', pos: { x: 60, y: 47 }, ownerId: c.id, condition: 100, site: { step: 0, has: { wood: 99, stone: 99, plank: 99 }, builder: b.id } } as never; const a = t.first(c); return a?.type === 'take_offer' ? a.qty : 0; };
  expect([wood(29, false), wood(23, false)]).toEqual([6, 5]); expect([wood(29), wood(23), wood(60)]).toEqual([2, 0, 6]);
});
test('what falls due by the clock is no part of a price, and towns from before go on as they were', () => {
  const t = market(), c = t.of('miner'), id = t.sells(t.of('carpenter'), 'meal', 4, 18); t.purse(c, 100); c.pos = { x: 47, y: 50 }; t.s.rules = { ...t.s.rules, triggers: [...t.s.rules.triggers, { id: 'levy', on: 'character_day', when: true, effects: [from('actor', 2)] } as never] };
  const buy: Action = { type: 'take_offer', offerId: id, qty: 1 }; expect(coinsAfter(t.s, c.id, buy)).toBeUndefined(); const old = createWorld(7, 11, 'wild'); delete old.trueLots; bringUpToDate(old); expect(old.trueLots).toBe(true); expect(audit(old)).toEqual([]);
});
