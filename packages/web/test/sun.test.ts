import { expect, test } from 'vitest';
import { sunAt } from '../src/sun';

test('shade swings from left to right through the day, shortest at noon, and the moon does the same at night', () => {
  const [dawn, morning, noon, evening] = [6.5, 9, 12.75, 18.5].map(sunAt); expect(dawn!.x).toBeLessThan(morning!.x); expect(morning!.x).toBeLessThan(-0.2); expect(Math.abs(noon!.x)).toBeLessThan(0.05); expect(evening!.x).toBeGreaterThan(0.8);
  for (const h of [22, 0, 2, 4]) expect(sunAt(h)).toMatchObject({ moon: true }); expect(sunAt(22).x).toBeLessThan(0); expect(sunAt(3.5).x).toBeGreaterThan(0); for (const h of [23, 0.5, 2]) expect(sunAt(h).strength).toBeGreaterThan(0.3);
});
test('it never jumps: where sun and moon change over there is no shade', () => {
  for (let h = 0; h < 24; h += 0.02) { const a = sunAt(h), b = sunAt(h + 0.02); expect(Math.abs(a.strength - b.strength)).toBeLessThan(0.05); if (a.moon === b.moon) expect(Math.abs(a.x - b.x)).toBeLessThan(0.08); else expect(Math.max(a.strength, b.strength)).toBeLessThan(0.03); }
});
