import type { Input, RuleChange, WorldEvent, WorldState } from '@metaville/shared';
import { InputSchema, TICKS_PER_DAY } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createItem, defaultRules, deserialize, serialize } from '../src/index';
import { marketWorld, plan, run, testWorld } from './helpers';

const law = (title: string, ...changes: RuleChange[]): Input => ({ kind: 'announce_law', title, reason: 'Because.', prediction: 'More.', changes });
const tax: RuleChange = { in: 'values', key: 'tax.sale_percent', to: 20 }, growth: RuleChange = { in: 'values', key: 'nature.growth', to: 2 };
const value = (key: string, to: number): RuleChange => ({ in: 'values', key, to });
const laws = (s: WorldState) => Object.values(s.laws), types = (ev: WorldEvent[]): string[] => ev.map(e => e.type);
const refusal = (ev: WorldEvent[]): unknown => ev.find(e => e.type === 'law_refused')?.data.reason;
/** Skips to just before a tick, as if the time had passed. */
const upTo = (s: WorldState, tick: number): void => { s.tick = tick - 1; };

test('the world, not the caller, decides the notice', () => {
  const s = testWorld(), ev = applyTick(s, [law('Higher tax', tax), law('Green year', growth)]);
  expect(types(ev)).toEqual(['law_announced', 'law_announced']);
  expect(laws(s)).toMatchObject([
    { id: 'l100', title: 'Higher tax', major: true, announcedTick: 1, effectTick: 1 + 6 * TICKS_PER_DAY, petitions: [], delayed: false, announced: [tax], changes: [tax] },
    { id: 'l101', major: false, effectTick: 1 + TICKS_PER_DAY },
  ]);
  expect(ev[0]!.data).toMatchObject({ law: 'l100', title: 'Higher tax' });
  expect(InputSchema.safeParse({ ...law('x', tax), major: false }).success).toBe(false);
});
test('a second major law, a fourth small one and one touching the same entry are refused with a reason', () => {
  const s = testWorld(); applyTick(s, [law('A', tax)]);
  expect(refusal(applyTick(s, [law('B', { in: 'values', key: 'property.enforced', to: false })]))).toContain('major');
  applyTick(s, [law('C', growth), law('D', value('food.spoil_days', 3)), law('E', value('needs.fed_per_day', 80))]);
  expect(refusal(applyTick(s, [law('F', value('needs.energy_per_day', 70))]))).toContain('three');
  const t = testWorld(); applyTick(t, [law('A', growth)]);
  expect(refusal(applyTick(t, [law('B', { ...growth, to: 3 })]))).toContain('nature.growth');
  expect(laws(s)).toHaveLength(4); expect(laws(t)).toHaveLength(1);
});
test('a law that cannot work, or changes nothing, is refused', () => {
  const s = testWorld(); createItem(s, { kind: 'character', id: 'c1' }, 'medicine', 1);
  expect(refusal(applyTick(s, [law('A', value('tax.sale_percent', 500))]))).toContain('0 to 100');
  expect(refusal(applyTick(s, [law('B', value('nature.growth', 1))]))).toContain('nothing');
  expect(refusal(applyTick(s, [law('C', { in: 'items', key: 'medicine', to: null }, { in: 'recipes', key: 'medicine', to: null })]))).toContain('medicine');
  expect(laws(s)).toEqual([]);
});
test('enacting early does nothing', () => {
  const s = testWorld(); applyTick(s, [law('A', growth)]); const l = laws(s)[0]!;
  upTo(s, l.effectTick - 1); expect(types(applyTick(s, [{ kind: 'enact_law', lawId: l.id }]))).not.toContain('law_enacted');
  expect(s.rules.values['nature.growth']).toBe(1); expect(laws(s)).toHaveLength(1);
});
test('a law can be delayed once, by 300 ticks', () => {
  const s = testWorld(); applyTick(s, [law('A', growth)]); const l = laws(s)[0]!, was = l.effectTick;
  applyTick(s, [{ kind: 'delay_law', lawId: l.id }, { kind: 'delay_law', lawId: l.id }]);
  expect(laws(s)[0]).toMatchObject({ effectTick: was + 300, delayed: true });
});
test('a law takes effect, reports it, and leaves the list', () => {
  const s = testWorld(); applyTick(s, [law('A', growth)]); const l = laws(s)[0]!; upTo(s, l.effectTick);
  const ev = applyTick(s, [{ kind: 'enact_law', lawId: l.id }]);
  expect(types(ev)).toEqual(expect.arrayContaining(['law_enacted', 'rules_changed']));
  expect(s.rules.values['nature.growth']).toBe(2); expect(s.ruleVersion).toBe(2); expect(s.laws).toEqual({}); expect(audit(s)).toEqual([]);
});
test('a law that no longer fits the world is dropped, not half applied', () => {
  const s = testWorld(); applyTick(s, [law('A', growth, { in: 'items', key: 'medicine', to: null }, { in: 'recipes', key: 'medicine', to: null })]);
  const l = laws(s)[0]!; createItem(s, { kind: 'character', id: 'c1' }, 'medicine', 1); upTo(s, l.effectTick);
  const ev = applyTick(s, [{ kind: 'enact_law', lawId: l.id }]);
  expect(ev.find(e => e.type === 'law_withdrawn')?.data.reason).toContain('medicine');
  expect(s.laws).toEqual({}); expect(s.rules.values['nature.growth']).toBe(1); expect(s.ruleVersion).toBe(1);
});
test('a law that has become major while waiting is dropped too', () => {
  const s = testWorld(); s.rules.values['mood.today'] = 1; applyTick(s, [law('Cheer', value('mood.today', 9))]); const l = laws(s)[0]!; expect(l.major).toBe(false);
  s.rules.triggers.push({ id: 'bonus', on: 'day_start', when: true, effects: [{ do: 'mint_coins', to: 'treasury', amount: { val: 'mood.today' } }] });
  upTo(s, l.effectTick); const ev = applyTick(s, [{ kind: 'enact_law', lawId: l.id }]);
  expect(ev.find(e => e.type === 'law_withdrawn')?.data.reason).toContain('major'); expect(s.rules.values['mood.today']).toBe(1);
});
test('a law can be softened or withdrawn, but not made harsher', () => {
  const s = testWorld(); applyTick(s, [law('A', tax)]); const lawId = laws(s)[0]!.id;
  expect(refusal(applyTick(s, [{ kind: 'amend_law', lawId, reason: 'x', changes: [{ ...tax, to: 30 }] }]))).toBeTruthy();
  expect(types(applyTick(s, [{ kind: 'amend_law', lawId, reason: 'The bakers asked.', changes: [{ ...tax, to: 10 }] }]))).toContain('law_amended');
  expect(laws(s)[0]).toMatchObject({ changes: [{ to: 10 }], announced: [{ to: 20 }] });
  expect(applyTick(s, [{ kind: 'withdraw_law', lawId, reason: 'Enough.' }])[0]).toMatchObject({ type: 'law_withdrawn', data: { law: lawId, reason: 'Enough.' } });
  expect(s.laws).toEqual({});
  expect(() => applyTick(s, (['enact_law', 'delay_law'] as const).map(kind => ({ kind, lawId: 'constructor' })))).not.toThrow();
});
test('anyone may petition once per law, and a second petition replaces the first', () => {
  const s = testWorld(); applyTick(s, [law('A', tax)]); const lawId = laws(s)[0]!.id;
  const petition = (id: string, stance: 'for' | 'against', text: string): Input => plan(id, { type: 'petition', lawId, stance, text });
  applyTick(s, [petition('c1', 'for', 'Good'), petition('c2', 'against', 'Bad')]); expect(types(run(s, 20)).filter(t => t === 'petitioned')).toHaveLength(2);
  applyTick(s, [petition('c1', 'against', 'I thought again')]); run(s, 20);
  expect(laws(s)[0]!.petitions.map(p => [p.by, p.stance, p.text])).toEqual([['c2', 'against', 'Bad'], ['c1', 'against', 'I thought again']]);
});
test('petitioning about a law that does not exist fails like any other bad target', () => {
  const s = testWorld(); applyTick(s, [plan('c1', { type: 'petition', lawId: 'l9', stance: 'for', text: 'Yes' })]); run(s, 20);
  expect(s.characters.c1!.lastError).toBe('bad_target');
});
test('an old saved world gets an empty list of laws and may petition', () => {
  const s = testWorld() as Partial<WorldState> & WorldState; delete (s as Partial<WorldState>).laws; s.rules.actions.petition.enabled = false;
  const back = deserialize(serialize(s)); expect(back.laws).toEqual({}); expect(back.rules.actions.petition.enabled).toBe(true);
  back.rules.actions.petition.enabled = false; expect(deserialize(serialize(back)).rules.actions.petition.enabled).toBe(false);
  expect(defaultRules().actions.petition.enabled).toBe(true);
});
test('what a law brings in appears when it takes effect, not before', () => {
  const s = marketWorld(), to = { item: 'berries', max: 5, regrowPerDay: 1, ticks: 100, skill: 'foraging', tool: null };
  applyTick(s, [{ kind: 'announce_law', title: 'T', reason: 'R', prediction: 'P', changes: [{ in: 'nodes', key: 'reeds', to }], place: { count: 3 } }]);
  const l = Object.values(s.laws)[0]!, reeds = () => Object.values(s.nodes).filter(n => n.kind === 'reeds').length;
  expect(l.place).toEqual({ count: 3 }); expect(reeds()).toBe(0); s.tick = l.effectTick;
  const ev = applyTick(s, [{ kind: 'enact_law', lawId: l.id }]);
  expect(reeds()).toBe(3); expect(ev).toContainEqual(expect.objectContaining({ type: 'placed', data: { what: 'reeds', count: 3 } })); expect(audit(s)).toEqual([]);
});
