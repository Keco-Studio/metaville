import { expect, test } from 'vitest';
import { decorate } from '../src/decor';
import { garden } from '../src/art/nature';
import { busyWith } from '../src/art/people';

const town = (hut: boolean): Parameters<typeof decorate>[0] => ({ width: 60, height: 60, terrain: Array.from({ length: 3600 }, () => 'grass' as const), nodes: [], sizes: { house: { w: 4, h: 3 }, ...(hut ? { hut: { w: 3, h: 2 } } : {}) },
  buildings: [0, 1, 2, 3].flatMap(x => [0, 1, 2].map(y => ({ id: `b${x}${y}`, kind: 'house', pos: { x: 5 + x * 14, y: 6 + y * 16 }, ownerId: null, condition: 100 }))) });
test('no garden is made up where people dig their own; settled towns keep theirs', () => {
  expect(decorate(town(true)).filter(d => d.kind === 'garden')).toEqual([]); expect(decorate(town(false)).filter(d => d.kind === 'garden').length).toBeGreaterThan(3);
});
test('flowers do not grow in a bed that somebody has dug', () => {
  const t = town(true), at = { x: 30, y: 30 }; const inside = (w: typeof t): number => decorate(w).filter(d => d.x > 29.8 && d.x < 33.2 && d.y > 29.8 && d.y < 32.2).length; t.terrain = t.terrain.map(() => 'grass'); t.buildings[0]!.garden = { step: 1, at, tick: 0 }; expect(inside(t)).toBe(0);
});
test('a garden looks different at each stage, and only the full one bears fruit', () => {
  expect(new Set([1, 2, 3, 4].map(n => [...garden(0, n).d].join())).size).toBe(4); expect([...garden(2).d]).toEqual([...garden(2, 4).d]);
});
test('whoever digs, sows or tends is seen to work', () => {
  expect(busyWith('digging a garden')).toBe('pick'); expect(busyWith('digging over their plot')).toBe('pick'); expect(busyWith('sowing grain')).toBe('hands'); expect(busyWith('tending their garden')).toBe('hands'); expect(busyWith('resting')).toBeNull();
});
