import { expect, test } from 'vitest';
import { applyTick, countItem, createItem, createWorld, routinePlan } from '../src/index';

const me = (id: string) => ({ kind: 'character' as const, id });
const fishing = (tool: boolean) => {
  const s = createWorld(1, 10), c = Object.values(s.characters).find(x => x.job === 'fisher')!, n = Object.values(s.nodes).find(x => x.kind === 'berry_bush' && x.amount > 5)!;
  c.driver = 'ai'; c.pos = { ...n.pos }; if (tool) createItem(s, me(c.id), 'tool', 1);
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'gather', targetId: n.id }] }]);
  let ticks = 0; while (countItem(s, me(c.id), 'berries') === 0 && ticks < 500) { applyTick(s, []); ticks++; } return { ticks, wear: c.items.find(k => k.item === 'tool')?.wear };
};
test('a tool makes any gathering faster, and wears', () => { const bare = fishing(false), with_ = fishing(true); expect(with_.ticks).toBeLessThan(bare.ticks * 0.7); expect(bare.ticks).toBeGreaterThan(90); expect(with_.wear).toBe(1); });
test('by habit, a gatherer with money to spare buys a tool at a fair price', () => {
  const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!, c = by('fisher'); s.tick = 30_000; c.needs = { fed: 90, energy: 90, health: 100 };
  s.offers.t1 = { id: 't1', by: by('carpenter').id, side: 'sell', item: 'tool', qty: 1, unitPrice: 15, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 }; createItem(s, { kind: 'offer', id: 't1' }, 'tool', 1);
  expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'take_offer', offerId: 't1' }); s.offers.t1.unitPrice = 45; expect(routinePlan(s, c.id)[0]).not.toMatchObject({ type: 'take_offer' });
  s.offers.t1.unitPrice = 15; c.coins = 30; expect(routinePlan(s, c.id)[0]).not.toMatchObject({ type: 'take_offer' });
});
