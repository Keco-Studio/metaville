import { expect, test } from 'vitest';
import { Wheel, densityFor, fitTown, keepUnder, nextZoom, zoomLevels } from '../src/frame';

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
test('scrolling goes from the whole town to a face in even steps, and back', () => {
  expect(zoomLevels(1 / 3)).toEqual([1 / 3, 0.5, 1, 2, 3, 4]); expect(zoomLevels(0.45)).toEqual([0.45, 1, 2, 3, 4]); expect(zoomLevels(1)).toEqual([1, 2, 3, 4]);
  let z = 1 / 3; const up: number[] = []; for (let i = 0; i < 8; i++) up.push(z = nextZoom(z, true, 1 / 3)); expect(up).toEqual([0.5, 1, 2, 3, 4, 4, 4, 4]); for (let i = 0; i < 8; i++) z = nextZoom(z, false, 1 / 3); expect(z).toBe(1 / 3);
  // Halfway between two, after the window has changed.
  expect(nextZoom(0.7, true, 0.4)).toBe(1); expect(nextZoom(0.7, false, 0.4)).toBe(0.5);
});
test('what is under the pointer stays under it', () => {
  const eye = { x: 1000, y: 800 }, off = { x: 200, y: -90 }, at = (e: { x: number; y: number }, z: number) => [e.x + off.x / z, e.y + off.y / z], now = keepUnder(eye, off, 1, 3); expect(at(now, 3)[0]).toBeCloseTo(at(eye, 1)[0]!); expect(at(now, 3)[1]).toBeCloseTo(at(eye, 1)[1]!);
});
test('one notch of a wheel is one step, and a pad is not faster than the eye', () => {
  const w = new Wheel(), e = (deltaY: number, more = {}) => ({ deltaY, deltaMode: 0, ctrlKey: false, ...more }); expect(w.turn(e(-100), 0)).toBe(1); expect(w.turn(e(100), 300)).toBe(-1); expect(w.turn(e(3, { deltaMode: 1 }), 900)).toBe(-1);
  const pad = new Wheel(); let steps = 0; for (let ms = 0; ms < 1000; ms += 16) steps += pad.turn(e(-20), 5000 + ms); expect(steps).toBeGreaterThan(3); expect(steps).toBeLessThanOrEqual(8); expect(new Wheel().turn(e(-12, { ctrlKey: true }), 0)).toBe(1);
});
test('the first notch counts, however small it is, and so does the first one back', () => {
  const e = (deltaY: number, deltaMode = 0) => ({ deltaY, deltaMode, ctrlKey: false });
  for (const [n, mode] of [[40, 0], [4, 0], [1, 1], [100, 0]] as const) { const w = new Wheel(); expect([w.turn(e(-n, mode), 0), w.turn(e(n, mode), 420), w.turn(e(n, mode), 840), w.turn(e(-n, mode), 890)], `${n}`).toEqual([1, -1, -1, 1]); }
  // Moving sideways is no notch.
  expect(new Wheel().turn(e(0), 0)).toBe(0);
  // A mouse that is turned on and on, in small notches, goes on.
  const w = new Wheel(); let steps = 0; for (let i = 0; i < 10; i++) steps += w.turn(e(-40), i * 100); expect(steps).toBeGreaterThanOrEqual(4);
});
test('notches in quick succession all count, and slow small moves add up', () => {
  const e = (deltaY: number) => ({ deltaY, deltaMode: 0, ctrlKey: false }), run = (w: Wheel, by: number, n: number, gap: number): number => Array.from({ length: n }, (_, i) => w.turn(e(by), i * gap)).reduce<number>((a, b) => a + b, 0);
  expect(run(new Wheel(), 120, 3, 50)).toBe(-3); expect(run(new Wheel(), -120, 5, 30)).toBe(5); expect(run(new Wheel(), -4, 40, 16)).toBe(3);
  // As fast as a hand can turn it, and several notches told of in one go.
  expect(run(new Wheel(), 120, 3, 8)).toBe(-3); expect(run(new Wheel(), 100, 3, 17)).toBe(-3); expect(new Wheel().turn(e(240), 0)).toBe(-2); expect(new Wheel().turn(e(-1200), 0)).toBe(4);
  // Small notches one after another, and lines.
  expect(run(new Wheel(), 4, 3, 84)).toBe(-3); const lines = new Wheel(); expect([0, 10, 20].map(ms => lines.turn({ deltaY: 1, deltaMode: 1, ctrlKey: false }, ms))).toEqual([-1, -1, -1]);
  // Two fingers that move or pinch slowly do not race through all sizes.
  expect(run(new Wheel(), 45, 4, 35)).toBe(-1); expect(run(new Wheel(), 45, 4, 14)).toBe(-1); const pinch = new Wheel(); expect([0, 35, 70, 105].reduce((n, ms) => n + pinch.turn({ deltaY: 7, deltaMode: 0, ctrlKey: true }, ms), 0)).toBe(-1);
  // What the fingers are at is told by how they began, not by one move that came late.
  const uneven = new Wheel(); expect([0, 20, 40, 105, 125, 190].reduce((n, ms) => n + uneven.turn(e(12), ms), 0)).toBe(-2); expect(run(new Wheel(), 40, 3, 17)).toBe(-3); expect(run(new Wheel(), -40, 3, 16)).toBe(3);
  // A hard swipe tells of large moves close together.
  expect(run(new Wheel(), 90, 30, 16)).toBeGreaterThanOrEqual(-4);
});
test('on a very wide screen one can go back to the size it opened with', () => {
  expect(nextZoom(5, false, 0.4, 5)).toBe(4); expect(nextZoom(4, true, 0.4, 5)).toBe(5); expect(nextZoom(5, true, 0.4, 5)).toBe(5); expect(nextZoom(4, true, 0.4, 3)).toBe(4); expect(nextZoom(4, true, 0.4)).toBe(4);
});
test('the small end of a turn is no notch of its own', () => {
  const w = new Wheel(), turn = (by: number, ms: number, ctrlKey = false): number => w.turn({ deltaY: by, deltaMode: 0, ctrlKey }, ms); expect([turn(4, 0), turn(4, 130), turn(1, 185), turn(1, 235)]).toEqual([-1, -1, 0, 0]);
  const v = new Wheel(); expect([0, 130, 260].map(ms => v.turn({ deltaY: 4, deltaMode: 0, ctrlKey: ms === 260 }, ms))).toEqual([-1, -1, 0]);
});
