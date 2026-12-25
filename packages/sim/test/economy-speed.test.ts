import { TICKS_PER_DAY } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createWorld } from '../src/index';

test('6 days with 25 residents runs in under 60 seconds', () => {
  const s = createWorld(1, 25), t = performance.now();
  for (let i = 0; i < 6 * TICKS_PER_DAY; i++) applyTick(s, []);
  expect(performance.now() - t).toBeLessThan(60_000);
  expect(audit(s)).toEqual([]);
}, 90_000);
