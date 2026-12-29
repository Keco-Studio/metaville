import { expect, test } from 'vitest';
import { feelingsLine, sentence, until } from '../src/panel';

const say = (type: string, data = {}) => sentence({ tick: 1, type, actorId: 'c1', data }, () => 'Mira');
test('everything the world mind does is told in plain words', () => {
  const law = { law: 'l1', title: 'Fee', reason: 'Slow trade.', days: 6 };
  expect(say('law_announced', law)).toBe('A new law is coming in 6 days: Fee'); expect(say('law_withdrawn', law)).toBe('The law "Fee" is dropped. Slow trade.');
  expect(say('petitioned', { ...law, stance: 'against', text: 'No!' })).toBe('Mira speaks against "Fee": "No!"');
  for (const [type, data] of Object.entries({ law_amended: law, law_enacted: law, law_delayed: law, weather_changed: { weather: 'rain', hours: 3 }, season_changed: { season: 'autumn' }, disaster_warned: { disaster: 'flood', reason: 'High water.' }, disaster_struck: { disaster: 'quake' }, region_opened: { side: 'east', region: 'lake' }, placed: { what: 'reed_bed', count: 3 } })) { const t = say(type, data); expect(t, type).toBeTruthy(); expect(t).not.toMatch(/undefined|_/); }
  expect(say('nature_refused', { what: 'place', reason: 'x' })).toBeNull(); expect(say('law_refused', law)).toBeNull();
});
test('time left is told roughly', () => { expect([432_000, 72_000, 71_000, 9000, 3000, 100, -5].map(until)).toEqual(['in 6 days', 'in 1 day', 'in 24 hours', 'in 3 hours', 'in 1 hour', 'within the hour', 'within the hour']); });
test('the news says what the town bought, and for whom', () => {
  const say = (data: object, targetId?: string) => sentence({ tick: 1, type: 'town_bought', actorId: 'c1', ...(targetId ? { targetId } : {}), data } as never, id => (id === 'c1' ? 'Fenn' : 'Wren'));
  expect(say({ item: 'plank', qty: 3, total: 12, use: 'repair' })).toBe('The town bought 3 planks from Fenn for 12 coins, for repairs');
  expect(say({ item: 'medicine', qty: 1, total: 7, use: 'sick' }, 'c2')).toBe('The town bought 1 medicine from Fenn for 7 coins and gave it to Wren');
});
test('one of a thing is told as one', () => {
  const say = (item: string, qty: number) => sentence({ tick: 1, type: 'gave', actorId: 'c1', targetId: 'c2', data: { item, qty } } as never, () => 'Ann');
  expect([say('berries', 1), say('berries', 2), say('herbs', 1), say('plank', 2), say('bread', 1)]).toEqual(['1 berry', '2 berries', '1 herb', '2 planks', '1 bread'].map(x => `Ann gave Ann ${x}`));
});
test('the news says who made their home nicer', () => expect(sentence({ tick: 1, type: 'furnished', actorId: 'c1', data: { comfort: 2, thing: 'a bookcase' } } as never, () => 'Sela')).toBe('Sela put a bookcase in their home'));
test('small talk at the inn is not news', () => {
  const e = { tick: 1, type: 'talked', actorId: 'c1', targetId: 'c2', data: { text: 'Good evening.' } } as never, name = () => 'Ann';
  expect(sentence(e, name)).toContain('Good evening.'); expect(sentence({ ...(e as object), data: { text: 'Good evening.', smalltalk: 1 } } as never, name)).toBeNull();
});

test('feelings are told by kind, not one name after the other', () => {
  const f = (name: string, how: string) => ({ name, how });
  expect(feelingsLine([f('Zuri', 'liked'), f('Kai', 'a friend'), f('Olive', 'liked'), f('Jun', 'liked'), f('Oren', 'an enemy'), f('Aya', 'disliked')])).toBe('Friends with Kai. Likes Zuri, Olive and Jun. Dislikes Aya. An enemy of Oren.');
  expect(feelingsLine([f('Zuri', 'liked')])).toBe('Likes Zuri.');
});
