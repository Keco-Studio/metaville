import { expect, test } from 'vitest';
import { applyTick, countItem, createItem, createWorld, routinePlan } from '../src/index';

const me = (id: string) => ({ kind: 'character' as const, id });
const town = () => {
  const s = createWorld(1, 10), by = (job: string) => Object.values(s.characters).find(c => c.job === job)!; s.tick = 30_000;
  const c = by('healer'); c.needs = { fed: 90, energy: 90, health: 100 }; c.driver = 'ai';
  const sells = (job: string, item: string, qty: number, unitPrice: number) => { const id = `t${item}`; s.offers[id] = { id, by: by(job).id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 }; createItem(s, { kind: 'offer', id }, item, qty); };
  return { s, c, by, sells };
};
test('by habit, the healer picks herbs in the wild and does not buy them', () => {
  const { s, c, sells } = town(); sells('forager', 'herbs', 9, 2); const p = routinePlan(s, c.id)[0]!;
  expect(p.type).toBe('gather'); expect(s.nodes[(p as { targetId: string }).targetId]!.kind).toBe('herb_patch');
});
test('by habit, the healer brews what they have herbs for, offers even one, and stops at a small stock', () => {
  const { s, c } = town(); createItem(s, me(c.id), 'herbs', 4); expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'craft', recipe: 'medicine' });
  createItem(s, me(c.id), 'medicine', 1); expect(routinePlan(s, c.id)[0]).toMatchObject({ type: 'post_offer', item: 'medicine', qty: 1 });
  const full = town(); full.sells('healer', 'medicine', 4, 10); createItem(full.s, me(full.c.id), 'herbs', 4); expect(['craft', 'gather']).not.toContain(routinePlan(full.s, full.c.id)[0]!.type);
});
test('raw herbs help a little but only medicine cures a cold', () => {
  const { s, c } = town(), eat = (item: string) => { createItem(s, me(c.id), item, 1); applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'eat', item }] }]); for (let i = 0; i < 200 && countItem(s, me(c.id), item) > 0; i++) applyTick(s, []); };
  c.driver = 'human'; c.illUntil = s.tick + 90_000; eat('herbs'); expect(countItem(s, me(c.id), 'herbs')).toBe(0); expect(c.illUntil).toBeDefined(); eat('medicine'); expect(c.illUntil).toBeUndefined();
});
test('by habit, the ill buy medicine and do not chew their herbs', () => {
  const { s, by, sells } = town(), f = by('forager'); f.needs = { fed: 90, energy: 90, health: 80 }; f.illUntil = s.tick + 90_000; createItem(s, me(f.id), 'herbs', 3); sells('healer', 'medicine', 2, 9);
  expect(routinePlan(s, f.id)[0]).toMatchObject({ type: 'take_offer', offerId: 'tmedicine' });
});
