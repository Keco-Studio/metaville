import { expect, test } from 'vitest';
import { TICKS_PER_DAY, TICKS_PER_HOUR, dayOf, hourOf, isNight } from '../src/index';

test('days are four real hours and start at 1', () => {
  expect(TICKS_PER_DAY).toBe(4 * 3600 * 5);
  expect(TICKS_PER_HOUR).toBe(3000);
  expect(dayOf(0)).toBe(1);
  expect(dayOf(71999)).toBe(1);
  expect(dayOf(72000)).toBe(2);
  expect(hourOf(3000)).toBe(1);
  expect(hourOf(72000 + 3000)).toBe(1);
  expect(isNight(21 * 3000)).toBe(true);
  expect(isNight(5 * 3000 - 1)).toBe(true);
  expect(isNight(5 * 3000)).toBe(false);
});
