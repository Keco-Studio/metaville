import { createItem, createWorld, countItem } from '@metaville/sim';
import { expect, test } from 'vitest';
import { observe } from '../src/observe';
import { pointless } from '../src/sense';

test('whoever stands by a vein is told that stone can be broken out of it, but only while no rock near them has any', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.nodes = { v1: { id: 'v1', kind: 'ore_vein', pos: { x: c.pos.x + 2, y: c.pos.y }, amount: 9, ownerId: null }, r1: { id: 'r1', kind: 'rock', pos: { x: c.pos.x - 2, y: c.pos.y }, amount: 0, ownerId: null } };
  const me = { kind: 'character' as const, id: c.id }, says = (): string => observe(s, c.id, { days: [], notes: [], recent: [] }), line = '{"type":"gather","targetId":"v1","stone":true}'; if (countItem(s, me, 'tool') === 0) createItem(s, me, 'tool', 1);
  expect(says()).toContain(line); s.nodes.r1!.amount = 3; expect(says()).not.toContain(line); s.nodes.r1!.amount = 0; s.nodes.v1!.amount = 0; expect(says()).not.toContain(line); s.nodes.v1!.amount = 9; delete s.quarries; expect(says()).not.toContain(line);
});
/** Somebody with a tool beside a vein, and nothing else to gather from. */
function by(): { s: ReturnType<typeof createWorld>; c: ReturnType<typeof createWorld>['characters'][string]; give: (item: string, n: number) => void; says: () => string } {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, me = { kind: 'character' as const, id: c.id }; s.creatures = {}; s.nodes = { v1: { id: 'v1', kind: 'ore_vein', pos: { x: c.pos.x + 1, y: c.pos.y }, amount: 16, ownerId: null } };
  if (countItem(s, me, 'tool') === 0) createItem(s, me, 'tool', 1); return { s, c, give: (item, n) => createItem(s, me, item, n), says: () => observe(s, c.id, { days: [], notes: [], recent: [] }) };
}
const stone = { type: 'gather', targetId: 'v1', stone: true } as const, ore = { type: 'gather', targetId: 'v1' } as const, line = JSON.stringify(stone);
test('whether they have enough is asked about what they would really get', () => {
  const a = by(); a.give('ore', 40); expect(pointless(a.s, a.c, stone)).toBeNull(); expect(pointless(a.s, a.c, ore)).toContain('40 ore'); const b = by(); b.give('stone', 40); expect(pointless(b.s, b.c, stone)).toContain('stone'); expect(pointless(b.s, b.c, ore)).toBeNull();
});
test('a rock that is not theirs to use, or is far away, does not hide the vein, and one they can use nearby does', () => {
  const rock = (dx: number, ownerId: string | null, amount = 9): string => { const t = by(), other = Object.values(t.s.characters)[1]!.id; t.s.nodes.r1 = { id: 'r1', kind: 'rock', pos: { x: t.c.pos.x > 60 ? t.c.pos.x - dx : t.c.pos.x + dx, y: t.c.pos.y + 1 }, amount, ownerId: ownerId && other }; return t.says(); };
  expect(rock(1, 'x')).toContain(line); expect(rock(45, null)).toContain(line); expect(rock(1, null, 0)).toContain(line); expect(rock(2, null)).not.toContain(line);
});
test('looking about costs a few looks at the land, however much grows on it, and none for quarries where there are none', () => {
  const looks = (flag: boolean): number => { const s = createWorld(7, 11, 'wild'); if (!flag) delete s.quarries; let n = 0; s.nodes = new Proxy(s.nodes, { ownKeys: x => { n++; return Reflect.ownKeys(x); } }); observe(s, Object.keys(s.characters)[0]!, { days: [], notes: [], recent: [] }); return n; };
  expect(looks(true)).toBeLessThan(40); expect(looks(true) - looks(false)).toBeLessThan(5);
});
