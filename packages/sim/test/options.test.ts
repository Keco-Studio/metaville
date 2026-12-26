import { expect, test } from 'vitest';
import { ActionSchema } from '@metaville/shared';
import { actionError, applyTick, audit, createWorld, hashState, optionsFor } from '../src';
import { field, give, plan, testWorld } from './helpers';

test('options are pure and every enabled choice passes the simulation check', () => {
  const s = createWorld(1, 10);
  for (let i = 0; i < 200; i++) {
    applyTick(s, []);
    const id = Object.keys(s.characters)[i % 10]!, before = hashState(s);
    const options = optionsFor(s, id);
    expect(options.length).toBeGreaterThan(1);
    for (const o of options) if (!o.why) expect(actionError(s, id, ActionSchema.parse(o.action))).toBeNull();
    expect(hashState(s)).toBe(before);
  }
});
test('new food and forbidden work show up with the right explanations', () => {
  const s = testWorld();
  s.rules.items.stew = { ...s.rules.items.bread!, name: 'Bean stew' };
  give(s, 'c1', 'stew', 1); s.nodes.n1 = field('n1', 2, 3, 2); s.rules.actions.gather.enabled = false;
  const menu = optionsFor(s, 'c1');
  expect(menu.find(o => o.action.type === 'gather')?.why).toMatch(/law/i);
  expect(menu.find(o => o.action.type === 'eat')?.label).toContain('Bean stew');
});
test('renewing short walks preserves the countdown and pays per tile', () => {
  const s = testWorld(), c = s.characters.c1!;
  s.rules.actions.move.coins = 5;
  for (let t = 0; t <= 8; t++) applyTick(s, [plan('c1', { type: 'move', to: { x: c.pos.x + 3, y: 2 } })]);
  expect(c.pos.x).toBe(6); expect(c.coins).toBe(80); expect(audit(s)).toEqual([]);
});

test('the controls cover the ordinary action types available to inhabitants', () => {
  const s = testWorld(), c = s.characters.c1!;
  s.rules.actions.petition.enabled = true;
  s.buildings.b1 = { id: 'b1', kind: 'market', pos: { x: 3, y: 3 }, ownerId: null, condition: 75 };
  s.buildings.b2 = { id: 'b2', kind: 'mill', pos: { x: 5, y: 1 }, ownerId: 'c1', condition: 100 };
  s.nodes.n1 = { ...field('n1', 2, 4, 5), ownerId: 'c2' };
  s.creatures.a1 = { id: 'a1', ownerId: null, species: 'mossling', pos: { x: 2, y: 1 } };
  s.laws.l1 = { id: 'l1', title: 'More tools', reason: 'Let people work', prediction: '', changes: [], announced: [], major: false, announcedTick: 0, delayed: false, effectTick: 72000, petitions: [] };
  for (const item of ['bread', 'berries', 'grain', 'plank', 'stone']) give(s, c.id, item, 20);
  s.offers.o1 = { id: 'o1', by: 'c2', side: 'sell', item: 'bread', qty: 1, unitPrice: 2, coins: 0, items: [], postedTick: 0, expiresTick: 100 };
  // The same actions are reachable from the bag, town, market and nearby people. Ground taps also move.
  c.pos = { x: 2, y: 3 };
  const near = optionsFor(s, c.id);
  c.pos = { x: 1, y: 3 };
  const away = optionsFor(s, c.id);
  expect([...new Set([...near, ...away].map(o => o.action.type))].sort()).toEqual([
    'befriend', 'build', 'craft', 'eat', 'gather', 'give', 'move', 'petition',
    'post_offer', 'sleep', 'take_offer', 'talk', 'trade', 'wait', 'work_for',
  ]);
  delete s.offers.o1;
  expect(actionError(s, c.id, { type: 'take_offer', offerId: 'o1', qty: 1 })).toBe('bad_target');
});

test('an unaffordable step stops before entry and preserves the ledger', () => {
  const s = testWorld(), c = s.characters.c1!;
  s.rules.actions.move.coins = 5; s.ledger.coins -= c.coins - 15; c.coins = 15;
  applyTick(s, [plan('c1', { type: 'move', to: { x: 6, y: 2 } })]);
  for (let t = 0; t < 10; t++) applyTick(s, []);
  expect(c.pos).toEqual({ x: 5, y: 2 }); expect(c.coins).toBe(0); expect(audit(s)).toEqual([]);
});
