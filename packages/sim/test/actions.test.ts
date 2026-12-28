import * as fc from 'fast-check';
import { ActionSchema, TICKS_PER_DAY, type Action, type Character, type Input } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, cloneState, countItem, createWorld, deserialize, distance, findPath, footprint, hashState, newId, serialize } from '../src/index';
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
  const s = testWorld(); s.characters.c1!.job = 'baker'; give(s, 'c1', 'flour', 1);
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
  const s = testWorld(); s.characters.c1!.job = 'carpenter'; give(s, 'c1', 'stone', 8); const mark = (): void => { applyTick(s, [plan('c1', { type: 'build', kind: 'well', at: { x: 5, y: 5 } })]); run(s, 400); };
  mark(); const [b] = Object.values(s.buildings); for (let i = 0; i < 5; i++) { applyTick(s, [plan('c1', { type: 'build', siteId: b!.id })]); run(s, 700); }
  expect(Object.values(s.buildings)).toMatchObject([{ kind: 'well', ownerId: 'c1', condition: 100 }]); expect(b!.site).toBeUndefined();
  expect(countItem(s, C('c1'), 'stone')).toBe(0);
  expect(findPath(s, { x: 2, y: 2 }, { x: 5, y: 5 }, false)).toBeNull();
  mark(); expect(Object.values(s.buildings)).toHaveLength(1);
});
test('repairing costs a stone', () => {
  const s = testWorld(); give(s, 'c1', 'stone', 1);
  s.buildings.b1 = { id: 'b1', kind: 'well', pos: { x: 5, y: 5 }, ownerId: 'c1', condition: 30 };
  applyTick(s, [plan('c1', { type: 'build', repairId: 'b1' })]); run(s, 400);
  expect(s.buildings.b1.condition).toBeGreaterThan(50);
  expect(countItem(s, C('c1'), 'stone')).toBe(0);
});
test('a new plan interrupts a walk but not a craft', () => {
  const s = testWorld(); s.characters.c1!.job = 'baker'; give(s, 'c1', 'flour', 1);
  s.buildings.b1 = { id: 'b1', kind: 'bakery', pos: { x: 2, y: 3 }, ownerId: null, condition: 100 };
  applyTick(s, [plan('c1', { type: 'craft', recipe: 'bread', targetId: 'b1' })]); run(s, 5);
  applyTick(s, [plan('c1', { type: 'move', to: { x: 0, y: 0 } })]); run(s, 400);
  expect(countItem(s, C('c1'), 'bread')).toBe(2);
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
  // Two steps.
  expect([s.characters.c1!.coins, s.treasury]).toEqual([86, 14]);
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
/** A world where each step costs coins and is counted in a value. */
function tollWorld(coins: number) {
  const s = testWorld(); s.rules.values.steps = 0;
  s.rules.actions.move = { ...s.rules.actions.move, coins, effects: [{ do: 'set_value', key: 'steps', to: { op: '+', a: { val: 'steps' }, b: 1 } }] };
  return s;
}
test('every way of walking costs the same', () => {
  const to = (x: number): Action => ({ type: 'move', to: { x, y: 2 } });
  const ways: ((s: ReturnType<typeof testWorld>) => Action[])[] = [
    () => [to(7)], () => [to(4), to(5), to(6), to(7)],
    s => { s.nodes.n1 = field('n1', 8, 2, 5); return [{ type: 'gather', targetId: 'n1' }]; },
  ];
  for (const way of ways) {
    const s = tollWorld(5); s.characters.c1!.pos = { x: 3, y: 2 }; s.characters.c2!.pos = { x: 11, y: 11 };
    applyTick(s, [plan('c1', ...way(s))]); run(s, 300);
    expect(s.characters.c1!.pos).toEqual({ x: 7, y: 2 }); expect(s.treasury).toBe(20); expect(s.characters.c1!.coins).toBe(80);
    expect(s.rules.values.steps).toBe(4); expect(audit(s)).toEqual([]);
  }
});
test('someone with 15 coins stops before the fourth tile and keeps what they paid for', () => {
  const s = tollWorld(5); s.characters.c1!.coins = 15; s.ledger.coins -= 85;
  const ev = applyTick(s, [plan('c1', { type: 'move', to: { x: 2, y: 8 } })]); ev.push(...run(s, 60));
  expect(s.characters.c1!).toMatchObject({ pos: { x: 2, y: 5 }, coins: 0, lastError: 'no_coins', current: null }); expect(s.treasury).toBe(15); expect(audit(s)).toEqual([]);
  expect(ev.filter(e => e.type === 'action_failed')).toHaveLength(1);
});
test('standing still, being blocked and going nowhere are free', () => {
  const s = tollWorld(5); wallAround(s, { x: 8, y: 8 });
  applyTick(s, [plan('c1', { type: 'move', to: { x: 2, y: 2 } }, { type: 'wait', ticks: 5 }, { type: 'move', to: { x: 8, y: 8 } })]); run(s, 60);
  expect(s.characters.c1!.coins).toBe(100); expect(s.rules.values.steps).toBe(0);
});
test('a price changed half-way applies from the next tile, also after a save and replay', () => {
  const go = (save: boolean) => {
    let s = tollWorld(1); applyTick(s, [plan('c1', { type: 'move', to: { x: 2, y: 8 } })]); while (s.characters.c1!.pos.y < 5) run(s, 1);
    if (save) s = deserialize(serialize(s));
    const rules = structuredClone(s.rules); rules.actions.move.coins = 10; applyTick(s, [{ kind: 'set_rules', rules }]); run(s, 60);
    return s;
  };
  const s = go(false); expect(s.characters.c1!).toMatchObject({ pos: { x: 2, y: 8 }, coins: 100 - 3 - 30 }); expect(hashState(go(true))).toBe(hashState(s));
});
test('when walking is forbidden, people stop where they are', () => {
  const s = testWorld(); s.nodes.n1 = field('n1', 9, 2, 5); applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); run(s, 4);
  const rules = structuredClone(s.rules); rules.actions.move.enabled = false; applyTick(s, [{ kind: 'set_rules', rules }]); const at = { ...s.characters.c1!.pos }; run(s, 30);
  expect(s.characters.c1!.pos).toEqual(at); expect(s.characters.c1!.lastError).toBe('not_enabled');
});
test('a week of free walking in the seeded valley, including visitors, replays exactly', () => {
  const s = createWorld(1, 10); for (let i = 0; i < 7 * TICKS_PER_DAY; i++) applyTick(s, []);
  const { weather, season, disasters, lastDisaster, ...rest } = s; void [weather, season, disasters, lastDisaster];
  for (const c of Object.values(s.characters) as Partial<Character>[]) { delete c.lodged; delete c.joined; }
  // Baseline includes the new coastline, home placements and daylight travel schedule.
  expect(hashState(rest as typeof s)).toBe('e2a35c4c55690');
});
test('a walk to a building ends beside it, not in a failure', () => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!;
  for (const b of Object.values(s.buildings)) expect(actionError(s, c.id, { type: 'move', to: b.pos })).toBeNull();
  const mill = Object.values(s.buildings).find(b => b.kind === 'mill')!;
  c.driver = 'ai'; c.pos = { x: mill.pos.x, y: mill.pos.y - 1 }; const ev = applyTick(s, [plan(c.id, { type: 'move', to: { ...mill.pos } })]);
  for (let i = 0; i < 3000 && (c.current || c.plan.length); i++) ev.push(...applyTick(s, []));
  expect(ev.filter(e => e.type === 'action_failed' && e.actorId === c.id)).toEqual([]);
  const f = footprint(s.rules, mill); expect(distance(c.pos, f)).toBe(1);
  expect(c.pos.y).toBe(f.y + f.h); // At the front, where the door is. Behind it they seem to stand on the roof.
  c.pos = { x: f.x, y: f.y - 3 }; for (let x = f.x; x < f.x + f.w; x++) s.nodes[`tree${x}`] = { ...Object.values(s.nodes).find(n => n.kind === 'tree')!, id: `tree${x}`, pos: { x, y: f.y + f.h } }; s.nextId++;
  const blocked = applyTick(s, [plan(c.id, { type: 'move', to: { ...mill.pos } })]);
  for (let i = 0; i < 3000 && (c.current || c.plan.length); i++) blocked.push(...applyTick(s, []));
  expect(blocked.filter(e => e.type === 'action_failed' && e.actorId === c.id)).toEqual([]); expect(distance(c.pos, f)).toBe(1);
});
