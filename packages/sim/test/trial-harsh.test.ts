import type { RuleChange } from '@metaville/shared';
import { expect, test } from 'vitest';
import { createWorld, defaultRules, liveDays, tryLaw } from '../src/index';

const town = createWorld(1, 10), without = liveDays(town, 6), rules = defaultRules();
const value = (key: string, to: unknown): RuleChange => ({ in: 'values', key, to });
test.each<[string, RuleChange]>([
  ['no more property', value('property.enforced', false)],
  ['tax at 60%', value('tax.sale_percent', 60)],
  ['food spoils in a day', value('food.spoil_days', 1)],
  ['no more trading by hand', { in: 'actions', key: 'trade', to: { ...rules.actions.trade, enabled: false } }],
  ['the treasury pays everyone daily', { in: 'triggers', key: 'dole', to: { id: 'dole', on: 'character_day', when: true, effects: [{ do: 'transfer_coins', from: 'treasury', to: 'actor', amount: 5 }] } }],
])('allowed: %s', (_, change) => {
  const r = tryLaw(town, [change], 6, without); expect(r.ok ? '' : r.reason).toBe(''); expect(r.with).toHaveLength(6); expect(r.without).toHaveLength(6);
});
