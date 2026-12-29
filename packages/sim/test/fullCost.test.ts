import type { Action, Building, Character } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, bringUpToDate, createItem, createWorld, footprint, optionsFor, routinePlan } from '../src/index';
import { flowersWanted, meadowNear } from '../src/flowers';
import { inTurn } from '../src/terms';
import { bag, from, least, market, most, over, qty, under } from './marketDay';

/** Three of the last four meals go to somebody a moment before; one is left for whoever comes second. */
function second(law: (t: ReturnType<typeof market>) => void, flag = true) {
  const t = market(), [a, b] = [t.of('miner'), t.of('woodcutter')], id = t.sells(t.of('carpenter'), 'meal', 4, 18); if (!flag) delete t.s.fullCost; for (const c of [a, b]) { t.purse(c, 162); c.pos = { x: 47, y: 50 }; } law(t);
  const buy: Action = { type: 'take_offer', offerId: id, qty: 3 }, seen = applyTick(t.s, [{ kind: 'plan', characterId: a.id, actions: [buy] }]); seen.push(...t.run(3), ...applyTick(t.s, [{ kind: 'plan', characterId: b.id, actions: [buy] }]), ...t.run(60));
  return { paid: 162 - b.coins, failed: seen.filter(e => e.type === 'action_failed' && e.actorId === b.id).map(e => e.data.error) };
}
test('nobody pays more for the one that is left than for the three they said yes to, however the law takes it', () => {
  const small = { cmp: '<', a: qty, b: 2 }, sale = (t: ReturnType<typeof market>): void => t.onSale(small, from('target', 80)), deed = (t: ReturnType<typeof market>): void => t.law(true, 0, [from('actor', under(2, 80))]);
  for (const law of [sale, deed]) { expect(second(law, false).paid).toBe(98); expect(second(law)).toEqual({ paid: 0, failed: ['no_reason'] }); }
  // Less for less is what they agreed to, and so is a levy that was there all along.
  expect(second(() => undefined)).toEqual({ paid: 18, failed: [] }); expect(second(t => t.onSale(true, from('target', 5)))).toEqual({ paid: 23, failed: [] });
});
test('whoever brings fewer than they meant to is not held to have paid for it', () => {
  const t = market(), a = t.of('miner'), b = t.of('woodcutter'), id = t.wants(t.of('healer'), 'stone', 4, 6); for (const c of [a, b]) { t.purse(c, 50); t.give(c, 'stone', 3); c.pos = { x: 47, y: 50 }; } t.onSale(true, from('actor', 2));
  const bring: Action = { type: 'take_offer', offerId: id, qty: 3 }; applyTick(t.s, [{ kind: 'plan', characterId: a.id, actions: [bring] }]); t.run(3); applyTick(t.s, [{ kind: 'plan', characterId: b.id, actions: [bring] }]); t.run(60); expect(b.lastError).toBeNull(); expect(b.coins).toBeGreaterThan(50);
});
test('the menu offers every number that the law allows, and is closed only where there is none', () => {
  const t = market(), c = t.of('miner'); t.purse(c, 100); c.pos = { x: 47, y: 47 + footprint(t.s.rules, t.s.buildings.m1!).h }; const id = t.sells(t.of('carpenter'), 'meal', 4, 18), of = (o: string) => optionsFor(t.s, c.id).find(x => x.action.type === 'take_offer' && x.action.offerId === o)!;
  expect(of(id).lots).toBeUndefined(); t.law(least(2)); expect(of(id)).toMatchObject({ lots: [2, 3, 4], action: { qty: 2 }, needs: 'qty' }); expect(of(id).why).toBeUndefined();
  t.law({ all: [least(2), most(3)] }); t.s.offers.k = { id: 'k', by: c.id, side: 'kept', item: 'stone', qty: 6, unitPrice: 3, items: [], coins: 0, postedTick: t.s.tick, expiresTick: 9e6 }; t.s.nextId++; createItem(t.s, { kind: 'offer', id: 'k' }, 'stone', 6); expect(of('k')).toMatchObject({ lots: [2, 3], needs: 'qty' }); expect(of('k').why).toBeUndefined();
  t.law(false as never); expect(of(id).why).toBeDefined(); expect(of('k').why).toBeDefined();
});
test('what they ordered is fetched in lots that the purse lasts for', () => {
  const costs: Record<number, number> = { 2: 1, 3: 6 }, of = (n: number): number | null => costs[n] ?? null;
  expect([inTurn(6, 6, of), inTurn(6, 8, of), inTurn(6, 12, of), inTurn(6, 3, of), inTurn(6, 2, of), inTurn(1, 9, of), inTurn(5, 7, of), inTurn(3, 1, of), inTurn(4, 99, () => 0)]).toEqual([2, 2, 3, 2, 2, 0, 3, 2, 4]);
  const left = (coins: number, flag = true): number => { const t = market(), c = t.of('miner'); if (!flag) delete t.s.fullCost; t.purse(c, coins); c.pos = { x: 47, y: 50 }; t.s.offers.k = { id: 'k', by: c.id, side: 'kept', item: 'stone', qty: 6, unitPrice: 3, items: [], coins: 0, postedTick: t.s.tick, expiresTick: 9e6 }; t.s.nextId++; createItem(t.s, { kind: 'offer', id: 'k' }, 'stone', 6); t.law({ all: [least(2), most(3)] }, { op: '+', a: 1, b: over(2, 5) }); c.driver = 'routine'; t.run(900, () => !t.s.offers.k); return t.s.offers.k?.qty ?? 0; };
  expect(left(6, false)).toBe(3); for (const coins of [3, 6, 8, 12]) expect(left(coins)).toBe(0);
});
test('a change from yesterday is bought where it costs least with the way there', () => {
  const picks = (flag: boolean, step: number): string | undefined => { const t = market(), c = t.of('miner'), baker = t.of('baker'); if (!flag) delete t.s.fullCost; t.purse(c, 80); c.needs = { fed: 45, energy: 95, health: 100 }; c.ate = 'meal'; c.pos = { x: 47, y: 50 }; t.sells(t.of('carpenter'), 'bread', 6, 9); t.walk(step);
    t.s.buildings.k1 = { id: 'k1', kind: 'bakery', pos: { x: 47, y: 60 }, ownerId: baker.id, condition: 100 } as never; baker.pos = { x: 47, y: 63 }; t.s.offers.far = { id: 'far', by: baker.id, side: 'sell', item: 'bread', qty: 6, unitPrice: 6, items: [], coins: 0, postedTick: t.s.tick, expiresTick: 9e6, shop: 'k1' }; t.s.nextId++; createItem(t.s, { kind: 'offer', id: 'far' }, 'bread', 6); baker.current = { action: { type: 'wait', shopId: 'k1', ticks: 9e6 }, path: [], phase: 'doing', ticksLeft: 9e6, repaths: 0 };
    const a = t.first(c); return a?.type === 'take_offer' ? a.offerId : a?.type; };
  expect(picks(false, 5)).toBe('far'); expect(picks(true, 5)).toBe('s_bread'); expect(picks(true, 0)).toBe('far');
});

