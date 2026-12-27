import { createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { observe } from '../src/observe';

test('they are told where to be in the wet and of an evening', () => {
  const s = createWorld(1, 11), id = Object.keys(s.characters)[0]!, told = () => JSON.stringify(observe(s, id, { days: [], notes: [], recent: [] } as never));
  s.tick = 12 * 3000; expect(told()).not.toContain('the inn is'); for (const kind of ['rain', 'storm', 'snow'] as const) { s.weather = { kind, untilTick: 9e6 }; expect(told()).toMatch(/home and the inn are (dry|warm)/); }
  s.weather = { kind: 'clear', untilTick: 0 }; s.tick = 18 * 3000; expect(told()).toContain('evening: people meet at the inn until 21:00');
});
