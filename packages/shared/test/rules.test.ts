import { expect, test } from 'vitest';
import { parseRules } from '../src/index';
import { defaultRules } from '../../sim/src/defaultRules';

const edit = (fn: (r: any) => void) => { const r = structuredClone(defaultRules()) as any; fn(r); return parseRules(r); };
const errors = (out: ReturnType<typeof parseRules>) => (out.ok ? '' : out.errors.join('\n'));

test('the starting rules are valid', () => {
  expect(errors(parseRules(defaultRules()))).toBe('');
});
test('unknown references are rejected with a path', () => {
  expect(errors(edit(r => { r.recipes.bread.in = { moonrock: 1 }; }))).toContain('recipes.bread.in.moonrock');
  expect(errors(edit(r => { r.recipes.bread.building = 'spaceport'; }))).toContain('recipes.bread.building');
  expect(errors(edit(r => { r.actions.eat.ticks = { val: 'nope' }; }))).toContain('actions.eat.ticks');
  expect(errors(edit(r => { r.actions.eat.requires = { flag: 'move.ticks_per_tile' }; }))).toContain('actions.eat.requires');
});
test('unknown effects and extra keys are rejected', () => {
  expect(edit(r => { r.triggers.push({ id: 'x', on: 'day_start', when: true, effects: [{ do: 'run_code', code: '1' }] }); }).ok).toBe(false);
  expect(edit(r => { r.items.bread.secret = 1; }).ok).toBe(false);
});
test('values the engine needs cannot be removed or made nonsense', () => {
  expect(errors(edit(r => { delete r.values['needs.fed_per_day']; }))).toContain('needs.fed_per_day');
  expect(edit(r => { r.values['move.ticks_per_tile'] = 0; }).ok).toBe(false);
  expect(edit(r => { r.values['nature.growth'] = -1; }).ok).toBe(false);
});
test('size limits hold', () => {
  const deep = (n: number): unknown => (n === 0 ? 1 : { op: '+', a: deep(n - 1), b: 1 });
  expect(edit(r => { r.actions.eat.ticks = deep(9); }).ok).toBe(true);
  expect(edit(r => { r.actions.eat.ticks = deep(11); }).ok).toBe(false);
  expect(edit(r => { r.actions.eat.ticks = deep(5000); }).ok).toBe(false);
  expect(edit(r => { r.actions.eat.ticks = 1_000_001; }).ok).toBe(false);
  expect(edit(r => { r.triggers = Array.from({ length: 101 }, (_, i) => ({ id: `t${i}`, on: 'day_start', when: true, effects: [] })); }).ok).toBe(false);
  expect(edit(r => { r.triggers = [{ id: 't', on: 'day_start', when: true, effects: [{ do: 'announce', text: 'x'.repeat(201) }] }]; }).ok).toBe(false);
});
test.each([null, 1, 'x', [], {}])('%j is not a rule set', junk => expect(parseRules(junk).ok).toBe(false));
