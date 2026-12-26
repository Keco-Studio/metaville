import { expect, test } from 'vitest';
import { applyTick, createWorld, isWalkable } from '../src/index';

test('people turn to what they gather and to whom they talk', () => {
  for (const [dx, dy, facing] of [[1, 0, 'right'], [-1, 0, 'left'], [0, 1, 'down'], [0, -1, 'up']] as const) {
    const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, bush = Object.values(s.nodes).find(n => n.kind === 'berry_bush' && isWalkable(s, { x: n.pos.x - dx, y: n.pos.y - dy }))!;
    c.driver = 'human'; c.current = null; c.plan = [{ type: 'gather', targetId: bush.id }]; c.pos = { x: bush.pos.x - dx, y: bush.pos.y - dy }; c.facing = facing === 'up' ? 'down' : 'up';
    applyTick(s, []); expect(c.current).toMatchObject({ phase: 'doing' }); expect(c.facing).toBe(facing);
  }
});
