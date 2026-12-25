import { TICKS_PER_DAY, dayOf, type WorldEvent } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createWorld } from '../src/index';

test('ten residents keep a town going for 6 days (seed 1)', () => {
  const s = createWorld(1, 10), seen: WorldEvent[] = [];
  for (let i = 0; i < 6 * TICKS_PER_DAY; i++) {
    seen.push(...applyTick(s, []).filter(e => e.type === 'item_sold' || e.type === 'character_collapsed'));
    if (i % 3000 === 0) expect(audit(s)).toEqual([]);
  }
  for (let d = 2; d <= 6; d++) expect(seen.some(e => e.type === 'item_sold' && dayOf(e.tick) === d), `sales on day ${d}`).toBe(true);
  expect(seen.filter(e => e.type === 'character_collapsed').length).toBeLessThanOrEqual(6);
  expect(new Set(s.sales.map(x => x.item)).size).toBeGreaterThanOrEqual(4);
}, 120_000);
