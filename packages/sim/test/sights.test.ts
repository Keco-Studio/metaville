import type { Building, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, bringUpToDate, createWorld, distance, footprint, routinePlan, sightAt } from '../src/index';

/** Two neighbours with a house each on a dry morning; one has flowers by the door, the other has nothing to do. */
function town(flag = true) {
  const s: WorldState = createWorld(7, 11, 'wild'), [c, o] = Object.values(s.characters) as [Character, Character]; s.creatures = {}; s.nodes = {}; s.offers = {}; s.season = 'spring'; s.terrain = s.terrain.map(() => 'path'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; if (!flag) delete s.outings;
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.relationships = {}; x.pos = { x: 5, y: 5 }; x.needs = { fed: 100, energy: 100, health: 100 }; }
  const mine = s.buildings[c.homeId!]!, theirs = s.buildings[o.homeId!]!; for (const [b, x] of [[mine, 40], [theirs, 52]] as [Building, number][]) { b.kind = 'house'; b.condition = 100; b.pos = { x, y: 40 }; } theirs.flowers = { n: 4, tick: s.tick }; s.buildings = { [mine.id]: mine, [theirs.id]: theirs }; c.pos = { x: 41, y: 46 };
  const run = (n: number, ok = (): boolean => false): void => { for (let i = 0; i < n && !ok(); i++) { c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); } };
  /** Whether they ever set out to see it, of many mornings. */
  const goes = (): boolean => Array.from({ length: 60 }, () => routinePlan(s, c.id)).some(p => p[0]?.type === 'move' && p[1]?.type === 'wait' && sightAt(s, { ...c, pos: p[0].to })?.at.id === theirs.id);
  return { s, c, o, mine, theirs, run, goes };
}
test('whoever has time to spare goes to see the flowers of a neighbour, likes them the better for it, and then moves on', () => {
  const t = town(); expect(t.goes()).toBe(true); expect(town(false).goes()).toBe(false); t.c.driver = 'routine'; t.run(9000, () => t.c.saw !== undefined); expect(t.c.saw).toMatchObject({ id: t.theirs.id }); expect(t.c.relationships[t.o.id]).toBe(1);
  // Not again for a while, and not all morning at the door of somebody else.
  expect(t.goes()).toBe(false); let there = 0; for (let i = 0; i < 6000; i++) { t.run(1); if (distance(t.c.pos, footprint(t.s.rules, t.theirs)) <= 2) there++; } expect(there).toBeLessThan(3000); expect(t.c.relationships[t.o.id]).toBe(1);
});
test('there is something to see where flowers stand, something grows in a bed or somebody is building, and nowhere else', () => {
  const t = town(), at = { x: 53, y: t.theirs.pos.y + footprint(t.s.rules, t.theirs).h + 1 }, see = () => sightAt(t.s, { ...t.c, pos: at })?.what; expect(see()).toBe('flowers'); expect(sightAt(t.s, { ...t.o, pos: at })).toBeUndefined();
  delete t.theirs.flowers; expect(see()).toBeUndefined(); t.s.terrain = t.s.terrain.map(() => 'grass'); t.theirs.garden = { step: 3, at: { x: 53, y: 46 }, tick: t.s.tick }; expect(sightAt(t.s, { ...t.c, pos: { x: 54, y: 48 } })?.what).toBe('garden'); delete t.theirs.garden;
  t.theirs.site = { step: 1, has: {}, builder: t.o.id } as never; expect(see()).toBeUndefined(); t.o.pos = { x: 52, y: at.y }; t.o.current = { action: { type: 'build', siteId: t.theirs.id }, path: [], phase: 'doing', ticksLeft: 9e6, repaths: 0 }; expect(see()).toBe('building');
});
test('nobody goes to look in the rain, in the evening, ill, or where each step costs a coin; and older towns learn it', () => {
  const no = (change: (t: ReturnType<typeof town>) => void): void => { const t = town(); change(t); expect(t.goes()).toBe(false); };
  no(t => { t.s.weather = { kind: 'rain', untilTick: 9e6 }; }); no(t => { t.s.tick += 10 * 3000; }); no(t => { t.c.illUntil = t.s.tick + 90000; }); no(t => { t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, move: { ...t.s.rules.actions.move, coins: 1 } } }; });
  const old = town(false).s; bringUpToDate(old); expect(old.outings).toBe(true);
});
