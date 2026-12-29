import { AREA_USES } from '@metaville/shared';
import { expect, test } from 'vitest';
import { post, site, stockOf } from '../src/art/sites';
import { sentence } from '../src/panel';

test('ground that is set aside is told in plain words', () => {
  const say = (type: string, data: object) => sentence({ tick: 1, type, actorId: 'c1', data } as never, () => 'Fenn');
  expect(say('area_marked', { use: 'homes', why: 'many live in huts' })).toBe('Fenn set ground aside for homes, because many live in huts');
  expect(say('area_lifted', { use: 'square', by: 'many' })).toBe('The ground for the town square is free again: more than half of the town was against it'); expect(say('plan_ended', {})).toBe('No ground is set aside any more');
  expect(say('petitioned', { area: 'homes', title: 'the ground for homes', stance: 'against', text: 'No!' })).toBe('Fenn speaks against "the ground for homes": "No!"');
});
test('the posts of each use can be told apart', () => { const looks = AREA_USES.map(u => post(u, true).d.join()); expect(new Set(looks).size).toBe(4); expect(post('homes', false).h).toBeLessThan(post('homes', true).h); });

test('beside a building site lies only what has been brought', () => {
  const grey = (stock: { stone: boolean; wood: boolean }, step = 0): number => { const { sprite: p } = site('house', 4, 3, step, 28, stock); let n = 0; for (let i = 0; i < p.d.length; i += 4) if (p.d[i + 3]) n++; return n; };
  const none = grey(stockOf({})), stone = grey(stockOf({ stone: 1 })), wood = grey(stockOf({ plank: 1 })), both = grey(stockOf({ plank: 2, stone: 1 }));
  // Grain is no wood.
  expect(stockOf({ grain: 2 })).toEqual({ stone: false, wood: false }); expect(grey(stockOf({ grain: 2 }))).toBe(none); expect(stockOf({ wood: 1, grain: 2 })).toEqual({ stone: false, wood: true });
  expect(stockOf({ stone: 0 })).toEqual({ stone: false, wood: false }); expect(stone).toBeGreaterThan(none); expect(wood).toBeGreaterThan(none); expect(both).toBeGreaterThan(Math.max(stone, wood)); expect(grey(stockOf({ stone: 1 }), 2)).toBeGreaterThan(grey(stockOf({}), 2));
});
