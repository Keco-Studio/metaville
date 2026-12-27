import type { RuleChange, WorldState } from '@metaville/shared';
import { TICKS_PER_DAY } from '@metaville/shared';
import { expect, test } from 'vitest';
import { createWorld, defaultRules, hashState, judge, liveDays, tryLaw, type TrialDay } from '../src/index';
import { marketWorld, run } from './helpers';

const town = createWorld(1, 10), without = liveDays(town, 6), rules = defaultRules();
const value = (key: string, to: number): RuleChange => ({ in: 'values', key, to });
const tired = (id: string, on: string): RuleChange => ({ in: 'triggers', key: id, to: { id, on, when: true, effects: [{ do: 'change_need', who: 'actor', need: 'health', by: -40 }] } });

test.each<[string, RuleChange[], string]>([
  ['starves everyone', [value('needs.fed_per_day', 5000)], 'starving|collapsed'],
  ['drains health with every piece of work', [tired('a', 'item_gathered'), tired('b', 'item_crafted'), tired('c', 'item_eaten')], 'collapsed'],
  ['makes eating take a whole day', [{ in: 'actions', key: 'eat', to: { ...rules.actions.eat, ticks: TICKS_PER_DAY } }], 'collapsed'],
  ['removes an item people hold', [{ in: 'items', key: 'bread', to: null }, { in: 'recipes', key: 'bread', to: null }], 'bread'],
])('refused: %s', (_, changes, why) => {
  const was = hashState(town), r = tryLaw(town, changes, 6, without);
  expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(why) }); expect(hashState(town)).toBe(was);
});
test('a mass collapse between samples rejects an otherwise balanced law', () => {
  const r = tryLaw(town, [{ in: 'actions', key: 'eat', to: { ...rules.actions.eat, ticks: 72_000 } }, value('needs.fed_per_day', 110)], 6, without);
  expect(without.days.every(d => d.peakCollapsed === 0)).toBe(true); if (r.ok) throw new Error('allowed');
  const bad = r.with.at(-1)!; expect(bad.peakCollapsed).toBeGreaterThan(5); expect(r.reason).toContain(String(bad.peakTick)); expect(r.reason).toContain(`${bad.peakCollapsed} of 10`);
});

const three = (): WorldState => { const s = marketWorld(); for (const c of Object.values(s.characters)) c.driver = 'routine'; return s; };
test('collapse and recovery on the same tick count, and repeated collapses and time down are reported', () => {
  const s = three(); s.rules.values['needs.fed_per_day'] = 1000; s.rules.values['needs.starve_per_day'] = 1000;
  const [a, b] = liveDays(s, 2).days as [TrialDay, TrialDay];
  expect(a).toMatchObject({ peakCollapsed: 3, collapses: expect.any(Number), eligiblePopulation: 3 }); expect(a.collapsedCharacterTicks).toBeGreaterThan(3 * 1000); expect(a.peakTick).toBeGreaterThan(0);
  expect(b.repeatCollapses).toBeGreaterThan(0);
  // Collapsed on the very tick that revives them.
  const t = three(); t.tick = 5 * 3000 - 1; for (const c of Object.values(t.characters)) c.needs = { fed: 0, energy: 50, health: 0 };
  expect(liveDays(t, 1).days[0]).toMatchObject({ peakCollapsed: 3, peakTick: 5 * 3000 });
});
test('a town that starves for most of the day is refused even if few fall at once', () => {
  const day = (starving: number) => ({ peakCollapsed: 1, collapsedCharacterTicks: 9, repeatCollapses: 0, eligiblePopulation: 10, peakTick: 9, starving }) as TrialDay;
  expect(judge([day(0)], [day(0.5)])).toBeNull(); expect(judge([day(0)], [day(0.73)])).toContain('starving for 73% of the time'); expect(judge([day(0.8)], [day(0.75)])).toBeNull();
  expect(without.days.every(d => d.starving < 0.05)).toBe(true);
});
test('exactly half may collapse, a worse majority than the baseline may not', () => {
  const day = (peakCollapsed: number, collapsedCharacterTicks = 0, repeatCollapses = 0) => ({ peakCollapsed, collapsedCharacterTicks, repeatCollapses, eligiblePopulation: 10, peakTick: 9 }) as TrialDay;
  expect(judge([day(0)], [day(5)])).toBeNull(); expect(judge([day(0)], [day(6)])).toContain('6 of 10'); expect(judge([day(6)], [day(7)])).toContain('7 of 10');
  expect(judge([day(7, 50)], [day(6, 90)])).toBeNull(); expect(judge([day(7, 50)], [day(7, 50)])).toBeNull();
  expect(judge([day(7, 50)], [day(7, 51)])).toContain('longer'); expect(judge([day(7, 50, 1)], [day(7, 50, 2)])).toContain('again');
});
test('a town that was already starving is not a reason to refuse a law', () => {
  const s = three(); s.rules.values['needs.fed_per_day'] = 1000; run(s, 3000);
  expect(tryLaw(s, [value('food.spoil_days', 9)], 2)).toMatchObject({ ok: true });
});
