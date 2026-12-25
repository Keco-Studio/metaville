import type { Building, CharacterView } from '@metaville/shared';
import { expect, test } from 'vitest';
import { FOOT, outfit, person } from '../src/art/people';
import { welcome } from '../src/welcome';

const at = (id: string, x: number, y: number, more: Partial<CharacterView> = {}): CharacterView =>
  ({ id, name: id, job: 'farmer', look: { hair: '#5b3a29', shirt: '#4d7fc4' }, pos: { x, y }, facing: 'down', status: 'awake', driver: 'routine', doing: 'resting', ...more });
const sizes = { market: { w: 4, h: 2 }, house: { w: 4, h: 3 } };
const market = { id: 'b1', kind: 'market', pos: { x: 31, y: 45 }, ownerId: null, condition: 100 } as Building;

test('the page opens on company, not on someone alone', () => {
  expect(welcome([at('alone', 5, 5), at('a', 40, 40), at('b', 42, 41), at('c', 43, 40)], [], sizes)).not.toBe('alone');
});
test('company means people near enough to be in the same picture', () => {
  expect(welcome([at('spread1', 10, 10), at('spread2', 10, 16), at('spread3', 16, 10), at('a', 60, 60), at('b', 61, 61)], [], sizes)).toBe('a');
});
test('with nobody together, it opens near the market', () => {
  expect(welcome([at('far', 80, 80), at('near', 33, 48)], [market], sizes)).toBe('near');
});
test('someone awake comes before sleepers, and an empty town has nobody', () => {
  expect(welcome([at('asleep', 33, 47, { status: 'asleep' }), at('up', 70, 70)], [market], sizes)).toBe('up');
  expect(welcome([], [market], sizes)).toBeNull();
});
test('it does not open on someone hidden behind a building', () => {
  const house = { ...market, id: 'b2', kind: 'house', pos: { x: 40, y: 40 } } as Building;
  const crowd = [at('hidden', 41, 39), at('hidden2', 40, 39), at('front', 42, 44)];
  expect(welcome(crowd, [house], sizes)).toBe('front');
  expect(welcome([crowd[0]], [house], sizes)).toBe('hidden');
});
test('people stand about sixty pixels tall', () => {
  const s = person({ ...outfit(at('Mira', 0, 0)), hat: null }, 'down', { kind: 'still' });
  let top = 0; while (!Array.from({ length: s.w }, (_, x) => x).some(x => s.on(x, top))) top++;
  expect(FOOT.y - top).toBeGreaterThan(56);
});
