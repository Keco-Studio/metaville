import { expect, test } from 'vitest';
import { chicken } from '../src/art/nature';
import { roost } from '../src/pets';

test('chickens go to roost when the lamps are lit and stay there till morning', () => {
  const p = { at: { x: 5, y: 5 }, to: { x: 9, y: 5 }, home: { x: 4, y: 6 }, wait: 0 };
  expect(roost(p, 0.1, 1)).toBe(false); expect(p.to).toEqual({ x: 9, y: 5 });
  expect(roost(p, 0.9, 1)).toBe(false); expect(p.to).toEqual({ x: 4.6, y: 6 });
  p.at = { x: 4.6, y: 6 }; expect(roost(p, 0.9, 1)).toBe(true); expect(roost(p, 0.1, 1)).toBe(false);
});
test('a sleeping chicken is drawn differently, sitting down', () => expect(chicken(3)).not.toEqual(chicken(0)));
