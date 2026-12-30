import type { Character, Input, WorldState } from '@metaville/shared';
import { afterEach, expect, test, vi } from 'vitest';
import * as actions from '../src/actions';
import * as inventory from '../src/inventory';
import { BEARS, EXPERIMENTS, actionError, applyTick, audit, countItem, createItem, createWorld, deserialize, distance, footprint, hashState, isWalkable, nextRoad, pathTo, probe, roadsWanted, routinePlan, serialize, tile, tilePay } from '../src/index';
import { atStall } from './helpers';
afterEach(() => vi.restoreAllMocks());

const OFFICE = { planner: { name: 'Planner', chosenBy: 'vote' as const, seats: 1, days: 30, powers: ['plan' as const] } };
/** A settled town whose ways to work have been counted: six people between the market and the mill, four times each. */
function town(people = 6, times = 4): { s: WorldState; ids: string[]; mill: string } {
  const s = createWorld(4, 11, 'settled'), ids = Object.keys(s.characters), find = (kind: string) => Object.values(s.buildings).find(b => b.kind === kind)!, front = (kind: string) => { const r = footprint(s.rules, find(kind)); return { x: r.x + (r.w >> 1), y: r.y + r.h }; };
  for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; }
  s.rules = { ...s.rules, offices: OFFICE }; s.offices = { planner: { holders: [ids[0]!], votes: {}, until: 30 * 72_000 } }; s.treasury += 500; s.ledger.coins += 500;
  s.journeys = ids.slice(0, people).flatMap(by => Array.from({ length: times }, () => ({ by, from: front('market'), to: front('mill'), tick: s.tick })));
  return { s, ids, mill: find('mill').id };
}
const run = (s: WorldState, n: number, input: Input[] = []): string[] => { const out: string[] = []; for (let i = 0; i < n; i++) out.push(...applyTick(s, i === 0 ? input : []).map(e => e.type)); return out; };
const doing = (characterId: string, ...list: Extract<Input, { kind: 'plan' }>['actions']): Input[] => [{ kind: 'plan', characterId, actions: list }];
/** A road under way with this many tiles still to come, on open ground beside somebody. */
function begun(): ReturnType<typeof town> { const t = town(); run(t.s, 2500, doing(t.ids[0]!, { type: 'build', roadTo: t.mill })); expect(t.s.roads?.going?.to).toBe(t.mill); return t; }

