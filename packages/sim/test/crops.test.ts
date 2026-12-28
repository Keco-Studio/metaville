import { applyTick, countItem, createItem, createWorld, pathTo, pursesThere, routinePlan, tile } from '../src/index';
import type { Pos, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';

/** Open grass with one dug field on it, five wide and two deep, and somebody beside it. */
function field(land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), c = Object.values(s.characters)[0]!; s.creatures = {}; s.nodes = {}; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; if (x !== c) x.pos = { x: 2, y: 2 }; }
  const b = Object.values(s.buildings)[0]!; s.buildings = { [b.id]: { ...b, pos: { x: 40, y: 40 } } }; for (let y = 50; y < 75; y++) for (let x = 35; x < 65; x++) s.terrain[y * s.width + x] = 'grass';
  for (let y = 60; y < 62; y++) for (let x = 48; x < 53; x++) s.terrain[y * s.width + x] = 'soil'; s.nodes.n900 = { id: 'n900', kind: 'field', pos: { x: 50, y: 60 }, amount: 6, ownerId: c.id }; c.pos = { x: 50, y: 58 };
  return { s, c, over: (path: Pos[] | null): number => path!.filter(p => on(s, p)).length };
}
const on = (s: WorldState, p: Pos): boolean => s.terrain[p.y * s.width + p.x] === 'soil';
// Fenn walked to the market straight through the ripe wheat, five hundred steps a day went over somebody's crop.
test('people go round a field, unless it is a long way round or they work in it', () => {
  const t = field(); expect(t.over(pathTo(t.s, t.c.pos, tile({ x: 50, y: 64 }), 0))).toBe(0); expect(t.over(pathTo(t.s, t.c.pos, tile({ x: 50, y: 61 }), 0))).toBeGreaterThan(0);
  for (let x = 0; x < t.s.width; x++) if (x < 48 || x > 52) t.s.terrain[60 * t.s.width + x] = 'water'; expect(t.over(pathTo(t.s, t.c.pos, tile({ x: 50, y: 64 }), 0))).toBe(2);
  // Where each step costs something and the purse is short, the direct way is still there.
  const u = field(); expect(pathTo(u.s, u.c.pos, tile({ x: 50, y: 64 }), 0, true)).toHaveLength(6); u.s.rules = { ...u.s.rules, actions: { ...u.s.rules.actions, move: { ...u.s.rules.actions.move, coins: 1 } } }; u.s.ledger.coins += 7 - u.c.coins; u.c.coins = 7;
  expect(Math.max(...pursesThere(u.s, u.c, { type: 'move', to: { x: 50, y: 64 } }))).toBe(1); applyTick(u.s, [{ kind: 'plan', characterId: u.c.id, actions: [{ type: 'move', to: { x: 50, y: 64 } }] }]); for (let i = 0; i < 400 && u.c.current; i++) applyTick(u.s, []); expect(u.c.pos).toEqual({ x: 50, y: 64 });
  // In towns of old whole stretches are soil, and all stays as it was.
  const o = field('settled'); expect(pathTo(o.s, o.c.pos, tile({ x: 50, y: 64 }), 0)).toHaveLength(6);
});
test('whoever makes something by hand steps out of the field first', () => {
  const t = field(); t.c.pos = { x: 50, y: 60 }; t.c.items = []; createItem(t.s, { kind: 'character', id: t.c.id }, 'wood', 2); applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [{ type: 'craft', recipe: 'plank_by_hand', targetId: null }] }]);
  for (let i = 0; i < 400 && t.c.current?.phase !== 'doing'; i++) applyTick(t.s, []); expect(t.c.current?.action.type).toBe('craft'); expect(on(t.s, t.c.pos)).toBe(false); expect(t.c.pos).toEqual({ x: 50, y: 59 }); for (let i = 0; i < 5000 && t.c.current; i++) applyTick(t.s, []); expect(countItem(t.s, { kind: 'character', id: t.c.id }, 'plank')).toBeGreaterThan(0);
});
test('nobody strolls into a field or stands in one to chat', () => {
  const t = field(), b = Object.values(t.s.buildings)[0]!; b.pos = { x: 49, y: 56 }; b.condition = 100; t.s.tick = 10 * 3000; t.c.driver = 'routine'; t.c.items = []; createItem(t.s, { kind: 'character', id: t.c.id }, 'tool', 1); delete t.s.nodes.n900; const other = Object.values(t.s.characters)[1]!; other.pos = { x: 50, y: 62 }; let went = 0;
  for (let i = 0; i < 400; i++) { t.s.rng = { s: i * 7919 + 1 }; const a = routinePlan(t.s, t.c.id)[0]!; if (a.type === 'move') { went++; expect(on(t.s, a.to), JSON.stringify(a.to)).toBe(false); } } expect(went).toBeGreaterThan(100);
});
