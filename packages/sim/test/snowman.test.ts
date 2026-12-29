import type { Action, Building, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, bringUpToDate, createWorld, distance, footprint, routinePlan, sightAt } from '../src/index';
import { isPlanted } from '../src/garden';

/** Two neighbours at home on a clear winter morning, with snow on the ground and nothing to do. */
function winter(flag = true) {
  const s: WorldState = createWorld(7, 11, 'wild'), [c, o] = Object.values(s.characters) as [Character, Character]; s.creatures = {}; s.nodes = {}; s.offers = {}; s.season = 'winter'; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; if (!flag) delete s.snowmen;
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.pos = { x: 5, y: 5 }; x.needs = { fed: 100, energy: 100, health: 100 }; }
  const b = s.buildings[c.homeId!]!, p = s.buildings[o.homeId!]!; for (const [h, x] of [[b, 40], [p, 52]] as [Building, number][]) { h.kind = 'house'; h.condition = 100; h.pos = { x, y: 40 }; } s.buildings = { [b.id]: b, [p.id]: p }; c.pos = { x: 41, y: 47 }; o.pos = { x: 53, y: 47 };
  const act: Action = { type: 'build', snowmanId: b.id }, run = (n: number, ok = (): boolean => false): void => { for (let i = 0; i < n && !ok(); i++) { for (const x of [c, o]) x.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); } };
  return { s, c, o, b, p, act, run };
}
test('a snowman takes three pieces of work, stands beside the house and not on the way in, and is finished then', () => {
  const t = winter(); applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [t.act, t.act, t.act] }]); t.run(1500, () => t.b.snowman !== undefined); expect(t.b.snowman).toMatchObject({ step: 1 }); const at = { ...t.b.snowman!.at };
  t.run(6000, () => t.c.current === null && t.c.plan.length === 0); expect(t.b.snowman).toMatchObject({ step: 3, at }); expect(actionError(t.s, t.c.id, t.act)).toBe('invalid');
  const r = footprint(t.s.rules, t.b); expect(at.x < r.x || at.x >= r.x + r.w).toBe(true); expect(distance(at, r)).toBeLessThanOrEqual(2); expect(isPlanted(t.s, at)).toBe(true); expect(t.c.pos.y).toBe(at.y); expect(Math.abs(t.c.pos.x - at.x)).toBe(1);
});
test('it takes snow, a home of their own and a town that knows it, and it melts when winter is over', () => {
  const t = winter(); expect(actionError(t.s, t.c.id, t.act)).toBeNull(); expect(actionError(t.s, t.o.id, t.act)).not.toBeNull(); t.s.season = 'autumn'; expect(actionError(t.s, t.c.id, t.act)).toBe('invalid');
  t.s.season = 'winter'; t.b.snowman = { step: 3, at: { x: 38, y: 43 } }; applyTick(t.s, [{ kind: 'set_season', season: 'spring' }]); expect(t.b.snowman).toBeUndefined();
  const old = winter(false); expect(actionError(old.s, old.c.id, old.act)).toBe('invalid'); bringUpToDate(old.s); expect(old.s.snowmen).toBe(true);
});
test('with time to spare on a dry winter day somebody makes one, those who live close by come to see it, and do not make another', () => {
  const makes = (t: ReturnType<typeof winter>, c = t.c): boolean => Array.from({ length: 150 }, () => routinePlan(t.s, c.id)).some(p => p.some(a => a.type === 'build' && 'snowmanId' in a));
  const t = winter(); expect(makes(t)).toBe(true); expect(makes(winter(false))).toBe(false); const wet = winter(); wet.s.weather = { kind: 'snow', untilTick: 9e6 }; expect(makes(wet)).toBe(false);
  t.b.snowman = { step: 3, at: { x: 38, y: 43 } }; expect(makes(t, t.o)).toBe(false); expect(makes(t)).toBe(false);
  expect(sightAt(t.s, { ...t.o, pos: { x: 38, y: 44 } })).toBeUndefined(); expect(sightAt(t.s, { ...t.o, pos: { x: 37, y: 43 } })).toMatchObject({ what: 'snowman', by: { id: t.c.id } }); t.o.driver = 'routine'; t.run(30000, () => t.o.saw !== undefined); expect(t.o.saw).toMatchObject({ id: t.b.id });
});
test('it does not stand before a garden bed, and nobody begins one while a neighbour is at it', () => {
  const t = winter(), r = footprint(t.s.rules, t.b), beds = [{ x: r.x + r.w + 1, y: r.y + 1 }, { x: r.x - 4, y: r.y + 1 }]; for (const bed of beds) { t.b.garden = { step: 4, at: bed, tick: 0 }; delete t.b.snowman; applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [t.act] }]); t.run(3000, () => t.b.snowman !== undefined); const at = t.b.snowman!.at; expect(at.x < bed.x - 1 || at.x > bed.x + 3 || at.y > bed.y + 3 || at.y < bed.y).toBe(true); t.run(20); }
  const u = winter(); applyTick(u.s, [{ kind: 'plan', characterId: u.c.id, actions: [u.act] }]); expect(u.b.snowman).toBeUndefined(); expect(Array.from({ length: 300 }, () => routinePlan(u.s, u.o.id)).some(p => p.some(a => a.type === 'build' && 'snowmanId' in a))).toBe(false);
});
test('one that was begun is finished before anything else idle', () => {
  const t = winter(); t.b.snowman = { step: 1, at: { x: 38, y: 43 } }; t.p.snowman = { step: 3, at: { x: 50, y: 43 } }; t.c.driver = 'routine'; t.run(6000, () => t.b.snowman!.step === 3); expect(t.b.snowman!.step).toBe(3);
});
test('nobody digs, sows or tends a garden while snow lies on it', () => {
  const t = winter(), dig: Action = { type: 'build', gardenId: t.b.id }, digs = (x: ReturnType<typeof winter>): boolean => Array.from({ length: 40 }, () => routinePlan(x.s, x.c.id)).some(p => p.some(a => a.type === 'build' && 'gardenId' in a));
  expect(digs(winter(false))).toBe(true); expect(digs(t)).toBe(false); expect(actionError(t.s, t.c.id, dig)).toBe('invalid'); t.s.season = 'spring'; expect(actionError(t.s, t.c.id, dig)).toBeNull(); expect(digs(t)).toBe(true);
});
