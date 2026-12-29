import type { Action, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, bringUpToDate, createItem, createWorld, distance, footprint, tile } from '../src/index';

/** Two people on open grass on a dry morning with a market and a tree, both of whom do as they are told. */
function pair(flag = true): { s: WorldState; a: Character; b: Character; tell: (c: Character, ...actions: Action[]) => void; until: (ok: () => boolean) => void } {
  const s = createWorld(7, 11, 'wild'), [a, b] = Object.values(s.characters) as [Character, Character]; s.creatures = {}; s.nodes = {}; s.offers = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; if (!flag) delete s.elbowRoom;
  for (const [i, o] of Object.values(s.characters).entries()) { o.driver = 'mind' as never; o.plan = []; o.current = null; o.needs = { fed: 100, energy: 100, health: 100 }; o.pos = { x: 5 + i * 3, y: 70 }; }
  s.buildings = { m1: { id: 'm1', kind: 'market', pos: { x: 40, y: 40 }, ownerId: null, condition: 100 } as never }; s.nodes.t1 = { id: 't1', kind: 'tree', pos: { x: 60, y: 40 }, amount: 20, ownerId: null };
  return { s, a, b, tell: (c, ...actions) => { applyTick(s, [{ kind: 'plan', characterId: c.id, actions }]); }, until: ok => { for (let i = 0; i < 3000 && !ok(); i++) applyTick(s, []); expect(ok()).toBe(true); } };
}
const at = (c: Character): string => `${c.pos.x},${c.pos.y}`, busy = (c: Character): boolean => c.current?.phase === 'doing', cut: Action = { type: 'gather', targetId: 't1' }, keep: Action = { type: 'wait', ticks: 1200, shopId: 'm1' };
test('two who work at one tree stand on two sides of it', () => {
  for (const flag of [true, false]) { const t = pair(flag); t.a.pos = { x: 60, y: 43 }; t.b.pos = { x: 60, y: 44 }; t.tell(t.a, cut); t.until(() => busy(t.a)); t.tell(t.b, cut); t.until(() => busy(t.b)); expect(busy(t.a)).toBe(true); expect(at(t.a) !== at(t.b)).toBe(flag); for (const c of [t.a, t.b]) expect(distance(c.pos, tile({ x: 60, y: 40 }))).toBeLessThanOrEqual(1); expect(audit(t.s)).toEqual([]); }
});
test('whoever keeps the stall does so where nobody rests or works already, and still before it', () => {
  const t = pair(), r = footprint(t.s.rules, t.s.buildings.m1!); t.a.pos = { x: r.x, y: r.y + r.h }; t.b.pos = { x: r.x, y: r.y + r.h + 3 }; t.tell(t.a, { type: 'wait', ticks: 2000 }); t.until(() => busy(t.a)); t.tell(t.b, keep); t.until(() => busy(t.b));
  expect(at(t.b)).not.toBe(at(t.a)); expect(t.b.pos.y).toBe(r.y + r.h); expect(t.b.pos.x >= r.x && t.b.pos.x < r.x + r.w).toBe(true);
});
test('whoever sits down to rest or to work with their hands on the spot of another moves over a step or two', () => {
  for (const act of [{ type: 'wait', ticks: 300 }, { type: 'craft', recipe: 'plank_by_hand', targetId: null }] as Action[]) { const t = pair(), r = footprint(t.s.rules, t.s.buildings.m1!); t.a.pos = { x: r.x, y: r.y + r.h }; t.s.characters[t.b.id]!.pos = { ...t.a.pos }; t.tell(t.a, keep); t.until(() => busy(t.a));
    if (act.type === 'craft') { createItem(t.s, { kind: 'character', id: t.b.id }, 'wood', 4); createItem(t.s, { kind: 'character', id: t.b.id }, 'tool', 1); } t.tell(t.b, act); t.until(() => t.b.current?.action.type === act.type && busy(t.b));
    expect(at(t.b), act.type).not.toBe(at(t.a)); expect(distance(t.b.pos, tile(t.a.pos))).toBeLessThanOrEqual(2); }
});
test('nobody moves over where a step costs something, where there is no room, or when a visitor steers them; nor in a town from before', () => {
  const rest: Action = { type: 'wait', ticks: 300 }, shares = (change: (t: ReturnType<typeof pair>) => void, flag = true): boolean => { const t = pair(flag); t.a.pos = { x: 50, y: 50 }; t.b.pos = { x: 50, y: 50 }; change(t); t.tell(t.a, { type: 'wait', ticks: 2000 }); t.until(() => busy(t.a)); t.tell(t.b, rest); t.until(() => busy(t.b)); return at(t.a) === at(t.b); };
  expect(shares(() => {})).toBe(false); expect(shares(() => {}, false)).toBe(true); expect(shares(t => { t.b.driver = 'human'; })).toBe(true); expect(shares(t => { t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, move: { ...t.s.rules.actions.move, coins: 1 } } }; })).toBe(true);
  expect(shares(t => { t.s.terrain = t.s.terrain.map((_, i) => (i === 50 * t.s.width + 50 ? 'grass' : 'water')); })).toBe(true);
  const old = createWorld(7, 11, 'wild'); delete old.elbowRoom; bringUpToDate(old); expect(old.elbowRoom).toBe(true);
});
