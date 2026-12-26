import { LOOKS, type Look } from '@metaville/shared';
import { expect, test } from 'vitest';
import { building } from '../src/art/buildings';
import { inventedCreature, inventedPlant } from '../src/art/invented';
import type { Sprite } from '../src/art/pixels';

const painted = (s: Sprite): number => { let n = 0; for (let k = 3; k < s.d.length; k += 4) if (s.d[k]) n++; return n; };
const colours = ['#d04a3c', '#2c8288', '#000000', '#ffffff', 'nonsense'];
const looks = (shapes: readonly string[]): Look[] => [...shapes, 'cube', 'constructor'].flatMap(shape => colours.map((colour, i) => ({ shape, colour, accent: colours[(i + 1) % 5]! })));
const sum = (s: Sprite): string => s.d.join();

test('every shape in every colour paints something, and an unknown shape still does', () => {
  for (const look of looks(LOOKS.species)) { const f = [0, 1].map(n => inventedCreature(look, n)); for (const s of f) expect(painted(s), JSON.stringify(look)).toBeGreaterThan(250); expect([f[0]!.w, f[0]!.h]).toEqual([f[1]!.w, f[1]!.h]); expect(sum(f[0]!)).not.toBe(sum(f[1]!)); }
  for (const look of looks(LOOKS.nodes)) { const f = [0, 1, 2].map(n => inventedPlant(look, n)); for (const s of f) { expect(painted(s), JSON.stringify(look)).toBeGreaterThan(40); expect([s.w, s.h]).toEqual([f[0]!.w, f[0]!.h]); } expect(sum(f[0]!)).not.toBe(sum(f[2]!)); }
});
test('shapes and colours can be told apart', () => {
  expect(new Set(LOOKS.species.map(shape => sum(inventedCreature({ shape, colour: '#d04a3c', accent: '#2c8288' }, 0)))).size).toBe(4); expect(new Set(LOOKS.nodes.map(shape => sum(inventedPlant({ shape, colour: '#d04a3c', accent: '#2c8288' }, 2)))).size).toBe(4);
  expect(sum(inventedCreature({ shape: 'round', colour: '#d04a3c', accent: '#2c8288' }, 0))).not.toBe(sum(inventedCreature({ shape: 'round', colour: '#2c8288', accent: '#d04a3c' }, 0)));
});
test('a building kind nobody has drawn before still has walls, a door and a roof', () => {
  for (const look of looks(LOOKS.buildings)) for (const [w, h] of [[1, 1], [4, 3], [6, 4]] as const) { const b = building('moon_temple', w, h, 3, look); expect(painted(b.sprite), `${JSON.stringify(look)} ${w}x${h}`).toBeGreaterThan(300); if (look.shape !== 'stall' && w >= 4) expect(b.door).toBeDefined(); }
  expect(building('moon_temple', 4, 3, 3).door).toBeDefined();
  const pics = LOOKS.buildings.map(shape => sum(building('x', 4, 3, 3, { shape, colour: '#d04a3c', accent: '#2c8288' }).sprite)); expect(new Set(pics).size).toBe(4);
});
