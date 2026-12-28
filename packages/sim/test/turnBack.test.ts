import { applyTick, createItem, createWorld } from '../src/index';
import { expect, test } from 'vitest';

// Every collapse in eight towns was the hunter's: struck by one beast on the way to another, and on into the fight with twenty health left.
test.each([['routine', 60, true], ['ai', 60, true], ['routine', 100, false], ['human', 60, false]] as const)('a hunter (%s, health %i) struck on the way turns back: %s', (driver, health, back) => {
  const s = createWorld(7, 11, 'wild'), k = Object.values(s.characters).find(c => c.job === 'hunter')!; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; c.pos = { ...Object.values(s.buildings)[0]!.pos }; }
  // Woods without houses: one beast far off, and others beside the way.
  s.terrain = s.terrain.map(() => 'forest'); s.nodes = {}; for (const b of Object.values(s.buildings)) b.pos = { x: 2, y: 2 }; const y = 60; k.pos = { x: 40, y }; k.driver = driver; k.needs = { fed: 100, energy: 100, health }; createItem(s, { kind: 'character', id: k.id }, 'tool', 2);
  s.creatures = { a900: { id: 'a900', species: 'tusker', pos: { x: 75, y }, ownerId: null }, ...Object.fromEntries(Array.from({ length: 48 }, (_, n) => [`a${n}`, { id: `a${n}`, species: 'tusker', pos: { x: 41 + (n % 24), y: y + (n < 24 ? 1 : -1) }, ownerId: null }])) };
  k.plan = [{ type: 'hunt', targetId: 'a900' }]; let struck = false; for (let i = 0; i < 6000 && !struck; i++) struck = applyTick(s, []).some(e => e.type === 'wounded' && e.actorId === k.id && e.data.hunting === 0);
  expect(struck).toBe(true); expect(k.current?.action.type === 'hunt').toBe(!back);
});
