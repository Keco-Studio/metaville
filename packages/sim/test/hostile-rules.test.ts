import { TICKS_PER_DAY, parseRules, type Action, type RuleSet, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, createWorld, mintCoins, newId } from '../src/index';
import { C, field, give, marketWorld, plan, run, runToDawn, testWorld } from './helpers';

// The rules will one day be written by an AI, so anything parseRules accepts has to be safe to run.

const change = (s: WorldState, fn: (r: RuleSet) => void): void => {
  const r = structuredClone(s.rules); fn(r);
  expect(applyTick(s, [{ kind: 'set_rules', rules: r }]).map(e => e.type)).toContain('rules_changed');
};
const none = { item: null, qty: 0, coins: 0 };

test('a fee on buying cannot be paid with the money for the goods', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 10); s.rules.actions.take_offer.coins = 5;
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'sell', item: 'bread', qty: 10, unitPrice: 10 })]); run(s, 100);
  const id = Object.keys(s.offers)[0]!;
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: id, qty: 10 })]); run(s, 100);
  expect(s.characters.c2).toMatchObject({ coins: 100, items: [], lastError: 'no_coins' });
  applyTick(s, [plan('c2', { type: 'take_offer', offerId: id, qty: 9 })]); run(s, 100);
  expect(s.characters.c2!.coins).toBe(5);
  expect(countItem(s, C('c2'), 'bread')).toBe(9);
  expect(s.characters.c1!.coins).toBe(186); // 100 + 90 - 5%
});
test.each<[string, 'post_offer' | 'trade', Action]>([
  ['a buy offer', 'post_offer', { type: 'post_offer', side: 'buy', item: 'bread', qty: 10, unitPrice: 10 }],
  ['a proposal', 'trade', { type: 'trade', targetId: 'c2', give: { ...none, coins: 100 }, want: { ...none, item: 'bread', qty: 1 } }],
])('%s cannot promise coins the fee has taken', (_, name, action) => {
  const s = marketWorld(); s.rules.actions[name].coins = 5;
  applyTick(s, [plan('c1', action)]); run(s, 100);
  expect(s.characters.c1).toMatchObject({ coins: 100, lastError: 'no_coins' });
  expect([s.offers, s.proposals]).toEqual([{}, {}]);
});
test.each(['trade', 'work'] as const)('accepting a %s cannot skip the payment', kind => {
  const s = marketWorld(); give(s, 'c1', 'bread', 1); s.nodes.n1 = { ...field('n1', 2, 5, 5), ownerId: 'c2' };
  applyTick(s, [plan('c1', kind === 'work' ? { type: 'work_for', employerId: 'c2', wage: 100 } : { type: 'trade', targetId: 'c2', give: { ...none, item: 'bread', qty: 1 }, want: { ...none, coins: 100 } })]);
  run(s, 20); s.rules.actions.trade.coins = 5;
  applyTick(s, [plan('c2', { type: 'trade', accept: Object.keys(s.proposals)[0]! })]); run(s, 20);
  expect(s.characters.c2).toMatchObject({ coins: 100, items: [], lastError: 'no_coins' });
});
test('endless printing of coins and goods stops at a limit', () => {
  const s = testWorld();
  for (let i = 0; i < 5; i++) mintCoins(s, { kind: 'treasury' }, 9e15);
  give(s, 'c1', 'wood', 9e15); give(s, 'c2', 'wood', 9e15);
  expect(s.ledger.coins).toBeLessThanOrEqual(1e12);
  expect(s.ledger.items.wood).toBeLessThanOrEqual(1e12);
  expect(audit(s)).toEqual([]);
});
test("an action's own effects do not hide it from the triggers", () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 2, 3, 5);
  s.rules.actions.gather.effects = [{ do: 'announce', text: 'A harvest!' }];
  s.rules.triggers = [{ id: 'pay', on: 'item_gathered', when: true, effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 1 }] }];
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]);
  expect(run(s, 400).map(e => e.type)).toEqual(expect.arrayContaining(['announcement', 'item_gathered']));
  expect(s.treasury).toBe(1);
});
test('a plague can bring down someone who has eaten', () => {
  const s = testWorld();
  s.rules.triggers = [{ id: 'plague', on: 'character_day', when: true, effects: [{ do: 'change_need', who: 'actor', need: 'health', by: -100 }] }];
  runToDawn(s); run(s, 50);
  expect(s.characters.c1!.status).toBe('collapsed');
});
test('no action can trap someone for longer than a day', () => {
  const s = testWorld(); s.rules.values.forever = 1e6;
  change(s, r => { r.actions.talk.ticks = { op: '*', a: { op: '*', a: 1e6, b: 1e6 }, b: 1e6 }; });
  applyTick(s, [plan('c1', { type: 'talk', targetId: 'c2', text: 'hi' })]); run(s, 2);
  expect(s.characters.c1!.current!.ticksLeft).toBeLessThanOrEqual(TICKS_PER_DAY);
});
test('a value that keeps growing stays within what the rules allow', () => {
  const s = testWorld(); s.rules.values.heat = 10;
  s.rules.triggers = [{ id: 'heat', on: 'hour_start', when: true, effects: [{ do: 'set_value', key: 'heat', to: { op: '*', a: { val: 'heat' }, b: 100 } }] }];
  run(s, 6 * 3000);
  expect(s.rules.values.heat).toBe(1_000_000);
  expect(parseRules(s.rules).ok).toBe(true);
});
test('a noisy rule set cannot flood the world with events', () => {
  const s = createWorld(1, 25);
  s.rules.triggers = Array.from({ length: 100 }, (_, i) => ({ id: `t${i}`, on: 'character_day' as const, when: true, effects: Array.from({ length: 199 }, () => ({ do: 'announce' as const, text: 'x'.repeat(200) })) }));
  let most = 0;
  do most = Math.max(most, applyTick(s, []).length); while (s.tick % 72000 !== 15000);
  expect(most).toBeLessThan(500);
});

const failures = (s: WorldState, ticks: number): number => run(s, ticks).filter(e => e.type === 'action_failed').length;
test.each(['post_offer', 'take_offer', 'sleep', 'move', 'gather', 'craft'] as const)('residents cope when %s is banned', name => {
  const s = createWorld(1, 10); change(s, r => { r.actions[name].enabled = false; });
  expect(failures(s, 60_000)).toBeLessThan(200);
  expect(audit(s)).toEqual([]);
});
test('residents still work when they may not sell', () => {
  const s = createWorld(1, 10); change(s, r => { r.actions.post_offer.enabled = false; });
  const made = run(s, TICKS_PER_DAY).filter(e => e.type === 'item_gathered').length;
  expect(made).toBeGreaterThan(80);
});
test('a fisher goes elsewhere when the nearest spot is walled off', () => {
  const s = createWorld(1, 10), fisher = Object.values(s.characters).find(c => c.job === 'fisher')!;
  const spots = Object.values(s.nodes).filter(n => n.kind === 'fishing_spot');
  const near = spots.sort((a, b) => Math.hypot(a.pos.x - fisher.pos.x, a.pos.y - fisher.pos.y) - Math.hypot(b.pos.x - fisher.pos.x, b.pos.y - fisher.pos.y))[0]!;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]] as const) {
    const id = newId(s, 'b'); s.buildings[id] = { id, kind: 'well', pos: { x: near.pos.x + dx, y: near.pos.y + dy }, ownerId: null, condition: 100 };
  }
  const caught = run(s, 30_000).filter(e => e.type === 'item_gathered' && e.actorId === fisher.id).length;
  expect(caught).toBeGreaterThan(8);
});
