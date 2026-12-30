import { expect, test } from 'vitest';
import { standing } from '../src/crowd';

test('each stands at their own place, or at the next free one where somebody lies on it or stands there already', () => {
  expect(standing([0, 1, 2], 4, new Set())).toEqual([{ at: 0, aside: 0 }, { at: 1, aside: 0 }, { at: 2, aside: 0 }]);
  expect(standing([0, 1, 2], 4, new Set([1]))).toEqual([{ at: 0, aside: 0 }, { at: 3, aside: 0 }, { at: 2, aside: 0 }]);
  expect(standing([1, 1, 7], 3, new Set())).toEqual([{ at: 1, aside: 0 }, { at: 0, aside: 0 }, { at: 2, aside: 0 }]);
  expect(standing([0, 1, 2], 2, new Set([1]))).toEqual([{ at: 0, aside: 0 }, { at: 0, aside: 1 }, { at: 0, aside: 2 }]); expect(standing([0], 1, new Set([0]))).toEqual([{ at: 0, aside: 0 }]);
});