test('a road is called for only where enough different people really went, and often enough', () => {
  expect(roadsWanted(town().s)[0]?.why).toBe('6 people went this way 24 times in the last 3 days');
  expect(roadsWanted(town(2, 30).s)).toEqual([]); expect(roadsWanted(town(6, 2).s)).toEqual([]);
  const old = town().s; for (const j of old.journeys!) j.tick -= 4 * 72_000; expect(roadsWanted(old)).toEqual([]);
});
test('only whoever plans the town has a road laid, and only for a reason', () => {
  const { s, ids, mill } = town(); expect(actionError(s, ids[0]!, { type: 'build', roadTo: mill })).toBeNull(); expect(actionError(s, ids[1]!, { type: 'build', roadTo: mill })).toBe('not_allowed');
  expect(actionError(s, ids[0]!, { type: 'build', roadTo: 'b0' })).toBe('bad_target'); const none = town(1); expect(actionError(none.s, ids[0]!, { type: 'build', roadTo: none.mill })).toBe('no_reason');
});
test('a road is no longer than the town can pay for, and none is begun by a poor town', () => {
  const { s, ids } = town(), all = nextRoad(s, s.characters[ids[0]!]!)!.tiles.length, pay = tilePay(s); s.ledger.coins += 100 + pay * 12 - s.treasury; s.treasury = 100 + pay * 12; run(s, 1);
  expect(all).toBeGreaterThan(12); expect(nextRoad(s, s.characters[ids[0]!]!)?.tiles).toHaveLength(12);
  s.ledger.coins -= s.treasury - 100; s.treasury = 100; run(s, 1); expect(nextRoad(s, s.characters[ids[0]!]!)).toBeNull();
});
test('each stone is brought by somebody, used up, and paid for by the town once it lies there', () => {
  const { s, ids } = begun(), ch = s.characters[ids[1]!]!, stones = s.ledger.items.stone ?? 0; createItem(s, { kind: 'character', id: ch.id }, 'stone', 2);
  const coins = ch.coins, bank = s.treasury, pay = tilePay(s), left = s.roads!.going!.tiles.length; run(s, 3000, doing(ch.id, { type: 'build', pave: true }));
  expect(s.roads!.laid).toHaveLength(1); expect(s.roads!.going!.tiles).toHaveLength(left - 1); expect(ch.coins).toBe(coins + pay); expect(s.treasury).toBe(bank - pay); expect(s.ledger.items.stone).toBe(stones + 1); expect(audit(s)).toEqual([]);
  // With no stone nothing is laid, and an interrupted one costs nothing.
  expect(actionError(s, ids[2]!, { type: 'build', pave: true })).toBe('no_item'); const c2 = ch.coins; run(s, 60, doing(ch.id, { type: 'build', pave: true })); run(s, 5, [{ kind: 'set_rules', rules: { ...s.rules, actions: { ...s.rules.actions, build: { ...s.rules.actions.build, enabled: false } } } }]);
  expect(s.roads!.laid).toHaveLength(1); expect(ch.coins).toBe(c2); expect(ch.items.find(k => k.item === 'stone')?.qty).toBe(1); expect(audit(s)).toEqual([]);
});
test('a town without money pays for nothing, and gets nothing', () => {
  const { s, ids } = begun(); createItem(s, { kind: 'character', id: ids[1]! }, 'stone', 1); s.ledger.coins -= s.treasury; s.treasury = 0; expect(actionError(s, ids[1]!, { type: 'build', pave: true })).toBe('no_coins');
});
test('people go twice as fast on laid stones, and go round by them when that is quicker', () => {
  const s = createWorld(1, 11, 'wild'), row = Array.from({ length: s.height }, (_, y) => y).find(y => y > 3 && Array.from({ length: 17 }, (_, i) => [0, 1, 2].every(j => isWalkable(s, { x: 20 + i, y: y + j }))).every(Boolean))!, from = { x: 20, y: row }, to = { x: 36, y: row };
  const c = Object.values(s.characters)[0]!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; }
  const walk = (): number => { c.pos = { ...from }; run(s, 1, doing(c.id, { type: 'move', to })); let n = 1; for (; c.current && n < 500; n++) applyTick(s, []); expect(c.pos).toEqual(to); return n; };
  const plain = walk(); s.roads = { laid: Array.from({ length: 17 }, (_, i) => (row + 2) * s.width + 20 + i) };
  expect(pathTo(s, from, tile(to), 0)!.filter(p => p.y === row + 2).length).toBeGreaterThan(12); expect(walk()).toBeLessThan(plain * 0.8);
  // For a short way it is not worth going round.
  expect(pathTo(s, from, tile({ x: 23, y: row }), 0)).toHaveLength(3);
});
test('nothing is built on a road, nor where one is about to be laid', () => {
  const { s, ids } = begun(), g = s.roads!.going!, at = g.tiles.find(p => Object.values(s.characters).every(c => Math.abs(c.pos.x - p.x) + Math.abs(c.pos.y - p.y) > 6)) ?? g.tiles.at(-1)!; for (const p of g.tiles) s.terrain[p.y * s.width + p.x] = 'grass';
  const tryIt = (): unknown => actionError(s, ids[1]!, { type: 'build', kind: 'well', at }); expect(tryIt()).toBe('planned');
  s.roads = { laid: [at.y * s.width + at.x] }; expect(tryIt()).toBe('bad_target'); delete s.roads; expect(tryIt()).not.toBe('bad_target');
});
test('more than half of the town stops a road, what lies there stays, and it is not begun again at once', () => {
  const { s, ids, mill } = begun(); s.roads!.laid.push(5); for (const id of ids.slice(3, 9)) run(s, 1, doing(id, { type: 'petition', road: true, stance: 'against', text: 'Too dear.' })); run(s, 400);
  expect(s.roads).toEqual({ laid: [5], rest: expect.any(Number) }); expect(actionError(s, ids[0]!, { type: 'build', roadTo: mill })).toBe('not_allowed');
});
test('without anybody who may plan, no ways are kept and no more is laid', () => {
  const { s } = begun(); s.roads!.laid.push(5); delete s.rules.offices; run(s, 3001); expect(s.journeys).toBeUndefined(); expect(s.roads).toEqual({ laid: [5] });
});
test('a half-laid road goes on after the town is saved and opened, just as it would have', () => {
  const { s, ids } = begun(); createItem(s, { kind: 'character', id: ids[1]! }, 'stone', 2); const t = deserialize(serialize(s)); for (const w of [s, t]) run(w, 1500, doing(ids[1]!, { type: 'build', pave: true }, { type: 'build', pave: true })); expect(s.roads!.laid.length).toBeGreaterThan(0); expect(hashState(t)).toBe(hashState(s));
});
test('the morning checks would find a road laid from nothing', () => {
  const only = EXPERIMENTS.filter(e => e.id === 'pave_with_nothing'), s = createWorld(1, 11, 'wild'), real = actions.actionError; expect(probe(s, only)).toEqual({ tried: 1, skipped: [], findings: [] });
  vi.spyOn(actions, 'actionError').mockImplementation((w, id, a) => { const e = real(w, id, a); return e === 'no_item' ? null : e; }); expect(probe(s, only).findings.map(f => f.id)).toEqual(['pave_with_nothing']);
});
// Ten of eleven stones lay before the healer's door, and for want of eight coins above the reserve the last never came.
test('the last stones of a road already begun are paid for out of what the town keeps back', () => {
  const at = (left: number, bank: number): string | null => { const { s, ids } = begun(); createItem(s, { kind: 'character', id: ids[1]! }, 'stone', 4); const g = s.roads!.going!; g.tiles = g.tiles.slice(0, left); s.ledger.coins += bank - s.treasury; s.treasury = bank; return actionError(s, ids[1]!, { type: 'build', pave: true }); };
  expect(at(3, 60)).toBeNull(); expect(at(4, 60)).toBe('no_coins'); expect(at(4, 200)).toBeNull(); expect(at(1, 2)).toBe('no_coins');
  const { s, ids } = town(), c = s.characters[ids[1]!]!; s.roads = { laid: [], worn: [c.pos.y * s.width + c.pos.x + 1] }; createItem(s, { kind: 'character', id: c.id }, 'stone', 1); s.ledger.coins += 60 - s.treasury; s.treasury = 60; expect(actionError(s, c.id, { type: 'build', pave: true })).toBe('no_coins');
});
test.each([4, 5])('a free town that lets somebody plan lays a road by itself, and pays for no more than lies there: town %i', seed => {
  // Which day it is depends on how the town gets on. In some the last stones wait until there is money for them.
  const s = createWorld(seed, 11, 'wild'), told: string[] = []; for (let i = 0; i < 72_000 * 11 && !told.includes('road_finished'); i++) told.push(...applyTick(s, i === 3000 ? [{ kind: 'set_rules', rules: { ...s.rules, offices: OFFICE } }] : []).filter(e => e.type.startsWith('road_')).map(e => e.type));
  expect(told.slice(0, 2)).toEqual(['road_begun', 'road_finished']); expect(s.roads!.laid.length).toBeGreaterThanOrEqual(5); expect(audit(s)).toEqual([]);
  // On which morning a road is done says nothing about who is ill just then: that has a test of its own.
  expect(probe(s).findings.filter(f => f.id !== 'hurt_without_help')).toEqual([]);
}, 30_000);
test('most of a young town may be unwell before there is a healer, but help comes within two and a half days', () => {
  // Town 7 waits the longest of the first thirty.
  const s = createWorld(7, 11, 'wild'), only = EXPERIMENTS.filter(e => e.id === 'hurt_without_help'); let since = 0, longest = 0;
  while (s.tick < 72_000 * 6) { applyTick(s, []); if (s.tick % 500) continue; if (probe(s, only).findings.length === 0) since = s.tick; longest = Math.max(longest, s.tick - since); }
  expect(longest).toBeLessThan(72_000 * 2.5); expect(Object.values(s.buildings).some(b => b.kind === 'healer' && !b.site)).toBe(true);
}, 60_000);
test('a stone works loose after many steps, and is laid again by somebody who is paid for it', () => {
  const { s, ids } = town(), c = s.characters[ids[1]!]!, y = c.pos.y, x = c.pos.x, tile0 = y * s.width + x + 1; s.roads = { laid: [tile0], steps: { [tile0]: BEARS - 2 } }; expect(isWalkable(s, { x: x + 1, y })).toBe(true);
  const step = (to: number): void => { run(s, 12, doing(c.id, { type: 'move', to: { x: to, y } })); }; step(x + 1); expect(s.roads!.laid).toEqual([tile0]); step(x); step(x + 1); expect(s.roads!.laid).toEqual([]); expect(s.roads!.worn).toEqual([tile0]);
  step(x); expect(actionError(s, c.id, { type: 'build', kind: 'well', at: { x: x + 1, y } })).not.toBeNull(); createItem(s, { kind: 'character', id: c.id }, 'stone', 1); const coins = c.coins; run(s, 1200, doing(c.id, { type: 'build', pave: true }));
  expect(s.roads).toEqual({ laid: [tile0], steps: {} }); expect(c.coins).toBeGreaterThan(coins); expect(audit(s)).toEqual([]);
});
/** The same town with a square set aside round the market, a first road laid, and so many people come to trade so often. */
function trading(people = 6, times = 4): ReturnType<typeof town> {
  const t = town(people, times), { s, ids } = t, market = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, market); s.journeys = s.journeys!.map(j => ({ ...j, from: j.to, to: { x: r.x, y: r.y + r.h }, trade: true as const }));
  s.plan = { areas: { square: { x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6, by: ids[0]!, why: 'x', against: [] } } }; s.roads = { laid: [0] }; return t;
}
test('where many come to trade, the ground round the market is paved, inside the square and nowhere else', () => {
  const { s, ids } = trading(), market = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, market); for (let y = r.y - 3; y < r.y + r.h + 3; y++) for (let x = r.x - 3; x < r.x + r.w + 3; x++) if (s.terrain[y * s.width + x] === 'path') s.terrain[y * s.width + x] = 'grass';
  const all = roadsWanted(s)[0]!; expect(all.to).toBe(market.id); expect(all.why).toBe('6 people came here to trade 24 times in the last 3 days'); expect(all.tiles.length).toBeGreaterThan(10);
  for (const p of all.tiles) { expect(distance(p, r)).toBeGreaterThan(0); expect(distance(p, r)).toBeLessThanOrEqual(2); expect(isWalkable(s, p)).toBe(true); }
  run(s, 2500, doing(ids[0]!, { type: 'build', roadTo: market.id })); expect(s.roads!.going?.to).toBe(market.id);
  for (const how of [(x: WorldState) => { delete x.plan; }, (x: WorldState) => { x.roads = { laid: [] }; }, (x: WorldState) => { x.journeys = x.journeys!.slice(0, 5); }]) { const t = trading().s; how(t); expect(roadsWanted(t).some(x => x.to === market.id)).toBe(false); }
});

