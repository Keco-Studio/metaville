import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { createItem, createWorld } from '@metaville/sim';
import { observe } from '../src/observe';
import { readPlans, readReply } from '../src/reply';

const world = (): { s: WorldState; me: Character; o: Character; have(item: string, n: number): void } => {
  const s = createWorld(1, 11), all = Object.values(s.characters), me = all.find(c => c.job === 'miller')!, o = all.find(c => c.job === 'baker')!;
  me.items = []; me.coins = 60; o.coins = 60; for (const id in s.offers) delete s.offers[id];
  return { s, me, o, have: (item, n) => { createItem(s, { kind: 'character', id: me.id }, item, n); } };
};
const sale = (s: WorldState, by: string, item: string): object => { s.offers.o900 = { id: 'o900', by, side: 'sell', item, qty: 9, unitPrice: 1, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90000 }; return { type: 'take_offer', offerId: 'o900', qty: 9 }; };
const empty = { days: [], notes: [], recent: [] };
const none = { item: null, qty: 0, coins: 0 }, rest = { type: 'wait', ticks: 50 };

// Tobin had 83 berries up for sale that nobody bought, and paid nineteen coins for nineteen more.
test('nobody pays for more of what they have a heap of', () => {
  const { s, me, o, have } = world(), take = sale(s, o.id, 'berries'), read = (...actions: object[]) => readReply(s, me.id, JSON.stringify({ thought: 'x', actions }));
  const ways = [take, { type: 'post_offer', side: 'buy', item: 'berries', qty: 5, unitPrice: 1 }, { type: 'trade', targetId: o.id, give: { ...none, coins: 5 }, want: { item: 'berries', qty: 5, coins: 0 } }, { type: 'trade', accept: 'p900' }];
  s.proposals.p900 = { id: 'p900', kind: 'trade', from: o.id, to: me.id, give: { item: 'berries', qty: 5, coins: 0 }, want: { ...none, coins: 5 }, items: [], coins: 0, expiresTick: s.tick + 900 };
  have('berries', 39); for (const w of ways) expect(read(w), JSON.stringify(w)).toMatchObject({ ok: true });
  have('berries', 44); for (const w of ways) {
    expect(read(w), JSON.stringify(w)).toMatchObject({ ok: false, why: 'You have 83 berries already. Do something else than buy more.' }); expect(read(w, rest)).toMatchObject({ ok: true, actions: [rest] });
    expect(readPlans(s, me.id, JSON.stringify({ plans: [{ thought: 'x', actions: [w] }, { thought: 'x', actions: [rest] }] }))).toMatchObject({ ok: true, plans: [{ actions: [rest] }] });
  }
  const seen = observe(s, me.id, empty).split('\n').filter(l => l.includes('o900')); expect(seen.length).toBeGreaterThan(0); expect(seen.some(l => l.includes('you have plenty'))).toBe(true);
  // Selling it and taking their own back are all as before.
  s.offers.o901 = { ...s.offers.o900!, id: 'o901', by: me.id }; for (const w of [{ type: 'post_offer', side: 'sell', item: 'berries', qty: 5, unitPrice: 1 }, { type: 'take_offer', offerId: 'o901', qty: 9 }]) expect(read(w), JSON.stringify(w)).toMatchObject({ ok: true });
});
test('what is made is enough at a dozen, and what their own trade uses only when it makes that much', () => {
  const { s, me, o, have } = world(), read = (a: object) => readReply(s, me.id, JSON.stringify({ thought: 'x', actions: [a] }));
  have('bread', 12); expect(read(sale(s, o.id, 'bread'))).toMatchObject({ ok: false, why: expect.stringContaining('12 bread already') });
  const r = s.rules.recipes.flour!, full = Math.ceil(12 / r.qty) * r.in.grain!; have('grain', full - 1); expect(read(sale(s, o.id, 'grain'))).toMatchObject({ ok: true }); have('grain', 1); expect(read(sale(s, o.id, 'grain'))).toMatchObject({ ok: false });
});
test('whoever is building may buy what the building still lacks', () => {
  const { s, me, o, have } = world(), hut = Object.values(s.buildings)[0]!, read = () => readReply(s, me.id, JSON.stringify({ thought: 'x', actions: [sale(s, o.id, 'plank')] }));
  have('plank', 12); expect(read()).toMatchObject({ ok: false }); s.buildings.b900 = { ...hut, id: 'b900', kind: 'mill', ownerId: me.id, site: { step: 0, has: {} } };
  expect(s.rules.buildings.mill!.cost.plank).toBeGreaterThan(0); expect(read()).toMatchObject({ ok: true });
});
// On the first day there was no market yet, and people with forty berries planned to pick three more, again and again.
test('nobody plans to gather more of what they have a heap of, and a heap is smaller where nothing can be sold', () => {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), me = all.find(c => c.job === 'miller')!, bush = Object.values(s.nodes).find(n => s.rules.nodes[n.kind]!.item === 'berries' && n.amount > 3)!, tree = Object.values(s.nodes).find(n => s.rules.nodes[n.kind]!.item === 'wood' && n.amount > 3)!;
  me.items = []; const pick = { type: 'gather', targetId: bush.id }, fell = { type: 'gather', targetId: tree.id }, read = (...actions: object[]) => readReply(s, me.id, JSON.stringify({ thought: 'x', actions })), get = (n: number): void => { createItem(s, { kind: 'character', id: me.id }, 'berries', n); }, told = (): string => observe(s, me.id, empty);
  get(19); expect(read(pick)).toMatchObject({ ok: true }); expect(told()).not.toContain('berries unsold'); get(1);
  expect(read(pick, pick)).toMatchObject({ ok: false, why: 'You have 20 berries already. Do something else than get more.' }); expect(read(pick, fell, pick)).toMatchObject({ ok: true, actions: [fell] }); expect(told()).toContain('You have 20 berries unsold. Get no more of it for now');
  const hut = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...hut, id: 'b900', kind: 'market', ownerId: null }; expect(read(pick)).toMatchObject({ ok: true }); expect(told()).not.toContain('berries unsold'); get(20); expect(read(pick)).toMatchObject({ ok: false });
  // Digging and sowing a field is not getting more of anything, and neither is picking up what lies about.
  const plot = Object.values(s.nodes).find(n => n.ownerId === me.id)!; createItem(s, { kind: 'character', id: me.id }, 'grain', 90); delete plot.tilled; expect(read({ type: 'gather', targetId: plot.id }).ok).toBe(false); plot.tilled = 'grass'; expect(read({ type: 'gather', targetId: plot.id })).toMatchObject({ ok: true });
  s.piles.g900 = { id: 'g900', pos: { ...me.pos }, items: [], day: 1 }; createItem(s, { kind: 'pile', id: 'g900' }, 'berries', 2); expect(read({ type: 'gather', targetId: 'g900' })).toMatchObject({ ok: true });
});
