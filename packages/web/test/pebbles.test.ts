import { expect, test } from 'vitest';
import { PEBBLE, REACH, pebbleAt } from '../src/three/gameTiming';

const all = Array.from({ length: PEBBLE }, (_, t) => pebbleAt(t));
test('a pebble goes out over the water in hops, ever lower, and sinks before the next is thrown', () => {
  const flown = all.flatMap(p => (p.stone ? [p.stone] : [])); expect(flown.length / PEBBLE).toBeGreaterThan(0.15); expect(all.at(-1)).toEqual({ stone: null, rings: [] }); expect(pebbleAt(PEBBLE + 300)).toEqual(pebbleAt(300));
  flown.forEach((p, i) => { expect(p.far).toBeGreaterThanOrEqual(flown[i - 1]?.far ?? 0); expect(p.far).toBeLessThanOrEqual(REACH); expect(p.up).toBeGreaterThanOrEqual(0); });
  const top = (from: number, to: number) => Math.max(...flown.filter(p => p.far >= from && p.far < to).map(p => p.up)); expect(top(2.7, 3.6)).toBeLessThan(top(1.5, 2.7));
});
test('where it touches the water a ring opens and fades, and never on the bank', () => {
  const seen = all.flatMap(p => p.rings); expect(new Set(seen.map(r => r.far)).size).toBe(3); for (const r of seen) { expect(r.far).toBeGreaterThanOrEqual(1); expect(r.alpha).toBeGreaterThan(0); }
  const one = all.flatMap(p => p.rings.filter(r => r.far === seen[0]!.far)); expect(one.at(-1)!.size).toBeGreaterThan(one[0]!.size); expect(one.at(-1)!.alpha).toBeLessThan(one[0]!.alpha);
});
