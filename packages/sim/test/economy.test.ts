import { TICKS_PER_DAY } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, cloneState, createWorld, hashState, routinePlan } from '../src/index';

test('a town survives abolishing property', () => {
  const s = createWorld(1, 10);
  for (let i = 0; i < TICKS_PER_DAY; i++) applyTick(s, []);
  const r = structuredClone(s.rules); r.values['property.enforced'] = false;
  expect(applyTick(s, [{ kind: 'set_rules', rules: r }]).map(e => e.type)).toContain('rules_changed');
  for (let i = 0; i < 2 * TICKS_PER_DAY; i++) applyTick(s, []);
  expect(audit(s)).toEqual([]);
  expect(Object.values(s.characters).filter(c => c.status === 'collapsed').length).toBeLessThan(5);
}, 60_000);
test('planning changes nothing but the dice', () => {
  const s = createWorld(1, 25), before = cloneState(s);
  for (const id of Object.keys(s.characters)) expect(routinePlan(s, id).length).toBeGreaterThan(0);
  before.rng = s.rng;
  expect(hashState(s)).toBe(hashState(before));
});
test('people out for a stroll do not all stand on one spot', () => {
  const s = createWorld(1, 10), id = Object.keys(s.characters)[0]!, well = Object.values(s.buildings).find(b => b.kind === 'well')!;
  s.buildings = { [well.id]: well }; s.characters[id]!.job = 'idle';
  const spots = new Set(Array.from({ length: 40 }, () => JSON.stringify(routinePlan(s, id)[0])));
  expect(spots.size).toBeGreaterThan(4);
});
