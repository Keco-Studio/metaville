import { unlit } from '../src/light';
import { SEASONS, WEATHERS, DISASTERS, type Terrain } from '@metaville/shared';
import { expect, test } from 'vitest';
import { building } from '../src/art/buildings';
import { Land } from '../src/art/ground';
import { tree } from '../src/art/nature';
import type { Sprite } from '../src/art/pixels';
import { seasoned } from '../src/art/season';
import { burning, hazeOf, marksOf, paintMark, fallOf, climateText } from '../src/weather';

type Pixels = { d: Uint8ClampedArray };
const lum = ({ d }: Pixels, from = 0, to = d.length): number => { let n = 0, sum = 0; for (let k = from; k < to; k += 4) if (d[k + 3]) { n++; sum += d[k]! + d[k + 1]! + d[k + 2]!; } return sum / n / 3; };
const mean = ({ d }: Pixels): number[] => [0, 1, 2].map(c => { let n = 0, sum = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3]) { n++; sum += d[k + c]!; } return sum / n; });
const shape = ({ d }: Pixels): string => { let s = ''; for (let k = 3; k < d.length; k += 4) s += d[k] ? 1 : 0; return s; };
const land = (t: Terrain, season: (typeof SEASONS)[number]) => ({ d: new Land(Array.from({ length: 400 }, () => t), 20, 20).chunk(1, 1, season) });

test('each season paints different leaves and grass, and summer is the art as it was', () => {
  const summer = tree(3), looks = SEASONS.map(s => seasoned(tree(3), s, 3)); expect(new Set(looks.map(s => s.d.join())).size).toBe(4); expect(seasoned(tree(3), 'summer', 3).d).toEqual(summer.d); for (const s of looks) expect(shape(s)).toBe(shape(summer));
  const grass = SEASONS.map(s => land('grass', s)); expect(new Set(grass.map(g => g.d.join())).size).toBe(4); const [r, g] = mean(looks[SEASONS.indexOf('autumn')]!); expect(r).toBeGreaterThan(g!); const [r2, g2] = mean(summer); expect(g2).toBeGreaterThan(r2!);
});
test('winter whitens the ground and the roofs, but not the walls', () => {
  expect(lum(land('grass', 'winter'))).toBeGreaterThan(195); expect(lum(land('grass', 'winter'))).toBeGreaterThan(lum(land('grass', 'summer')) + 50); expect(lum(land('path', 'winter'))).toBeGreaterThan(lum(land('path', 'summer')));
  const [a, b] = (['summer', 'winter'] as const).map(s => building('house', 4, 3, 0, undefined, s).sprite) as [Sprite, Sprite], row = a.w * 4, top = Math.floor(a.h * 0.45) * row; expect(lum(b, 0, top)).toBeGreaterThan(lum(a, 0, top) + 40); expect([b.w, b.h]).toEqual([a.w, a.h]); const low = Math.floor(a.h * 0.8) * row; expect(Math.abs(lum(b, low) - lum(a, low))).toBeLessThan(12);
});
test('rain and snow fall, and with reduced motion nothing does', () => {
  for (const w of WEATHERS) { expect(fallOf(w, true).n).toBe(0); expect(fallOf(w, false).n > 0).toBe(['rain', 'storm', 'snow'].includes(w)); expect(climateText(w, 'autumn')).toMatch(/^Autumn, \w/); }
  expect(new Set(WEATHERS.map(w => hazeOf(w, 'summer'))).size).toBe(5); expect(hazeOf('clear', 'summer')).toBe(0xffffff); expect(fallOf('storm', false).n).toBeGreaterThan(fallOf('rain', false).n);
});
test('a struck disaster leaves something to see', () => {
  const w = { width: 40, height: 40, terrain: Array.from({ length: 1600 }, (_, i) => (i % 40 < 5 ? 'water' as const : 'grass' as const)), sizes: { house: { w: 4, h: 3 } }, buildings: [{ id: 'b1', kind: 'house', pos: { x: 10, y: 10 }, ownerId: null, condition: 60 }], nodes: [{ id: 'n1', kind: 'field', pos: { x: 20, y: 20 }, amount: 3, ownerId: null }, { id: 'n2', kind: 'tree', pos: { x: 30, y: 30 }, amount: 0, ownerId: null }] };
  for (const kind of DISASTERS) { const marks = marksOf(kind, w); expect(marks.length, kind).toBeGreaterThan(0); expect(marksOf(kind, w)).toEqual(marks); for (const m of marks) { expect(w.terrain[Math.floor(m.y) * 40 + Math.floor(m.x)], kind).toBe('grass'); expect(paintMark(kind, m.v).d.some((x, i) => i % 4 === 3 && x > 0)).toBe(true); } }
});
test('in winter nothing blooms on the walls or in the tubs', () => {
  const rosy = ({ d }: Pixels): number => { let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3] && d[k]! > 200 && d[k + 2]! > 120 && d[k + 2]! >= d[k + 1]! && d[k + 1]! < 175 && d[k]! - d[k + 1]! > 60) n++; return n; };
  const all = [['healer', undefined], ['inn', undefined], ['bakery', undefined], ['house', 'healer'], ['house', 'farmer'], ['house', 'forager']] as const;
  let summer = 0; for (const [kind, trade] of all) for (const seed of [1, 2, 3]) { summer += rosy(building(kind, 4, 3, seed, undefined, 'summer', trade).sprite); expect(rosy(building(kind, 4, 3, seed, undefined, 'winter', trade).sprite), `${kind} ${trade} ${seed}`).toBe(0); }
  expect(summer).toBeGreaterThan(500);
});
test('trees burn for half an hour after a wildfire, unless it is wet', () => {
  expect(burning(0, 'clear')).toBe(true); expect(burning(1400, 'drought')).toBe(true); expect(burning(1600, 'clear')).toBe(false); expect(burning(10, 'rain')).toBe(false); expect(burning(10, 'storm')).toBe(false); expect(burning(10, 'snow')).toBe(false);
});
test('in winter the window boxes are white on the shaded walls too', () => {
  const green = ({ d }: Pixels): number => { let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3] && d[k + 1]! > d[k]! + 25 && d[k + 1]! > d[k + 2]! + 25) n++; return n; };
  // The inn has neither green doors nor green paint.
  for (const seed of [1, 2, 3]) { expect(green(building('inn', 5, 3, seed).sprite)).toBeGreaterThan(300); expect(green(building('inn', 5, 3, seed, undefined, 'winter').sprite)).toBeLessThan(40); }
});
test('late at night a window is lit only where somebody is up', () => {
  const all = ['inn', 'mill', 'home', 'forge'], people = [{ indoors: 'home', status: 'asleep' }, { indoors: 'forge', status: 'awake' }, { status: 'awake' }] as const;
  expect([...unlit(1, all, people)].sort()).toEqual(['home', 'inn', 'mill']); expect([...unlit(23, all, people)].sort()).toEqual(['home', 'inn', 'mill']); expect([...unlit(20, all, people)]).toEqual(['home']); expect([...unlit(6, all, people)]).toEqual(['home']);
});
