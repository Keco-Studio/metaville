import type { RuleChange } from '@metaville/shared';
import { createWorld, judge, strain, tryLaw, type TrialDay } from '../src/index';
import { expect, test } from 'vitest';
import { run } from './helpers';

const day = (coins: number, treasury: number): TrialDay => ({ tick: 0, people: 11, collapsed: 0, fed: 80, energy: 80, health: 80, coins, treasury, gini: 0.3, sales: 9, prices: {}, stocks: {}, peakCollapsed: 0, peakTick: 0, collapsedCharacterTicks: 0, collapses: 0, repeatCollapses: 0, eligiblePopulation: 11, starving: 0 });
// A law that moved 1,240 of 1,300 coins into the treasury passed its trial: nobody had starved yet.
test('a law that takes nearly all people have is turned down, with the numbers; a hard one is allowed, with a word of warning', () => {
  const usual = [day(1300, 180), day(1300, 170)], nearlyAll = [day(1300, 700), day(1300, 1247)], hard = [day(1300, 700), day(1300, 900)];
  expect(judge(usual, nearlyAll)).toBe('on day 2, people had 53 coins left between them; without the change it was 1130');
  expect(judge(usual, hard)).toBeNull(); expect(strain(usual, hard)).toBe('after 2 days people had 400 coins left between them, and 1130 without it; the treasury held 900, and 170 without it');
  // Taxed, and lost on the way but earned back by the end.
  for (const fine of [[day(1300, 400), day(1300, 500)], [day(1300, 1290), day(1300, 300)]]) { expect(judge(usual, fine)).toBeNull(); expect(strain(usual, fine)).toBeNull(); }
  // Where people had next to nothing before, it is not the law that took it; and coins can also be burned.
  expect(judge([day(1300, 1290)], [day(1300, 1300)])).toBeNull(); expect(strain([day(1300, 1290)], [day(1300, 1300)])).toBeNull(); expect(judge([day(1300, 180)], [day(200, 180)])).toContain('20 coins left');
  expect(judge([], [])).toBeNull(); expect(strain([], [])).toBeNull();
});
test('tried in a town: a daily levy of a hundred coins is turned down, one of fifteen comes with a warning, and one of two passes without', () => {
  // Twenty leaves people right at the limit, on either side of it from one build to the next.
  const s = createWorld(7, 11, 'wild'), levy = (n: number): RuleChange[] => [{ in: 'triggers', key: 'levy', to: { id: 'levy', on: 'character_day', when: true, effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: n }] } }] as never; run(s, 72_000 * 4);
  const by = (n: number) => tryLaw(s, levy(n)); expect(by(100)).toMatchObject({ ok: false, reason: expect.stringContaining('coins left between them') });
  const fifteen = by(15), two = by(2); expect(fifteen).toMatchObject({ ok: true, warning: expect.stringContaining('coins left between them') }); expect(two.ok).toBe(true); expect(two).not.toHaveProperty('warning');
}, 240_000);
