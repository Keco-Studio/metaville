import { expect, test } from 'vitest';
import { applyTick, audit, countItem, createItem, createWorld, destroyItem } from '../src/index';
import { routinePlan } from '../src/routine';
import type { WorldState } from '@metaville/shared';

/** A free town with a market and a healer's house, where medicine has been going for a price, and a fisher with next to nothing. */
function town(price: number, coins = 3): { s: WorldState; id: string } {
  const s = createWorld(3, 11, 'wild'), id = Object.values(s.characters).find(c => c.job === 'fisher')!.id, c = s.characters[id]!, at = c.pos;
  for (const [i, kind] of (['market', 'healer'] as const).entries()) { const b = `b9${i}`; s.buildings[b] = { id: b, kind, pos: { x: at.x + 4 + i * 6, y: at.y + 3 }, ownerId: null, condition: 100 }; }
  s.treasury += c.coins - coins; c.coins = coins; c.needs = { fed: 90, energy: 90, health: 100 };
  for (const n of Object.values(s.nodes)) if (n.kind === 'field' || n.kind === 'fishing_spot') delete s.nodes[n.id]; s.nextId++; // Their own field and trade, and bread from their own grain, would come first.
  destroyItem(s, { kind: 'character', id }, 'grain', countItem(s, { kind: 'character', id }, 'grain'));
  for (let i = 0; i < 6; i++) s.sales.push({ tick: s.tick, item: 'medicine', qty: 1, unitPrice: price });
  return { s, id };
}
test('somebody with next to nothing takes up what sells for far more than it is made of', () => {
  const { s, id } = town(20); createItem(s, { kind: 'character', id }, 'herbs', 2);
  expect(routinePlan(s, id)[0]).toMatchObject({ type: 'craft', recipe: 'medicine' });
  createItem(s, { kind: 'character', id }, 'medicine', 2);
  expect(routinePlan(s, id)[0]).toEqual({ type: 'post_offer', side: 'sell', item: 'medicine', qty: 2, unitPrice: 19 });
});
test('nobody does it for a price that hardly pays for the herbs, nor with enough to live on', () => {
  for (const [price, coins] of [[5, 3], [20, 90]] as const) { const { s, id } = town(price, coins); createItem(s, { kind: 'character', id }, 'herbs', 2); expect(routinePlan(s, id).some(a => a.type === 'craft')).toBe(false); }
});
test('they fetch the herbs themselves, and no coin or thing comes from nowhere', () => {
  const { s, id } = town(20); const plan = routinePlan(s, id)[0]!; expect(plan.type).toBe('gather'); expect(s.nodes[(plan as { targetId: string }).targetId]!.kind).toBe('herb_patch');
  for (let i = 0; i < 3000; i++) applyTick(s, []); expect(audit(s)).toEqual([]);
});
