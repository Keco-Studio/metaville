import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, bringUpToDate, countItem, createItem, createWorld, keepOn, routinePlan } from '../src/index';

/** Somebody with a tool, a vein of ore beside them and a rock a little further off, which is empty unless they say so. */
function hill(rock = 0): { s: WorldState; c: Character; has: (item: string) => number; act: (a: object) => void } {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; }
  s.nodes = { v1: { id: 'v1', kind: 'ore_vein', pos: { x: 41, y: 40 }, amount: 9, ownerId: null }, r1: { id: 'r1', kind: 'rock', pos: { x: 44, y: 40 }, amount: rock, ownerId: null } }; c.pos = { x: 40, y: 40 }; c.needs = { fed: 100, energy: 100, health: 100 }; if (countItem(s, { kind: 'character', id: c.id }, 'tool') === 0) createItem(s, { kind: 'character', id: c.id }, 'tool', 1);
  return { s, c, has: item => countItem(s, { kind: 'character', id: c.id }, item), act: a => { applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [a as never] }]); for (let i = 0; i < 900 && (c.current || c.plan.length); i++) applyTick(s, []); } };
}
const breakIt = { type: 'gather', targetId: 'v1', stone: true } as const;

test('stone can be broken out of a vein instead of the ore, and what is taken is gone from it', () => {
  const t = hill(), stone = t.has('stone'), ore = t.has('ore'), was = audit(t.s); t.act(breakIt); const got = t.has('stone') - stone; expect(got).toBeGreaterThan(0); expect(t.has('ore')).toBe(ore); expect(t.s.nodes.v1!.amount).toBe(9 - got); expect(audit(t.s)).toEqual(was);
  t.act({ type: 'gather', targetId: 'v1' }); expect(t.has('ore')).toBeGreaterThan(ore); t.s.nodes.v1!.amount = 0; expect(actionError(t.s, t.c.id, breakIt)).toBe('empty');
});
test('only out of a vein, and not in a town from before', () => {
  const t = hill(5); expect(actionError(t.s, t.c.id, { ...breakIt, targetId: 'r1' })).toBe('invalid'); expect(actionError(t.s, t.c.id, breakIt)).toBeNull();
  delete t.s.quarries; expect(actionError(t.s, t.c.id, breakIt)).toBe('invalid'); bringUpToDate(t.s); expect(t.s.quarries).toBe(true);
});
test('by habit whoever lacks stone for their house breaks it out of a vein, but only where no rock has any', () => {
  const plans = (rock: number, flag = true): object | undefined => {
    const t = hill(rock), { s, c } = t; s.buildings = { h1: { id: 'h1', kind: 'hut', pos: { x: 36, y: 34 }, ownerId: c.id, condition: 100 }, s1: { id: 's1', kind: 'house', pos: { x: 30, y: 44 }, ownerId: c.id, condition: 100, site: { step: 0, has: { plank: 10, stone: 3 }, hands: [c.id] } } as never };
    s.offers = {}; c.homeId = 'h1'; c.job = 'farmer'; c.coins = 60; c.driver = 'routine'; c.items = c.items.filter(i => i.item === 'tool'); if (!flag) delete s.quarries; return routinePlan(s, c.id)[0];
  };
  expect(plans(0)).toMatchObject({ type: 'gather', targetId: 'v1', stone: true }); expect(plans(9)).toEqual({ type: 'gather', targetId: 'r1' }); expect(plans(0, false)).not.toMatchObject({ type: 'gather', targetId: 'v1' });
});
test('a town with hardly any rocks still gets its houses built', () => {
  const s = createWorld(104, 25, 'wild'); while (s.tick < 72_000 * 20) applyTick(s, []); expect(Object.values(s.buildings).filter(b => b.kind === 'house' && !b.site).length).toBeGreaterThan(20); expect(audit(s)).toEqual([]);
}, 120_000);
test('whoever goes on with what they were at goes on with the same: stone after stone, at this vein or the next, until they have enough', () => {
  const t = hill(), s = t.s; s.nodes.v2 = { id: 'v2', kind: 'ore_vein', pos: { x: 41, y: 41 }, amount: 9, ownerId: null }; expect(keepOn(s, t.c.id, [breakIt])).toEqual(breakIt); expect(keepOn(s, t.c.id, [{ type: 'gather', targetId: 'v1' }])).toEqual({ type: 'gather', targetId: 'v1' });
  s.nodes.v1!.amount = 0; expect(keepOn(s, t.c.id, [breakIt])).toEqual({ ...breakIt, targetId: 'v2' }); const me = { kind: 'character' as const, id: t.c.id };
  createItem(s, me, 'ore', 40); expect(keepOn(s, t.c.id, [breakIt])).toEqual({ ...breakIt, targetId: 'v2' }); createItem(s, me, 'stone', 40); expect(keepOn(s, t.c.id, [breakIt])).toBeNull();
});
