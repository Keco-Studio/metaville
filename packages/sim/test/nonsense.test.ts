import type { WorldState } from '@metaville/shared';
import { afterEach, expect, test, vi } from 'vitest';
import * as actions from '../src/actions';
import { EXPERIMENTS, createItem, createWorld, hashState, lawful, probe } from '../src/index';
import * as offices from '../src/offices';
import { run } from './helpers';

for (const start of ['settled', 'wild'] as const) test(`no nonsense goes through in a ${start} town, and the town itself is left alone`, () => {
  const s = createWorld(1, 11, start); run(s, 3000); const before = hashState(s), p = probe(s);
  expect(p.findings).toEqual([]); expect(p.skipped).toEqual([]); expect(p.tried).toBe(EXPERIMENTS.length); expect(hashState(s)).toBe(before);
});
/** Breaks the world in one way, and sees whether anybody notices. */
const broken = (how: (s: WorldState) => void): string[] => { const s = createWorld(1, 11); how(s); return probe(s).findings.map(f => f.id); };
test('nonsense that is there is found', () => {
  expect(broken(s => { s.rules.values['property.enforced'] = false; })).toContain('reap_what_others_sowed');
  expect(broken(s => { s.rules.recipes.medicine!.skill = 'handwork'; })).toContain('heal_like_a_healer');
  expect(EXPERIMENTS.map(e => e.id)).toEqual(expect.arrayContaining(['plan_uninvited', 'build_against_the_plan']));
});
afterEach(() => { vi.restoreAllMocks(); });
/** The checks that ask whether something would be refused. */
const ASKING = ['untrained_teacher', 'plan_uninvited', 'build_against_the_plan', 'use_half_built', 'build_on_road', 'block_the_way', 'eat_nothing', 'pluck_the_bare', 'reap_what_others_sowed', 'move_in_on_others', 'give_the_missing'];
test('a refusal for some other reason does not count as a check that was passed', () => {
  const s = createWorld(1, 11, 'wild'), only = EXPERIMENTS.filter(e => ASKING.includes(e.id)); expect(only).toHaveLength(ASKING.length);
  vi.spyOn(actions, 'actionError').mockReturnValue('bad_target'); const p = probe(s, only); expect(p.tried).toBe(0); expect(p.skipped.map(x => x.split(':')[0])).toEqual(only.map(e => e.id));
});
test('if everything were allowed, each of those would say so', () => {
  const s = createWorld(1, 11, 'wild'), only = EXPERIMENTS.filter(e => ASKING.includes(e.id)); vi.spyOn(actions, 'actionError').mockReturnValue(null); expect(probe(s, only).findings.map(f => f.id)).toEqual(only.map(e => e.id));
});
for (const land of ['settled', 'wild'] as const) for (const people of [10, 11, 25] as const) test(`if anybody could plan a ${land} town of ${people}, the daily check would find out`, () => {
  const only = EXPERIMENTS.filter(e => e.id === 'plan_uninvited'), towns = [1, 2, 3, 4].map(seed => createWorld(seed, people, land));
  for (const s of towns) expect(probe(s, only)).toMatchObject({ tried: 1, skipped: [], findings: [] });
  const real = offices.officeWith; vi.spyOn(offices, 'officeWith').mockImplementation((s, id, power) => (power === 'plan' ? 'planner' : real(s, id, power)));
  for (const s of towns) { const before = hashState(s); expect(probe(s, only).findings.map(f => f.id)).toEqual(['plan_uninvited']); expect(hashState(s)).toBe(before); }
});
test('a builder who gets nowhere with everything at hand proves nothing', () => {
  const s = createWorld(1, 11, 'wild'); s.rules.actions.build.enabled = false; const p = probe(s, EXPERIMENTS.filter(e => ['build_with_nothing', 'build_untrained'].includes(e.id))); expect(p.tried).toBe(0); expect(p.skipped).toHaveLength(2);
});
for (const cost of [{ grain: 4, wood: 6, stone: 3 }, { ore: 4, plank: 6 }, { berries: 2, wood: 4 }]) test(`no false alarm where a law builds houses of ${Object.keys(cost).join(', ')}, whatever people carry`, () => {
  for (const land of ['settled', 'wild'] as const) for (const seed of [1, 2, 3]) {
    const s = createWorld(seed, 11, land), r = lawful(s, [{ in: 'buildings', key: 'house', to: { ...s.rules.buildings.house!, cost } }]); if (!r.ok) throw new Error(r.reason); s.rules = r.rules;
    for (const id in s.characters) for (const item of Object.keys(cost)) createItem(s, { kind: 'character', id }, item, 4);
    const before = hashState(s), p = probe(s); expect(p.findings, `${land} ${seed}`).toEqual([]); expect(p.skipped).toEqual([]); expect(hashState(s)).toBe(before);
  }
});
test('a house that really costs nothing is found', () => { expect(broken(s => { s.rules.buildings.house!.cost = {}; })).toContain('build_with_nothing'); });
