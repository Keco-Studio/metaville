import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, bringUpToDate, createWorld, footprint, routinePlan } from '../src/index';

/** A dry morning in a small place: their own home, a market, and the homes of two others. They have nothing to do. */
function idle(): { s: WorldState; c: Character; friend: Character; stranger: Character } {
  const s = createWorld(7, 11, 'wild'), [c, friend, stranger] = Object.values(s.characters) as [Character, Character, Character]; s.creatures = {}; s.nodes = {}; s.offers = {}; s.buildings = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.coins = 0; x.relationships = {}; x.needs = { fed: 100, energy: 100, health: 100 }; x.pos = { x: 5, y: 5 }; }
  const put = (id: string, kind: string, x: number, y: number, by: Character | null): void => { s.buildings[id] = { id, kind, pos: { x, y }, ownerId: by?.id ?? null, condition: 100 }; if (by) by.homeId = id; };
  put('h1', 'hut', 40, 40, c); put('m1', 'mill', 52, 40, null); put('h2', 'hut', 40, 52, friend); put('h3', 'hut', 52, 52, stranger); c.pos = { x: 47, y: 48 }; c.driver = 'routine'; return { s, c, friend, stranger };
}
const moves = (s: WorldState, c: Character, n: number): number => { let k = 0, at = ''; for (let i = 0; i < n; i++) { c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); const a = c.current?.action, to = a?.type === 'move' ? `${a.to.x},${a.to.y}` : ''; if (to && to !== at) k++; at = to; } return k; };

test('whoever has nothing to do stays for a while where they are, rather than hurry from door to door', () => {
  const now = idle(), old = idle(); delete old.s.lingers; const n = moves(now.s, now.c, 15000), before = moves(old.s, old.c, 15000); expect(before).toBeGreaterThan(60); expect(n).toBeGreaterThan(3); expect(n).toBeLessThan(before / 3);
  bringUpToDate(old.s); expect(old.s.lingers).toBe(true);
});
test('they go where they have something to do with: home, a place for everybody, or the home of somebody they like', () => {
  const near = (t: ReturnType<typeof idle>, id: string): number => { const r = footprint(t.s.rules, t.s.buildings[id]!); let n = 0; for (let i = 0; i < 1500; i++) { t.s.rng = { s: i * 7919 + 1 }; const a = routinePlan(t.s, t.c.id)[0]; if (a?.type === 'move' && a.to.x >= r.x - 2 && a.to.x < r.x + r.w + 2 && a.to.y >= r.y - 2 && a.to.y < r.y + r.h + 2) n++; } return n; };
  const t = idle(); t.c.relationships[t.friend.id] = 12; t.friend.pos = { x: 41, y: 55 }; for (const id of ['h1', 'm1', 'h2']) expect(near(t, id), id).toBeGreaterThan(20); expect(near(t, 'h3')).toBe(0);
  const old = idle(); delete old.s.lingers; delete old.s.findFriends; expect(near(old, 'h3')).toBeGreaterThan(20);
});
test('of those who are about, they go over to somebody they like first', () => {
  const t = idle(); t.friend.pos = { x: 44, y: 46 }; t.stranger.pos = { x: 50, y: 50 }; t.c.relationships[t.friend.id] = 12; const to: string[] = [];
  for (let i = 0; i < 3000; i++) { t.s.rng = { s: i * 7919 + 1 }; const a = routinePlan(t.s, t.c.id)[0]; if (a?.type === 'move') for (const o of [t.friend, t.stranger]) if (Math.abs(a.to.x - o.pos.x) + Math.abs(a.to.y - o.pos.y) === 1) to.push(o.name); }
  expect(to.length).toBeGreaterThan(10); expect(new Set(to)).toEqual(new Set([t.friend.name]));
});
