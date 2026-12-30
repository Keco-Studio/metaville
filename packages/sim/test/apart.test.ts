import { expect, test } from 'vitest';
import type { WorldState } from '@metaville/shared';
import { createWorld, footprint, isWalkable, placeFor } from '../src/index';

/** How many rows lie between this and whatever stands straight before or behind it. */
function nearest(s: WorldState, kind: string, at: { x: number; y: number }): number {
  const d = s.rules.buildings[kind]!; let least = Infinity;
  for (const b of Object.values(s.buildings)) { const r = footprint(s.rules, b); if (r.x < at.x + d.w && at.x < r.x + r.w) least = Math.min(least, r.y > at.y ? r.y - at.y - d.h : at.y - r.y - r.h); }
  return least;
}
/** Open grass all round somebody's hut, with nothing else on it. */
function open(): { s: WorldState; id: string; hut: { x: number; y: number; w: number; h: number } } {
  const s = createWorld(3, 11, 'wild'), c = Object.values(s.characters)[0]!; s.nodes = {}; s.creatures = {}; for (const b of Object.values(s.buildings)) if (b.id !== c.homeId) delete s.buildings[b.id];
  c.troubles = { rough_night: 9 }; s.terrain = s.terrain.map(() => 'grass'); s.buildings[c.homeId!]!.pos = { x: 40, y: 40 }; Object.values(s.characters).forEach((x, i) => { x.pos = { x: 2 + i, y: 2 }; x.driver = 'human'; }); return { s, id: c.id, hut: footprint(s.rules, s.buildings[c.homeId!]!) };
}
/** Only this many rows in front of the hut are land. */
function strip(s: WorldState, hut: { x: number; y: number; w: number; h: number }, rows: number): void {
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (x < hut.x - 1 || x > hut.x + hut.w + 1 || y < hut.y - 1 || y >= hut.y + hut.h + rows) s.terrain[y * s.width + x] = 'water';
}
test('people leave room before a door, so that no house hides another', () => {
  const { s, id, hut } = open(); strip(s, hut, 12); const at = placeFor(s, s.characters[id]!, 'house')!; expect(nearest(s, 'house', at)).toBe(4);
});
test('where there is no such place they build closer, rather than not at all', () => {
  const { s, id, hut } = open(); strip(s, hut, 2 + s.rules.buildings.house!.h);
  const at = placeFor(s, s.characters[id]!, 'house'); expect(at).toBeDefined(); expect(isWalkable(s, at!)).toBe(true); expect(nearest(s, 'house', at!)).toBe(2);
});
test('on ground meant for homes nobody builds right against a field, while there is room elsewhere on it', () => {
  const { s, id, hut } = open(), field = { x: hut.x + 10, y: hut.y }; s.nodes.n1 = { id: 'n1', kind: 'field', pos: field, amount: 5, ownerId: id }; s.characters[id]!.troubles = { rough_night: 9 };
  s.plan = { areas: { homes: { x: field.x + 3, y: hut.y - 4, w: 14, h: 14, by: id, why: 'x', against: [] } } }; const at = placeFor(s, s.characters[id]!, 'house')!;
  expect(at.x).toBeGreaterThanOrEqual(field.x + 3); expect(at.x - (field.x + 3) >= 2 || at.y >= field.y + 4 || at.y + 3 <= field.y - 2, JSON.stringify(at)).toBe(true);
});
