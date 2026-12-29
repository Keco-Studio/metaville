import type { Action } from '@metaville/shared';
import { applyTick, createItem, createWorld } from '../src/index';
import { expect, test } from 'vitest';

// Every collapse in eight towns was the hunter's: struck by one beast on the way to another, and on into the fight with twenty health left.
// Beasts lie in the way here by the dozen, and move as they did before they had a mind of their own.
test.each([['routine', 60, true], ['ai', 60, true], ['routine', 100, false], ['human', 60, false]] as const)('a hunter (%s, health %i) struck on the way turns back: %s', (driver, health, back) => {
  const s = createWorld(7, 11, 'wild'); delete s.wits; const k = Object.values(s.characters).find(c => c.job === 'hunter')!; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; c.pos = { ...Object.values(s.buildings)[0]!.pos }; }
  // Woods without houses: one beast far off, and others beside the way.
  s.terrain = s.terrain.map(() => 'forest'); s.nodes = {}; for (const b of Object.values(s.buildings)) b.pos = { x: 2, y: 2 }; const y = 60; k.pos = { x: 40, y }; k.driver = driver; k.needs = { fed: 100, energy: 100, health }; createItem(s, { kind: 'character', id: k.id }, 'tool', 2);
  s.creatures = { a900: { id: 'a900', species: 'tusker', pos: { x: 75, y }, ownerId: null }, ...Object.fromEntries(Array.from({ length: 48 }, (_, n) => [`a${n}`, { id: `a${n}`, species: 'tusker', pos: { x: 41 + (n % 24), y: y + (n < 24 ? 1 : -1) }, ownerId: null }])) };
  k.plan = [{ type: 'hunt', targetId: 'a900' }]; let struck = false; for (let i = 0; i < 6000 && !struck; i++) struck = applyTick(s, []).some(e => e.type === 'wounded' && e.actorId === k.id && e.data.hunting === 0);
  expect(struck).toBe(true); expect(k.current?.action.type === 'hunt').toBe(!back);
});
// Only a hunt under way was dropped: with a walk or a rest before it, it waited in the plan and killed them.
test('a hunt still to come is dropped too, with the way there and what was to follow, but not what heals them first', () => {
  const far = { type: 'hunt', targetId: 'a900' } as const, on = (driver: 'ai' | 'human', plan: Action[], health = 60) => {
   // Mostly they see it come and are gone. What counts here is when they did not.
   for (let seed = 1; seed < 60; seed++) {
    const s = createWorld(7, 11, 'wild'), k = Object.values(s.characters).find(c => c.job === 'hunter')!; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; c.pos = { ...Object.values(s.buildings)[0]!.pos }; }
    s.rng.s = seed * 7919; s.terrain = s.terrain.map(() => 'forest'); s.nodes = {}; for (const b of Object.values(s.buildings)) b.pos = { x: 2, y: 2 }; const y = 60; k.pos = { x: 40, y }; k.driver = driver; k.needs = { fed: 100, energy: 100, health }; createItem(s, { kind: 'character', id: k.id }, 'tool', 2);
    s.creatures = { a900: { id: 'a900', species: 'tusker', pos: { x: 90, y }, ownerId: null }, ...Object.fromEntries(Array.from({ length: 240 }, (_, n) => [`a${n}`, { id: `a${n}`, species: 'tusker', pos: { x: 32 + (n % 60), y: y + [1, -1, 2, -2][Math.floor(n / 60)]! }, ownerId: null }])) };
    // Just before the beasts move, with no travellers to attract them instead.
    delete s.travel; s.tick += 249;
    k.plan = [...plan]; let struck = false, fled = false; for (let i = 0; i < 6000 && !struck && !fled; i++) for (const e of applyTick(s, [])) if (e.actorId === k.id) { struck ||= e.type === 'wounded' && e.data.hunting === 0; fled ||= e.type === 'backed_off'; } if (!struck || fled) continue; return [k.current?.action, ...k.plan].flatMap(a => (a ? [a.type] : []));
   } return ['never struck'];
  };
  const way: Action = { type: 'move', to: { x: 60, y: 60 } }, rest: Action = { type: 'wait', ticks: 4000 }, bite: Action = { type: 'eat', item: 'bread' };
  expect(on('ai', [way, far, bite])).toEqual([]); expect(on('ai', [rest, far])).toEqual([]); expect(on('ai', [rest, bite, way, far])).toEqual(['wait', 'eat']);
  expect(on('human', [way, far])).toContain('hunt'); expect(on('ai', [way, far], 100)).toContain('hunt'); expect(on('ai', [rest, bite])).toEqual(['wait', 'eat']);
});
test('wounded in the first of two hunts, they leave the second, unless a person plays them', () => {
  for (const driver of ['ai', 'human'] as const) { let seen = 0; for (let seed = 1; seed < 30; seed++) {
    const s = createWorld(7, 11, 'wild'), k = Object.values(s.characters).find(c => c.job === 'hunter')!; s.rng.s = seed * 7919; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; c.pos = { ...Object.values(s.buildings)[0]!.pos }; }
    s.terrain = s.terrain.map(() => 'forest'); s.nodes = {}; for (const b of Object.values(s.buildings)) b.pos = { x: 2, y: 2 }; k.pos = { x: 40, y: 60 }; k.driver = driver; k.needs = { fed: 100, energy: 100, health: 60 }; createItem(s, { kind: 'character', id: k.id }, 'tool', 2);
    s.creatures = Object.fromEntries([['a900', 42], ['a901', 80]].map(([id, x]) => [id, { id, species: 'tusker', pos: { x, y: 60 }, ownerId: null }])) as typeof s.creatures; k.plan = [{ type: 'hunt', targetId: 'a900' }, { type: 'hunt', targetId: 'a901' }];
    for (let i = 0; i < 1500 && k.pos.x < 50; i++) if (applyTick(s, []).some(e => e.type === 'wounded' && e.actorId === k.id && e.data.hunting === 1)) { seen++; expect([k.current?.action, ...k.plan].filter(a => a?.type === 'hunt'), `${driver} ${seed}`).toHaveLength(driver === 'ai' ? 0 : 1); break; }
  } expect(seen).toBeGreaterThan(0); }
});
