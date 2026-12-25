import * as fc from 'fast-check';
import type { RuleChange, RuleSet } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyChanges, defaultRules, isMajor, undoOf, within } from '../src/index';

const rules = defaultRules();
const after = (c: RuleChange[], r = rules): RuleSet => { const p = applyChanges(r, c); if (!p.ok) throw new Error(p.errors.join()); return p.rules; };
const trigger = (id: string, effects: object[], on = 'character_day', when: unknown = true): RuleChange => ({ in: 'triggers', key: id, to: { id, on, when, effects } });
const stew = { name: 'Stew', tags: ['food'], feeds: 20, heals: 0, wearLimit: null };

test.each<[string, RuleChange, boolean]>([
  ['growth', { in: 'values', key: 'nature.growth', to: 0.5 }, false],
  ['a new food', { in: 'items', key: 'stew', to: stew }, false],
  ['spoiling', { in: 'values', key: 'food.spoil_days', to: 3 }, false],
  ['longer sleep', { in: 'actions', key: 'sleep', to: { ...rules.actions.sleep, ticks: 500 } }, false],
  ['tax', { in: 'values', key: 'tax.sale_percent', to: 6 }, true],
  ['ownership', { in: 'values', key: 'property.enforced', to: false }, true],
  ['forbidding fishing gear', { in: 'actions', key: 'gather', to: { ...rules.actions.gather, enabled: false } }, true],
  ['a price for walking', { in: 'actions', key: 'move', to: { ...rules.actions.move, coins: 1 } }, true],
  ['slower trading', { in: 'actions', key: 'trade', to: { ...rules.actions.trade, ticks: 20 } }, true],
  ['a daily gift of bread', trigger('dole', [{ do: 'create_item', to: 'actor', item: 'bread', qty: 1 }]), true],
  ['the end of the sales tax', { in: 'triggers', key: 'sale_tax', to: null }, true],
  ['a festival announcement', trigger('fair', [{ do: 'announce', text: 'The fair is on!' }]), false],
  ['a trigger that sets the tax', trigger('sly', [{ do: 'set_value', key: 'tax.sale_percent', to: 90 }]), true],
])('%s: major is %s', (_, change, major) => { expect(isMajor(rules, after([change]))).toBe(major); });
test('nothing changed is not major', () => { expect(isMajor(rules, structuredClone(rules))).toBe(false); });
test('a harmless value becomes major once a coin trigger reads it, even through another trigger', () => {
  const calm = after([{ in: 'values', key: 'mood.today', to: 1 }]), change: RuleChange[] = [{ in: 'values', key: 'mood.today', to: 5 }];
  expect(isMajor(calm, after(change, calm))).toBe(false);
  const paid = after([trigger('bonus', [{ do: 'mint_coins', to: 'actor', amount: { val: 'mood.today' } }])], calm);
  expect(isMajor(paid, after(change, paid))).toBe(true);
  const chained = after([{ in: 'values', key: 'moon.phase', to: 1 }, trigger('tide', [{ do: 'set_value', key: 'mood.today', to: { val: 'moon.phase' } }], 'day_start')], paid);
  expect(isMajor(chained, after([{ in: 'values', key: 'moon.phase', to: 2 }], chained))).toBe(true);
});
test('a change that makes no sense is refused with a reason', () => {
  const why = (...c: RuleChange[]): string => { const p = applyChanges(rules, c); return p.ok ? '' : p.errors.join(); };
  expect(why({ in: 'values', key: 'tax.sale_percent', to: 101 })).toContain('0 to 100');
  expect(why({ in: 'actions', key: 'eat', to: null })).toContain('eat');
  expect(why({ in: 'items', key: 'bread', to: null })).toContain('bread');
  expect(why({ in: 'items', key: 'cake', to: null })).toContain('no "cake"');
  expect(why({ in: 'items', key: '__proto__', to: stew })).toContain('__proto__');
  expect(why({ in: 'triggers', key: 'a', to: { id: 'b', on: 'day_start', when: true, effects: [] } })).toContain('id');
  expect(why({ in: 'values', key: 'x', to: 1 }, { in: 'values', key: 'x', to: 2 })).toContain('twice');
  expect(why({ in: 'accounts' as never, key: 'x', to: 1 })).toContain('accounts');
  let deep: unknown = 1; for (let i = 0; i < 60_000; i++) deep = { a: deep };
  expect(why({ in: 'values', key: 'x', to: deep })).toContain('nested');
});
test('undoing a change gives back exactly the rules from before', () => {
  const many = after([trigger('one', []), trigger('two', []), trigger('three', [])]);
  const change = fc.oneof(
    fc.record({ in: fc.constant('values' as const), key: fc.constantFrom('nature.growth', 'food.spoil_days', 'new.one', 'new.two'), to: fc.nat(50) }),
    fc.record({ in: fc.constant('items' as const), key: fc.constantFrom('stew', 'bread', 'cake'), to: fc.record({ ...Object.fromEntries(Object.entries(stew).map(([k, v]) => [k, fc.constant(v)])), feeds: fc.nat(60) }) }),
    fc.constantFrom('sale_tax', 'one', 'two', 'three', 'four').chain(id => fc.constantFrom<RuleChange>(...(id === 'four' ? [] : [{ in: 'triggers' as const, key: id, to: null }]), trigger(id, [{ do: 'announce', text: 'Hi' }]))),
  ) as fc.Arbitrary<RuleChange>;
  fc.assert(fc.property(fc.uniqueArray(change, { minLength: 1, maxLength: 8, selector: c => `${c.in} ${c.key}` }), changes => {
    const undo = undoOf(many, changes);
    expect(after(undo, after(changes, many))).toEqual(many);
  }), { numRuns: 300 });
});
test('a softened law may land between today and what was announced, and nowhere else', () => {
  const tax = (to: unknown): RuleChange[] => [{ in: 'values', key: 'tax.sale_percent', to }], said: RuleChange[] = [...tax(20), { in: 'items', key: 'stew', to: stew }];
  for (const n of [5, 12, 20]) expect(within(rules, said, tax(n)), String(n)).toBe(true);
  for (const n of [21, 4, '12', null]) expect(within(rules, said, tax(n)), String(n)).toBe(false);
  expect(within(rules, said, [{ in: 'items', key: 'stew', to: stew }])).toBe(true);
  expect(within(rules, said, [{ in: 'items', key: 'stew', to: { ...stew, feeds: 10 } }])).toBe(false);
  expect(within(rules, said, [{ in: 'values', key: 'nature.growth', to: 1 }])).toBe(false);
  const wood = { ...rules.nodes.tree!, max: 20, tool: null }, more: RuleChange[] = [{ in: 'nodes', key: 'tree', to: wood }];
  expect(within(rules, more, [{ in: 'nodes', key: 'tree', to: { ...wood, max: 10, tool: 'tool' } }])).toBe(true);
  expect(within(rules, more, [{ in: 'nodes', key: 'tree', to: { ...wood, tool: 'bread' } }])).toBe(false);
  expect(within(rules, more, [{ in: 'nodes', key: 'tree', to: { ...wood, extra: 1 } }])).toBe(false);
});
