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
}, 120_000);
/** A game well under way with one who plays along, and a third who can be put on the lane. */
function lane(): ReturnType<typeof green> & { c: Character; to: (n: number) => void } {
  const t = green(), c = t.all[2]!; t.a.skittles = 5; begin(t); t.run(5); t.b.pos = { x: 38, y: 40 }; t.b.current = { action: { type: 'wait', ticks: 2000 }, path: [], phase: 'doing', ticksLeft: 2000, repaths: 0 };
  return { ...t, c, to: n => { for (let i = 0; i < 2000 && (t.a.current?.ticksLeft ?? 0) > n; i++) t.run(1); } };
}
const rest = (ticks: number) => ({ action: { type: 'wait' as const, ticks }, path: [], phase: 'doing' as const, ticksLeft: ticks, repaths: 0 });
test('whoever stops on the lane by habit steps aside, whether they came to rest there or were there last, and the game counts', () => {
  for (const at of [500, 3]) { const t = lane(); t.to(at); t.c.driver = 'routine'; t.c.pos = { x: 42, y: 40 }; t.c.current = rest(900); t.run(40); expect(t.c.pos.y !== 40 || t.c.pos.x <= 40 || t.c.pos.x > 43, `at ${at}`).toBe(true); t.run(at + 60); expect(t.a.skittles).toBe(4); expect(t.a.relationships[t.b.id]).toBe(1); }
  const t = lane(); t.to(400); t.c.driver = 'routine'; t.c.pos = { x: 42, y: 37 }; applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [{ type: 'move', to: { x: 42, y: 40 } }, { type: 'wait', ticks: 900 }] }]); t.run(200); expect(t.c.pos).not.toEqual({ x: 42, y: 40 }); t.run(300); expect(t.a.skittles).toBe(4);
});
test('with somebody on it who will not move the game stands still, goes on where it was, and is given up after a while', () => {
  const t = lane(); t.to(300); t.c.pos = { x: 42, y: 40 }; const left = t.a.current!.ticksLeft; t.run(100); expect(t.a.current!.ticksLeft).toBe(left); expect(t.a.current!.held).toBe(100); t.c.pos = { x: 42, y: 44 }; t.run(1); expect(t.a.current!.held).toBeUndefined(); t.run(left + 5); expect(t.a.skittles).toBe(4);
  const u = lane(); u.to(300); u.c.pos = { x: 42, y: 40 }; u.run(320); expect(u.a.current).toBeNull(); expect(u.a.skittles).toBe(5); expect(u.a.lastError).toBe('bad_target');
});
test('whoever only crosses the lane holds nothing up', () => {
  const t = lane(); t.to(400); t.c.pos = { x: 42, y: 37 }; applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [{ type: 'move', to: { x: 42, y: 43 } }] }]); t.run(405); expect(t.c.pos).toEqual({ x: 42, y: 43 }); expect(t.a.skittles).toBe(4);
});
test('nobody bowls over a bed that was dug, sown or is in growth, but beside one they may', () => {
  const at = (dy: number, step = 4, x = 41): string | null => { const t = green(); t.a.skittles = 5; t.s.buildings = { h1: { id: 'h1', kind: 'house', pos: { x: 41, y: 43 + dy }, ownerId: t.b.id, condition: 100, garden: { step, at: { x, y: 40 + dy }, tick: 0 } } as never }; return actionError(t.s, t.a.id, game); };
  expect(at(0)).toBe('bad_target'); expect(at(0, 1)).toBe('bad_target'); expect(at(0, 4, 38)).toBe('bad_target'); expect(at(1)).toBeNull(); expect(at(-2)).toBeNull();
});
test('whoever ends their rest in the same moment as the game played along, whichever of them comes first', () => {
  for (const turned of [false, true]) { const t = lane(); t.to(1); t.b.current = rest(1); if (turned) t.s.characters = Object.fromEntries(Object.entries(t.s.characters).reverse()); expect(t.a.current!.ticksLeft).toBe(1); t.run(1); expect(t.a.skittles).toBe(4); expect([t.a.relationships[t.b.id], t.b.relationships[t.a.id]], String(turned)).toEqual([1, 1]); }
});
test('a town from before goes on as it was until it is brought up to date', () => { const t = lane(); delete t.s.lanes; t.to(300); t.c.pos = { x: 42, y: 40 }; t.run(301); expect(t.a.skittles).toBe(5); bringUpToDate(t.s); expect(t.s.lanes).toBe(true); });
test('a step onto the lane in the last moment of a game takes nothing from it, whoever comes first', () => {
  for (const turned of [false, true]) for (let k = 1; k <= 20; k++) {
    const t = lane(); t.c.pos = { x: 42, y: 41 }; t.c.driver = 'ai'; t.b.current = rest(2000); t.to(k); if (turned) t.s.characters = Object.fromEntries(Object.entries(t.s.characters).reverse());
    applyTick(t.s, [{ kind: 'plan', characterId: t.c.id, actions: [{ type: 'move', to: { x: 42, y: 40 } }, { type: 'wait', ticks: 900 }] }]); t.run(80); expect(t.a.skittles, `${k} ticks before the end, ${turned}`).toBe(4); expect(t.a.relationships[t.b.id], `${k} ${turned}`).toBe(1);
  }
});
test('nobody plays along from a garden bed: whoever is on one steps off it, and does not count there', () => {
  const bed = (t: ReturnType<typeof green>): void => { t.s.buildings = { h1: { id: 'h1', kind: 'house', pos: { x: 36, y: 43 }, ownerId: t.b.id, condition: 100, garden: { step: 4, at: { x: 37, y: 41 }, tick: 0 } } as never }; t.b.homeId = 'h1'; };
  const t = lane(); bed(t); t.b.pos = { x: 38, y: 41 }; t.b.current = rest(5000); t.to(0); t.run(3); expect(t.a.skittles).toBe(4); expect(t.a.relationships[t.b.id]).toBeUndefined();
  const u = lane(); bed(u); u.b.pos = { x: 38, y: 41 }; u.b.current = null; u.b.driver = 'routine'; const p = routinePlan(u.s, u.b.id); expect(p[0]).toMatchObject({ type: 'move' }); const to = (p[0] as { to: { x: number; y: number } }).to; expect(to.x >= 37 && to.x < 40 && to.y >= 41 && to.y < 43).toBe(false);
  delete u.s.fairGames; expect(routinePlan(u.s, u.b.id)[0]).toMatchObject({ type: 'wait' }); bringUpToDate(u.s); expect(u.s.fairGames).toBe(true);
});
test('once a game is over, the next one is offered only if the lane is free, as it is after a restart', () => {
  let seen = 0; for (let k = 1; k <= 20; k++) { const u = lane(); u.c.pos = { x: 42, y: 41 }; u.c.driver = 'human'; u.b.current = null; u.b.pos = { x: 5, y: 5 }; u.to(k); applyTick(u.s, [{ kind: 'plan', characterId: u.c.id, actions: [{ type: 'move', to: { x: 42, y: 40 } }] }]);
    while (u.a.current) u.run(1); if (u.a.skittles !== 4 || u.c.pos.y !== 40) continue; seen++; const again = deserialize(serialize(u.s)); expect(actionError(u.s, u.a.id, game), String(k)).toBe(actionError(again, u.a.id, game)); expect(actionError(u.s, u.a.id, game)).toBe('bad_target'); }
  expect(seen).toBeGreaterThan(0);
});
