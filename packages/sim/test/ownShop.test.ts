import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, bringUpToDate, createWorld, keeperOf, routinePlan } from '../src/index';

/** A quiet morning. A carpenter has a workshop, some way off, with planks for sale in it, and nothing to do. */
function morning(): { s: WorldState; c: Character } {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.nodes = {}; s.offers = {}; s.buildings = {}; s.terrain = s.terrain.map(() => 'grass'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 1e9 };
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.coins = 200; x.relationships = {}; x.needs = { fed: 100, energy: 100, health: 100 }; x.pos = { x: 5, y: 5 }; x.homeId = null; }
  s.buildings.h1 = { id: 'h1', kind: 'hut', pos: { x: 40, y: 40 }, ownerId: c.id, condition: 100 }; s.buildings.w1 = { id: 'w1', kind: 'workshop', pos: { x: 52, y: 40 }, ownerId: c.id, condition: 100 };
  c.homeId = 'h1'; c.job = 'carpenter'; c.pos = { x: 47, y: 48 }; c.driver = 'routine'; c.items = [];
  s.offers.o1 = { id: 'o1', by: c.id, side: 'sell', item: 'plank', qty: 11, unitPrice: 2, postedTick: s.tick, untilTick: s.tick + 72000, shop: 'w1', items: [{ item: 'plank', qty: 11, bornDay: 1, wear: 0 }], coins: 0 } as never; return { s, c };
}
const open = (t: ReturnType<typeof morning>, n = 12000): number => { let k = 0; for (let i = 0; i < n; i++) { t.c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(t.s, []); if (keeperOf(t.s, t.s.buildings.w1!)) k++; } return k / n; };

test('whoever has goods in a shop of their own and nothing to do is in the shop, not in the grass', () => {
  const t = morning(), was = audit(t.s); expect(open(t)).toBeGreaterThan(0.4); expect(audit(t.s)).toEqual(was);
  const old = morning(); delete old.s.minds; expect(open(old)).toBe(0); bringUpToDate(old.s); expect(old.s.minds).toBe(true);
});
test('nobody minds a shop with nothing in it, at night, or while they are ill', () => {
  const minds = (t: ReturnType<typeof morning>): boolean => { for (let i = 0; i < 200; i++) { t.s.rng = { s: i * 7919 + 1 }; if (routinePlan(t.s, t.c.id).some(a => a.type === 'wait' && a.shopId === 'w1')) return true; } return false; };
  expect(minds(morning())).toBe(true); const bare = morning(); bare.s.offers = {}; expect(minds(bare)).toBe(false);
  const late = morning(); late.s.tick += 12 * 3000; expect(minds(late)).toBe(false); const ill = morning(); ill.c.illUntil = ill.s.tick + 9000; expect(minds(ill)).toBe(false);
});
test('a farmer with grain left on sale takes some of that back before they cut more', () => {
  const t = morning(); t.c.job = 'farmer'; t.s.buildings = { h1: t.s.buildings.h1!, m1: { id: 'm1', kind: 'market', pos: { x: 52, y: 40 }, ownerId: null, condition: 100 } }; t.s.offers.o1 = { ...t.s.offers.o1!, item: 'grain', items: [{ item: 'grain', qty: 100, bornDay: 1, wear: 0 }], qty: 100, unitPrice: 1, shop: 'm1' };
  t.s.nodes.f1 = { id: 'f1', kind: 'field', pos: { x: 44, y: 48 }, amount: 20, ownerId: t.c.id };
  expect(routinePlan(t.s, t.c.id)[0]).toMatchObject({ type: 'take_offer', offerId: 'o1', qty: 4 }); delete t.s.minds; expect(routinePlan(t.s, t.c.id)[0]).toMatchObject({ type: 'gather', targetId: 'f1' });
  t.s.minds = true; t.s.offers = {}; expect(routinePlan(t.s, t.c.id)[0]).toMatchObject({ type: 'gather', targetId: 'f1' });
});
