import type { Character, Pos, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, bringUpToDate, createWorld, routinePlan } from '../src/index';

/** Open grass with one house, garden beds on both sides of it, and people with nothing to do. */
function beds(flag = true): { s: WorldState; a: Character; b: Character; on: (p: Pos) => boolean } {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), [a, b] = all as [Character, Character]; s.creatures = {}; s.nodes = {}; s.offers = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  const plots = [[36, 40], [44, 40], [40, 44]] as const; s.buildings = Object.fromEntries(plots.map(([x, y], i) => [`h${i}`, { id: `h${i}`, kind: 'hut', pos: { x: x + (i === 0 ? -5 : i === 1 ? 5 : 0), y: y + (i === 2 ? 4 : 0) }, ownerId: all[i]!.id, condition: 100, garden: { step: 4, at: { x, y }, tick: 0 } }])) as never;
  for (const [i, c] of all.entries()) { c.driver = 'human'; c.plan = []; c.current = null; c.items = []; c.pos = { x: 5, y: 5 }; c.homeId = i < 3 ? `h${i}` : null; c.needs = { fed: 95, energy: 95, health: 100 }; } a.pos = { x: 41, y: 41 }; b.pos = { x: 43, y: 41 }; if (!flag) { delete s.offBeds; delete s.outings; }
  return { s, a, b, on: p => plots.some(([x, y]) => p.x >= x && p.x < x + 3 && p.y >= y && p.y < y + 2) };
}
test('nobody goes to stand in a garden bed to rest or to keep somebody company, nor stays in one', () => {
  const stands = (flag: boolean): [number, number] => { let to = 0, stays = 0; for (let i = 0; i < 400; i++) { const t = beds(flag); t.s.rng = { s: i * 7919 + 1 }; t.a.driver = 'routine'; const p = routinePlan(t.s, t.a.id), m = p.find(x => x.type === 'move'); if (m && t.on(m.to)) to++; t.a.pos = { x: 45, y: 41 }; t.s.rng = { s: i * 7919 + 1 }; const q = routinePlan(t.s, t.a.id); if (q[0]?.type === 'wait') stays++; } return [to, stays]; };
  expect(stands(true)).toEqual([0, 0]); const [to, stays] = stands(false); expect(to).toBeGreaterThan(5); expect(stays).toBeGreaterThan(50);
  const old = beds(false); bringUpToDate(old.s); expect(old.s.offBeds).toBe(true);
});
test('whoever plays the flute does it beside the bed, and so do those who listen', () => {
  const t = beds(); t.s.tick = 72000 + 19 * 3000; t.b.flute = 5; t.b.pos = { x: 43, y: 41 }; applyTick(t.s, [{ kind: 'plan', characterId: t.b.id, actions: [{ type: 'wait', ticks: 900, flute: true }] }]); expect(t.b.current).not.toBeNull(); t.a.driver = 'routine'; t.a.pos = { x: 43, y: 46 };
  const p = routinePlan(t.s, t.a.id), m = p.find(x => x.type === 'move'); if (m) expect(t.on(m.to)).toBe(false);
});
