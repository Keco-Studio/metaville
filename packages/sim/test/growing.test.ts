import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, bringUpToDate, createWorld, deserialize, distance, footprint, hashState, nextStage, serialize, stallTurn } from '../src/index';
import { ROOMS } from '../src/roomier';

/** A wild town of before with nothing in it but a small mill on open grass. */
function town(kind = 'mill'): { s: WorldState; c: Character } {
  const s = createWorld(2, 11, 'wild'), c = Object.values(s.characters)[0]!; delete s.roomier; s.creatures = {}; s.nodes = {}; s.piles = {}; s.buildings = {}; s.terrain = s.terrain.map(() => 'grass');
  for (const [k, { was: [w, h] }] of Object.entries(ROOMS)) Object.assign(s.rules.buildings[k]!, { w, h });
  for (const [i, x] of Object.values(s.characters).entries()) { x.driver = 'human'; x.homeId = null; x.pos = { x: 5 + i, y: 5 }; }
  s.buildings.b1 = { id: 'b1', kind, pos: { x: 40, y: 40 }, ownerId: null, condition: 100 }; return { s, c };
}
const size = (s: WorldState): number[] => { const r = footprint(s.rules, s.buildings.b1!); return [r.w, r.h]; };
/** Water all round but for the ground that it grows onto: up, and to one side or the other. */
const only = (s: WorldState): void => { for (let x = 30; x < 60; x++) for (let y = 30; y < 60; y++) if (x < 38 || x > 45 || y < 37 || y > 44) s.terrain[y * s.width + x] = 'water'; };
const hour = (s: WorldState): void => { do applyTick(s, []); while (s.tick % 3000 !== 0); };

