import { TICKS_PER_DAY } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem } from '../src/index';
import { C, field, give, marketWorld, plan, run, runToDawn, testWorld } from './helpers';

test('a starving character collapses, drops goods and wakes at the healer', () => {
  const s = testWorld(); s.buildings.b1 = { id: 'b1', kind: 'healer', pos: { x: 8, y: 8 }, ownerId: null, condition: 100 };
  give(s, 'c1', 'wood', 5); Object.assign(s.characters.c1!.needs, { fed: 0, health: 1 });
  const ev = run(s, 2000);
  expect(ev.filter(e => e.type === 'character_collapsed')).toHaveLength(1);
  expect(s.characters.c1!.status).toBe('collapsed');
  expect(Object.values(s.piles)[0]!.items[0]).toMatchObject({ item: 'wood', qty: 5 });
  expect(s.characters.c1!.coins).toBe(100);
  applyTick(s, [plan('c1', { type: 'move', to: { x: 0, y: 0 } })]); run(s, 50);
  expect(s.characters.c1!.pos).toEqual({ x: 2, y: 2 });
  runToDawn(s);
  expect(s.characters.c1!.status).toBe('awake');
  expect(s.characters.c1!.needs.health).toBeGreaterThanOrEqual(49);
  expect(s.characters.c1!.pos.x).toBeGreaterThanOrEqual(7);
  expect(audit(s)).toEqual([]);
});
test('dropped goods can be picked up, and rot away if left', () => {
  const s = testWorld(); give(s, 'c1', 'wood', 5); Object.assign(s.characters.c1!.needs, { fed: 0, health: 0.01 }); run(s, 50);
  const id = Object.keys(s.piles)[0]!;
  applyTick(s, [plan('c2', { type: 'gather', targetId: id })]); run(s, 60);
  expect(countItem(s, C('c2'), 'wood')).toBe(5);
  expect(s.piles).toEqual({});
  s.piles.g1 = { id: 'g1', pos: { x: 0, y: 0 }, items: [], day: 1 };
  s.piles.g2 = { id: 'g2', pos: { x: 1, y: 0 }, items: [], day: 3 };
  s.tick = 3 * TICKS_PER_DAY; runToDawn(s);
  expect(Object.keys(s.piles)).toEqual(['g2']);
});
test('needs fall over a day and food builds health', () => {
  const s = testWorld(); s.characters.c1!.needs.health = 40;
  run(s, TICKS_PER_DAY / 4);
  expect(s.characters.c1!.needs.fed).toBeCloseTo(100 - 90 / 4, 1);
  expect(s.characters.c1!.needs.energy).toBeCloseTo(100 - 80 / 4, 1);
  expect(s.characters.c1!.needs.health).toBeCloseTo(45, 1);
});
test('someone out of energy falls asleep where they stand', () => {
  const s = testWorld(); s.characters.c1!.needs.energy = 0.01; run(s, 60);
  expect(s.characters.c1!.status).toBe('asleep');
});
test('a rot law destroys old food only, even on the market', () => {
  const s = marketWorld(); give(s, 'c1', 'bread', 4); give(s, 'c1', 'wood', 1);
  s.tick = TICKS_PER_DAY; give(s, 'c1', 'bread', 1);
  s.rules.values['offer.days'] = 50;
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'sell', item: 'bread', qty: 2, unitPrice: 3 })]); run(s, 100);
  s.rules.values['food.spoil_days'] = 3; s.tick = 3 * TICKS_PER_DAY; // day 4: the first loaves are 3 days old
  Object.values(s.characters).forEach(c => { c.needs.fed = 100; });
  runToDawn(s);
  expect(countItem(s, C('c1'), 'bread')).toBe(1);
  expect(countItem(s, C('c1'), 'wood')).toBe(1);
  expect(s.offers).toEqual({});
  expect(audit(s)).toEqual([]);
});
test('growth 0 stops regrowth and growth 1 respects the limit', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 5, 5, 0); s.nodes.n2 = field('n2', 6, 5, 11);
  s.rules.values['nature.growth'] = 0; runToDawn(s);
  expect(s.nodes.n1.amount).toBe(0);
  s.rules.values['nature.growth'] = 1; runToDawn(s);
  expect([s.nodes.n1.amount, s.nodes.n2.amount]).toEqual([6, 12]);
});
test('dawn events fire once a day per character', () => {
  const s = testWorld(), ev = run(s, 3 * TICKS_PER_DAY);
  const n = (t: string) => ev.filter(e => e.type === t).length;
  expect([n('day_start'), n('character_day'), n('hour_start')]).toEqual([3, 6, 72]);
});
test('neglected buildings stop working', () => {
  const s = testWorld(); s.buildings.b1 = { id: 'b1', kind: 'bakery', pos: { x: 5, y: 5 }, ownerId: 'c1', condition: 3 };
  give(s, 'c1', 'flour', 1); runToDawn(s);
  expect(s.buildings.b1.condition).toBe(0);
  applyTick(s, [plan('c1', { type: 'craft', recipe: 'bread', targetId: 'b1' })]); run(s, 400);
  expect(s.characters.c1!.lastError).toBe('not_allowed');
});
