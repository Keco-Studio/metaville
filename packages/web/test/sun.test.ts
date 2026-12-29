import { expect, test } from 'vitest';
import { facesOf, hull, lay, shadeOf, sunAt, within, type Point } from '../src/sun';

test('shade swings from left to right through the day, shortest at noon, and the moon does the same at night', () => {
  const [dawn, morning, noon, evening] = [6.5, 9, 12.75, 18.5].map(sunAt); expect(dawn!.x).toBeLessThan(morning!.x); expect(morning!.x).toBeLessThan(-0.2); expect(Math.abs(noon!.x)).toBeLessThan(0.05); expect(evening!.x).toBeGreaterThan(0.8);
  for (const h of [22, 0, 2, 4]) expect(sunAt(h)).toMatchObject({ moon: true }); expect(sunAt(22).x).toBeLessThan(0); expect(sunAt(3.5).x).toBeGreaterThan(0); for (const h of [23, 0.5, 2]) expect(sunAt(h).strength).toBeGreaterThan(0.3);
});
test('it never jumps: where sun and moon change over there is no shade', () => {
  for (let h = 0; h < 24; h += 0.02) { const a = sunAt(h), b = sunAt(h + 0.02); expect(Math.abs(a.strength - b.strength)).toBeLessThan(0.05); if (a.moon === b.moon) expect(Math.abs(a.x - b.x)).toBeLessThan(0.08); else expect(Math.max(a.strength, b.strength)).toBeLessThan(0.03); }
});
test('a sheared picture is made of a turn, a stretch and a turn', () => {
  for (const [ax, ay, bx, by] of [[1, 0, 1.4, -0.3], [1, 0, -0.8, -0.4], [0.5, 0.4, -0.9, 0.2]] as const) {
    const { turn, w, h, first } = lay(ax, ay, bx, by), go = (x: number, y: number): Point => { const u = (x * Math.cos(first) - y * Math.sin(first)) * w, v = (x * Math.sin(first) + y * Math.cos(first)) * h; return [u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn)]; };
    const [x, y] = go(1, 0), [X, Y] = go(0, 1); expect([x, y, X, Y].map(n => +n.toFixed(5) + 0)).toEqual([ax, ay, bx, by].map(n => n + 0));
  }
});
test('a house throws its shade away from the sun, longer when that is low, with its chimney on top', () => {
  const house = { W: 100, D: 80, tall: 60, ridge: 40, over: 8, chimney: { x: 14, y: 40, w: 14, d: 10, top: 115 } }, wide = (h: number): [number, number] => { const all = shadeOf(house, sunAt(h), 0.37, 0.65).flat().map(p => p[0]); return [Math.min(...all), Math.max(...all)]; };
  expect(wide(7)[0]).toBeLessThan(wide(12)[0] - 40); expect(wide(19)[1]).toBeGreaterThan(wide(12)[1] + 40); expect(shadeOf(house, sunAt(9), 0.37, 0.65)).toHaveLength(2);
});
test('a place is in the shade or out of it', () => { const square = hull([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5]]); expect(square).toHaveLength(4); expect(within(square, 5, 5)).toBe(true); expect(within(square, 11, 5)).toBe(false); });
test('the end wall is in shade in the morning and lit in the evening', () => { expect(facesOf(sunAt(7)).end).toBeLessThan(-0.5); expect(facesOf(sunAt(18.5)).end).toBeGreaterThan(0.5); });