/** Somebody with a finished house and nothing to do on a dry morning, a few steps from a meadow. */
function home(change: (s: ReturnType<typeof createWorld>, c: Character) => void = () => undefined) {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.nodes = {}; s.offers = {}; s.season = 'spring'; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.pos = { x: 5, y: 5 }; x.needs = { fed: 100, energy: 100, health: 100 }; }
  const b: Building = s.buildings[c.homeId!]!; b.kind = 'house'; b.condition = 100; b.pos = { x: 40, y: 40 }; b.garden = { step: 4, at: { x: 46, y: 41 }, tick: s.tick }; s.buildings = { [b.id]: b }; c.pos = { x: 41, y: 40 + footprint(s.rules, b).h }; s.treasury += c.coins - 200; c.coins = 200; change(s, c);
  const fee = (coins: number, requires: unknown = true): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions, build: { ...s.rules.actions.build, coins, requires: requires as never } } }; };
  const digs = (): boolean => Array.from({ length: 30 }, () => routinePlan(s, c.id)).some(p => p.some(a => a.type === 'build' && 'flowersId' in a));
  return { s, c, b, fee, digs, act: { type: 'build', flowersId: b.id } as Action };
}
/** Whoever wants flowers at all. */
const keen = (s: ReturnType<typeof createWorld>, c: Character): void => { c.name = ['Ada', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal', 'Ida', 'Jan', 'Kit', 'Lou'].find(x => flowersWanted(s, x) === 5)!; };
test('nobody sets out for flowers that they could not afford to plant, or that the law forbids', () => {
  const t = home(keen); expect(t.digs()).toBe(true); t.fee(20); expect(t.digs()).toBe(true); t.s.treasury += t.c.coins - 39; t.c.coins = 39; for (const coins of [39, 40, 20]) { t.fee(coins); expect(t.digs()).toBe(false); } t.fee(0); expect(t.digs()).toBe(true); t.fee(0, false); expect(t.digs()).toBe(false);
  // Water comes to the same.
  const w = home(keen); w.b.flowers = { n: 5, tick: 0 }; expect(w.digs()).toBe(true); w.s.treasury += w.c.coins - 39; w.c.coins = 39; w.fee(39); expect(w.digs()).toBe(false);
});
test('not every home has flowers or as many, and no two clumps come from the same spot', () => {
  const t = home(), wants = Object.values(t.s.characters).concat(Object.values(createWorld(12, 25, 'wild').characters)).map(c => flowersWanted(t.s, c.name)); expect(new Set(wants).size).toBeGreaterThan(3); expect(Math.min(...wants)).toBe(0); expect(Math.max(...wants)).toBe(5);
  const k = home(keen), first = meadowNear(k.s, k.b.pos)!; k.c.pos = { ...first }; applyTick(k.s, [{ kind: 'plan', characterId: k.c.id, actions: [k.act] }]); for (let i = 0; i < 900 && !k.c.posy; i++) applyTick(k.s, []); expect(k.c.posy).toBe(true); const next = meadowNear(k.s, k.b.pos)!; expect(Math.max(Math.abs(next.x - first.x), Math.abs(next.y - first.y))).toBeGreaterThan(1);
  k.s.tick += 6 * 72000; expect(meadowNear(k.s, k.b.pos)).toEqual(first);
});
test('when the frost comes they put flowers and garden work down at once, and nothing fails later', () => {
  const t = home(keen); t.c.posy = true; applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [t.act, { type: 'wait', ticks: 50 }] }]); for (let i = 0; i < 60; i++) applyTick(t.s, []); expect(t.c.current?.action).toMatchObject({ type: 'build' });
  const seen = applyTick(t.s, [{ kind: 'set_season', season: 'winter' }]); expect(t.c.current?.action.type).not.toBe('build'); for (let i = 0; i < 900; i++) seen.push(...applyTick(t.s, [])); expect(seen.some(e => e.type === 'action_failed')).toBe(false); expect(actionError(t.s, t.c.id, t.act)).toBe('invalid');
});
test('older towns learn it', () => { const s = createWorld(7, 11, 'wild'); delete s.fullCost; bringUpToDate(s); expect(s.fullCost).toBe(true); expect(bag(Object.values(s.characters)[0]!).kind).toBe('character'); });
