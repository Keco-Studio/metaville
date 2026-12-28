import type { Action, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, countItem, deserialize, distance, feeFor, footprint, optionsFor, routinePlan, serialize, shopOf } from '../src/index';
import { leave } from '../src/newcomers';
import { C, give, marketWorld, plan, run } from './helpers';

const act = (s: WorldState, id: string, a: Action, ticks = 200) => [...applyTick(s, [plan(id, a)]), ...run(s, ticks)];
/** Just before the town goes shopping, c2 sells in their own shop at 1,7, or at the market at 6,6. c3 is poor, or ill, or both. */
function morning(item: 'bread' | 'medicine', own = true) {
  const s = marketWorld(); s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.weather = { kind: 'clear', untilTick: 1e9 }; s.tick = 72_000 + 9 * 3000 - 600; for (const b of Object.values(s.buildings)) b.condition = 100;
  if (own) s.buildings.b2 = { id: 'b2', kind: 'bakery', pos: { x: 1, y: 7 }, ownerId: 'c2', condition: 100 };
  const c = s.characters.c3!; c.coins = 3; s.characters.c2!.coins = 50; s.treasury = 97 + 50 + 200; s.ledger.coins += 200; if (item === 'medicine') c.illUntil = s.tick + 90_000;
  give(s, 'c2', item, 3); act(s, 'c2', { type: 'post_offer', side: 'sell', item, qty: 3, unitPrice: 8 }); act(s, 'c3', { type: 'move', to: { x: 11, y: 1 } }); return { s, c, buys: () => run(s, 240).filter(e => e.type === 'town_bought'), has: () => countItem(s, C('c3'), item) };
}
test('what the town buys for somebody waits where it was bought, and they go and fetch it', () => {
  for (const item of ['bread', 'medicine'] as const) for (const own of [true, false]) {
    const t = morning(item, own), e = t.buys(), at = own ? 'b2' : 'b1'; expect(e).toMatchObject([{ targetId: 'c3', data: { item, kept: 1, shop: at } }]); expect(t.has()).toBe(0); const k = Object.values(t.s.offers).find(o => o.side === 'kept')!; expect(k).toMatchObject({ by: 'c3', item, qty: 1, shop: at, gift: true }); expect(audit(t.s)).toEqual([]);
    if (item === 'bread') t.c.needs.fed = 40; expect(routinePlan(t.s, 'c3')[0]).toEqual({ type: 'take_offer', offerId: k.id, qty: 1 }); act(t.s, 'c3', { type: 'take_offer', offerId: k.id, qty: 1 }); expect(t.has()).toBe(1); expect(t.c.pos.x).toBeLessThan(own ? 5 : 10); expect(audit(t.s)).toEqual([]);
  }
});
test('whoever stands at that counter gets it into their hands, and nobody is given a second while the first waits', () => {
  const t = morning('bread'); act(t.s, 'c3', { type: 'move', to: { x: 4, y: 8 } }, 130); const near = Object.values(t.s.offers).length; expect(t.buys()[0]?.data.kept).toBeUndefined(); expect(t.has()).toBe(1); expect(Object.values(t.s.offers)).toHaveLength(near);
  const u = morning('bread'); u.buys(); u.s.tick = 2 * 72_000 + 9 * 3000 - 200; expect(u.buys()).toEqual([]);
});
test('the menu leads to the very counter where it waits', () => {
  for (const own of [true, false]) {
    const t = morning('bread', own); t.buys(); const k = Object.values(t.s.offers).find(o => o.side === 'kept')!, fetch = optionsFor(t.s, 'c3').find(o => o.label.startsWith('Fetch')); expect(fetch).toMatchObject({ label: `Fetch the 1 Bread the town paid for, at ${own ? `the bakery of ${t.s.characters.c2!.name}` : 'the market'}`, action: { type: 'take_offer', offerId: k.id, qty: 1 } });
    act(t.s, 'c3', fetch!.action); expect(t.has()).toBe(1);
  }
});
/** The laws take this for each step and for each deal. */
const charge = (s: WorldState, step: number, deal: number): void => { s.rules.actions.move = { ...s.rules.actions.move, coins: step }; s.rules.actions.take_offer = { ...s.rules.actions.take_offer, coins: deal }; };
test('nobody pays to fetch what the town gave them, not for the way and not at the counter, also when the law comes later', () => {
  for (const item of ['bread', 'medicine'] as const) for (const own of [true, false]) for (const [step, deal] of [[0, 1], [1, 0], [2, 5]] as const) for (const later of [false, true]) for (const coins of [0, 1]) {
    const t = morning(item, own); t.s.treasury += t.c.coins - coins; t.c.coins = coins; if (!later) charge(t.s, step, deal); expect(t.buys()).toHaveLength(1); if (later) charge(t.s, step, deal);
    const s = deserialize(serialize(t.s)), k = Object.values(s.offers).find(o => o.side === 'kept')!, a: Action = { type: 'take_offer', offerId: k.id, qty: 1 }; expect(actionError(s, 'c3', a)).toBeNull(); expect(feeFor(s, 'c3', a)).toBe(0); act(s, 'c3', a); expect(countItem(s, C('c3'), item)).toBe(1); expect(s.characters.c3!.coins).toBe(coins); expect(audit(s)).toEqual([]);
  }
  // Every other walk costs what it did.
  const t = morning('bread'); t.buys(); charge(t.s, 1, 0); act(t.s, 'c3', { type: 'move', to: { x: 9, y: 1 } }, 60); expect(t.c.coins).toBe(1);
});
test('the town buys nothing for somebody who cannot come for it, and nothing for guests', () => {
  const t = morning('bread'); t.s.rules.actions.move = { ...t.s.rules.actions.move, enabled: false }; expect(t.buys()).toEqual([]);
  const u = morning('bread'); u.c.visit = { gate: { x: 11, y: 1 }, until: u.s.tick + 9000 } as never; expect(u.buys()).toEqual([]);
});
test('what nobody comes for lies beside the counter where it was, also when they go away', () => {
  for (const own of [true, false]) for (const gone of [true, false]) {
    const t = morning('bread', own); t.buys(); const s = deserialize(serialize(t.s)), c3 = s.characters.c3!, k = Object.values(s.offers).find(o => o.side === 'kept')!, at = footprint(s.rules, s.buildings[own ? 'b2' : 'b1']!); if (!own) { delete k.shop; delete k.gift; }
    if (gone) { c3.joined = true; leave(s, [], c3); } else { k.expiresTick = s.tick + 1; for (const c of Object.values(s.characters)) c.current = { action: { type: 'wait', ticks: 900 }, phase: 'acting', ticksLeft: 900, path: [] } as never; expect(run(s, 3).filter(e => e.type === 'offer_expired')).toMatchObject([{ actorId: 'c3', data: { item: 'bread', qty: 1, kept: 1 } }]); expect(countItem(s, C('c3'), 'bread')).toBe(0); }
    const pile = Object.values(s.piles).find(p => p.items.some(i => i.item === 'bread'))!; expect(distance(pile.pos, at)).toBe(1); expect(audit(s)).toEqual([]);
  }
});
test('a counter that changes hands or falls down still holds what was paid for, and the menu still leads there', () => {
  for (const own of [true, false]) {
    const t = morning('bread', own), id = own ? 'b2' : 'b1'; t.s.treasury += t.c.coins; t.c.coins = 0; t.buys(); const s = t.s, k = Object.values(s.offers).find(o => o.side === 'kept')!; if (own) s.buildings.b2!.ownerId = null; s.buildings[id]!.condition = 0; charge(s, 1, 1); expect(shopOf(s, k, t.c)?.id).toBe(id);
    const fetch = optionsFor(s, 'c3').find(o => o.label.startsWith('Fetch'))!; expect(fetch.action).toEqual({ type: 'take_offer', offerId: k.id, qty: 1 }); act(s, 'c3', { type: 'wait', ticks: 1 }, 5); act(s, 'c3', fetch.action); expect(t.has()).toBe(1); expect(distance(t.c.pos, footprint(s.rules, s.buildings[id]!))).toBe(1);
  }
  // What they ordered themselves is not forgotten at a market in ruins either.
  const t = morning('bread', false); t.buys(); const k = Object.values(t.s.offers).find(o => o.side === 'kept')!; delete k.shop; delete k.gift; t.s.buildings.b1!.condition = 0; expect(optionsFor(t.s, 'c3').map(o => o.label)).toContain('Walk to the market, where 1 bread waits for you');
});
test('whoever is handed it at the counter does not go on to buy the same by habit, but a player who meant to does', () => {
  for (const driver of ['routine', 'human'] as const) { const t = morning('bread'); act(t.s, 'c3', { type: 'move', to: { x: 4, y: 8 } }, 130); t.s.treasury -= 6; t.c.coins = 9; t.c.driver = driver; const o = Object.values(t.s.offers).find(x => x.side === 'sell')!; t.s.tick = 72_000 + 9 * 3000 - 1; t.c.current = { action: { type: 'take_offer', offerId: o.id, qty: 1 }, phase: 'acting', ticksLeft: 9, path: [] } as never; const e = run(t.s, 30); expect(e.filter(x => x.type === 'town_bought')).toHaveLength(1); expect(e.filter(x => x.type === 'item_sold')).toHaveLength(driver === 'human' ? 1 : 0); }
});
