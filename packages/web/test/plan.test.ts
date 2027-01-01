import { expect, test } from 'vitest';
import { sentence } from '../src/panel';

test('ground that is set aside is told in plain words', () => {
  const say = (type: string, data: object) => sentence({ tick: 1, type, actorId: 'c1', data } as never, () => 'Fenn');
  expect(say('area_marked', { use: 'homes', why: 'many live in huts' })).toBe('Fenn set ground aside for homes, because many live in huts');
  expect(say('area_lifted', { use: 'square', by: 'many' })).toBe('The ground for the town square is free again: more than half of the town was against it'); expect(say('plan_ended', {})).toBe('No ground is set aside any more');
  expect(say('petitioned', { area: 'homes', title: 'the ground for homes', stance: 'against', text: 'No!' })).toBe('Fenn speaks against "the ground for homes": "No!"');
});
