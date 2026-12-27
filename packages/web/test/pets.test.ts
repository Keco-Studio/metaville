import { expect, test } from 'vitest';
import { chicken } from '../src/art/nature';
import { LEAP_MS, leap, roost } from '../src/pets';

test('chickens go to roost when the lamps are lit and stay there till morning', () => {
  const p = { at: { x: 5, y: 5 }, to: { x: 9, y: 5 }, home: { x: 4, y: 6 }, wait: 0 };
  expect(roost(p, 0.1, 1)).toBe(false); expect(p.to).toEqual({ x: 9, y: 5 });
  expect(roost(p, 0.9, 1)).toBe(false); expect(p.to).toEqual({ x: 4.6, y: 6 });
  p.at = { x: 4.6, y: 6 }; expect(roost(p, 0.9, 1)).toBe(true); expect(roost(p, 0.1, 1)).toBe(false);
});
test('chickens huddle by the house while it is wet, and roam again after', () => {
  const p = { at: { x: 4.6, y: 6 }, to: { x: 9, y: 5 }, home: { x: 4, y: 6 }, wait: 0 };
  expect(roost(p, 0.1, 1, true)).toBe(true); expect(p.to).toEqual({ x: 4.6, y: 6 }); expect(roost(p, 0.1, 1, false)).toBe(false);
});
test('a sleeping chicken is drawn differently, sitting down', () => expect(chicken(3)).not.toEqual(chicken(0)));
test('a beast leaps at whom it wounds and drops back, and they flinch as it lands', () => {
  expect(leap(0)).toEqual({ toward: 0, flinch: 0, red: false }); const mid = leap(LEAP_MS * 0.4)!; expect(mid.toward).toBeGreaterThan(0.6); expect(mid.red).toBe(true);
  expect(leap(LEAP_MS * 0.45)!.flinch).toBeGreaterThan(3); expect(leap(LEAP_MS * 0.95)!.toward).toBeLessThan(0.15); expect(leap(LEAP_MS * 0.95)!.red).toBe(false); expect(leap(LEAP_MS)).toBeNull(); expect(leap(-1)).toBeNull();
});
test('for those who asked for less movement nothing leaps, but the wound still shows', () => { expect(leap(LEAP_MS * 0.4, true)).toEqual({ toward: 0, flinch: 0, red: true }); });
