import { expect, test } from 'vitest';
import type { Action } from '@metaville/shared';
import { applyTick, createItem, createWorld, footprint } from '../src/index';

const town = () => { const s = createWorld(1, 10), c = Object.values(s.characters).find(x => x.job === 'baker')!, b = Object.values(s.buildings).find(x => x.kind === 'bakery')!, r = footprint(s.rules, b); c.driver = 'ai'; c.pos = { x: r.x, y: r.y + r.h }; return { s, c, bake: { type: 'craft', recipe: 'bread', targetId: b.id } as Action }; };

test('a step that cannot be done is skipped, and the rest of the plan goes on', () => {
  const { s, c, bake } = town(); createItem(s, { kind: 'character', id: c.id }, 'flour', 1);
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'trade', accept: 'p999' }, bake] }]);
  for (let i = 0; i < 5; i++) applyTick(s, []);
  expect(c.current?.action).toEqual(bake); expect(c.current?.phase).toBe('doing');
});
test('the same step is not tried again and again', () => {
  const { s, c, bake } = town(), eat: Action = { type: 'eat', item: 'bread' }; createItem(s, { kind: 'character', id: c.id }, 'bread', 1);
  const events = applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [bake, bake, bake, eat] }]);
  expect(events.filter(e => e.type === 'action_failed' && e.actorId === c.id)).toHaveLength(1); expect(c.plan).toEqual([eat]);
});
