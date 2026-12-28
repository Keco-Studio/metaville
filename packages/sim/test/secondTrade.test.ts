import { applyTick, countItem, createItem, createWorld, routinePlan } from '../src/index';
import type { Character } from '@metaville/shared';
import { expect, test } from 'vitest';

/** A forager with nothing to do of their own, a market, and a woodcutter who asks this much for plenty of wood. */
function dear(price: number, coins: number, land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), c = all.find(x => x.job === 'forager')!, b = all.find(x => x.job === 'woodcutter')!; s.creatures = {}; s.tick = 9 * 3000;
  for (const x of all) { x.items = []; x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; } s.offers = {}; for (const id in s.nodes) if (s.nodes[id]!.ownerId === c.id) delete s.nodes[id];
  if (land === 'wild') s.buildings.b900 = { ...Object.values(s.buildings)[0]!, id: 'b900', kind: 'market', ownerId: null, pos: { x: 47, y: 47 }, condition: 100 }; for (const x of Object.values(s.buildings)) x.condition = 100;
  s.ledger.coins += coins - c.coins; c.coins = coins; createItem(s, { kind: 'character', id: c.id }, 'tool', 1); createItem(s, { kind: 'character', id: c.id }, 'wood', 1); c.driver = 'routine'; c.job = 'idler';
  s.offers.o900 = { id: 'o900', by: b.id, side: 'sell', item: 'wood', qty: 12, unitPrice: price, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(s, { kind: 'offer', id: 'o900' }, 'wood', 12); s.sales = [1, 2, 3].map(() => ({ tick: s.tick - 10, item: 'wood', qty: 2, unitPrice: price })) as never;
  return { s, c, all, goes: () => { const a = routinePlan(s, c.id)[0]!; return a.type === 'gather' && s.nodes[a.targetId]!.kind === 'tree'; } };
}
// Wood went from 3 coins to 10, the woodcutter had 465, and those with 15 stood beside the trees.
test('whoever has little and time to spare gathers what has become dear, and asks less for it', () => {
  const t = dear(9, 40); expect(t.goes()).toBe(true); createItem(t.s, { kind: 'character', id: t.c.id }, 'wood', 6);
  expect(routinePlan(t.s, t.c.id)[0]).toEqual({ type: 'post_offer', side: 'sell', item: 'wood', qty: 6, unitPrice: 8 });
});
test('not at a usual price, nor with a full purse, nor hurt, nor where enough others are at it, nor in old towns', () => {
  expect(dear(3, 40).goes()).toBe(false); expect(dear(9, 150).goes()).toBe(false); expect(dear(9, 40, 'settled').goes()).toBe(false); const h = dear(9, 40); h.c.hurtUntil = h.s.tick + 90_000; expect(h.goes()).toBe(false);
  const t = dear(9, 40), tree = Object.values(t.s.nodes).find(n => n.kind === 'tree')!, others = t.all.filter((x: Character) => x !== t.c && x.job !== 'woodcutter'); others[0]!.plan = [{ type: 'gather', targetId: tree.id }]; expect(t.goes()).toBe(true); others[1]!.plan = [{ type: 'gather', targetId: tree.id }]; expect(t.goes()).toBe(false);
});
test('left alone, they earn by it, and the price comes down', () => {
  const t = dear(9, 40); for (let i = 0; i < 30_000; i++) { t.c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(t.s, []); } const mine = Object.values(t.s.offers).filter(o => o.by === t.c.id && o.item === 'wood'); expect(mine).toHaveLength(1); expect(mine[0]!.unitPrice).toBe(8); expect(countItem(t.s, { kind: 'offer', id: mine[0]!.id }, 'wood')).toBeGreaterThan(3);
});
