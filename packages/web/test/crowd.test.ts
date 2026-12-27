import { expect, test } from 'vitest';
import { keepPlaces, spread } from '../src/crowd';

const at = (id: string, x: number, y = 0) => ({ id, x, y });
test('whoever has a spot to themselves stands in the middle of it', () => { expect([...spread([at('a', 1), at('b', 2)]).values()]).toEqual([0, 0]); });
test('two on one spot stand side by side, the same way whoever is listed first', () => {
  const one = spread([at('a', 1), at('b', 1), at('c', 5)]), other = spread([at('b', 1), at('c', 5), at('a', 1)]);
  expect(one.get('b')! - one.get('a')!).toBeGreaterThanOrEqual(30); expect(one.get('a')! + one.get('b')!).toBe(0); expect(other.get('a')).toBe(one.get('a')); expect(one.get('c')).toBe(0);
});
test('a crowd stays close to its spot, each in a place of their own', () => {
  const xs = [...spread('abcdef'.split('').map(i => at(i, 3))).values()]; expect(new Set(xs).size).toBe(6); expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(40);
});
test('whoever is in a room keeps their place as others come and go', () => {
  const a = keepPlaces(new Map(), ['x', 'y', 'z']); expect([...a.values()]).toEqual([0, 1, 2]);
  const b = keepPlaces(a, ['y', 'z']); expect(b).toEqual(new Map([['y', 1], ['z', 2]]));
  expect(keepPlaces(b, ['a', 'y', 'z'])).toEqual(new Map([['y', 1], ['z', 2], ['a', 0]]));
});
