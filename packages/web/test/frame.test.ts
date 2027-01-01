import { expect, test } from 'vitest';
import { Wheel, nextZoom, zoomLevels } from '../src/frame';

test('scrolling goes from the whole town to a face in even steps, and back', () => {
  expect(zoomLevels(1 / 3)).toEqual([1 / 3, 0.5, 1, 2, 3, 4]); expect(zoomLevels(0.45)).toEqual([0.45, 1, 2, 3, 4]); expect(zoomLevels(1)).toEqual([1, 2, 3, 4]);
  let z = 1 / 3; const up: number[] = []; for (let i = 0; i < 8; i++) up.push(z = nextZoom(z, true, 1 / 3)); expect(up).toEqual([0.5, 1, 2, 3, 4, 4, 4, 4]); for (let i = 0; i < 8; i++) z = nextZoom(z, false, 1 / 3); expect(z).toBe(1 / 3);
  // Halfway between two, after the window has changed.
  expect(nextZoom(0.7, true, 0.4)).toBe(1); expect(nextZoom(0.7, false, 0.4)).toBe(0.5);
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
