import { expect, test } from 'vitest';
import { fitTown } from '../src/frame';

const houses = [{ x: 480, y: 320, w: 192, h: 96 }, { x: 2400, y: 1500, w: 192, h: 96 }];
test('the whole town is in view, in the middle, as large as it goes', () => {
  for (const [w, h] of [[1270, 900], [1900, 1000], [900, 700]] as const) {
    const f = fitTown(houses, w, h)!; expect([1, 1 / 2, 1 / 3]).toContain(f.zoom);
    for (const b of houses) { expect((b.x - f.x) * f.zoom).toBeGreaterThan(-w / 2); expect((b.x + b.w - f.x) * f.zoom).toBeLessThan(w / 2); expect((b.y - f.y) * f.zoom).toBeGreaterThan(-h / 2); expect((b.y + b.h - f.y) * f.zoom).toBeLessThan(h / 2); }
  }
  expect(fitTown(houses.slice(0, 1), 1270, 900)!.zoom).toBe(1);
});
test('on a phone, where people would be specks, it does not try', () => { expect(fitTown(houses, 390, 500)).toBeNull(); expect(fitTown([], 1270, 900)).toBeNull(); });
