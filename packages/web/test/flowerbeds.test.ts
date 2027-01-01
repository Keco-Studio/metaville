import { expect, test } from 'vitest';
import { clumpsAt } from '../src/three/flowerbeds';

test('the clumps stand along the front of the house, apart from each other and never in the doorway', () => {
  for (const w of [3, 4, 5]) for (const door of [w / 2, w * 0.6]) { const at = clumpsAt(w, door, 5); expect(at).toHaveLength(5); for (const x of at) { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(w); expect(Math.abs(x - door)).toBeGreaterThan(0.45); } const sorted = [...at].sort((a, b) => a - b); sorted.forEach((x, i) => { if (i) expect(x - sorted[i - 1]!).toBeGreaterThan(0.25); }); expect(clumpsAt(w, door, 2)).toEqual(at.slice(0, 2)); }
});
