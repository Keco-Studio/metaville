import { expect, test } from 'vitest';
import { applyTick, audit, countItem } from '../src/index';
import { C, give, plan, run, testWorld } from './helpers';

test('disabling an action cancels it midway at no cost', () => {
  const s = testWorld(); give(s, 'c1', 'bread', 1);
  applyTick(s, [plan('c1', { type: 'eat', item: 'bread' })]);
  const r = structuredClone(s.rules); r.actions.eat.enabled = false;
  const ev = applyTick(s, [{ kind: 'set_rules', rules: r }]);
  expect(ev.map(e => e.type)).toContain('rules_changed');
  expect(s.ruleVersion).toBe(2);
  run(s, 200);
  expect(countItem(s, C('c1'), 'bread')).toBe(1);
  expect(s.characters.c1).toMatchObject({ current: null, lastError: 'not_enabled' });
  expect(audit(s)).toEqual([]);
});
test('bad rules leave the old ones in place', () => {
  const s = testWorld(); give(s, 'c1', 'bread', 1);
  const r = structuredClone(s.rules); delete r.items.bread; delete r.recipes.bread;
  const ev = applyTick(s, [{ kind: 'set_rules', rules: r }]);
  const no = ev.find(e => e.type === 'rules_rejected');
  expect(no?.data.errors).toContain('bread');
  expect(s.ruleVersion).toBe(1);
  expect(s.rules.items.bread).toBeDefined();
  expect(applyTick(s, [{ kind: 'set_rules', rules: {} as never }]).map(e => e.type)).toContain('rules_rejected');
});
test('the world keeps its own copy of the rules', () => {
  const s = testWorld(), r = structuredClone(s.rules);
  applyTick(s, [{ kind: 'set_rules', rules: r }]);
  r.values['nature.growth'] = 99;
  expect(s.rules.values['nature.growth']).toBe(1);
});
test('removing a recipe stops the work without a crash', () => {
  const s = testWorld(); s.characters.c1!.job = 'baker'; give(s, 'c1', 'flour', 1);
  s.buildings.b1 = { id: 'b1', kind: 'bakery', pos: { x: 2, y: 3 }, ownerId: null, condition: 100 };
  applyTick(s, [plan('c1', { type: 'craft', recipe: 'bread', targetId: 'b1' })]); run(s, 5);
  const r = structuredClone(s.rules); delete r.recipes.bread;
  applyTick(s, [{ kind: 'set_rules', rules: r }]); run(s, 400);
  expect(s.characters.c1!.lastError).toBe('invalid');
  expect(countItem(s, C('c1'), 'flour')).toBe(1);
});
test('a faster world moves faster', () => {
  const ticksToWalk = (perTile: number): number => {
    const s = testWorld(), r = structuredClone(s.rules); r.values['move.ticks_per_tile'] = perTile;
    applyTick(s, [{ kind: 'set_rules', rules: r }, plan('c1', { type: 'move', to: { x: 2, y: 11 } })]);
    let n = 0; while (s.characters.c1!.pos.y !== 11) { run(s, 1); n++; }
    return n;
  };
  expect(ticksToWalk(1)).toBe(9);
  expect(ticksToWalk(2)).toBe(18);
});
