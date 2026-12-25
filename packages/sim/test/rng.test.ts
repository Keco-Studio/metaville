import { expect, test } from 'vitest';
import { int, next, pick } from '../src/index';

test('same seed gives the same sequence', () => {
  const a = { s: 42 }, b = { s: 42 };
  const xs = Array.from({ length: 100 }, () => next(a));
  expect(xs).toEqual(Array.from({ length: 100 }, () => next(b)));
  expect(xs.every(x => x >= 0 && x < 1)).toBe(true);
  expect(new Set(xs).size).toBeGreaterThan(95);
});

test('int covers both ends and pick returns members', () => {
  const r = { s: 1 };
  expect(new Set(Array.from({ length: 200 }, () => int(r, 1, 3)))).toEqual(new Set([1, 2, 3]));
  expect(['a', 'b']).toContain(pick(r, ['a', 'b']));
});
