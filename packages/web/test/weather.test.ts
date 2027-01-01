import { unlit } from '../src/light';
import { WEATHERS, DISASTERS } from '@metaville/shared';
import { expect, test } from 'vitest';
import { burning, hazeOf, marksOf, fallOf, climateText } from '../src/weather';

test('rain and snow fall, and with reduced motion nothing does', () => {
  for (const w of WEATHERS) { expect(fallOf(w, true).n).toBe(0); expect(fallOf(w, false).n > 0).toBe(['rain', 'storm', 'snow'].includes(w)); expect(climateText(w, 'autumn')).toMatch(/^Autumn, \w/); }
  expect(new Set(WEATHERS.map(w => hazeOf(w, 'summer'))).size).toBe(5); expect(hazeOf('clear', 'summer')).toBe(0xffffff); expect(fallOf('storm', false).n).toBeGreaterThan(fallOf('rain', false).n);
});
test('a struck disaster leaves something to see', () => {
  const w = { width: 40, height: 40, terrain: Array.from({ length: 1600 }, (_, i) => (i % 40 < 5 ? 'water' as const : 'grass' as const)), sizes: { house: { w: 4, h: 3 } }, buildings: [{ id: 'b1', kind: 'house', pos: { x: 10, y: 10 }, ownerId: null, condition: 60 }], nodes: [{ id: 'n1', kind: 'field', pos: { x: 20, y: 20 }, amount: 3, ownerId: null }, { id: 'n2', kind: 'tree', pos: { x: 30, y: 30 }, amount: 0, ownerId: null }] };
  for (const kind of DISASTERS) { const marks = marksOf(kind, w); expect(marks.length, kind).toBeGreaterThan(0); expect(marksOf(kind, w)).toEqual(marks); for (const m of marks) { expect(w.terrain[Math.floor(m.y) * 40 + Math.floor(m.x)], kind).toBe('grass'); } }
});
test('trees burn for half an hour after a wildfire, unless it is wet', () => {
  expect(burning(0, 'clear')).toBe(true); expect(burning(1400, 'drought')).toBe(true); expect(burning(1600, 'clear')).toBe(false); expect(burning(10, 'rain')).toBe(false); expect(burning(10, 'storm')).toBe(false); expect(burning(10, 'snow')).toBe(false);
});
test('late at night a window is lit only where somebody is up', () => {
  const all = ['inn', 'mill', 'home', 'forge'], people = [{ indoors: 'home', status: 'asleep' }, { indoors: 'forge', status: 'awake' }, { status: 'awake' }] as const;
  expect([...unlit(1, all, people)].sort()).toEqual(['home', 'inn', 'mill']); expect([...unlit(23, all, people)].sort()).toEqual(['home', 'inn', 'mill']); expect([...unlit(20, all, people)]).toEqual(['home']); expect([...unlit(6, all, people)]).toEqual(['home']);
});
