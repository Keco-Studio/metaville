import { expect, test } from 'vitest';
import { applyTick, audit, countItem, createItem, createWorld, destroyItem } from '../src/index';
import { routinePlan } from '../src/routine';
import type { WorldState } from '@metaville/shared';

/** A free town with a market and a healer's house, where medicine has been going for a price, and a fisher with next to nothing. */
function town(price: number, coins = 3): { s: WorldState; id: string } {
  const s = createWorld(3, 11, 'wild'); delete s.selves; const id = Object.values(s.characters).find(c => c.job === 'fisher')!.id, c = s.characters[id]!, at = c.pos;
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
  const work: string[] = [];
  // A beast that wounds them would have them take the first one themselves.
  s.creatures = {};
  // Whoever makes it for a living has none on sale: they would wait until that one is gone.
  for (const c of Object.values(s.characters)) if (c.job === 'healer') c.driver = 'human';
  for (let i = 0; i < 24000 && !work.includes('offer_posted'); i++) {
    for (const e of applyTick(s, [])) if (e.actorId === id && e.data.item === 'medicine') work.push(e.type);
  }
  expect(work).toEqual(['item_crafted', 'item_crafted', 'offer_posted']);
  expect(audit(s)).toEqual([]);
});

test('a sideline needs a usable workshop and enough coins for both making and selling', () => {
  for (const blocked of ['workshop', 'craft', 'post_offer'] as const) {
    const { s, id } = town(20); createItem(s, { kind: 'character', id }, 'herbs', 2);
    if (blocked === 'workshop') s.buildings.b91!.condition = 0;
    else s.rules = { ...s.rules, actions: { ...s.rules.actions, [blocked]: { ...s.rules.actions[blocked], coins: 4 } } };
    expect(routinePlan(s, id)).not.toContainEqual({ type: 'craft', recipe: 'medicine', targetId: 'b91' });
  }
});
