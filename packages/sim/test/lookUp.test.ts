import { applyTick, createItem, createWorld, routinePlan } from '../src/index';
import type { Action } from '@metaville/shared';
import { expect, test } from 'vitest';

/** One person alone at work in the woods, a hundred steps' walk from any house, with beasts coming on from two sides. */
function woods(driver: 'ai' | 'routine' | 'human', action: 'gather' | 'wait' | 'hunt', land: 'wild' | 'settled' = 'wild', seed = 1, more = false) {
  const s = createWorld(7, 11, land); delete s.wits; const c = Object.values(s.characters).find(x => x.job === 'forager')!; s.rng.s = seed * 7919; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.pos = { x: 2, y: 2 }; }
  s.terrain = s.terrain.map(() => 'forest'); s.nodes = { n900: { id: 'n900', kind: 'herb_patch', pos: { x: 40, y: 60 }, amount: 6, ownerId: null } } as unknown as typeof s.nodes; for (const b of Object.values(s.buildings)) b.pos = { x: 40, y: 40 }; s.rules.nodes.herb_patch!.ticks = 3000;
  if (more) { s.nodes.n949 = { ...s.nodes.n900!, id: 'n949', pos: { x: 45, y: 62 } }; s.nodes.n950 = { ...s.nodes.n900!, id: 'n950', pos: { x: 80, y: 60 } }; }
  c.pos = { x: 40, y: 61 }; c.driver = driver; c.needs = { fed: 100, energy: 100, health: 100 }; createItem(s, { kind: 'character', id: c.id }, 'tool', 1); s.creatures = Object.fromEntries([46, 34].map((x, i) => [`a90${i}`, { id: `a90${i}`, species: 'tusker', pos: { x, y: 62 }, ownerId: null }])) as typeof s.creatures;
  c.plan = [action === 'gather' ? { type: 'gather', targetId: 'n900' } : action === 'hunt' ? { type: 'hunt', targetId: 'a900' } : { type: 'wait', ticks: 3000 }, { type: 'wait', ticks: 50 }] as Action[];
  let fled = 0, struck = 0; for (let i = 0; i < 2500 && !struck && !fled; i++) for (const e of applyTick(s, [])) { if (e.actorId === c.id && e.type === 'backed_off') fled++; if (e.actorId === c.id && e.type === 'wounded') struck++; if (action === 'hunt' && e.type.startsWith('hunt')) return { s, c, fled, struck }; } return { s, c, fled, struck };
}
const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
// They went on picking herbs while a tusker walked up to them: two in three wounds came at work.
test.each(['ai', 'routine'] as const)('whoever sees a beast come leaves their work and goes to where it does not follow: %s', driver => {
  for (const what of ['gather', 'wait'] as const) { const all = seeds.map(n => woods(driver, what, 'wild', n)), away = all.filter(t => t.fled); expect(away.length, what).toBeGreaterThanOrEqual(13);
    for (const { s, c } of away.slice(0, 3)) { expect(c.current?.action.type ?? c.plan[0]?.type).toBe('move'); let hurt = false; for (let i = 0; i < 400 && (c.current?.action.type === 'move' || i === 0); i++) hurt ||= applyTick(s, []).some(e => e.type === 'wounded' && e.actorId === c.id); expect(hurt).toBe(false); expect(Object.values(s.buildings).some(b => Math.abs(b.pos.x - c.pos.x) + Math.abs(b.pos.y - c.pos.y) <= 12)).toBe(true);
      if (what === 'gather') expect(c.avoid['gather n900']).toBeGreaterThan(s.tick); } }
});
test('it is not always seen in time, a person who plays someone decides alone, a hunter stands, and old towns keep their ways', () => {
  expect(seeds.map(n => woods('ai', 'gather', 'wild', n)).some(t => t.struck)).toBe(true);
  for (const t of [...seeds.map(n => woods('human', 'gather', 'wild', n)), ...seeds.map(n => woods('ai', 'hunt', 'wild', n)), ...seeds.map(n => woods('ai', 'gather', 'settled', n))]) expect(t.fled).toBe(0);
});
test('by habit they go to a further patch that no beast lies beside, and leave the near one alone while one does', () => {
  const { s, c } = woods('human', 'wait', 'wild'); s.tick = 9 * 3000; delete c.hurtUntil; c.driver = 'routine'; c.current = null; c.plan = []; c.items = []; createItem(s, { kind: 'character', id: c.id }, 'tool', 1); c.needs = { fed: 100, energy: 100, health: 100 }; c.pos = { x: 40, y: 55 }; s.creatures.a900!.pos = { x: 42, y: 60 }; delete s.creatures.a901;
  const go = () => routinePlan(s, c.id).find(a => a.type === 'gather'); expect(go()).toBeUndefined(); s.nodes.n901 = { ...s.nodes.n900!, id: 'n901', pos: { x: 60, y: 60 } }; expect(go()).toMatchObject({ targetId: 'n901' }); s.creatures = {}; expect(go()).toMatchObject({ targetId: 'n900' });
});
// Anwen set out for the next patch thirteen times, and each time the same beast came along.
test('after a beast they leave the whole place alone for a while, not only that patch, and work elsewhere', () => {
  const u = seeds.map(n => woods('routine', 'gather', 'wild', n, true)).find(x => x.fled)!; expect(u.c.avoid['gather n949']).toBeGreaterThan(u.s.tick); expect(u.c.avoid['gather n950']).toBeUndefined();
});