test('what is promised for a tile is paid in whole coins, whatever a stone last cost, or nothing happens at all', () => {
  for (const each of [2.5, 3, 0.4]) for (const mending of [false, true]) {
    const { s, ids } = begun(), c = s.characters[ids[1]!]!; for (const id in s.offers) if (s.offers[id]!.item === 'stone') delete s.offers[id]; s.sales.push({ tick: s.tick, item: 'stone', qty: 2, unitPrice: each });
    if (mending) s.roads!.worn = [s.roads!.going!.tiles[0]!.y * s.width + s.roads!.going!.tiles[0]!.x]; createItem(s, { kind: 'character', id: c.id }, 'stone', 1);
    const pay = tilePay(s), coins = c.coins, bank = s.treasury; expect(Number.isInteger(pay)).toBe(true); expect(pay).toBeGreaterThan(0); run(s, 3000, doing(c.id, { type: 'build', pave: true }));
    expect(s.roads!.laid).toHaveLength(1); expect(c.coins).toBe(coins + pay); expect(s.treasury).toBe(bank - pay); expect(audit(s)).toEqual([]);
  }
});
test('whoever is on the way to lay a stone stops at once, and pays for no more steps, when the road is given up', () => {
  for (const how of ['many', 'planner'] as const) {
    const { s, ids } = begun(), c = s.characters[ids[1]!]!; c.coins += 200; s.ledger.coins += 200; c.pos = { x: 10, y: 40 }; createItem(s, { kind: 'character', id: c.id }, 'stone', 1);
    run(s, 1, [{ kind: 'set_rules', rules: { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: 1 } } } }]); run(s, 20, doing(c.id, { type: 'build', pave: true })); expect(c.current?.phase).toBe('walking'); expect(c.current!.path.length).toBeGreaterThan(8);
    for (const id of how === 'many' ? ids.slice(3, 9) : [ids[0]!]) run(s, 1, doing(id, { type: 'petition', road: true, stance: 'against', text: 'No.' })); for (let i = 0; i < 400 && s.roads?.going; i++) run(s, 1); expect(s.roads?.going, how).toBeUndefined();
    const coins = c.coins, at = { ...c.pos }; run(s, 300); expect([c.coins, c.pos, c.lastError], how).toEqual([coins, at, 'bad_target']); expect(c.items.find(k => k.item === 'stone')?.qty).toBe(1);
  }
});
test('when the next stone belongs somewhere else, whoever is on the way goes there instead', () => {
  const { s, ids } = begun(), c = s.characters[ids[1]!]!, g = s.roads!.going!; c.pos = { x: 10, y: 40 }; createItem(s, { kind: 'character', id: c.id }, 'stone', 1); run(s, 20, doing(c.id, { type: 'build', pave: true })); const far = g.tiles.at(-1)!; g.tiles = [far]; run(s, 5);
  expect(distance(c.current!.path.at(-1)!, tile(far))).toBeLessThanOrEqual(1);
});
test('a longer road is only called for by the ways that the new stones make shorter', () => {
  const { s, mill } = town(), first = roadsWanted(s).find(r => r.to === mill)!, some = first.tiles.slice(0, 3); s.roads = { laid: some.map(p => p.y * s.width + p.x) }; run(s, 1);
  expect(roadsWanted(s).some(r => r.to === mill)).toBe(true);
  // Everybody only goes along what is there already.
  s.roads = { laid: first.tiles.slice(0, 9).map(p => p.y * s.width + p.x) };
  s.journeys = s.journeys!.map(j => ({ ...j, from: first.tiles[0]!, to: first.tiles[8]! })); run(s, 1); expect(roadsWanted(s)).toEqual([]);
});
test('gifts by the market are no trade, so nobody paves a square for them', () => {
  const t = trading(), market = Object.values(t.s.buildings).find(b => b.kind === 'market')!; expect(roadsWanted(t.s).some(r => r.to === market.id)).toBe(true);
  const { s } = trading(); for (const j of s.journeys!) delete j.trade; expect(roadsWanted(s).some(r => r.to === market.id)).toBe(false);
});
test('once the square is given up, or moved away, no more of it is paved, and what lies there stays', () => {
  for (const how of ['gone', 'moved'] as const) {
    const { s, ids } = trading(), market = Object.values(s.buildings).find(b => b.kind === 'market')!; run(s, 2500, doing(ids[0]!, { type: 'build', roadTo: market.id })); expect(s.roads!.going?.to).toBe(market.id); createItem(s, { kind: 'character', id: ids[1]! }, 'stone', 2); s.roads!.laid.push(1);
    if (how === 'gone') delete s.plan!.areas.square; else s.plan!.areas.square = { ...s.plan!.areas.square!, x: 1, y: 1 };
    expect(actionError(s, ids[1]!, { type: 'build', pave: true }), how).toBe('bad_target'); const told = run(s, 3001); expect(told).toContain('road_stopped'); expect(s.roads!.going).toBeUndefined(); expect(s.roads!.laid).toEqual([0, 1]);
  }
});
test('nobody goes round by a road when that takes longer, in any weather and at any pace', () => {
  const s = createWorld(1, 11, 'wild'), row = Array.from({ length: s.height }, (_, y) => y).find(y => y > 3 && Array.from({ length: 17 }, (_, i) => [0, 1, 2].every(j => isWalkable(s, { x: 20 + i, y: y + j }))).every(Boolean))!, c = Object.values(s.characters)[0]!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; } s.creatures = {};
  const laid = Array.from({ length: 17 }, (_, i) => (row + 2) * s.width + 20 + i);
  for (const kind of ['clear', 'rain', 'storm', 'snow'] as const) for (const pace of [1, 2, 3, 7]) for (const long of [8, 16]) {
    s.rules = { ...s.rules, values: { ...s.rules.values, 'move.ticks_per_tile': pace } };
    const walk = (): number => { s.weather = { kind, untilTick: s.tick + 9999 }; c.pos = { x: 20, y: row }; run(s, 1, doing(c.id, { type: 'move', to: { x: 20 + long, y: row } })); let n = 1; for (; c.current && n < 900; n++) applyTick(s, []); expect(c.pos.x).toBe(20 + long); return n; };
    delete s.roads; const plain = walk(); s.roads = { laid }; expect(walk(), `${kind} ${pace} ${long}`).toBeLessThanOrEqual(plain);
  }
});
test('the morning checks would find that a stone was laid and not paid for', () => {
  const only = EXPERIMENTS.filter(e => e.id === 'pave_unpaid'), real = inventory.moveCoins;
  for (const start of ['settled', 'wild'] as const) for (const fee of [0, 3, 1.5, 0.5, -1]) { const s = createWorld(4, 11, start); s.rules = { ...s.rules, actions: { ...s.rules.actions, build: { ...s.rules.actions.build, coins: fee } } }; expect(probe(s, only)).toEqual({ tried: 1, skipped: [], findings: [] }); }
  vi.spyOn(inventory, 'moveCoins').mockImplementation((s, from, to, n) => from.kind === 'treasury' && to.kind === 'character' ? true : real(s, from, to, n)); expect(probe(createWorld(4, 11, 'wild'), only).findings.map(f => f.id)).toEqual(['pave_unpaid']);
});
test('to take back what one had for sale is no trade', () => {
  const { s, ids } = town(), c = s.characters[ids[1]!]!, market = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, market), far = (): void => { c.pos = { x: r.x - 12, y: r.y + r.h }; }; s.journeys = []; createItem(s, { kind: 'character', id: c.id }, 'grain', 9); far();
  run(s, 600, doing(c.id, { type: 'post_offer', side: 'sell', item: 'grain', qty: 5, unitPrice: 2 })); expect(s.journeys.map(j => j.trade)).toEqual([true]); const mine = Object.values(s.offers).find(o => o.by === c.id && o.item === 'grain')!;
  far(); run(s, 600, doing(c.id, { type: 'take_offer', offerId: mine.id, qty: 1 })); expect(s.offers[mine.id]!.qty).toBe(4); expect(s.journeys.map(j => j.trade)).toEqual([true, undefined]);
  const b = s.characters[ids[2]!]!; b.pos = { ...c.pos, x: r.x - 12 }; run(s, 600, doing(b.id, { type: 'take_offer', offerId: mine.id, qty: 1 })); expect(s.journeys.map(j => j.trade)).toEqual([true, undefined, true]);
});
test('however slowly people walk, a way with roads is found as quickly', () => {
  const s = createWorld(7, 11, 'wild'), from = Object.values(s.characters)[0]!.pos, to = { x: from.x > 40 ? 6 : 74, y: from.y }; while (!isWalkable(s, to)) to.y++;
  const spent = (pace: number): number => { s.rules = { ...s.rules, values: { ...s.rules.values, 'move.ticks_per_tile': pace } }; s.roads = { laid: Array.from({ length: 12 }, (_, i) => 40 * s.width + 34 + i) }; pathTo(s, from, tile(to), 0); const t = performance.now(); for (let i = 0; i < 5; i++) expect(pathTo(s, from, tile(to), 0)).not.toBeNull(); return performance.now() - t; };
  const usual = spent(2); for (const pace of [999, 1000]) expect(spent(pace)).toBeLessThan(usual * 8 + 40);
});
test('whoever can only pay for the direct way takes it, though the road would be quicker', () => {
  const s = createWorld(1, 11, 'wild'), row = Array.from({ length: s.height }, (_, y) => y).find(y => y > 3 && Array.from({ length: 17 }, (_, i) => [0, 1, 2].every(j => isWalkable(s, { x: 20 + i, y: y + j }))).every(Boolean))!, c = Object.values(s.characters)[0]!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; } s.creatures = {};
  s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: 1 } } }; s.roads = { laid: Array.from({ length: 17 }, (_, i) => (row + 2) * s.width + 20 + i) };
  for (const [coins, left] of [[16, 0], [19, 3], [20, 0], [30, 10]] as const) { c.pos = { x: 20, y: row }; s.ledger.coins += coins - c.coins; c.coins = coins; run(s, 200, doing(c.id, { type: 'move', to: { x: 36, y: row } })); expect([c.pos, c.coins], `${coins}`).toEqual([{ x: 36, y: row }, left]); }
});
test('whoever goes to buy keeps enough for it, and walks the direct way if the road would eat it up', () => {
  const s = createWorld(1, 11, 'wild'), [c, seller] = Object.values(s.characters) as [Character, Character], row = 40, hut = s.buildings[c.homeId!]!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.pos = { x: 2, y: 2 }; }
  s.terrain = s.terrain.map(() => 'grass'); s.nodes = {}; s.creatures = {}; s.buildings = { m1: { ...hut, id: 'm1', kind: 'market', pos: { x: 37, y: row }, ownerId: null } }; c.homeId = seller.homeId = null; atStall(s, seller.id);
  s.roads = { laid: Array.from({ length: 17 }, (_, i) => (row + 2) * s.width + 20 + i) }; const from = { x: 20, y: row }, at = footprint(s.rules, s.buildings.m1!), direct = pathTo(s, from, at, 1, true)!.length, road = pathTo(s, from, at, 1)!.length; expect(road).toBeGreaterThan(direct);
  const bought = (coins: number, qty: number, fee: number): [number, number] => {
    s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: 1 }, take_offer: { ...s.rules.actions.take_offer, coins: fee } } };
    c.pos = { ...from }; s.ledger.coins += coins - c.coins; c.coins = coins; s.offers = { o1: { id: 'o1', by: seller.id, side: 'sell', item: 'medicine', qty, unitPrice: 6, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90000 } }; createItem(s, { kind: 'offer', id: 'o1' }, 'medicine', qty);
    const had = countItem(s, { kind: 'character', id: c.id }, 'medicine'); run(s, 200, doing(c.id, { type: 'take_offer', offerId: 'o1', qty })); return [countItem(s, { kind: 'character', id: c.id }, 'medicine') - had, c.coins];
  };
  for (const [qty, fee] of [[1, 0], [3, 0], [1, 2]] as const) { const due = qty * 6 + fee; for (const spare of [0, 1, road - direct - 1]) expect(bought(direct + due + spare, qty, fee), `${qty} ${fee} ${spare}`).toEqual([qty, spare]); expect(bought(road + due, qty, fee)).toEqual([qty, 0]); }
});

