import { expect, test } from 'vitest';
import { keepPlaces, spread, stackNames } from '../src/crowd';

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

test('no name lies over another: whoever is in front keeps theirs in place, the others go up', () => {
  const at = (id: string, x: number, y: number, w = 60, h = 18) => ({ id, x, y, w, h }), over = (all: ReturnType<typeof at>[]) => { const up = stackNames(all), b = all.map(l => ({ ...l, y: l.y - up.get(l.id)! })); return b.some((p, i) => b.some((q, j) => i < j && Math.abs(p.x - q.x) < (p.w + q.w) / 2 && p.y > q.y - q.h && q.y > p.y - p.h)); };
  const two = [at('back', 0, 100), at('front', 36, 106)]; expect(stackNames(two).get('front')).toBe(0); expect(stackNames(two).get('back')).toBeGreaterThan(0); expect(over(two)).toBe(false);
  // Apart from each other they stay; in a crowd none covers another; the order they come in does not matter.
  expect([...stackNames([at('a', 0, 100), at('b', 90, 100), at('c', 0, 60)]).values()]).toEqual([0, 0, 0]);
  const crowd = Array.from({ length: 7 }, (_, i) => at(`p${i}`, i * 20, 100 + (i % 3) * 5, 50 + i * 6, i === 2 ? 44 : 18)); expect(over(crowd)).toBe(false); expect(stackNames([...crowd].reverse())).toEqual(stackNames(crowd));
});
test('whoever walks past someone standing takes their own name over the other, and never through it', () => {
  // From behind to in front: the one who stands keeps theirs where it is all the way.
  for (let y = 60; y <= 140; y += 2) { const up = stackNames([{ id: 'stands', x: 0, y: 100, w: 100, h: 18 }, { id: 'walks', x: 60, y, w: 50, h: 18, walks: true }]), at = y - up.get('walks')!; expect(up.get('stands')).toBe(0); expect(at <= 82 || at >= 118).toBe(true); }
});
test('a name goes up past the faces of others, never past its own, and stays where it is if that would take it too far', () => {
  const name = { id: 'a', x: 0, y: 100, w: 60, h: 18 }, face = (id: string, x: number, y: number) => ({ id, x, y, w: 26, h: 34 });
  expect(stackNames([name], [face('a', 0, 100)]).get('a')).toBe(0); expect(stackNames([name], [face('b', 60, 100)]).get('a')).toBe(0);
  expect(stackNames([name], [face('b', 20, 110)]).get('a')).toBe(24); expect(stackNames([name], [face('b', 20, 110), face('c', -20, 80)], 60).get('a')).toBe(54);
  expect(stackNames([name], [face('b', 20, 110), face('c', -20, 80)], 40).get('a')).toBe(0);
  // Even then no name lies over another.
  const two = stackNames([name, { ...name, id: 'z', y: 90 }], [face('b', 20, 110), face('c', -20, 80)], 40); expect(two.get('a')).toBe(0); expect(90 - two.get('z')!).toBeLessThanOrEqual(82);
});
