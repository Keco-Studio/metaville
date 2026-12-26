import { expect, test } from 'vitest';
import { shapeOf } from '../src/chart';

const o = { w: 200, h: 60, label: 'Bread', unit: 'coins' };
test('a gap breaks the line, and a lone point is a dot', () => { const s = shapeOf([{ x: 0, y: 2 }, { x: 1, y: 4 }, { x: 2, y: null }, { x: 3, y: 3 }, { x: 4, y: null }, { x: 5, y: 3 }, { x: 6, y: 4 }], o); expect(s.lines).toHaveLength(2); expect(s.dots).toHaveLength(1); });
test('everything stays inside, whatever the numbers', () => { for (const ys of [[5, 5, 5], [0, 0], [1, 1e6], [3], [0.001, 0.002]]) { const s = shapeOf(ys.map((y, x) => ({ x, y })), o), at = [...s.lines.flat(), ...s.dots]; expect(at.length).toBeGreaterThan(0); for (const [x, y] of at) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(200); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(60); expect(Number.isFinite(x + y)).toBe(true); } } });
test('it can be read without seeing it', () => { expect(shapeOf([{ x: 0, y: 2 }, { x: 1, y: 6 }, { x: 2, y: 4 }], o).text).toBe('Bread: 4 coins now, between 2 and 6'); expect(shapeOf([{ x: 0, y: null }], o).text).toBe('Bread: nothing yet'); expect(shapeOf([{ x: 0, y: 4 }], o).text).toBe('Bread: 4 coins'); });
test('the higher price is drawn higher', () => { const [[a, b]] = shapeOf([{ x: 0, y: 2 }, { x: 1, y: 6 }], o).lines as [[number, number][]]; expect(b![1]).toBeLessThan(a![1]); });
