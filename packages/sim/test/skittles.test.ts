import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, bringUpToDate, countItem, createItem, createWorld, deserialize, hashState, routinePlan, serialize } from '../src/index';

/** A dry morning on open grass. The first has a piece of wood; the others are far off. */
function green(): { s: WorldState; a: Character; b: Character; all: Character[]; run: (n: number) => void } {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters); s.creatures = {}; s.nodes = {}; s.offers = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.items = []; c.relationships = {}; c.pos = { x: 5, y: 5 }; } const [a, b] = all as [Character, Character]; a.pos = { x: 40, y: 40 }; b.pos = { x: 46, y: 44 }; createItem(s, { kind: 'character', id: a.id }, 'wood', 1);
  return { s, a, b, all, run: n => { for (let i = 0; i < n; i++) { for (const c of all) c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); } } };
}
const game = { type: 'wait', ticks: 900, skittles: true } as const, begin = (t: ReturnType<typeof green>): void => { applyTick(t.s, [{ kind: 'plan', characterId: t.a.id, actions: [game] }]); };

test('a set of skittles is carved from a piece of wood, is played with after that, and wears out', () => {
  const t = green(); begin(t); t.run(950); expect(t.a.skittles).toBeGreaterThan(1); expect(countItem(t.s, { kind: 'character', id: t.a.id }, 'wood')).toBe(0);
  const had = t.a.skittles!; begin(t); t.run(950); expect(t.a.skittles).toBe(had - 1); t.a.skittles = 1; begin(t); t.run(950); expect(t.a.skittles).toBeUndefined();
  expect(actionError(t.s, t.a.id, game)).toBe('no_item'); const old = green(); delete old.s.games; expect(actionError(old.s, old.a.id, game)).toBe('invalid'); bringUpToDate(old.s); expect(old.s.games).toBe(true);
});
test('it takes open grass to bowl along', () => {
  const t = green(); t.a.skittles = 5; expect(actionError(t.s, t.a.id, game)).toBeNull(); t.s.terrain[40 * t.s.width + 42] = 'water'; expect(actionError(t.s, t.a.id, game)).toBe('bad_target');
  t.s.terrain[40 * t.s.width + 42] = 'grass'; t.b.pos = { x: 42, y: 40 }; expect(actionError(t.s, t.a.id, game)).toBe('bad_target');
});
test('by habit they look for a place with room around it, not one between a house and a tree', () => {
  const t = green(), c = t.all[2]!; t.a.pos = { x: 5, y: 5 }; c.skittles = 5; c.driver = 'routine'; c.pos = { x: 40, y: 40 }; t.b.idle = true; t.b.pos = { x: 40, y: 46 }; t.s.nodes.t1 = { id: 't1', kind: 'tree', pos: { x: 41, y: 41 }, amount: 9, ownerId: null }; let begun = 0;
  for (let i = 0; i < 300; i++) { t.s.rng = { s: i * 7919 + 1 }; const p = routinePlan(t.s, c.id); if (!p.some(a => a.type === 'wait' && a.skittles)) continue; begun++; const to = p[0]!.type === 'move' ? p[0]!.to : c.pos; expect(to.y === 40 || to.y === 41 || to.y === 39, JSON.stringify(to)).toBe(to.x > 42 || to.x < 38); }
  expect(begun).toBeGreaterThan(10);
});
test('whoever is about with nothing to do comes to play, stays to the end, and they like each other better for it', () => {
  const t = green(); t.a.skittles = 5; t.b.driver = 'routine'; begin(t); let near = 0; for (let i = 0; i < 890; i++) { t.run(1); if (Math.abs(t.b.pos.x - 40) + Math.abs(t.b.pos.y - 40) <= 3) near++; if (t.b.pos.y === 40) expect(t.b.current?.phase === 'walking' || t.b.pos.x < 40).toBe(true); }
  expect(near).toBeGreaterThan(500); t.run(30); expect(t.a.relationships[t.b.id]).toBeGreaterThan(0); expect(t.b.relationships[t.a.id]).toBeGreaterThan(0); expect(Object.keys(t.a.relationships)).toEqual([t.b.id]);
});
test('by habit some begin a game by day, on a dry day, when there is somebody to play with', () => {
  const wants = (t: ReturnType<typeof green>, c: Character): boolean => { c.driver = 'routine'; for (let i = 0; i < 300; i++) { t.s.rng = { s: i * 7919 + 1 }; if (routinePlan(t.s, c.id).some(a => a.type === 'wait' && a.skittles)) return true; } return false; };
  const with2 = (): ReturnType<typeof green> => { const t = green(); for (const c of t.all) { c.skittles = 5; c.pos = { x: 40, y: 40 }; } t.b.idle = true; t.b.pos = { x: 43, y: 43 }; return t; };
  const t = with2(), keen = t.all.filter(c => c !== t.b && wants(t, c)); expect(keen.length).toBeGreaterThan(0); expect(keen.length).toBeLessThan(6); const id = keen[0]!.id, again = (f: (t: ReturnType<typeof green>) => void): boolean => { const u = with2(); f(u); return wants(u, u.s.characters[id]!); };
  expect(again(() => {})).toBe(true); expect(again(u => { u.s.weather.kind = 'rain'; })).toBe(false); expect(again(u => { u.s.tick += 9 * 3000; })).toBe(false); expect(again(u => { for (const c of u.all) if (c.id !== id) c.pos = { x: 5, y: 5 }; })).toBe(false); expect(again(u => { delete u.s.games; })).toBe(false);
});
test('in a real town games are played, nothing goes missing, and a save goes on the same', () => {
  const s = createWorld(7, 25, 'wild'); let played = 0; while (s.tick < 72000 * 6) for (const e of applyTick(s, [])) if (e.type === 'skittles' && e.data.what !== 'carved') played++; expect(played).toBeGreaterThan(3); expect(audit(s)).toEqual([]);
  const t = deserialize(serialize(s)); for (let i = 0; i < 3000; i++) { applyTick(s, []); applyTick(t, []); } expect(hashState(t)).toBe(hashState(s));
}, 60_000);
