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
