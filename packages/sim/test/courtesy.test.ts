import type { Id, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, countItem } from '../src/index';
import { C, field, person, plan, run, testWorld } from './helpers';

/** A long meadow, so that a walker can keep ahead of whoever follows. */
const meadow = (): WorldState => { const s = testWorld(); s.width = 120; s.terrain = Array.from({ length: 120 * 12 }, () => 'grass' as const); s.characters.c2!.pos = { x: 7, y: 2 }; for (const c of Object.values(s.characters)) c.driver = 'ai'; return s; };
const walkOff = (s: WorldState, id: Id) => plan(id, { type: 'move', to: { x: 115, y: 2 } });
const heard = (s: WorldState, ticks = 900) => run(s, ticks).filter(e => e.type === 'talked' || e.type === 'action_failed').map(e => e.type);

test('someone walking off stops and turns for whoever is trying to catch them, then goes on', () => {
  const s = meadow(); applyTick(s, [walkOff(s, 'c2'), plan('c1', { type: 'talk', targetId: 'c2', text: 'Wait!' })]);
  let seen = false; const said: string[] = [];
  for (let i = 0; i < 900 && said.length === 0; i++) { said.push(...applyTick(s, []).filter(e => e.type === 'talked').map(e => e.type)); if (s.characters.c2!.facing === 'left') seen = true; }
  expect(said).toEqual(['talked']); expect(seen).toBe(true);
  const x = s.characters.c2!.pos.x; expect(x).toBeLessThan(60); run(s, 100); expect(s.characters.c2!.pos.x).toBeGreaterThan(x);
});
test('people who are after each other in a ring do not all stand and wait', () => {
  const s = meadow(); s.characters.c3 = person('c3', 5, 5); s.characters.c3.driver = 'ai'; s.ledger.coins += 100; const to = (id: Id, targetId: Id) => plan(id, { type: 'talk', targetId, text: 'Hey' });
  applyTick(s, [to('c1', 'c2'), to('c2', 'c3'), to('c3', 'c1')]); expect(heard(s)).toEqual(['talked', 'talked', 'talked']);
});
test('a person in control is never held up', () => {
  const s = meadow(); s.characters.c2!.driver = 'human'; applyTick(s, [walkOff(s, 'c2'), plan('c1', { type: 'talk', targetId: 'c2', text: 'Wait!' })]); const free = meadow(); free.characters.c2!.driver = 'human'; applyTick(free, [walkOff(free, 'c2')]);
  run(s, 300); run(free, 300); expect(s.characters.c2!.pos).toEqual(free.characters.c2!.pos);
});
test('who finds a field bare goes on to the next one of its kind close by', () => {
  const s = meadow(); s.nodes = { n1: field('n1', 4, 2, 1), n2: field('n2', 8, 3, 9), n3: field('n3', 60, 2, 9) }; const g = { type: 'gather' as const, targetId: 'n1' };
  applyTick(s, [plan('c1', g, g, g)]); const failed = run(s, 900).filter(e => e.type === 'action_failed');
  expect(failed).toEqual([]); expect(countItem(s, C('c1'), 'grain')).toBe(3); expect([s.nodes.n1!.amount, s.nodes.n2!.amount, s.nodes.n3!.amount]).toEqual([0, 7, 9]);
});
test('it is not taken from what is far off, from what is another\'s, or against the will of a person in control', () => {
  const bare = (set: (s: WorldState) => void) => { const s = meadow(); s.nodes = { n1: field('n1', 4, 2, 0), n2: field('n2', 8, 3, 9) }; set(s); applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); return [run(s, 400).filter(e => e.type === 'action_failed').length + (s.characters.c1!.lastError === 'empty' ? 1 : 0) > 0, s.nodes.n2!.amount]; };
  expect(bare(s => { s.nodes.n2!.pos = { x: 40, y: 3 }; })).toEqual([true, 9]); expect(bare(s => { s.nodes.n2!.ownerId = 'c2'; })).toEqual([true, 9]); expect(bare(s => { s.characters.c1!.driver = 'human'; })).toEqual([true, 9]);
});
