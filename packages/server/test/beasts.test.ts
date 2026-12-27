import { createItem, createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { characterView, doing } from '../src/view';

test('a hunt, a wound and a remedy are seen for what they are', () => {
  const s = createWorld(1, 11), k = Object.values(s.characters).find(c => c.job === 'hunter')!, a = Object.values(s.creatures).find(x => x.species === 'tusker')!;
  const at = (action: object, phase: 'walking' | 'doing') => { k.current = { action, path: [], phase, ticksLeft: 9, repaths: 0 } as never; return doing(s, k); };
  expect(at({ type: 'hunt', targetId: a.id }, 'walking')).toBe('on the way to hunt a tusker'); expect(at({ type: 'hunt', targetId: a.id }, 'doing')).toBe('hunting a tusker');
  createItem(s, { kind: 'character', id: k.id }, 'medicine', 1); expect(at({ type: 'eat', item: 'medicine' }, 'doing')).toBe('taking medicine'); expect(at({ type: 'eat', item: 'bread' }, 'doing')).toBe('eating bread');
  expect(characterView(s, k).hurt).toBeUndefined(); k.hurtUntil = s.tick + 9; expect(characterView(s, k).hurt).toBe(true);
});

test('whoever is held up by someone speaking to them is listening, not walking', () => {
  const s = createWorld(1, 11), [a, b] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]], step = (action: object, phase: 'walking' | 'doing') => ({ action, path: [], phase, ticksLeft: 5, repaths: 0 }) as never;
  b.pos = { x: a.pos.x + 2, y: a.pos.y }; a.current = step({ type: 'move', to: { x: 50, y: 46 } }, 'walking'); b.current = step({ type: 'talk', targetId: a.id, text: 'Hi' }, 'walking'); expect(doing(s, a)).toBe('walking');
  b.current = step({ type: 'talk', targetId: a.id, text: 'Hi' }, 'doing'); expect(doing(s, a)).toBe(`listening to ${b.name}`); a.driver = 'human'; expect(doing(s, a)).toBe('walking');
});
test('one eats a hot meal, and bread', () => {
  const s = createWorld(1, 11), c = Object.values(s.characters)[0]!, now = (item: string) => { c.current = { action: { type: 'eat', item }, path: [], phase: 'doing', ticksLeft: 5, repaths: 0 }; return characterView(s, c).doing; };
  expect([now('meal'), now('bread')]).toEqual(['eating a hot meal', 'eating bread']);
});
