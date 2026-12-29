import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, bringUpToDate, countItem, createItem, createWorld, footprint, routinePlan } from '../src/index';

/** A dry evening. The first is musical and has a piece of wood to spare; the second stands a little way off with nothing to do. */
function dusk(wood = 1): { s: WorldState; a: Character; b: Character; run: (n: number) => void } {
  const s = createWorld(7, 11, 'wild'); s.creatures = {}; s.nodes = {}; s.offers = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 18 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; c.items = []; c.needs = { fed: 100, energy: 100, health: 100 }; c.pos = { x: 5, y: 5 }; }
  const [a, b] = Object.values(s.characters) as [Character, Character]; a.pos = { x: 40, y: 40 }; b.pos = { x: 50, y: 40 }; if (wood) createItem(s, { kind: 'character', id: a.id }, 'wood', wood);
  return { s, a, b, run: n => { for (let i = 0; i < n; i++) { for (const c of [a, b]) c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); } } };
}
const tune = { type: 'wait', ticks: 900, flute: true } as const, begin = (t: ReturnType<typeof dusk>, c = t.a): void => { applyTick(t.s, [{ kind: 'plan', characterId: c.id, actions: [tune] }]); };
const wants = (s: WorldState, c: Character): boolean => { c.driver = 'routine'; for (let i = 0; i < 40; i++) if (routinePlan(s, c.id).some(a => a.type === 'wait' && a.flute)) return true; return false; };

test('a flute is carved from a piece of wood, is played after that, and wears out', () => {
  const t = dusk(); expect(t.a.flute).toBeUndefined(); begin(t); t.run(1000); expect(t.a.flute).toBeGreaterThan(1); expect(countItem(t.s, { kind: 'character', id: t.a.id }, 'wood')).toBe(0);
  const had = t.a.flute!; begin(t); t.run(1000); expect(t.a.flute).toBe(had - 1); t.a.flute = 1; begin(t); t.run(1000); expect(t.a.flute).toBeUndefined();
  expect(actionError(t.s, t.a.id, tune)).toBe('no_item'); const old = dusk(); delete old.s.music; expect(actionError(old.s, old.a.id, tune)).toBe('invalid'); bringUpToDate(old.s); expect(old.s.music).toBe(true);
});
test('by habit it is for dry evenings, and not for everybody', () => {
  const t = dusk(), some = Object.values(t.s.characters).filter(c => { c.items = []; createItem(t.s, { kind: 'character', id: c.id }, 'wood', 8); return wants(t.s, c); }); expect(some.length).toBeGreaterThan(0); expect(some.length).toBeLessThan(6);
  const who = some[0]!; t.s.weather.kind = 'rain'; expect(wants(t.s, who)).toBe(false); t.s.weather.kind = 'clear'; t.s.tick -= 8 * 3000; expect(wants(t.s, who)).toBe(false);
});
test('whoever is about with nothing to do comes to listen, and stays till it is over', () => {
  const t = dusk(); t.a.flute = 5; begin(t); t.b.driver = 'routine'; let near = 0; for (let i = 0; i < 800; i++) { t.run(1); if (Math.abs(t.b.pos.x - t.a.pos.x) + Math.abs(t.b.pos.y - t.a.pos.y) <= 3) near++; } expect(near).toBeGreaterThan(400);
  // A few find room around them. Nobody stands in front, where they would hide whoever plays.
  const many = dusk(); many.a.flute = 5; const rest = Object.values(many.s.characters).slice(1); rest.forEach((c, i) => { c.pos = { x: 34 + i, y: 48 }; c.driver = 'routine'; }); begin(many); many.run(500);
  const by = rest.filter(c => Math.abs(c.pos.x - 40) <= 4 && Math.abs(c.pos.y - 40) <= 4); expect(by.length).toBeGreaterThan(2); for (const c of by) expect(c.pos.y <= 40 || Math.abs(c.pos.x - 40) >= 2, JSON.stringify(c.pos)).toBe(true);
});
test('whoever is caught by the rain goes in, and does not sit it out in the open', () => {
  const t = dusk(), home = t.s.buildings[t.b.homeId!]!, r = footprint(t.s.rules, home); t.b.pos = { x: r.x, y: r.y + r.h + 6 }; t.s.weather.kind = 'rain'; t.b.driver = 'routine'; t.b.current = { action: { type: 'wait', ticks: 250 }, path: [], phase: 'doing', ticksLeft: 240, repaths: 0 };
  t.run(120); expect(t.b.pos.y).toBe(r.y + r.h);
  // A town from before this, whether or not it knew of waiting in the dry already, goes on as it did.
  const old = dusk(); delete old.s.dryHomes; old.b.pos = { x: r.x, y: r.y + r.h + 6 }; old.s.weather.kind = 'rain'; old.b.driver = 'routine'; old.b.current = { action: { type: 'wait', ticks: 250 }, path: [], phase: 'doing', ticksLeft: 240, repaths: 0 }; old.run(120); expect(old.b.pos.y).toBe(r.y + r.h + 6);
});
test('those who listen each have a place, and those who came to one that is taken find another', () => {
  const t = dusk(); t.a.flute = 5; const rest = Object.values(t.s.characters).slice(1); rest.forEach((c, i) => { c.pos = i < 5 ? { x: 42, y: 40 } : { x: 40, y: 41 }; c.driver = 'routine'; }); begin(t); t.run(400); let shared = 0, front = 0;
  for (let i = 0; i < 300; i++) { t.run(1); const by = rest.filter(c => c.current?.phase === 'doing' && Math.abs(c.pos.x - 40) + Math.abs(c.pos.y - 40) <= 3); shared += Number(new Set(by.map(c => `${c.pos.x},${c.pos.y}`)).size < by.length); front += Number(by.some(c => c.pos.x === 40 && c.pos.y >= 40)); }
  expect(shared).toBeLessThan(30); expect(front).toBeLessThan(30);
});
