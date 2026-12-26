import { expect, test } from 'vitest';
import { sentence, until } from '../src/panel';

const say = (type: string, data = {}) => sentence({ tick: 1, type, actorId: 'c1', data }, () => 'Mira');
test('everything the world mind does is told in plain words', () => {
  const law = { law: 'l1', title: 'Fee', reason: 'Slow trade.', days: 6 };
  expect(say('law_announced', law)).toBe('A new law is coming in 6 days: Fee'); expect(say('law_withdrawn', law)).toBe('The law "Fee" is dropped. Slow trade.');
  expect(say('petitioned', { ...law, stance: 'against', text: 'No!' })).toBe('Mira speaks against "Fee": "No!"');
  for (const [type, data] of Object.entries({ law_amended: law, law_enacted: law, law_delayed: law, weather_changed: { weather: 'rain', hours: 3 }, season_changed: { season: 'autumn' }, disaster_warned: { disaster: 'flood', reason: 'High water.' }, disaster_struck: { disaster: 'quake' }, region_opened: { side: 'east', region: 'lake' }, placed: { what: 'reed_bed', count: 3 } })) { const t = say(type, data); expect(t, type).toBeTruthy(); expect(t).not.toMatch(/undefined|_/); }
  expect(say('nature_refused', { what: 'place', reason: 'x' })).toBeNull(); expect(say('law_refused', law)).toBeNull();
});
test('time left is told roughly', () => { expect([432_000, 72_000, 71_000, 9000, 3000, 100, -5].map(until)).toEqual(['in 6 days', 'in 1 day', 'in 24 hours', 'in 3 hours', 'in 1 hour', 'within the hour', 'within the hour']); });
