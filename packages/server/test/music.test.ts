import { createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { characterView } from '../src/view';

test('whoever plays is seen and said to, and so is whoever listens', () => {
  const s = createWorld(7, 11, 'wild'), [a, b] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]]; s.creatures = {}; s.weather = { kind: 'clear', untilTick: 9e6 }; s.tick = 72000 + 18 * 3000; for (const c of Object.values(s.characters)) c.pos = { x: 5, y: 5 };
  a.pos = { x: 40, y: 40 }; b.pos = { x: 38, y: 40 }; a.driver = b.driver = 'routine'; a.facing = 'up'; a.current = { action: { type: 'wait', ticks: 900, flute: true }, path: [], phase: 'doing', ticksLeft: 500, repaths: 0 }; b.current = { action: { type: 'wait', ticks: 200 }, path: [], phase: 'doing', ticksLeft: 100, repaths: 0 };
  expect(characterView(s, a)).toMatchObject({ doing: 'carving a flute', facing: 'down' }); expect(characterView(s, a).plays).toBeUndefined(); expect(characterView(s, b).doing).not.toContain('listening');
  a.flute = 3; expect(characterView(s, a)).toMatchObject({ doing: 'playing the flute', facing: 'down', plays: true }); expect(characterView(s, b)).toMatchObject({ doing: `listening to ${a.name} play`, facing: 'right' });
});
test('whoever plays skittles is seen and said to, with whom, and so are those who play along', () => {
  const s = createWorld(7, 11, 'wild'), [a, b] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]]; s.creatures = {}; s.weather = { kind: 'clear', untilTick: 9e6 }; s.tick = 72000 + 10 * 3000; for (const c of Object.values(s.characters)) c.pos = { x: 5, y: 5 };
  a.pos = { x: 40, y: 40 }; b.pos = { x: 30, y: 40 }; a.driver = b.driver = 'routine'; a.facing = 'up'; a.current = { action: { type: 'wait', ticks: 900, skittles: true }, path: [], phase: 'doing', ticksLeft: 500, repaths: 0 }; b.current = { action: { type: 'wait', ticks: 200 }, path: [], phase: 'doing', ticksLeft: 100, repaths: 0 };
  expect(characterView(s, a).doing).toBe('carving skittles'); expect(characterView(s, a).bowls).toBeUndefined(); a.skittles = 3; expect(characterView(s, a)).toMatchObject({ doing: 'setting up skittles', bowls: true, facing: 'right' });
  b.pos = { x: 38, y: 40 }; expect(characterView(s, a).doing).toBe(`playing skittles with ${b.name}`); expect(characterView(s, b)).toMatchObject({ doing: `playing skittles with ${a.name}`, facing: 'right' }); expect(characterView(s, b).bowls).toBeUndefined();
});
