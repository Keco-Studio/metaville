import { expect, test } from 'vitest';
import { densityFor, fitTown } from '../src/frame';

const houses = [{ x: 480, y: 320, w: 192, h: 96 }, { x: 2400, y: 1500, w: 192, h: 96 }];
test('the whole town is in view, in the middle, as large as it goes', () => {
  for (const [w, h] of [[1270, 900], [1900, 1000], [900, 700]] as const) {
    const f = fitTown(houses, w, h)!; expect([1, 1 / 2, 1 / 3]).toContain(f.zoom);
    for (const b of houses) { expect((b.x - f.x) * f.zoom).toBeGreaterThan(-w / 2); expect((b.x + b.w - f.x) * f.zoom).toBeLessThan(w / 2); expect((b.y - f.y) * f.zoom).toBeGreaterThan(-h / 2); expect((b.y + b.h - f.y) * f.zoom).toBeLessThan(h / 2); }
  }
  expect(fitTown(houses.slice(0, 1), 1270, 900)!.zoom).toBe(1);
});
test('on a phone, where people would be specks, it does not try', () => { expect(fitTown(houses, 390, 500)).toBeNull(); expect(fitTown([], 1270, 900)).toBeNull(); });
test('room to spare goes to the fields, and never at the cost of a house or of size', () => {
  const field = (y: number) => ({ x: 1500, y, w: 240, h: 64 }), plain = fitTown(houses, 1270, 900)!, low = (f: { y: number; zoom: number }): number => f.y + 450 / f.zoom, high = (f: { y: number; zoom: number }): number => f.y - 450 / f.zoom;
  // They all fit: town and fields together are in the middle.
  const near = fitTown(houses, 1270, 900, [field(1700)])!; expect(near.zoom).toBe(plain.zoom); expect(low(near)).toBeGreaterThan(1764); expect(near.y).toBeGreaterThan(plain.y);
  // Too many: as many as there is room for below the highest roof.
  const far = fitTown(houses, 1270, 900, [field(1700), field(2600)])!; expect(far.zoom).toBe(plain.zoom); expect(high(far)).toBeCloseTo(320 - 150); expect(low(far)).toBeGreaterThan(low(plain));
  expect(fitTown(houses, 1270, 900, [field(600)])).toEqual(plain);
});
test('a phone uses the finer dots of its screen when only they make room for the whole town', () => {
  expect(densityFor(houses, 390, 455, 3)).toBe(3); expect(fitTown(houses, 390 * 3, 455 * 3)).not.toBeNull();
  // A small phone with a coarser screen.
  expect(densityFor(houses, 320, 330, 2)).toBe(2);
  // There is room as it is, or even the finer dots do not help.
  expect(densityFor(houses, 1270, 900, 2)).toBe(1); expect(densityFor(houses, 390, 455, 1)).toBe(1); expect(densityFor(houses, 200, 200, 2)).toBe(1); expect(densityFor([], 390, 455, 3)).toBe(1);
});
test('with the finer dots the town is as large as the view allows', () => {
  const f = fitTown(houses, 1000, 1367, [], true)!, even = fitTown(houses, 1000, 1367)!; expect(f.zoom).toBeGreaterThan(even.zoom); expect(f.zoom).toBeLessThanOrEqual(0.5);
  const left = (480 - f.x) * f.zoom + 500, right = (2592 - f.x) * f.zoom + 500; expect(left).toBeGreaterThan(0); expect(right).toBeLessThan(1000); expect(left).toBeLessThan(30); expect(fitTown(houses, 500, 500, [], true)).toBeNull();
});
test('no house lies under what is on top of the picture, if there is room to move it', () => {
  const box = [{ x: 0, y: 0, w: 300, h: 150 }], plain = fitTown(houses, 750, 720, [], true)!, moved = fitTown(houses, 750, 720, [], true, box)!;
  const top = (f: { y: number; zoom: number }, b: { y: number }): number => (b.y - 150 - f.y) * f.zoom + 360, low = (f: { y: number; zoom: number }): number => (1596 - f.y) * f.zoom + 360;
  expect(top(plain, houses[0]!)).toBeLessThan(150); expect(top(moved, houses[0]!)).toBeGreaterThanOrEqual(150); expect(moved.zoom).toBe(plain.zoom); expect(low(moved)).toBeLessThanOrEqual(720);
  // Nothing under it: nothing moves. And no house is pushed out below for the sake of another.
  expect(fitTown(houses, 750, 720, [], true, [{ x: 500, y: 0, w: 250, h: 100 }])).toEqual(plain); expect(low(fitTown(houses, 750, 500, [], true, box)!) - 110).toBeLessThanOrEqual(500);
});
test('a grown town stays in view when it is a little too tall for an even fraction, and does not jump as the window changes', () => {
  // As high as a town of 25 people after twelve days.
  const town = [{ x: 300, y: 300, w: 192, h: 96 }, { x: 2200, y: 2796, w: 192, h: 96 }];
  for (let h = 700; h <= 1000; h++) {
    const f = fitTown(town, 1110, h); expect(f, `${h}`).not.toBeNull();
    for (const b of town) { expect((b.y - f!.y) * f!.zoom, `${h}`).toBeGreaterThan(-h / 2); expect((b.y + b.h - f!.y) * f!.zoom, `${h}`).toBeLessThan(h / 2); expect((b.x + b.w - f!.x) * f!.zoom).toBeLessThan(555); }
  }
  expect(fitTown(town, 1110, 928)!.zoom).toBe(1 / 3); expect(fitTown(town, 1110, 927)!.zoom).toBeGreaterThan(0.33); expect(fitTown(town, 1110, 600)).toBeNull();
  // A phone still uses its finer dots rather than make everybody that small.
  expect(densityFor(town, 1110, 800, 2)).toBe(2);
});
