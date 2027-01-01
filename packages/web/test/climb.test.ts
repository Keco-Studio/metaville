import { expect, test } from 'vitest';
import { roundAbout } from '../src/climb';

test('over open ground one goes round the water, and nowhere if there is no way', () => {
  const lake = (x: number, y: number): boolean => !(x > 40 && x < 80 && y > -60 && y < 60), way = roundAbout([0, 0], [120, 0], lake)!; expect(way.at(-1)).toEqual([120, 0]);
  let from: readonly [number, number] = [0, 0]; for (const p of way) { for (let i = 1; i < 50; i++) expect(lake(from[0] + ((p[0] - from[0]) * i) / 50, from[1] + ((p[1] - from[1]) * i) / 50)).toBe(true); from = p; }
  expect(roundAbout([0, 0], [120, 0], () => true)).toEqual([[120, 0]]); expect(roundAbout([0, 0], [120, 0], x => x < 40 || x > 80)).toBeNull();
});
