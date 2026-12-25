import { parseRules } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, createWorld, findPath, hashState, isWalkable } from '../src/index';
import { C, give, plan, run, testWorld } from './helpers';

test.each([1, 2, 3, 4, 5])('seed %i gives a usable world', seed => {
  for (const n of [10, 25] as const) {
    const s = createWorld(seed, n);
    expect([s.width, s.height]).toEqual([96, 96]);
    expect(Object.keys(s.characters)).toHaveLength(n);
    expect(new Set(Object.values(s.characters).map(c => c.name)).size).toBe(n);
    expect(new Set(Object.values(s.characters).map(c => c.job)).size).toBe(10);
    expect(Object.keys(s.creatures)).toHaveLength(12);
    expect(s.treasury).toBe(200);
    expect(audit(s)).toEqual([]);
    expect(parseRules(s.rules).ok).toBe(true);
    const from = Object.values(s.characters)[0]!.pos;
    for (const t of [...Object.values(s.nodes), ...Object.values(s.buildings)])
      expect(findPath(s, from, t.pos, true), `${t.id} ${t.kind} at ${t.pos.x},${t.pos.y}`).not.toBeNull();
    for (const c of Object.values(s.characters)) { expect(isWalkable(s, c.pos)).toBe(true); expect(c.homeId).not.toBeNull(); }
    const at = [...Object.values(s.nodes)].map(x => `${x.pos.x},${x.pos.y}`);
    expect(new Set(at).size).toBe(at.length);
  }
});
test('same seed, same world', () => {
  expect(hashState(createWorld(7, 25))).toBe(hashState(createWorld(7, 25)));
  expect(hashState(createWorld(7, 25))).not.toBe(hashState(createWorld(8, 25)));
});
test('befriending uses the food and gives one companion', () => {
  const s = testWorld(); give(s, 'c1', 'berries', 20);
  s.creatures.a1 = { id: 'a1', species: 'mossling', pos: { x: 5, y: 5 }, ownerId: null };
  s.creatures.a2 = { id: 'a2', species: 'mossling', pos: { x: 6, y: 5 }, ownerId: null };
  let tries = 0;
  while (s.creatures.a1.ownerId === null && tries++ < 19) { applyTick(s, [plan('c1', { type: 'befriend', targetId: 'a1' })]); run(s, 120); }
  expect(s.creatures.a1.ownerId).toBe('c1');
  expect(countItem(s, C('c1'), 'berries')).toBe(20 - tries);
  applyTick(s, [plan('c1', { type: 'befriend', targetId: 'a2' })]); run(s, 120);
  expect(s.characters.c1!.lastError).toBe('not_allowed');
  expect(audit(s)).toEqual([]);
});
test('a companion follows and speeds up its kind of work', () => {
  const ticksToCut = (helped: boolean): number => {
    const s = testWorld(); give(s, 'c1', 'tool', 1);
    s.nodes.n1 = { id: 'n1', kind: 'tree', pos: { x: 2, y: 3 }, amount: 8, ownerId: null };
    if (helped) s.creatures.a1 = { id: 'a1', species: 'mossling', pos: { x: 11, y: 11 }, ownerId: 'c1' };
    applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]);
    let n = 0; while (countItem(s, C('c1'), 'wood') === 0) { run(s, 1); n++; }
    if (helped) expect(s.creatures.a1!.pos).not.toEqual({ x: 11, y: 11 });
    return n;
  };
  expect(ticksToCut(true)).toBe(ticksToCut(false) * 0.75);
});
test('wild creatures stay on open ground, eat and leave things behind', () => {
  const s = createWorld(3, 10), ev = run(s, 30_000);
  expect(ev.filter(e => e.type === 'creature_dropped').length).toBeGreaterThan(0);
  for (const a of Object.values(s.creatures)) expect(isWalkable(s, a.pos)).toBe(true);
  expect(audit(s)).toEqual([]);
});
