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
