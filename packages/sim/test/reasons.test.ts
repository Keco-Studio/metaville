import type { WorldState } from '@metaville/shared';
import { beforeAll, expect, test } from 'vitest';
import { actionError, applyTick, audit, causeFor, createItem, createWorld, isBuilder, lacks, reasonToBuild, routinePlan } from '../src/index';
import { C, plan, run } from './helpers';
import { smaller } from './sizes-of-old';

const town = () => { const s = smaller(createWorld(1, 11, 'wild')); return { s, by: (job: string) => Object.values(s.characters).find(c => c.job === job)! }; };
const sites = (s: WorldState) => Object.values(s.buildings).filter(b => b.kind !== 'hut');
test('on the first morning nobody has a reason to build anything, and nobody does', () => {
  const { s } = town(); for (const c of Object.values(s.characters)) { expect(reasonToBuild(s, c)).toBeNull(); expect(routinePlan(s, c.id)).not.toContainEqual(expect.objectContaining({ type: 'build' })); }
});
test('what went badly for someone is what they build against', () => {
  const { s, by } = town(), miner = by('miner'), miller = by('miller'), carpenter = by('carpenter');
  miner.troubles = { rough_night: 7, wet_night: 1 }; expect(reasonToBuild(s, miner)).toEqual({ kind: 'house', why: '7 bad nights in a hut, 1 of them with the rain coming in' });
  // Grinding is the miller's trade, whoever had to do it by hand.
  miner.troubles = { bread_by_hand: 4 }; expect(reasonToBuild(s, miner)).toBeNull(); expect(reasonToBuild(s, miller)).toMatchObject({ kind: 'mill' }); expect(reasonToBuild(s, carpenter)).toBeNull();
  miner.troubles = { plank_by_hand: 10 }; expect(reasonToBuild(s, carpenter)).toMatchObject({ kind: 'workshop' });
});
test('where people lie hurt with nothing to give them, the healer builds for that before anything else', () => {
  const { s, by } = town(), healer = by('healer'); for (const c of Object.values(s.characters)) c.troubles = { unsold: 1, rough_night: 9 };
  expect(reasonToBuild(s, healer)).toMatchObject({ kind: 'market' }); by('hunter').troubles!.untreated = 2;
  expect(reasonToBuild(s, healer)).toEqual({ kind: 'healer', why: '2 times somebody lay ill or hurt and there was nothing to give them' }); expect(reasonToBuild(s, by('miner'))).toMatchObject({ kind: 'market' });
});
test('nothing is begun without a reason, and the reason stays with the building', () => {
  const { s, by } = town(), c = by('miner'), at = { x: 48, y: 47 }; for (const p of Object.values(s.characters)) p.driver = 'human';
  applyTick(s, [plan(c.id, { type: 'build', kind: 'house', at })]); run(s, 900); expect(sites(s)).toHaveLength(0); expect(c.lastError).toBe('invalid');
  // Words alone are not a reason. It has to have happened, and what happened is what is written down.
  const mark = (kind: string): void => { c.avoid = {}; applyTick(s, [plan(c.id, { type: 'build', kind, at, why: 'my hut leaks' })]); run(s, 900); };
  mark('house'); expect(sites(s)).toHaveLength(0); expect(c.lastError).toBe('no_reason'); mark('inn'); expect(sites(s)).toHaveLength(0);
  c.troubles = { rough_night: 3 }; mark('house'); expect(sites(s)).toMatchObject([{ kind: 'house', why: '3 bad nights in a hut' }]);
  // One is enough.
  expect(actionError(s, c.id, { type: 'build', kind: 'house', at: { x: 48, y: 54 }, why: 'I want two' })).toBe('no_reason');
});
test('for a kind of building the town has not had before, their own words are the reason', () => {
  const { s, by } = town(), c = by('miner'); s.rules.buildings.chapel = { ...s.rules.buildings.house!, name: 'Chapel' };
  expect(actionError(s, c.id, { type: 'build', kind: 'chapel', at: { x: 48, y: 47 }, why: 'a place to be quiet' })).toBeNull();
});
test('a night in the rain in a hut is remembered, and goods that cannot be sold are too', () => {
  const { s, by } = town(), c = by('fisher'); createItem(s, C(c.id), 'fish', 20); s.weather = { kind: 'rain', untilTick: s.tick + 200000 };
  c.driver = 'human'; const home = s.buildings[c.homeId!]!; c.pos = { x: home.pos.x, y: home.pos.y + 3 }; c.needs.energy = 5; s.tick = 63000 + 72000 * Math.floor(s.tick / 72000);
  applyTick(s, [plan(c.id, { type: 'sleep' })]); run(s, 26000);
  expect(c.troubles).toMatchObject({ rough_night: 1, wet_night: 1, unsold: 1 });
});
let later: WorldState;
beforeAll(() => { later = createWorld(1, 11, 'wild'); run(later, 72000 * 6); }, 120000);
test('left to themselves they farm, live, and build what they had reasons for', () => {
  const s = later, plots = Object.values(s.nodes).filter(n => n.kind === 'field');
  expect(audit(s)).toEqual([]); expect(plots.filter(n => !n.tilled).length).toBeGreaterThan(plots.length / 2);
  expect(Object.values(s.characters).filter(c => c.status === 'collapsed')).toHaveLength(0);
  expect(sites(s).filter(b => !b.site).map(b => b.kind)).toContain('market'); expect(sites(s).every(b => !!b.why)).toBe(true);
  expect(Object.values(s.characters).some(c => s.buildings[c.homeId!]!.kind === 'house')).toBe(true);
});
test('who cannot build brings the materials and invites a builder, is taught by working beside them, and pays', () => {
  const { s, by } = town(), miner = by('miner'), builder = by('carpenter'), at = { x: 48, y: 47 };
  for (const c of [miner, builder]) { c.driver = 'human'; c.needs.fed = 100; } miner.pos = { x: 50, y: 50 }; builder.pos = { x: 52, y: 52 };
  miner.troubles = { rough_night: 3 }; applyTick(s, [plan(miner.id, { type: 'build', kind: 'house', at, why: 'my hut leaks' })]); run(s, 600); const b = sites(s)[0]!;
  createItem(s, C(miner.id), 'plank', 10); createItem(s, C(miner.id), 'stone', 6);
  const work = (c: typeof miner): void => { applyTick(s, [plan(c.id, { type: 'build', siteId: b.id })]); run(s, 700); };
  work(miner); expect(b.site).toMatchObject({ step: 0, has: { plank: 10, stone: 6 } }); work(miner); expect(b.site!.step).toBe(0); expect(miner.lastError).toBe('not_allowed');
  applyTick(s, [plan(miner.id, { type: 'build', siteId: b.id, inviteId: builder.id })]); run(s, 300); expect(b.site!.builder).toBe(builder.id);
  const passing = by('fisher'); passing.driver = 'human'; passing.pos = { x: 49, y: 50 };
  const paid = miner.coins, hut = miner.homeId!; miner.pos = { x: 47, y: 50 };
  for (let i = 0; i < 5; i++) { passing.needs.fed = miner.needs.fed = builder.needs.fed = 100; work(builder); }
  expect(b.site).toBeUndefined(); expect(paid - miner.coins).toBe(5 * 4); expect(audit(s)).toEqual([]);
  expect(isBuilder(miner)).toBe(true); expect(isBuilder(passing)).toBe(false);
  // The hut has served its time.
  expect(miner.homeId).toBe(b.id); expect(s.buildings[hut]).toBeUndefined();
});
test('without a tool wood and stone are only what lies about: slow, but never out of reach', () => {
  const { s, by } = town(), c = by('baker'); c.driver = 'human'; expect(c.items.some(k => k.item === 'tool')).toBe(false);
  const tree = Object.values(s.nodes).filter(n => n.kind === 'tree').sort((a, b) => Math.abs(a.pos.x - c.pos.x) + Math.abs(a.pos.y - c.pos.y) - Math.abs(b.pos.x - c.pos.x) - Math.abs(b.pos.y - c.pos.y))[0]!;
  applyTick(s, [plan(c.id, { type: 'gather', targetId: tree.id })]); run(s, 2000); expect(c.items.some(k => k.item === 'wood')).toBe(false); run(s, 800); expect(c.items.some(k => k.item === 'wood')).toBe(true);
});
test('who has no coins and no trade to live by yet fetches what the others buy, and sells it', () => {
  const { s, by } = town(), c = by('cook'); s.buildings.b900 = { id: 'b900', kind: 'market', pos: { x: 48, y: 47 }, ownerId: null, condition: 100 };
  for (const n of Object.values(s.nodes)) if (n.ownerId === c.id) { delete n.tilled; n.amount = 0; } createItem(s, C(c.id), 'bread', 3);
  s.treasury += c.coins; c.coins = 0; for (const b of Object.values(s.buildings)) b.condition = 100; const odd = () => routinePlan(s, c.id);
  // Nobody has bought anything yet: there is nothing to earn by it.
  expect(odd()).not.toContainEqual(expect.objectContaining({ type: 'gather' }));
  s.sales.push({ tick: s.tick, item: 'wood', qty: 3, unitPrice: 4 } as never); const [first] = odd(); expect(first).toMatchObject({ type: 'gather' }); expect(s.nodes[(first as { targetId: string }).targetId]!.kind).toBe('tree');
  // One log stays for the fire at night.
  createItem(s, C(c.id), 'wood', 6); expect(odd()).toEqual([{ type: 'post_offer', side: 'sell', item: 'wood', qty: 5, unitPrice: 4 }]);
  s.treasury -= 80; c.coins = 80; expect(odd()).not.toContainEqual(expect.objectContaining({ item: 'wood' }));
});
test('goods are not carried to a market that is not there', () => {
  const { s, by } = town(), c = by('fisher'); createItem(s, C(c.id), 'fish', 20); expect(routinePlan(s, c.id)).not.toContainEqual(expect.objectContaining({ type: 'post_offer' }));
});
test('not everyone loses patience with their hut on the same day', () => {
  const { s } = town(), all = Object.values(s.characters); const want = (n: number) => all.filter(c => { c.troubles = { rough_night: n }; return reasonToBuild(s, c)?.kind === 'house'; }).length;
  expect(want(1)).toBe(0); expect(want(3)).toBeGreaterThan(0); expect(want(3)).toBeLessThan(all.length); expect(want(9)).toBe(all.length);
});
// Bread grew cheap, nobody ate anything raw any more, and the cook went without an inn for good.
test('the same thing to eat day after day is a reason for an inn as well, and a change or an inn is none', () => {
  const eats = (items: string[]) => { const t = town(), c = t.by('fisher'), cook = t.by('cook'); for (const x of Object.values(t.s.characters)) { x.driver = 'human'; x.troubles = {}; } delete c.ate; for (const i of items) { createItem(t.s, C(c.id), i, 1); c.needs.fed = 30; applyTick(t.s, [plan(c.id, { type: 'eat', item: i })]); run(t.s, 200); } return { ...t, c, cook }; };
  expect(eats(['bread', 'bread', 'bread']).c.troubles).toEqual({ same_meal: 2 }); expect(eats(['bread', 'meal', 'bread', 'meal']).c.troubles ?? {}).toEqual({});
  const t = eats(['bread', 'bread']); t.c.troubles!.same_meal = 99; expect(causeFor(t.s, t.cook, 'inn')).toBeNull(); t.c.troubles!.same_meal = 100; expect(causeFor(t.s, t.cook, 'inn')).toBe('100 times somebody had the same to eat as the time before');
  const home = t.s.buildings[t.cook.homeId!]!; home.kind = 'house'; expect(reasonToBuild(t.s, t.cook)).toEqual({ kind: 'inn', why: '100 times somebody had the same to eat as the time before' }); expect(lacks(t.s).join()).toContain('100 times somebody had the same to eat');
  t.s.buildings.b901 = { ...home, id: 'b901', kind: 'inn', ownerId: t.cook.id }; expect(causeFor(t.s, t.cook, 'inn')).toBeNull(); createItem(t.s, C(t.c.id), 'bread', 1); applyTick(t.s, [plan(t.c.id, { type: 'eat', item: 'bread' })]); run(t.s, 200); expect(t.c.troubles!.same_meal).toBe(100);
});
