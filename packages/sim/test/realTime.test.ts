import { applyTick, createItem, createWorld } from '../src/index';
import type { Action } from '@metaville/shared';
import { expect, test } from 'vitest';

// A fish was caught in four minutes and a day's work done in one hour, and then people stood about until the evening.
test('in towns that begin with nothing work takes its time; in the others it takes what it always did', () => {
  const takes = (land: 'wild' | 'settled', a: (s: ReturnType<typeof createWorld>) => Action): number => {
    const s = createWorld(7, 11, land), c = Object.values(s.characters)[0]!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; } s.creatures = {}; for (const i of ['tool', 'grain', 'grain', 'wood', 'wood']) createItem(s, { kind: 'character', id: c.id }, i, 1); c.skills = {};
    s.nodes.n900 = { id: 'n900', kind: 'berry_bush', pos: { x: c.pos.x, y: c.pos.y + 1 }, amount: 5, ownerId: null } as never; c.plan = [a(s)]; for (let i = 0; i < 100 && c.current?.phase !== 'doing'; i++) applyTick(s, []); return c.current!.ticksLeft;
  };
  const pick = (): Action => ({ type: 'gather', targetId: 'n900' }); expect(takes('wild', pick) / takes('settled', pick)).toBeCloseTo(3, 1);
  expect(takes('wild', () => ({ type: 'craft', recipe: 'plank_by_hand', targetId: null }))).toBeGreaterThanOrEqual(800);
});
