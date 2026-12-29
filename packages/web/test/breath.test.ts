import { expect, test } from 'vitest';
import { sitsDown } from '../src/art/people';
import { BREATH, breathAt } from '../src/art/breath';

test('nobody sits down in the snow, and whoever sits there when winter comes gets up', () => {
  const who = { status: 'awake', driver: 'routine', doing: 'resting' } as const, long = 1e6;
  expect(sitsDown(who, long, 'clear', false, 'summer')).toBe(true); expect(sitsDown(who, long, 'clear', false, 'autumn')).toBe(true); for (const sat of [true, false]) expect(sitsDown(who, long, 'clear', sat, 'winter')).toBe(false);
});
test('a breath in the cold goes up and out, thins, and is gone before the next', () => {
  const at = (t: number) => breathAt(t), some = Array.from({ length: BREATH }, (_, t) => at(t)); expect(some.at(-1)).toEqual([]); const n = some.filter(p => p.length > 0).length; expect(n / BREATH).toBeGreaterThan(0.2); expect(n / BREATH).toBeLessThan(0.6);
  const early = at(100), late = at(900); expect(early.length).toBeGreaterThan(1); early.forEach((p, i) => { expect(late[i]!.y).toBeLessThan(p.y); expect(late[i]!.x).toBeGreaterThan(p.x); expect(late[i]!.alpha).toBeLessThan(p.alpha); }); expect(at(100 + BREATH)).toEqual(early);
});
