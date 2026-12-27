import type { Bundle, Id, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, countItem } from '../src/index';
import { C, give, plan, run, testWorld } from './helpers';

const goods = (item: string, qty: number): Bundle => ({ item, qty, coins: 0 }), money = (coins: number): Bundle => ({ item: null, qty: 0, coins });
const offer = (from: Id, targetId: Id, a: Bundle, b: Bundle) => plan(from, { type: 'trade', targetId, give: a, want: b });
/** c1 has medicine to sell, c2 has coins; both stand together. */
const pair = (): WorldState => { const s = testWorld(); for (const c of Object.values(s.characters)) c.driver = 'ai'; s.characters.c2!.pos = { x: s.characters.c1!.pos.x + 1, y: s.characters.c1!.pos.y }; give(s, 'c1', 'medicine', 3); return s; };
const purse = (s: WorldState, id: Id) => [s.characters[id]!.coins, countItem(s, C(id), 'medicine')];

test('two who offer each other the same deal have made it, once', () => {
  const s = pair(), [a, b] = [purse(s, 'c1')[0]!, purse(s, 'c2')[0]!];
  applyTick(s, [offer('c1', 'c2', goods('medicine', 1), money(20))]); run(s, 20); const first = Object.keys(s.proposals)[0]!;
  applyTick(s, [offer('c2', 'c1', money(20), goods('medicine', 1))]); const ev = run(s, 20);
  expect(ev.filter(e => e.type === 'item_sold')).toHaveLength(1); expect(s.proposals).toEqual({});
  applyTick(s, [plan('c2', { type: 'trade', accept: first })]); run(s, 20);
  expect([purse(s, 'c1'), purse(s, 'c2')]).toEqual([[a + 19, 2], [b - 20, 1]]); expect(s.treasury).toBe(1);
});
test('whoever offers more than was asked pays what was asked', () => {
  const s = pair(), b = s.characters.c2!.coins; applyTick(s, [offer('c1', 'c2', goods('medicine', 1), money(20))]); run(s, 20);
  applyTick(s, [offer('c2', 'c1', money(25), goods('medicine', 1))]); run(s, 20); expect(purse(s, 'c2')).toEqual([b - 20, 1]);
});
test('a lower counter-offer waits for its answer, and goes back when the first terms are taken after all', () => {
  const s = pair(), b = s.characters.c2!.coins; applyTick(s, [offer('c1', 'c2', goods('medicine', 1), money(20))]); run(s, 20); const [ask] = Object.keys(s.proposals);
  applyTick(s, [offer('c2', 'c1', money(15), goods('medicine', 1))]); run(s, 20); expect(Object.keys(s.proposals)).toHaveLength(2); const low = Object.keys(s.proposals).find(k => k !== ask)!;
  applyTick(s, [plan('c2', { type: 'trade', accept: ask! })]); run(s, 20); applyTick(s, [plan('c1', { type: 'trade', accept: low })]); run(s, 20);
  expect(s.proposals).toEqual({}); expect(purse(s, 'c2')).toEqual([b - 20, 1]);
});
test('a different exchange between the same two is left standing', () => {
  const s = pair(); give(s, 'c2', 'fish', 2); applyTick(s, [offer('c1', 'c2', goods('medicine', 1), money(20))]); run(s, 20); const [ask] = Object.keys(s.proposals);
  applyTick(s, [offer('c2', 'c1', goods('fish', 2), money(4))]); run(s, 20); applyTick(s, [plan('c2', { type: 'trade', accept: ask! })]); run(s, 20); expect(Object.values(s.proposals).map(p => p.give.item)).toEqual(['fish']);
});
