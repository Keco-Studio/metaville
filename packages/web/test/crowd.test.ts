import { expect, test } from 'vitest';
import { besideTrees, placeByTree, keepPlaces, spread, stackNames } from '../src/crowd';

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
  // Four guests and three beds: when one gets up, whoever had to share takes the bed that is free.
  const full = keepPlaces(new Map(), ['a', 'b', 'c', 'd'], 3); expect([...full.values()]).toEqual([0, 1, 2, 3]); expect(keepPlaces(full, ['a', 'c', 'd'], 3)).toEqual(new Map([['a', 0], ['c', 2], ['d', 1]]));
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

test('those who cut one tree each have a place of their own beside it, and keep it as long as they cut', () => {
  const behind = { id: 'vale', tree: 't' }, left = { id: 'jun', tree: 't', side: 'left' as const }, one = besideTrees(new Map(), [behind]); expect(one.get('vale')).toEqual({ tree: 't', side: 'right', n: 0 });
  const two = besideTrees(one, [left, behind]); expect(two.get('vale')).toEqual(one.get('vale')); expect(two.get('jun')).toEqual({ tree: 't', side: 'left', n: 0 });
  // More come than there are sides: nobody shares a spot, and nobody moves.
  const many = besideTrees(two, [left, behind, { id: 'c', tree: 't' }, { id: 'd', tree: 't', side: 'right' }, { id: 'e', tree: 't', side: 'left' }]); for (const id of ['vale', 'jun']) expect(many.get(id)).toEqual(two.get(id)); expect(new Set([...many.values()].map(p => `${p.side} ${p.n}`)).size).toBe(5);
  expect(besideTrees(many, [behind]).get('vale')).toEqual(one.get('vale')); expect(besideTrees(two, [behind, { id: 'x', tree: 'other' }]).get('x')).toEqual({ tree: 'other', side: 'right', n: 0 });
  // Whoever came from behind goes where there is most room.
  expect(besideTrees(new Map(), [{ id: 'd', tree: 't', side: 'right' }, { id: 'z', tree: 't' }]).get('z')!.side).toBe('left'); expect(besideTrees(new Map(), [{ id: 'a', tree: 't' }, { id: 'd', tree: 't', side: 'right' }]).get('a')!.side).toBe('left');
});
test('nobody cuts a tree from further off than an axe reaches, and nobody shares a place', () => {
  const five = 'abcde'.split('').map(id => ({ id, tree: 't', side: 'right' as const })), all = besideTrees(new Map(), five), spots = [...all.values()].map(placeByTree);
  for (const p of spots) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(50); expect(new Set(spots.map(p => `${p.x} ${p.y}`)).size).toBe(5);
  // Nobody moves when those between leave, and whoever comes next takes the nearest place.
  const fewer = besideTrees(all, five.slice(2)); for (const c of five.slice(2)) expect(fewer.get(c.id)).toEqual(all.get(c.id)); expect(besideTrees(fewer, [...five.slice(2), { id: 'x', tree: 't', side: 'right' }]).get('x')).toEqual({ tree: 't', side: 'right', n: 0 });
  // However many there are, each is seen at it, within reach.
  const seven = [...five, { id: 'f', tree: 't' }, { id: 'g', tree: 't' }], full = besideTrees(new Map(), seven), near = [...full.values()].map(placeByTree); expect(new Set(near.map(p => `${p.x} ${p.y}`)).size).toBe(7); for (const p of near) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(50);
  const ten = besideTrees(full, [...seven, { id: 'h', tree: 't' }, { id: 'i', tree: 't' }, { id: 'j', tree: 't' }]); expect(ten.size).toBe(10); for (const p of ten.values()) expect(() => placeByTree(p)).not.toThrow(); for (const c of seven) expect(ten.get(c.id)).toEqual(full.get(c.id));
});
