import type { Action, Building, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, bringUpToDate, createWorld, distance, footprint, nearHouses, routinePlan, CLUMPS } from '../src/index';

/** Somebody with a finished house, a meadow some way off, and nothing to do on a dry morning. */
function home(flag = true): { s: WorldState; c: Character; o: Character; b: Building; act: Action; run: (n: number, ok?: () => boolean) => void; next: () => void } {
  const s = createWorld(7, 11, 'wild'), [c, o] = Object.values(s.characters) as [Character, Character]; s.creatures = {}; s.nodes = {}; s.offers = {}; s.season = 'spring'; s.terrain = s.terrain.map((_, i) => (i % s.width >= 52 && i % s.width < 60 ? 'tall_grass' : 'grass')); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; delete s.fullCost; if (!flag) delete s.posies;
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.needs = { fed: 100, energy: 100, health: 100 }; }
  const b = s.buildings[c.homeId!]!; b.kind = 'house'; b.condition = 100; b.pos = { x: 40, y: 40 }; s.buildings = { [b.id]: b }; c.pos = { x: 41, y: 40 + footprint(s.rules, b).h };
  return { s, c, o, b, act: { type: 'build', flowersId: b.id }, run: (n, ok = () => false) => { for (let i = 0; i < n && !ok(); i++) { c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); } }, next: () => { s.tick = (Math.floor(s.tick / 72000) + 1) * 72000 + 9 * 3000; } };
}
const plan = (t: ReturnType<typeof home>, ...actions: Action[]): void => { applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions }]); t.run(4000, () => !t.c.current && t.c.plan.length === 0); };
test('flowers for the house are dug up in the meadow, carried home and planted there, one clump a day; then they are watered', () => {
  const t = home(), meadow: Action = { type: 'move', to: { x: 54, y: 42 } };
  // There are none to dig up by the door, and none to plant.
  expect(actionError(t.s, t.c.id, t.act)).toBe('bad_target'); plan(t, meadow, t.act); expect(t.c.posy).toBe(true); expect(t.b.flowers).toBeUndefined();
  plan(t, t.act); expect(t.c.posy).toBeUndefined(); expect(t.b.flowers).toMatchObject({ n: 1 }); expect(distance(t.c.pos, footprint(t.s.rules, t.b))).toBe(1); expect(actionError(t.s, t.c.id, t.act)).toBe('invalid');
  for (let n = 2; n <= CLUMPS; n++) { t.next(); plan(t, meadow, t.act, t.act); expect(t.b.flowers).toMatchObject({ n }); }
  t.next(); t.c.pos = { x: 41, y: 45 }; const at = t.s.tick; plan(t, t.act); expect(t.b.flowers!.n).toBe(CLUMPS); expect(t.b.flowers!.tick).toBeGreaterThan(at); expect(t.c.posy).toBeUndefined();
});
test('nobody plants at the home of another, at a hut, in the snow or in towns from before', () => {
  const t = home(); t.c.posy = true; expect(actionError(t.s, t.c.id, t.act)).toBeNull(); t.o.posy = true; expect(actionError(t.s, t.o.id, t.act)).toBe('not_allowed');
  t.b.kind = 'hut'; expect(actionError(t.s, t.c.id, t.act)).toBe('invalid'); t.b.kind = 'house'; t.s.season = 'winter'; expect(actionError(t.s, t.c.id, t.act)).toBe('invalid'); const u = home(false); u.c.posy = true; expect(actionError(u.s, u.c.id, u.act)).toBe('invalid'); bringUpToDate(u.s); expect(u.s.posies).toBe(true);
});
test('the frost takes them, and in spring they begin again', () => {
  const t = home(); t.b.flowers = { n: 3, tick: 0 }; applyTick(t.s, [{ kind: 'set_season', season: 'autumn' }]); expect(t.b.flowers).toBeDefined(); applyTick(t.s, [{ kind: 'set_season', season: 'winter' }]); expect(t.b.flowers).toBeUndefined();
});
test('whoever goes by habit does it in their spare time on a dry day, and brings the clump home before anything else idle', () => {
  const t = home(); t.b.garden = { step: 4, at: { x: 46, y: 41 }, tick: t.s.tick }; t.c.driver = 'routine'; let seen = 0; for (let i = 0; i < 9000 && !t.b.flowers; i++) { t.run(1); if (t.c.posy) seen++; } expect(seen).toBeGreaterThan(0); expect(t.b.flowers).toMatchObject({ n: 1 });
  const wet = home(); wet.s.weather = { kind: 'rain', untilTick: 9e6 }; expect(routinePlan(wet.s, wet.c.id).some(a => a.type === 'build' && 'flowersId' in a)).toBe(false);
});
test('for flowers nobody goes by habit where the beasts are not kept off by houses', () => {
  const t = home(); t.b.garden = { step: 4, at: { x: 46, y: 41 }, tick: t.s.tick }; const go = routinePlan(t.s, t.c.id).find(a => a.type === 'move'); expect(go).toBeDefined(); expect(nearHouses(t.s, (go as { to: { x: number; y: number } }).to)).toBe(true);
  t.s.terrain = t.s.terrain.map((g, i) => (i % t.s.width < 52 ? 'path' : g)); expect(routinePlan(t.s, t.c.id).some(a => a.type === 'build' && 'flowersId' in a)).toBe(false);
});
