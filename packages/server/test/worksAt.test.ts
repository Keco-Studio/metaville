import { createWorld, gardenOf, gardenRect, distance } from '@metaville/sim';
import type { Action, Character } from '@metaville/shared';
import { expect, test } from 'vitest';
import { characterView } from '../src/view';

test('whoever works is said to work at something: the ground, a wall or a beast', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0] as Character, at = (action: Action, x: number, y: number, phase: 'doing' | 'walking' = 'doing') => { c.status = 'awake'; c.pos = { x, y }; c.current = { action, path: [], phase, ticksLeft: 9, repaths: 0 }; return characterView(s, c).works; };
  s.nodes = { f1: { id: 'f1', kind: 'field', pos: { x: 20, y: 20 }, amount: 0, ownerId: c.id, tilled: 'grass' }, w1: { id: 'w1', kind: 'fishing_spot', pos: { x: 30, y: 30 }, amount: 5, ownerId: null }, t1: { id: 't1', kind: 'tree', pos: { x: 40, y: 40 }, amount: 5, ownerId: null } };
  const dig: Action = { type: 'gather', targetId: 'f1' };
  // From below, the nearest ground of the field; from within it, the ground beside them.
  expect(at(dig, 20, 22)).toEqual({ x: 20, y: 21 }); expect(at(dig, 20, 20)).toEqual({ x: 21, y: 20 }); expect(at(dig, 22, 21)).toEqual({ x: 21, y: 21 }); expect(at(dig, 20, 22, 'walking')).toBeUndefined();
  expect(at({ type: 'gather', targetId: 'w1' }, 30, 31)).toEqual({ x: 30, y: 30, node: 'w1' }); expect(at({ type: 'gather', targetId: 't1' }, 40, 41)).toBeUndefined(); expect(characterView(s, c).felling).toEqual({ tree: 't1' });
  const b = s.buildings[c.homeId!]!; b.condition = 50; expect(at({ type: 'build', repairId: b.id }, 5, 5)).toEqual({ building: b.id });
  const beast = Object.values(s.creatures)[0]!; expect(at({ type: 'hunt', targetId: beast.id }, 5, 5)).toEqual({ creature: beast.id });
  b.kind = 'house'; b.garden = { step: 2, at: { x: 50, y: 50 }, tick: 0 }; for (const x of [50, 51, 52]) { const p = at({ type: 'build', gardenId: b.id }, x, 50) as { x: number; y: number }; expect(Math.abs(p.x - x)).toBe(1); if (gardenOf(s, b)) expect(distance(p, gardenRect(b.garden))).toBe(0); }
});
test('so is whoever waters flowers, picks herbs or mends what belongs to the town', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0] as Character, at = (action: Action, x: number, y: number) => { c.status = 'awake'; c.pos = { x, y }; c.current = { action, path: [], phase: 'doing', ticksLeft: 9, repaths: 0 }; return characterView(s, c).works; };
  s.nodes = { h1: { id: 'h1', kind: 'herb_patch', pos: { x: 20, y: 20 }, amount: 3, ownerId: null } }; expect(at({ type: 'gather', targetId: 'h1' }, 21, 20)).toEqual({ x: 20, y: 20, node: 'h1' });
  const b = s.buildings[c.homeId!]!; b.kind = 'house'; b.flowers = { n: 2, tick: 0 }; expect(at({ type: 'build', flowersId: b.id }, 5, 5)).toEqual({ building: b.id, flowers: true });
  // With new flowers in their arms they plant, where they stand.
  c.posy = true; expect(at({ type: 'build', flowersId: b.id }, 5, 5)).toBeUndefined(); delete c.posy;
  const theirs = Object.values(s.buildings).find(x => x !== b)!; theirs.ownerId = null; theirs.condition = 40; for (const x of Object.values(s.buildings)) if (x !== theirs && x.ownerId === null) x.condition = 100; expect(at({ type: 'work_for', employerId: 'treasury' } as Action, 5, 5)).toEqual({ building: theirs.id });
});
