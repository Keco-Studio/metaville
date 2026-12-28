import { TICKS_PER_DAY, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, createItem, createWorld, isWalkable, pathTo } from '../src/index';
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

// A law may make walking cost health. Someone with none left walked nine tiles on and dropped their things there.
test('whoever loses the last of their health on the way falls on that tile, wherever they were going', () => {
  const law = (s: WorldState) => { s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, effects: [{ do: 'change_need', who: 'actor', need: 'health', by: -1 }] } } }; };
  for (const [health, steps] of [[1, 1], [4, 4], [6, 6]] as const) for (const errand of ['walk', 'work'] as const) {
    const s = createWorld(7, 11, 'settled'), all = Object.values(s.characters), c = all.find(x => x.job === 'baker')!; for (const x of all) x.driver = 'human'; law(s); c.hurtUntil = s.tick + 90000; c.needs = { fed: 90, energy: 90, health }; createItem(s, { kind: 'character', id: c.id }, 'bread', 2);
    const from = { ...c.pos }, path = pathTo(s, from, { x: from.x, y: from.y, w: 1, h: 1 }, 0), far = [6, -6].flatMap(d => [{ x: from.x + d, y: from.y }, { x: from.x, y: from.y + d }]).find(p => isWalkable(s, p) && pathTo(s, from, { ...p, w: 1, h: 1 }, 0)?.length === 6)!; expect(path).toEqual([]); expect(far).toBeDefined();
    const tree = Object.values(s.nodes).filter(n => n.amount > 0 && !n.ownerId && !s.rules.nodes[n.kind]!.tool).find(n => (pathTo(s, from, { x: n.pos.x, y: n.pos.y, w: 1, h: 1 }, 1)?.length ?? 0) >= 7)!;
    applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [errand === 'walk' ? { type: 'move', to: far } : { type: 'gather', targetId: tree.id }] }]);
    let at = { ...c.pos }, walked = 0, fell = 0; for (let i = 0; i < 400; i++) { const ev = i ? applyTick(s, []) : []; if (c.pos.x !== at.x || c.pos.y !== at.y) { walked++; at = { ...c.pos }; } fell += ev.filter(e => e.type === 'character_collapsed' && e.actorId === c.id).length; expect(c.needs.health > 0 || c.status === 'collapsed', `${health} ${errand} ${s.tick}`).toBe(true); }
    const first = c.pos.x !== from.x || c.pos.y !== from.y; expect(first).toBe(true); expect([fell, c.items.length]).toEqual([1, 0]); expect(walked).toBeLessThanOrEqual(steps); const pile = Object.values(s.piles).filter(p => p.items.some(k => k.item === 'bread')); expect(pile.map(p => p.pos)).toEqual([c.pos]); expect(audit(s)).toEqual([]);
  }
});
