import { expect, test } from 'vitest';
import type { Action } from '@metaville/shared';
import { actionError, applyTick, createItem, createWorld, footprint } from '../src/index';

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
test('what was to be said about a step is left unsaid when the step could not be done', () => {
  const { s, c } = town(), [a, b] = Object.values(s.characters).filter(x => x !== c) as [typeof c, typeof c], say = (to: string, text: string): Action => ({ type: 'talk', targetId: to, text });
  const wait: Action = { type: 'wait', ticks: 9 }, later = say(b.id, 'Good morning.');
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'take_offer', offerId: 'o999', qty: 4 }, say(a.id, 'I took your four loaves.'), say(b.id, 'I have bread.'), wait, later] }]);
  expect([c.current?.action, ...c.plan].filter(Boolean)).toEqual([wait, later]);
});
test('words are still said when an earlier word could not be', () => {
  const { s, c } = town(), other = Object.values(s.characters).find(x => x !== c)!, hello: Action = { type: 'talk', targetId: other.id, text: 'Hello.' };
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'talk', targetId: 'c999', text: 'Hey.' }, hello] }]);
  expect([c.current?.action, ...c.plan].filter(Boolean)).toEqual([hello]);
});
test('nobody talks to someone who is asleep', () => {
  const { s, c } = town(), other = Object.values(s.characters).find(x => x !== c)!, hello: Action = { type: 'talk', targetId: other.id, text: 'Hello.' };
  expect(actionError(s, c.id, hello)).toBeNull(); other.status = 'asleep'; expect(actionError(s, c.id, hello)).toBe('asleep');
});
