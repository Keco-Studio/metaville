import { expect, test } from 'vitest';
import { busyWith, eaten, sitsDown, toolFor, type Tool } from '../src/three/activity';
import { outfit } from '../src/three/traits';

test('each job is done with the tool for it', () => {
  const of = (doing: string): Tool | null => busyWith(doing);
  expect(
    [
      'digging over their plot',
      'digging a garden',
      'digging up wild flowers',
      'planting flowers by their home',
      'watering the flowers by their home',
      'tending their garden',
      'sowing grain',
    ].map(of)
  ).toEqual(['spade', 'spade', 'spade', 'trowel', 'can', 'hoe', 'hands']);
  expect([
    toolFor('plank', 1),
    toolFor('plank', 2),
    toolFor('tool', 0),
    toolFor('meal', 1),
    toolFor('bread', 0),
    toolFor('bread', 2),
    toolFor('flour', 1),
  ]).toEqual(['saw', 'hands', 'hammer', 'spoon', 'hands', 'peel', 'hands']);
});

test('only what goes in the mouth is shown there', () => {
  expect(
    [
      'eating bread',
      'eating a hot meal',
      'taking medicine',
      'taking back wood',
      'talking to Oren',
      'making bread',
    ].map(eaten)
  ).toEqual(['bread', 'meal', 'medicine', null, null, null]);
});

test('whoever rests out of doors sits down on the grass once they have stopped, but not in the wet, nor whom a person is playing', () => {
  const who = { status: 'awake', driver: 'ai', doing: 'resting' } as const,
    long = 5000;
  expect(sitsDown(who, long, 'clear')).toBe(true);
  expect(sitsDown({ ...who, doing: "resting outside Mira's home" }, long, 'clear')).toBe(true);
  expect(sitsDown(who, 300, 'clear')).toBe(false);
  for (const w of ['rain', 'storm', 'snow']) expect(sitsDown(who, long, w)).toBe(false);
  expect(sitsDown({ ...who, driver: 'human' }, long, 'clear')).toBe(false);
  expect(sitsDown({ ...who, status: 'asleep' }, long, 'clear')).toBe(false);
  for (const doing of ['walking', 'thinking', 'keeping the market stall', 'watching the water', 'gathering wood'])
    expect(sitsDown({ ...who, doing }, long, 'clear')).toBe(false);
  // Company, or a tune, is first enjoyed standing. Those who stay sit down for it.
  for (const doing of ['keeping Oren company', 'keeping Robin Dale company', 'listening to Oren play']) {
    expect(sitsDown({ ...who, doing }, 3000, 'clear')).toBe(false);
    expect(sitsDown({ ...who, doing }, 9000, 'clear')).toBe(true);
    expect(sitsDown({ ...who, doing }, 3000, 'clear', true)).toBe(true);
    expect(sitsDown({ ...who, doing }, 9000, 'rain')).toBe(false);
  }
  expect(sitsDown({ ...who, doing: 'listening to Oren' }, 9000, 'clear')).toBe(false);
  // Between two rests they stay as they are: whoever sat goes on sitting, whoever stood does not sit down for a moment.
  const breath = { ...who, doing: 'pausing' };
  expect(eaten(breath.doing)).toBeNull();
  expect(sitsDown(breath, long, 'clear', true)).toBe(true);
  expect(sitsDown(breath, long, 'clear', false)).toBe(false);
  expect(sitsDown(breath, long, 'rain', true)).toBe(false);
  expect(sitsDown({ ...who, doing: 'gathering wood' }, long, 'clear', true)).toBe(false);
});

test('nobody sits down in the snow, and whoever sits there when winter comes gets up', () => {
  const who = { status: 'awake', driver: 'routine', doing: 'resting' } as const,
    long = 1e6;
  expect(sitsDown(who, long, 'clear', false, 'summer')).toBe(true);
  expect(sitsDown(who, long, 'clear', false, 'autumn')).toBe(true);
  for (const sat of [true, false]) expect(sitsDown(who, long, 'clear', sat, 'winter')).toBe(false);
});

test('a visitor looks the same in the preview and after joining, and a wound leaves their face alone', () => {
  const visitor = { id: 'j', name: 'Mira' };
  const face = outfit(visitor);
  expect(outfit({ ...visitor, id: 'j717' })).toEqual(face);
  expect(outfit({ ...visitor, hurt: true })).toEqual({ ...face, hurt: true });
  expect(outfit({ id: 'c1', name: 'Mira' })).not.toEqual(face);
});
