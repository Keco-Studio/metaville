import { expect, test } from 'vitest';
import { defaultRules } from '@metaville/sim';
import { lawWords } from '../src/lawWords';

const r = defaultRules();
test('a change of a number says what it is about, what it is today and what it will be', () => {
  expect(lawWords({ in: 'values', key: 'tax.sale_percent', to: 9, was: 5 })).toBe("The town's share of each sale, in percent: 5 → 9");
  expect(lawWords({ in: 'values', key: 'property.enforced', to: false, was: true })).toBe('Property is protected: yes → no');
  expect(lawWords({ in: 'values', key: 'luck.bonus', to: 2, was: null })).toBe('New value, luck.bonus: 2'); expect(lawWords({ in: 'values', key: 'luck.bonus', to: null, was: 2 })).toBe('Removes the value luck.bonus');
});
test('a new office is told in words', () => expect(lawWords({ in: 'offices', key: 'planner', to: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 7, powers: ['build'], about: 'Plans the town.' }, was: null })).toBe('New office, Planner: Plans the town.'));
test('every value the town starts with has words of its own', () => { for (const [key, was] of Object.entries(r.values)) expect(lawWords({ in: 'values', key, to: was, was })).not.toContain(key); });
test('a changed thing says only what is different about it', () => {
  const bread = r.items.bread!, house = r.buildings.house!, meal = r.recipes.meal!;
  expect(lawWords({ in: 'items', key: 'bread', to: { ...bread, feeds: 20 }, was: bread })).toBe('Bread: feeds 30 → 20');
  expect(lawWords({ in: 'buildings', key: 'house', to: { ...house, cost: { plank: 12 }, decayPerDay: 2 }, was: house })).toBe('House: cost 10 plank and 6 stone → 12 plank, decay per day 4 → 2');
  expect(lawWords({ in: 'recipes', key: 'meal', to: { ...meal, qty: 2 }, was: meal })).toBe('Recipe for meal: qty 1 → 2');
  expect(lawWords({ in: 'items', key: 'bread', to: bread, was: bread })).toBe('Bread: stays as it is');
});
test('new and removed things, and what people may do', () => {
  expect(lawWords({ in: 'items', key: 'truffle', to: { name: 'Truffle', about: 'Smells of the forest.' }, was: null })).toBe('New item, Truffle: Smells of the forest.');
  expect(lawWords({ in: 'species', key: 'wolf', to: null, was: { name: 'Wolf' } })).toBe('Removes the creature Wolf');
  const hunt = r.actions.hunt;
  expect(lawWords({ in: 'actions', key: 'post_offer', to: { ...r.actions.post_offer, enabled: false }, was: r.actions.post_offer })).toBe('Nobody may post offer any more');
  expect(lawWords({ in: 'actions', key: 'petition', to: { ...hunt, enabled: true, coins: 2 }, was: { ...hunt, enabled: false } })).toBe('People may petition; coins 0 → 2');
  expect(lawWords({ in: 'actions', key: 'hunt', to: { ...hunt, effects: [{ do: 'x' }] }, was: hunt })).toBe('To hunt: effects changed');
  expect(lawWords({ in: 'triggers', key: 'market_tithe', to: { id: 'market_tithe', on: 'item_sold', effects: [] }, was: null })).toBe('New rule "market tithe", for every item sold');
  expect(lawWords({ in: 'triggers', key: 'market_tithe', to: null, was: {} })).toBe('Removes the rule "market tithe"');
});
test('whatever odd shape comes, it is put into some words', () => { for (const to of [null, 5, 'x', [], {}, { name: 3 }]) for (const was of [null, 5, [], {}]) for (const s of ['values', 'items', 'actions', 'triggers']) expect(lawWords({ in: s, key: 'a_b', to, was }).length).toBeGreaterThan(5); });
