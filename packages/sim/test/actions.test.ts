import * as fc from 'fast-check';
import { ActionSchema, type Action, type Input } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, cloneState, countItem, deserialize, findPath, hashState, newId, serialize } from '../src/index';
import { C, field, give, plan, run, testWorld, wallAround } from './helpers';

test('walks to a field and gathers', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 8, 2, 5);
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); run(s, 400);
  expect(countItem(s, C('c1'), 'grain')).toBe(1);
  expect(s.nodes.n1.amount).toBe(4);
  expect(audit(s)).toEqual([]);
});
test('walking takes the time the rules say', () => {
  const s = testWorld(); applyTick(s, [plan('c1', { type: 'move', to: { x: 7, y: 2 } })]);
  run(s, 8); expect(s.characters.c1!.pos).not.toEqual({ x: 7, y: 2 });
  run(s, 3); expect(s.characters.c1!.pos).toEqual({ x: 7, y: 2 });
});
test('a walled-off target fails and the character can carry on', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 8, 8, 5);
  wallAround(s, { x: 8, y: 8 });
  const ev = applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]);
  expect(ev).toContainEqual(expect.objectContaining({ type: 'action_failed', data: { error: 'unreachable' } }));
  expect(s.characters.c1!.lastError).toBe('unreachable');
  applyTick(s, [plan('c1', { type: 'move', to: { x: 2, y: 4 } })]); run(s, 60);
  expect(s.characters.c1!.pos).toEqual({ x: 2, y: 4 });
});
test('paths go around buildings and water', () => {
  const s = testWorld();
  for (let y = 0; y < 11; y++) s.terrain[y * 12 + 6] = 'water';
  const path = findPath(s, { x: 2, y: 2 }, { x: 9, y: 2 }, false)!;
  expect(path.at(-1)).toEqual({ x: 9, y: 2 });
  expect(path.some(p => p.x === 6 && p.y === 11)).toBe(true);
  const id = newId(s, 'b');
  s.buildings[id] = { id, kind: 'well', pos: { x: 6, y: 11 }, ownerId: null, condition: 100 };
  expect(findPath(s, { x: 2, y: 2 }, { x: 9, y: 2 }, false)).toBeNull();
});
test('two people racing for the last grain get one between them', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 2, 3, 1); s.characters.c2!.pos = { x: 3, y: 3 };
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' }), plan('c2', { type: 'gather', targetId: 'n1' })]); run(s, 400);
  expect(countItem(s, C('c1'), 'grain') + countItem(s, C('c2'), 'grain')).toBe(1);
  expect(s.characters.c2!.lastError).toBe('empty');
  expect(audit(s)).toEqual([]);
});
test("someone else's field is off limits", () => {
  const s = testWorld(); s.nodes.n1 = { ...field('n1', 4, 2, 5), ownerId: 'c2' };
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); run(s, 400);
  expect(s.characters.c1!.lastError).toBe('not_allowed');
  expect(countItem(s, C('c1'), 'grain')).toBe(0);
});
test('cutting a tree needs a tool and wears it out', () => {
  const s = testWorld(); s.nodes.n1 = { id: 'n1', kind: 'tree', pos: { x: 2, y: 3 }, amount: 8, ownerId: null };
  s.rules.items.tool!.wearLimit = 2;
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]);
  expect(s.characters.c1!.lastError).toBe('no_tool');
  give(s, 'c1', 'tool', 1); const g = { type: 'gather' as const, targetId: 'n1' };
  applyTick(s, [plan('c1', g, g, g)]); run(s, 1000);
  expect(countItem(s, C('c1'), 'wood')).toBe(2);
  expect(countItem(s, C('c1'), 'tool')).toBe(0);
  expect(s.characters.c1!.lastError).toBe('no_tool');
  expect(audit(s)).toEqual([]);
});
test('crafting, eating, giving and talking', () => {
  const s = testWorld(); give(s, 'c1', 'flour', 1);
  s.buildings.b1 = { id: 'b1', kind: 'bakery', pos: { x: 5, y: 5 }, ownerId: 'c1', condition: 100 };
  s.characters.c1!.needs.fed = 40; s.characters.c2!.needs.fed = 40;
  applyTick(s, [plan('c1', { type: 'craft', recipe: 'bread', targetId: 'b1' }, { type: 'give', targetId: 'c2', item: 'bread', qty: 1 }, { type: 'talk', targetId: 'c2', text: 'Fresh!' })]);
  const ev = run(s, 600);
  expect(countItem(s, C('c2'), 'bread')).toBe(1);
  expect(ev).toContainEqual(expect.objectContaining({ type: 'talked', actorId: 'c1', targetId: 'c2', data: { text: 'Fresh!' } }));
  expect(s.characters.c2!.relationships.c1).toBeGreaterThan(0);
  applyTick(s, [plan('c2', { type: 'eat', item: 'bread' })]); run(s, 60);
  expect(s.characters.c2!.needs.fed).toBeGreaterThan(60);
  expect(audit(s)).toEqual([]);
});
test('building uses materials and blocks the ground', () => {
  const s = testWorld(); give(s, 'c1', 'stone', 8);
  applyTick(s, [plan('c1', { type: 'build', kind: 'well', at: { x: 5, y: 5 } })]); run(s, 1700);
  expect(Object.values(s.buildings)).toMatchObject([{ kind: 'well', ownerId: 'c1', condition: 100 }]);
  expect(countItem(s, C('c1'), 'stone')).toBe(0);
  expect(findPath(s, { x: 2, y: 2 }, { x: 5, y: 5 }, false)).toBeNull();
  give(s, 'c1', 'stone', 8);
  applyTick(s, [plan('c1', { type: 'build', kind: 'well', at: { x: 5, y: 5 } })]); run(s, 1700);
  expect(Object.values(s.buildings)).toHaveLength(1);
  expect(countItem(s, C('c1'), 'stone')).toBe(8);
});
test('repairing costs a plank', () => {
  const s = testWorld(); give(s, 'c1', 'plank', 1);
  s.buildings.b1 = { id: 'b1', kind: 'well', pos: { x: 5, y: 5 }, ownerId: 'c1', condition: 30 };
  applyTick(s, [plan('c1', { type: 'build', repairId: 'b1' })]); run(s, 400);
  expect(s.buildings.b1.condition).toBeGreaterThan(50);
  expect(countItem(s, C('c1'), 'plank')).toBe(0);
});
test('a new plan interrupts a walk but not a craft', () => {
  const s = testWorld(); give(s, 'c1', 'flour', 1);
  s.buildings.b1 = { id: 'b1', kind: 'bakery', pos: { x: 2, y: 3 }, ownerId: null, condition: 100 };
  applyTick(s, [plan('c1', { type: 'craft', recipe: 'bread', targetId: 'b1' })]); run(s, 5);
  applyTick(s, [plan('c1', { type: 'move', to: { x: 0, y: 0 } })]); run(s, 400);
  expect(countItem(s, C('c1'), 'bread')).toBe(1);
  expect(s.characters.c1!.pos).toEqual({ x: 0, y: 0 });
  applyTick(s, [plan('c1', { type: 'move', to: { x: 11, y: 0 } })]); run(s, 4);
  applyTick(s, [plan('c1', { type: 'move', to: { x: 0, y: 0 } })]); run(s, 20);
  expect(s.characters.c1!.pos).toEqual({ x: 0, y: 0 });
});
test('a sleeper recovers and can be woken', () => {
  const s = testWorld(); s.characters.c1!.needs.energy = 50;
  applyTick(s, [plan('c1', { type: 'sleep' })]); run(s, 1000);
  expect(s.characters.c1!.status).toBe('asleep');
  expect(s.characters.c1!.needs.energy).toBeGreaterThan(50);
  applyTick(s, [plan('c1', { type: 'wait', ticks: 1 })]);
  expect(s.characters.c1!.status).toBe('awake');
});
test('a day replays identically after saving', () => {
  const a = testWorld(), b = deserialize(serialize(a));
  for (const s of [a, b]) { applyTick(s, [plan('c1', { type: 'sleep' })]); run(s, 5000); }
  expect(hashState(a)).toBe(hashState(b));
  const c = cloneState(a); run(c, 1);
  expect(hashState(c)).not.toBe(hashState(a));
});
test('nonsense from outside never throws', async () => {
  const id = fc.constantFrom('c1', 'c2', 'n1', 'b1', 'g1', 'x', '', 'constructor', '__proto__');
  const item = fc.constantFrom('grain', 'bread', 'tool', 'nope', 'toString'), n = fc.oneof(fc.integer({ min: -5, max: 50 }), fc.double().map(x => x || 0));
  const pos = fc.record({ x: n, y: n }), bundle = fc.record({ item: fc.oneof(item, fc.constant(null)), qty: n, coins: n });
  const c = fc.constant;
  const action = fc.oneof(
    fc.record({ type: c('move'), to: pos }), fc.record({ type: c('gather'), targetId: id }),
    fc.record({ type: c('craft'), recipe: item, targetId: fc.oneof(id, c(null)) }),
    fc.record({ type: c('build'), kind: fc.constantFrom('well', 'house', 'nope'), at: pos }), fc.record({ type: c('build'), repairId: id }),
    fc.record({ type: c('eat'), item }), fc.record({ type: c('sleep') }),
    fc.record({ type: c('give'), targetId: id, item, qty: n }),
    fc.record({ type: c('trade'), targetId: id, give: bundle, want: bundle }), fc.record({ type: c('trade'), accept: id }),
    fc.record({ type: c('post_offer'), side: fc.constantFrom('sell', 'buy'), item, qty: n, unitPrice: n }),
    fc.record({ type: c('take_offer'), offerId: id, qty: n }), fc.record({ type: c('talk'), targetId: id, text: fc.string() }),
    fc.record({ type: c('work_for'), employerId: fc.oneof(id, c('treasury')), wage: n }),
    fc.record({ type: c('befriend'), targetId: id }), fc.record({ type: c('petition'), lawId: id, stance: c('for'), text: fc.string() }),
    fc.record({ type: c('wait'), ticks: n }),
  ) as fc.Arbitrary<Action>;
  await fc.assert(fc.property(fc.array(action, { maxLength: 5 }), fc.array(action, { maxLength: 5 }), (a, b) => {
    const s = testWorld(); give(s, 'c1', 'grain', 5); give(s, 'c2', 'bread', 5); give(s, 'c1', 'tool', 1);
    s.nodes.n1 = field('n1', 2, 3, 3);
    s.buildings.b1 = { id: 'b1', kind: 'market', pos: { x: 6, y: 6 }, ownerId: null, condition: 100 };
    applyTick(s, [plan('c1', ...a), plan('c2', ...b)]); run(s, 50);
    expect(audit(s)).toEqual([]);
    expect(deserialize(serialize(s))).toEqual(s);
  }), { numRuns: 500 });
});
test('the action format refuses bad shapes', () => {
  expect(ActionSchema.safeParse({ type: 'talk', targetId: 'c2', text: 'x'.repeat(201) }).success).toBe(false);
  expect(ActionSchema.safeParse({ type: 'wait', ticks: 3001 }).success).toBe(false);
  expect(ActionSchema.safeParse({ type: 'give', targetId: 'c2', item: 'bread', qty: 1.5 }).success).toBe(false);
  expect(ActionSchema.safeParse({ type: 'trade', accept: 'p1' }).success).toBe(true);
});
test('a law can charge for walking', () => {
  const s = testWorld(); s.rules.actions.move.coins = 7;
  applyTick(s, [plan('c1', { type: 'move', to: { x: 4, y: 2 } })]); run(s, 20);
  expect([s.characters.c1!.coins, s.treasury]).toEqual([93, 7]);
  expect(audit(s)).toEqual([]);
});
test('the reason for a failure outlasts the rest that follows it', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 8, 8, 5); wallAround(s, { x: 8, y: 8 });
  applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); run(s, 60);
  expect(s.characters.c1).toMatchObject({ lastError: 'unreachable', current: null });
});
test('a malformed step is refused before it is stored', () => {
  const s = testWorld();
  applyTick(s, [plan('c1', { type: 'wait', ticks: 2000 }, { type: 'move', to: { x: NaN, y: 1 } })]);
  expect(s.characters.c1).toMatchObject({ plan: [], current: null, lastError: 'invalid' });
  expect(deserialize(serialize(s))).toEqual(s);
});

test('a thought is kept, reported once, and replaced by the next', () => {
  const s = testWorld(), think = (thought: string, id = 'c1'): Input => ({ kind: 'plan', characterId: id, actions: [{ type: 'wait', ticks: 5 }], thought });
  const e = applyTick(s, [think('Rest first.')]);
  expect(s.characters.c1!.thought).toBe('Rest first.');
  expect(e.filter(x => x.type === 'thought')).toEqual([{ tick: 1, type: 'thought', actorId: 'c1', data: { text: 'Rest first.' } }]);
  expect(run(s, 20).filter(x => x.type === 'thought')).toEqual([]);
  applyTick(s, [think('Now to work.')]); expect(s.characters.c1!.thought).toBe('Now to work.');
  applyTick(s, [plan('c1', { type: 'wait', ticks: 5 })]); expect(s.characters.c1!.thought).toBe('Now to work.');
  s.characters.c2!.status = 'collapsed';
  expect(applyTick(s, [think('Ouch.', 'c2')]).filter(x => x.type === 'thought')).toEqual([]);
  expect(s.characters.c2!.thought).toBe('');
});