test('by habit people buy whatever they could pay for by either way there, whatever is in the purse', () => {
  const s0 = town().s, step = { op: 'min', a: 1, b: { op: '/', a: { stat: 'coins', of: 'actor' }, b: 7 } } as const, fee = { op: 'max', a: 0, b: { op: 'min', a: 2, b: { op: '*', a: 2, b: { op: '-', a: { stat: 'coins', of: 'actor' }, b: 6 } } } } as const;
  const m = Object.values(s0.buildings).find(b => b.kind === 'market')!, r = footprint(s0.rules, m); let wider = 0;
  for (const [dx, up] of [[8, 1], [8, 2], [6, 1]] as const) for (let coins = 6; coins <= 14; coins++) {
    const s = structuredClone(s0), all = Object.values(s.characters), c = all[0]!, y = r.y + r.h + 3; for (const x of all) { x.driver = 'human'; x.plan = []; x.current = null; } s.creatures = {}; s.nodes = {}; s.offers = {}; for (const id in s.buildings) if (id !== m.id) delete s.buildings[id];
    s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: step }, take_offer: { ...s.rules.actions.take_offer, coins: fee } } }; s.terrain.fill('grass');
    s.roads = { laid: Array.from({ length: dx + 4 }, (_, i) => (y + up) * s.width + r.x - dx - 1 + i) }; c.pos = { x: r.x - dx, y }; c.items = []; c.needs = { fed: 100, energy: 100, health: 60 }; c.hurtUntil = s.tick + 90000; s.ledger.coins += coins - c.coins; c.coins = coins;
    s.nextId++; s.offers.o1 = { id: 'o1', by: all[1]!.id, side: 'sell', item: 'medicine', qty: 1, unitPrice: 6, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90000 }; createItem(s, { kind: 'offer', id: 'o1' }, 'medicine', 1);
    if (pathTo(s, c.pos, r, 1)!.length > pathTo(s, c.pos, r, 1, true)!.length) wider++;
    const buy = { type: 'take_offer', offerId: 'o1', qty: 1 } as const, w = structuredClone(s); let can = false; for (let i = 0; i < 600; i++) if (applyTick(w, i ? [] : doing(c.id, buy)).some(e => e.type === 'item_sold')) can = true;
    expect(routinePlan(s, c.id).some(a => a.type === 'take_offer'), `${dx} ${up} ${coins}`).toBe(can);
  }
  expect(wider).toBeGreaterThan(0);
});
