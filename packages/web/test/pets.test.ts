import { expect, test } from 'vitest';
import { LEAP_MS, leap } from '../src/pets';

test('a beast leaps at whom it wounds and drops back, and they flinch as it lands', () => {
  expect(leap(0)).toEqual({ toward: 0, flinch: 0, red: false }); const mid = leap(LEAP_MS * 0.4)!; expect(mid.toward).toBeGreaterThan(0.6); expect(mid.red).toBe(true);
  expect(leap(LEAP_MS * 0.45)!.flinch).toBeGreaterThan(3); expect(leap(LEAP_MS * 0.95)!.toward).toBeLessThan(0.15); expect(leap(LEAP_MS * 0.95)!.red).toBe(false); expect(leap(LEAP_MS)).toBeNull(); expect(leap(-1)).toBeNull();
});
test('for those who asked for less movement nothing leaps, but the wound still shows', () => { expect(leap(LEAP_MS * 0.4, true)).toEqual({ toward: 0, flinch: 0, red: true }); });
