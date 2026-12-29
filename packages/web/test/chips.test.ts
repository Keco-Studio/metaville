import { expect, test } from 'vitest';
import { STROKE, chipsAt } from '../src/art/chips';

test('chips fly when the blade comes down, not while it is raised, and are gone before the next stroke', () => {
  const seen = Array.from({ length: STROKE * 4 }, (_, t) => chipsAt(t).length);
  expect(seen.slice(0, STROKE * 2).every(n => n === 0)).toBe(true); expect(seen[STROKE * 2 + 10]).toBe(5); expect(seen[STROKE * 4 - 1]).toBe(0); expect(chipsAt(STROKE * 6 + 10)).toHaveLength(5);
});
test('they go up and away from the blow and then fall, and no two strokes look alike', () => {
  const at = (t: number, n = 0) => chipsAt(STROKE * (2 + 4 * n) + t), early = at(60), late = at(300); early.forEach((c, i) => { expect(Math.abs(late[i]!.x)).toBeGreaterThan(Math.abs(c.x)); expect(c.y).toBeLessThan(0); expect(late[i]!.y).toBeGreaterThan(c.y); });
  expect(at(60)).not.toEqual(at(60, 1)); expect(at(60)).toEqual(at(60));
});
