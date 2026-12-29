import { createItem, createWorld, countItem } from '@metaville/sim';
import { expect, test } from 'vitest';
import { observe } from '../src/observe';

test('whoever stands by a vein is told that stone can be broken out of it, but only while no rock near them has any', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.nodes = { v1: { id: 'v1', kind: 'ore_vein', pos: { x: c.pos.x + 2, y: c.pos.y }, amount: 9, ownerId: null }, r1: { id: 'r1', kind: 'rock', pos: { x: c.pos.x - 2, y: c.pos.y }, amount: 0, ownerId: null } };
  const me = { kind: 'character' as const, id: c.id }, says = (): string => observe(s, c.id, { days: [], notes: [], recent: [] }), line = '{"type":"gather","targetId":"v1","stone":true}'; if (countItem(s, me, 'tool') === 0) createItem(s, me, 'tool', 1);
  expect(says()).toContain(line); s.nodes.r1!.amount = 3; expect(says()).not.toContain(line); s.nodes.r1!.amount = 0; s.nodes.v1!.amount = 0; expect(says()).not.toContain(line); s.nodes.v1!.amount = 9; delete s.quarries; expect(says()).not.toContain(line);
});
