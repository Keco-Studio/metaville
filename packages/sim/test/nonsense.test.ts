import type { WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { EXPERIMENTS, createWorld, hashState, probe } from '../src/index';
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
  expect(broken(s => { s.rules.actions.build.effects = [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 100 }]; })).toContain('swap_the_builder');
});
