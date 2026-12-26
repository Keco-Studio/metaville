import { expect, test } from 'vitest';
import { applyTick, countItem, createItem, createWorld, distance, footprint, isWalkable } from '../src/index';

const guest = (away: number, item = 'meal', fed = 50) => {
  const s = createWorld(1, 10), c = Object.values(s.characters)[0]!, r = footprint(s.rules, Object.values(s.buildings).find(b => b.kind === 'inn')!), me = { kind: 'character' as const, id: c.id }, had = countItem(s, me, item);
  let y = r.y + r.h - 1 + away; while (!isWalkable(s, { x: r.x + 1, y })) y++;
  c.pos = { x: r.x + 1, y }; c.driver = 'ai'; c.needs.fed = fed; createItem(s, me, item, 1);
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'eat', item }] }]);
  for (let i = 0; i < 400 && countItem(s, me, item) > had; i++) applyTick(s, []);
  return { left: countItem(s, me, item) - had, from: distance(c.pos, r) };
};
test('a hot meal is eaten at the inn when it is near', () => { expect(guest(5)).toEqual({ left: 0, from: 1 }); });
test('far from the inn, when starving, or with bread in hand, people eat where they are', () => {
  for (const g of [guest(16), guest(5, 'meal', 10), guest(5, 'bread')]) { expect(g.left).toBe(0); expect(g.from).toBeGreaterThan(3); }
});
