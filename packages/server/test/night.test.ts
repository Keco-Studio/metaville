import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TICKS_PER_HOUR } from '@metaville/shared';
import { createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { Store, WorldLoop } from '../src/index';
import { speedOf } from '../src/night';

const town = (hour: number, awake = 0) => { const s = createWorld(1, 10); s.tick = hour * TICKS_PER_HOUR; Object.values(s.characters).forEach((c, i) => { c.status = i < awake ? 'awake' : 'asleep'; if (i >= awake) c.current = { action: { type: 'sleep' }, path: [], phase: 'doing', ticksLeft: 400, repaths: 0 }; }); return s; };

test('time runs fast only at night, while hardly anyone is up and no player is', () => {
  expect(speedOf(town(23))).toBe(10); expect(speedOf(town(2))).toBe(20); expect(speedOf(town(2, 2))).toBe(20);
  expect(speedOf(town(2, 3))).toBe(1); expect(speedOf(town(12))).toBe(1); expect(speedOf(town(5))).toBe(1);
  const s = town(2, 1); Object.values(s.characters)[0]!.driver = 'human'; expect(speedOf(s)).toBe(1);
});
test('a quick test runs ten times as fast by day, and no slower at night', async () => {
  expect(speedOf(town(12), 10)).toBe(10); expect(speedOf(town(2), 10)).toBe(20); expect(speedOf(town(2, 5), 10)).toBe(10);
  const s = createWorld(1, 10), store = new Store(join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db')), loop = new WorldLoop(s, store, 10), from = s.tick;
  loop.start(); await new Promise(r => setTimeout(r, 2000)); loop.stop(); store.close(); expect(s.tick - from).toBeGreaterThan(80); expect(s.tick - from).toBeLessThan(110);
});
test('the town really lives through the night faster, and slows down again at dawn', async () => {
  const run = async (hour: number): Promise<number> => { const s = town(hour), store = new Store(join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db')), loop = new WorldLoop(s, store), from = s.tick; loop.start(); await new Promise(r => setTimeout(r, 2000)); loop.stop(); store.close(); return s.tick - from; };
  const [night, day] = await Promise.all([run(1), run(12)]); expect(night).toBeGreaterThan(120); expect(day).toBeLessThan(15);
});
