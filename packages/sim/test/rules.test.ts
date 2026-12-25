import { expect, test } from 'vitest';
import { audit, checkRulesAgainstWorld, emit, evalCond, evalExpr } from '../src/index';
import { ctx, give, testWorld } from './helpers';

test('a poll tax takes what a poor character has and no more', () => {
  const s = testWorld(); s.characters.c1!.coins = 3; s.ledger.coins = 103;
  s.rules.triggers = [{ id: 'poll', on: 'character_day', when: true, effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 10 }] }];
  const c = ctx(s, 'c1'); emit(c, 'character_day');
  expect(s.characters.c1!.coins).toBe(0);
  expect(s.treasury).toBe(3);
  expect(audit(s)).toEqual([]);
});
test('a trigger that does too much is stopped', () => {
  const s = testWorld();
  s.rules.triggers = [{ id: 'loop', on: 'day_start', when: true, effects: Array.from({ length: 300 }, () => ({ do: 'mint_coins' as const, to: 'treasury' as const, amount: 1 })) }];
  const c = ctx(s); emit(c, 'day_start');
  expect(s.treasury).toBeGreaterThan(0);
  expect(s.treasury).toBeLessThanOrEqual(200);
  expect(c.events.some(e => e.type === 'rule_limit')).toBe(true);
  expect(audit(s)).toEqual([]);
});
test('a trigger only fires when its condition holds', () => {
  const s = testWorld(); s.treasury = 50; s.ledger.coins = 250; s.characters.c2!.coins = 2; s.ledger.coins = 152;
  s.rules.triggers = [{ id: 'relief', on: 'character_day', when: { cmp: '<', a: { stat: 'coins', of: 'actor' }, b: 5 }, effects: [{ do: 'transfer_coins', from: 'treasury', to: 'actor', amount: 5 }] }];
  emit(ctx(s, 'c1'), 'character_day'); emit(ctx(s, 'c2'), 'character_day');
  expect([s.characters.c1!.coins, s.characters.c2!.coins, s.treasury]).toEqual([100, 7, 45]);
});
test('dividing by zero gives 0', () => expect(evalExpr(ctx(testWorld()), { op: '/', a: 1, b: 0 })).toBe(0));
test('property can be abolished', () => {
  const s = testWorld(); s.nodes.n1 = { id: 'n1', kind: 'field', pos: { x: 4, y: 2 }, amount: 5, ownerId: 'c2' };
  const c = { ...ctx(s, 'c1'), targetId: 'n1' };
  expect(evalCond(c, { may_use: 'target' })).toBe(false);
  s.rules.values['property.enforced'] = false;
  expect(evalCond(c, { may_use: 'target' })).toBe(true);
});
test('a law can seize a field and drain it', () => {
  const s = testWorld(); s.nodes.n1 = { id: 'n1', kind: 'field', pos: { x: 4, y: 2 }, amount: 5, ownerId: 'c2' };
  s.rules.triggers = [{ id: 'seize', on: 'item_gathered', when: true, effects: [{ do: 'change_owner', to: 'nobody' }, { do: 'change_node', by: -99 }, { do: 'change_need', who: 'target_owner', need: 'fed', by: -5 }] }];
  emit({ ...ctx(s, 'c1'), targetId: 'n1' }, 'item_gathered');
  expect(s.nodes.n1).toMatchObject({ ownerId: null, amount: 0 });
  expect(s.characters.c2!.needs.fed).toBe(100); // nobody owns it by then
});
test('an item people hold cannot vanish from the rules', () => {
  const s = testWorld(); give(s, 'c1', 'bread', 1);
  const r = structuredClone(s.rules); delete r.items.bread;
  expect(checkRulesAgainstWorld(s, r).join()).toContain('bread');
  expect(checkRulesAgainstWorld(s, s.rules)).toEqual([]);
});