test('nobody loses the work they are at when a building grows: it waits for them, and then it grows', () => {
  const { s, c } = town(); only(s); c.pos = { x: 41, y: 39 }; c.current = { action: { type: 'craft', recipe: 'flour' }, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 } as never;
  const at = JSON.stringify([c.pos, c.current]); bringUpToDate(s); expect(size(s)).toEqual([5, 5]); expect(JSON.stringify([c.pos, c.current])).toBe(at); expect(s.toGrow).toEqual(['b1']);
  const t = deserialize(serialize(s)); hour(s); hour(t); hour(s); hour(t); expect(size(s)).toEqual([6, 6]); expect(s.toGrow).toBeUndefined(); expect(hashState(t)).toBe(hashState(s)); expect(distance(c.pos, footprint(s.rules, s.buildings.b1!))).toBeGreaterThan(0);
});
test('whoever only walks past steps aside and still gets to where they were going', () => {
  const { s, c } = town(); c.pos = { x: 41, y: 39 }; c.plan = [{ type: 'move', to: { x: 41, y: 30 } }]; applyTick(s, []); expect(c.current?.phase).toBe('walking'); bringUpToDate(s); expect(size(s)).toEqual([6, 6]); expect(c.current?.action.type).toBe('move');
  for (let i = 0; i < 1500; i++) applyTick(s, []); expect(c.pos).toEqual({ x: 41, y: 30 });
});
test('nothing grows over a road that is marked out, or over the ground of the square', () => {
  const { s, c } = town(); s.roads = { laid: [], going: { to: 'b1', tiles: [{ x: 38, y: 39 }, { x: 39, y: 39 }, { x: 40, y: 39 }, { x: 41, y: 39 }, { x: 42, y: 39 }, { x: 43, y: 39 }, { x: 44, y: 39 }, { x: 45, y: 39 }], of: 8, by: c.id, why: 'x', against: [] } } as never;
  bringUpToDate(s); const r = footprint(s.rules, s.buildings.b1!); for (const p of [{ x: 40, y: 39 }, { x: 44, y: 39 }]) expect(distance(p, r)).toBeGreaterThan(0);
  const u = town().s; only(u); u.plan = { areas: { square: { x: 36, y: 34, w: 12, h: 6 } } } as never; bringUpToDate(u); expect(size(u)).toEqual([5, 5]); expect(u.toGrow).toEqual(['b1']);
});
test('a plant that has nowhere to go keeps the building small, and none is ever lost', () => {
  const { s } = town(); only(s); for (const [i, x] of [40, 42, 44].entries()) s.nodes[`n${i}`] = { id: `n${i}`, kind: 'berry_bush', pos: { x, y: 39 }, amount: 12, ownerId: null }; const was = JSON.stringify(s.nodes);
  bringUpToDate(s); expect(size(s)).toEqual([5, 5]); expect(JSON.stringify(s.nodes)).toBe(was);
  const u = town().s; for (const [i, x] of [40, 42, 44].entries()) u.nodes[`n${i}`] = { id: `n${i}`, kind: 'berry_bush', pos: { x, y: 39 }, amount: 12, ownerId: null };
  bringUpToDate(u); expect(size(u)).toEqual([6, 6]); const at = Object.values(u.nodes); expect(at).toHaveLength(3); for (const n of at) { expect(distance(n.pos, footprint(u.rules, u.buildings.b1!))).toBeGreaterThan(1); for (const m of at) if (m !== n) expect(distance(m.pos, { ...n.pos, w: 1, h: 1 })).toBeGreaterThan(1); }
});
test('the very first wild towns get the larger buildings too, in what stands and in what is built from now on', () => {
  for (const name of ['music-201000', 'music-276000', 'rain-258000']) {
    const s = deserialize(gunzipSync(readFileSync(new URL(`./fixtures/${name}.json.gz`, import.meta.url))).toString()), kept = audit(s), nodes = Object.keys(s.nodes).length; bringUpToDate(s);
    for (const [kind, { now }] of Object.entries(ROOMS)) expect(s.rules.buildings[kind], `${name} ${kind}`).toMatchObject({ w: now[0], h: now[1] });
    expect(Object.keys(s.nodes)).toHaveLength(nodes); expect(audit(s)).toEqual(kept); expect(Object.values(s.buildings).filter(b => ROOMS[b.kind] && !b.site && !b.size).length, name).toBeGreaterThan(0);
    const one = serialize(s); bringUpToDate(s); expect(serialize(s)).toBe(one);
  }
});
test('nobody is offered an upper floor that their house has no room to show, or an extension that is no larger', () => {
  const { s } = town('house'), b = s.buildings.b1!; bringUpToDate(s); const rule = s.rules.buildings.house!; expect(nextStage(s, b)).toBe(1); Object.assign(rule, { w: 3, h: 4 }); expect(nextStage(s, b)).toBeNull();
  Object.assign(rule, { w: 5, h: 4, look: { shape: 'stall', colour: '#aa3344', accent: '#3344aa' } }); expect(nextStage(s, b)).toBeNull(); delete rule.look; b.grade = 1; expect(nextStage(s, b)).toBe(2); Object.assign(rule, { w: 6, h: 5 }); expect(nextStage(s, b)).toBeNull();
});
test('nobody is sent to the stall who may not walk there, or who cannot pay for the way round', () => {
  const { s, c } = town('market'); bringUpToDate(s); s.tick = 9 * 3000; s.weather = { ...s.weather, kind: 'clear' }; const other = Object.values(s.characters)[1]!; for (const [id, by] of [['o1', other.id], ['o2', c.id]] as const) s.offers[id] = { id, by, side: 'sell', item: 'fish', qty: 3, unitPrice: 4, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 } as never;
  c.needs = { fed: 90, energy: 90, health: 100 }; c.pos = { x: 42, y: 60 }; c.coins = 60; expect(stallTurn(s, c)).toMatchObject({ shopId: 'b1' }); s.rules.actions.move.coins = 3; expect(stallTurn(s, c)).toMatchObject({ shopId: 'b1' });
  for (let x = 20; x < 66; x++) s.terrain[55 * s.width + x] = 'water'; expect(stallTurn(s, c)).toBeNull(); s.rules.actions.move.coins = 0; s.rules.actions.move.enabled = false; expect(stallTurn(s, c)).toBeNull();
});
test('what is still being built when the town is opened grows once it is finished', () => {
  const { s } = town(), b = s.buildings.b1!; b.site = { step: 2, has: {} }; bringUpToDate(s); expect(size(s)).toEqual([5, 5]); hour(s); expect(size(s)).toEqual([5, 5]); delete b.site; hour(s); hour(s); expect(size(s)).toEqual([6, 6]);
});
test('a size that a law chose stays, even if it is what was usual once, and the others become larger', () => {
  const { s } = town('bakery'), b = s.rules.buildings; Object.assign(b.bakery!, { w: 4, h: 3 }); s.ruleVersion++; const t = deserialize(serialize(s)); bringUpToDate(s, new Set(['bakery', 'market']));
  expect(b).toMatchObject({ bakery: { w: 4, h: 3 }, market: { w: 6, h: 3 } }); expect(s.rules.buildings).toMatchObject({ bakery: { w: 4, h: 3 }, market: { w: 6, h: 3 }, mill: { w: 6, h: 6 }, workshop: { w: 8, h: 5 } }); expect(size(s)).toEqual([4, 3]); expect(s.toGrow).toBeUndefined();
  const was = JSON.stringify(t.rules.buildings); bringUpToDate(t); expect(JSON.stringify(t.rules.buildings)).toBe(was); expect(t.toGrow).toBeUndefined();
});
test('whoever keeps a shop finishes their hours before it grows, also when the hour strikes', () => {
  const { s, c } = town('market'); only(s); c.pos = { x: 42, y: 39 }; c.current = { action: { type: 'wait', ticks: 1200, shopId: 'b1' }, path: [], phase: 'doing', ticksLeft: 8, repaths: 0 } as never;
  const at = JSON.stringify([c.pos, c.current]); bringUpToDate(s); expect(size(s)).toEqual([6, 3]); expect(JSON.stringify([c.pos, c.current])).toBe(at); expect(s.toGrow).toEqual(['b1']);
  (c.current as unknown as { ticksLeft: number }).ticksLeft = 5000; hour(s); expect(size(s)).toEqual([6, 3]); expect((c as Character).current?.phase).toBe('doing'); expect(c.pos).toEqual({ x: 42, y: 39 });
});
test('a floor that is paid for in part can be finished whatever look a law gives to houses', () => {
  const { s } = town(), b = s.buildings.b1!; bringUpToDate(s); b.kind = 'house'; b.size = { w: 5, h: 4 }; expect(nextStage(s, b)).toBe(1);
  const look = (shape: string): void => { s.rules.buildings.house!.look = { shape, colour: '#884422', accent: '#88aa66' } as never; };
  look('cottage'); expect(nextStage(s, b)).toBe(1); look('stall'); expect(nextStage(s, b)).toBeNull(); b.works = 2; expect(nextStage(s, b)).toBe(1);
});
test('nobody is sent to the stall by a way that the law lets them walk only in part', () => {
  const { s, c } = town('market'); bringUpToDate(s); s.tick = 9 * 3000; s.weather = { ...s.weather, kind: 'clear' }; const other = Object.values(s.characters)[1]!; for (const [id, by] of [['o1', other.id], ['o2', c.id]] as const) s.offers[id] = { id, by, side: 'sell', item: 'berries', qty: 1, unitPrice: 2, tick: 0 } as never;
  c.needs = { fed: 90, energy: 90, health: 100 }; c.pos = { x: 42, y: 54 }; c.coins = 100; s.rules.actions.move.coins = 5; expect(stallTurn(s, c)).toMatchObject({ shopId: 'b1' });
  // They have to own that much before each step: enough at the door, but not half way.
  s.rules.actions.move.requires = { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: 90 } as never; expect(stallTurn(s, c)).toBeNull(); s.rules.actions.move.requires = { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: 20 } as never; expect(stallTurn(s, c)).toMatchObject({ shopId: 'b1' });
});
