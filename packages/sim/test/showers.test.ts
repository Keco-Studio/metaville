import { TICKS_PER_HOUR, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, createWorld, deserialize, hashState, serialize } from '../src/index';
import { runNature } from '../src/nature';

/** What the sky does over some days, looked at once an hour. */
const sky = (s: WorldState, days: number): string[] => Array.from({ length: days * 24 }, () => { s.tick += TICKS_PER_HOUR - s.tick % TICKS_PER_HOUR; runNature(s, []); return s.weather.kind; });
test('showers pass now and then by themselves, a few hours at a time, and most hours are dry', () => {
  for (const seed of [1, 2, 3]) {
    const s = createWorld(seed, 11), seen = sky(s, 40), wet = seen.filter(k => k === 'rain').length, starts = seen.filter((k, i) => k === 'rain' && seen[i - 1] !== 'rain').length;
    expect(new Set(seen)).toEqual(new Set(['clear', 'rain'])); expect(starts).toBeGreaterThan(8); expect(starts).toBeLessThan(35); expect(wet / seen.length).toBeLessThan(0.2);
  }
});
test('in winter it snows instead', () => { const s = createWorld(1, 11); s.season = 'winter'; expect(new Set(sky(s, 40))).toEqual(new Set(['clear', 'snow'])); });
test('skies that were promised clear stay clear, and other weather is left to run', () => {
  for (const kind of ['clear', 'drought'] as const) { const s = createWorld(1, 11); applyTick(s, [{ kind: 'set_weather', weather: kind, hours: 24 }]); expect(new Set(sky(s, 1).slice(0, 23))).toEqual(new Set([kind])); }
});
test('a town that is stopped and started again gets the same showers', () => {
  const a = createWorld(4, 11); sky(a, 3); const b = deserialize(serialize(a)); expect(sky(a, 10)).toEqual(sky(b, 10)); expect(hashState(a)).toBe(hashState(b));
});
