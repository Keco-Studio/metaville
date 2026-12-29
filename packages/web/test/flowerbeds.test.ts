import { expect, test } from 'vitest';
import { clumpsAt, dropAt } from '../src/art/flowerbeds';

test('the clumps stand along the front of the house, apart from each other and never in the doorway', () => {
  for (const w of [3, 4, 5]) for (const door of [w / 2, w * 0.6]) { const at = clumpsAt(w, door, 5); expect(at).toHaveLength(5); for (const x of at) { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(w); expect(Math.abs(x - door)).toBeGreaterThan(0.45); } const sorted = [...at].sort((a, b) => a - b); sorted.forEach((x, i) => { if (i) expect(x - sorted[i - 1]!).toBeGreaterThan(0.25); }); expect(clumpsAt(w, door, 2)).toEqual(at.slice(0, 2)); }
});
test('the water falls from the hand to the ground, drop after drop', () => {
  for (const i of [0, 1, 2, 3]) { const y = Array.from({ length: 760 }, (_, t) => dropAt(t, i).y); expect(Math.max(...y)).toBeGreaterThan(18); expect(Math.min(...y)).toBeLessThan(1); } expect(new Set([0, 1, 2, 3].map(i => Math.round(dropAt(0, i).y))).size).toBe(4);
});
