import type { Action, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, createWorld, routinePlan } from '../src/index';
import { C, give, marketWorld, person, plan, run } from './helpers';

/** A town of the kind that begins with nothing, with a market at 6,6 and a bakery at 1,7 that is c1's. */
function shops(): WorldState {
  const s = marketWorld(); s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.tick = 36_000; s.weather = { kind: 'clear', untilTick: 1e9 };
  s.buildings.b2 = { id: 'b2', kind: 'bakery', pos: { x: 1, y: 7 }, ownerId: 'c1', condition: 100 }; return s;
}
const act = (s: WorldState, id: string, a: Action, ticks = 200) => [...applyTick(s, [plan(id, a)]), ...run(s, ticks)];
const put = (s: WorldState, id: string, item = 'bread', qty = 10, unitPrice = 4) => { give(s, id, item, qty); act(s, id, { type: 'post_offer', side: 'sell', item, qty, unitPrice }); return Object.values(s.offers).find(o => o.by === id)!; };

test('whoever has a shop sells there, and whoever has none leaves their goods at the market', () => {
  const s = shops(); expect(put(s, 'c1').shop).toBe('b2'); expect(put(s, 'c2', 'fish').shop).toBe('b1');
});
test('a shop is open while its owner is there, and closed once they leave', () => {
  const s = shops(), o = put(s, 'c1'); act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 2 }); expect(countItem(s, C('c2'), 'bread')).toBe(2);
  act(s, 'c1', { type: 'move', to: { x: 11, y: 0 } }); act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 2 }); expect(countItem(s, C('c2'), 'bread')).toBe(2); expect(s.characters.c2!.lastError).toBe('closed'); expect(audit(s)).toEqual([]);
});
test('goods at the market are sold by whoever keeps the stall, for a tenth of the price', () => {
  const s = shops(), o = put(s, 'c2', 'fish', 10, 10); act(s, 'c2', { type: 'move', to: { x: 11, y: 0 } });
  act(s, 'c1', { type: 'take_offer', offerId: o.id, qty: 1 }); expect(s.characters.c1!.lastError).toBe('closed');
  applyTick(s, [plan('c3', { type: 'wait', ticks: 2000, shopId: 'b1' })]); run(s, 100); const before = s.characters.c2!.coins, ev = act(s, 'c1', { type: 'take_offer', offerId: o.id, qty: 4 });
  expect(countItem(s, C('c1'), 'fish')).toBe(4); expect(s.characters.c3!.coins).toBe(104); expect(s.characters.c2!.coins).toBe(before + 40 - 4 - 2);
  expect(ev).toContainEqual(expect.objectContaining({ type: 'item_sold', actorId: 'c2', targetId: 'c1', data: expect.objectContaining({ shop: 'b1', at: 'market', keeper: 'c3' }) })); expect(audit(s)).toEqual([]);
});
test('one person keeps a stall, and nobody keeps the shop of somebody else unasked', () => {
  const s = shops(); applyTick(s, [plan('c3', { type: 'wait', ticks: 2000, shopId: 'b1' })]); run(s, 100);
  act(s, 'c2', { type: 'wait', ticks: 500, shopId: 'b1' }); expect(s.characters.c2!.lastError).toBe('busy'); act(s, 'c2', { type: 'wait', ticks: 500, shopId: 'b2' }); expect(s.characters.c2!.lastError).toBe('not_allowed');
});
test('an owner who is away can hire somebody to sell, who is paid even if all of it is sold', () => {
  const s = shops(), o = put(s, 'c1'); act(s, 'c1', { type: 'move', to: { x: 9, y: 2 } }); act(s, 'c3', { type: 'work_for', employerId: 'c1', wage: 4 });
  const p = Object.values(s.proposals)[0]!; applyTick(s, [plan('c1', { type: 'trade', accept: p.id })]); run(s, 150); const at = s.characters.c3!; expect(at.current).toMatchObject({ phase: 'doing', action: { type: 'work_for' } });
  act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 10 }); expect(countItem(s, C('c2'), 'bread')).toBe(10); run(s, 1600); expect(at.coins).toBe(104); expect(audit(s)).toEqual([]);
});
test('owners can always take back what is theirs, and orders need nobody at the board', () => {
  const s = shops(), o = put(s, 'c2', 'fish'); act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 10 }); expect(countItem(s, C('c2'), 'fish')).toBe(10);
  act(s, 'c3', { type: 'post_offer', side: 'buy', item: 'fish', qty: 2, unitPrice: 5 }); const w = Object.values(s.offers)[0]!; act(s, 'c2', { type: 'take_offer', offerId: w.id, qty: 2 }); expect(countItem(s, C('c3'), 'fish')).toBe(2);
});
test('by habit somebody without a shop keeps the stall by day while there are goods on it, and nobody walks to a closed one', () => {
  const s = shops(); put(s, 'c2', 'fish'); act(s, 'c2', { type: 'move', to: { x: 11, y: 0 } }); s.characters.c3!.coins = 10; s.buildings.b3 = { id: 'b3', kind: 'house', pos: { x: 9, y: 9 }, ownerId: 'c3', condition: 100 }; s.characters.c3!.homeId = 'b3'; const keeps = (id: string) => routinePlan(s, id).some(a => a.type === 'wait' && a.shopId === 'b1');
  s.characters.c1!.needs.fed = 30; expect(routinePlan(s, 'c1').some(a => a.type === 'take_offer')).toBe(false);
  expect(keeps('c3')).toBe(true); expect(keeps('c1')).toBe(false); applyTick(s, [plan('c3', ...routinePlan(s, 'c3'))]); run(s, 60); expect(keeps('c2')).toBe(false); expect(routinePlan(s, 'c1')[0]).toMatchObject({ type: 'take_offer' });
});
test('in towns of old nothing about the market changes', () => {
  const s = marketWorld(), o = put(s, 'c1'); expect(o.shop).toBeUndefined(); act(s, 'c1', { type: 'move', to: { x: 11, y: 0 } }); act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 2 }); expect(countItem(s, C('c2'), 'bread')).toBe(2);
});
test('in a real town most things are bought from somebody who is there', () => {
  const s = createWorld(7, 11, 'wild'); let sold = 0, kept = 0; for (let i = 0; i < 72_000 * 6; i++) for (const e of applyTick(s, [])) if (e.type === 'item_sold' && e.data.at !== undefined) { sold++; const k = s.characters[String(e.data.keeper ?? e.actorId)]; if (k && k.status === 'awake') kept++; }
  expect(sold).toBeGreaterThan(20); expect(kept).toBe(sold); expect(audit(s)).toEqual([]);
}, 60_000);
test('somebody of modest means asks to sell in a shop whose owner is out, even one with a field, and the owner says yes', () => {
  const s = shops(), at = s.characters.c3!; for (const [id, x] of [['b3', 9], ['b4', 5]] as const) s.buildings[id] = { id, kind: 'house', pos: { x, y: 9 }, ownerId: id === 'b3' ? 'c3' : 'c1', condition: 100 }; at.homeId = 'b3'; s.characters.c1!.homeId = 'b4'; s.nodes.n1 = { id: 'n1', kind: 'field', pos: { x: 11, y: 4 }, amount: 9, ownerId: 'c1' };
  at.coins = 60; const o = put(s, 'c1', 'bread', 10, 6); act(s, 'c1', { type: 'move', to: { x: 9, y: 2 } }); expect(routinePlan(s, 'c3')).toEqual([{ type: 'work_for', employerId: 'c1', wage: 6 }]);
  act(s, 'c3', { type: 'work_for', employerId: 'c1', wage: 6 }); expect(routinePlan(s, 'c1')[0]).toMatchObject({ type: 'trade', accept: Object.keys(s.proposals)[0] }); applyTick(s, [plan('c1', ...routinePlan(s, 'c1'))]); run(s, 150);
  act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 10 }); expect(countItem(s, C('c2'), 'bread')).toBe(10); run(s, 1600); expect(at.coins).toBe(66); expect(s.nodes.n1.amount).toBe(9);
});
