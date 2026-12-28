import type { Action, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, deserialize, jobSite, routinePlan, serialize, shopFronts } from '../src/index';
import { isIdle } from '../src/rooms';
import { wageFor } from '../src/hands';
import { C, give, marketWorld, plan, run } from './helpers';

/** A new town with a market at 6,6 and c1's bakery at 1,7. */
function shops(): WorldState {
  const s = marketWorld(); s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.tick = 36_000; s.weather = { kind: 'clear', untilTick: 1e9 };
  s.buildings.b2 = { id: 'b2', kind: 'bakery', pos: { x: 1, y: 7 }, ownerId: 'c1', condition: 100 }; return s;
}
const act = (s: WorldState, id: string, a: Action, ticks = 200) => [...applyTick(s, [plan(id, a)]), ...run(s, ticks)];
const put = (s: WorldState, id: string, item = 'bread', qty = 10, unitPrice = 4) => { give(s, id, item, qty); act(s, id, { type: 'post_offer', side: 'sell', item, qty, unitPrice }); return Object.values(s.offers).find(o => o.by === id && o.item === item)!; };
const away = (s: WorldState, id: string, x = 9, y = 2) => act(s, id, { type: 'move', to: { x, y } });
const ask = (s: WorldState, wage = 4) => { act(s, 'c3', { type: 'work_for', employerId: 'c1', wage }); return Object.values(s.proposals)[0]!; };
const hire = (s: WorldState, wage = 4) => { const p = ask(s, wage); act(s, 'c1', { type: 'trade', accept: p.id }, 150); return p; };
const bread = (s: WorldState) => countItem(s, C('c1'), 'bread'), flour = (s: WorldState) => countItem(s, C('c1'), 'flour');

test('whoever was hired to sell goes on selling, even if flour comes', () => {
  const s = shops(); put(s, 'c1'); away(s, 'c1'); hire(s); const at = s.characters.c3!; run(s, at.current!.ticksLeft - 2); give(s, 'c1', 'flour', 3);
  expect(jobSite(s, at, 'c1')).toMatchObject({ recipe: null }); run(s, 10); expect(at.coins).toBe(104); expect(flour(s)).toBe(3); expect(bread(s)).toBe(0); expect(audit(s)).toEqual([]);
});
test('whoever was hired to bake has the flour for it from the start, and what is over goes back', () => {
  const s = shops(); give(s, 'c1', 'flour', 5); away(s, 'c1'); const p = hire(s), at = s.characters.c3!; expect(flour(s)).toBe(2); expect(countItem(s, { kind: 'proposal', id: p.id }, 'flour')).toBe(3); expect(audit(s)).toEqual([]);
  act(s, 'c1', { type: 'give', targetId: 'c2', item: 'flour', qty: 2 }); expect(jobSite(s, at, 'c1')).toMatchObject({ recipe: 'bread' }); s.rules.recipes.bread!.in = { flour: 2 }; run(s, 1700); expect(at.coins).toBe(104); expect(bread(s)).toBe(s.rules.recipes.bread!.qty); expect(flour(s)).toBe(1); expect(s.proposals).toEqual({}); expect(audit(s)).toEqual([]);
});
test('nobody is taken on for work that is no longer there', () => {
  const s = shops(); give(s, 'c1', 'flour', 3); away(s, 'c1'); const p = ask(s); act(s, 'c1', { type: 'give', targetId: 'c2', item: 'flour', qty: 3 }); act(s, 'c1', { type: 'trade', accept: p.id });
  expect(s.characters.c1!.lastError).toBe('bad_target'); expect(s.characters.c1!.coins).toBe(100);
});
test('a seller is paid by what lies in that shop, not by what its owner has elsewhere', () => {
  const s = shops(); put(s, 'c1', 'bread', 10, 2); const o = put(s, 'c1', 'fish', 10, 40); o.shop = 'b1'; s.buildings.b1!.ownerId = null; away(s, 'c1');
  // What was left at the market before they had a shop is sold there.
  expect(wageFor(s, s.characters.c1!, s.characters.c3!.pos)).toBe(2);
});
test('the town buys only over an open counter, pays the keeper their part, and comes again later in the day', () => {
  const s = shops(); s.tick = 72_000 + 9 * 3000 - 700; for (const b of Object.values(s.buildings)) b.condition = 100; const poor = s.characters.c3!; poor.coins = 3; s.treasury = 97 + 300; s.ledger.coins += 300;
  put(s, 'c2', 'bread', 10, 10); s.characters.c2!.coins -= 40; s.treasury += 40; away(s, 'c2', 11, 0); const buys = (n: number) => run(s, n).filter(e => e.type === 'town_bought');
  const had = s.characters.c2!.coins; expect(buys(9 * 3000 + 72_000 - s.tick + 10)).toEqual([]); expect(s.characters.c2!.coins).toBe(had);
  applyTick(s, [plan('c1', { type: 'wait', ticks: 3000, shopId: 'b1' })]); const e = buys(3500); expect(e).toMatchObject([{ actorId: 'c2', targetId: 'c3', data: { use: 'poor', shop: 'b1', keeper: 'c1', total: 10 } }]);
  expect(s.characters.c2!.coins).toBe(had + 9); expect(s.characters.c1!.coins).toBe(101); expect(audit(s)).toEqual([]);
});
test('a stall that has fallen to ruin is closed until it is mended, and what lies there can be fetched', () => {
  const s = shops(), o = put(s, 'c2', 'fish'); applyTick(s, [plan('c3', { type: 'wait', ticks: 5000, shopId: 'b1' })]); run(s, 60); expect(shopFronts(s).b1).toMatchObject({ open: true });
  s.buildings.b1!.condition = 0; expect(shopFronts(s).b1).toBeUndefined(); const buy = () => { act(s, 'c1', { type: 'take_offer', offerId: o.id, qty: 1 }); return countItem(s, C('c1'), 'fish'); }; expect(buy()).toBe(0); expect(s.characters.c1!.lastError).toBe('closed');
  give(s, 'c1', 'fish', 1); act(s, 'c1', { type: 'post_offer', side: 'sell', item: 'fish', qty: 1, unitPrice: 2 }); act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 4 }); expect(countItem(s, C('c2'), 'fish')).toBe(4);
  s.buildings.b1!.condition = 80; expect(shopFronts(s).b1).toMatchObject({ open: true }); const n = countItem(s, C('c1'), 'fish'); expect(buy()).toBe(n + 1); expect(audit(s)).toEqual([]);
});
test('a shop in which things are sold is in use, whatever its owner does for a living', () => {
  const s = shops(); s.tick = 72_000 * 5 + 36_000; const c = s.characters.c1!; c.job = 'farmer'; const b = s.buildings.b2!; b.used = 0; expect(isIdle(s, b)).toBe(true);
  const o = put(s, 'c1', 'grain'); expect(isIdle(s, b)).toBe(false); b.used = 0; act(s, 'c2', { type: 'take_offer', offerId: o.id, qty: 2 }); expect(isIdle(s, b)).toBe(false);
  s.tick += 72_000 * 4; expect(isIdle(s, b)).toBe(true);
});
test('the sign shows something that can be bought there now', () => {
  const s = shops(); put(s, 'c2', 'wood'); away(s, 'c2', 11, 0); put(s, 'c3', 'berries'); expect(shopFronts(s).b1).toEqual({ wares: 'berries', open: true }); away(s, 'c3', 11, 2); expect(shopFronts(s).b1).toEqual({ wares: 'wood', open: false });
});
test('by habit an owner takes on only whoever asked for the work there is now', () => {
  const s = shops(); put(s, 'c1', 'bread', 10, 6); away(s, 'c1'); const p = ask(s, 6); const yes = () => routinePlan(s, 'c1').some(a => a.type === 'trade' && 'accept' in a && a.accept === p.id); expect(yes()).toBe(true); p.job = { at: 'b2', recipe: 'bread' }; expect(yes()).toBe(false);
});
test('whoever is hired to make something of several things makes all of it, or is not taken on', () => {
  const s0 = shops(), all = Object.entries(s0.rules.recipes).filter(([, r]) => r.building); expect(all.filter(([, r]) => Object.keys(r.in).length > 1).length).toBeGreaterThan(1);
  for (const [id, r] of all) for (const n of [1, 2, 3]) {
    const s = shops(); s.buildings.b2!.kind = r.building!; s.rules.recipes = { [id]: s.rules.recipes[id]! }; for (const [item, k] of Object.entries(r.in)) give(s, 'c1', item, k * n); away(s, 'c1'); hire(s); run(s, 1700);
    expect([id, n, countItem(s, C('c1'), r.out)]).toEqual([id, n, n * r.qty]); expect(s.characters.c3!.coins).toBe(104); for (const item of Object.keys(r.in)) expect(countItem(s, C('c1'), item)).toBe(0); expect(audit(s)).toEqual([]);
  }
});
test('a town saved before jobs were written down goes on, and the helper keeps their work and their pay', () => {
  for (const kind of ['sell', 'bake', 'none'] as const) {
    const s = shops(); if (kind === 'bake') give(s, 'c1', 'flour', 3); else put(s, 'c1'); away(s, 'c1'); const p = hire(s); expect(s.characters.c3!.current).toMatchObject({ phase: 'doing' });
    // As it was saved then: nothing about the job, and nothing put aside.
    delete p.job; if (kind === 'bake') { p.items = []; s.ledger.items.flour! -= 3; give(s, 'c1', 'flour', 3); } if (kind === 'none') { delete s.buildings.b2; }
    s.characters.c2!.pos = { x: 5, y: 2 }; s.proposals.p900 = { id: 'p900', kind: 'work', from: 'c2', to: 'c1', give: { item: null, qty: 0, coins: 0 }, want: { item: null, qty: 0, coins: 4 }, items: [], coins: 0, expiresTick: s.tick + 500 };
    const t = deserialize(serialize(s)); expect(shopFronts(t).b2?.open ?? false).toBe(kind === 'sell'); expect(audit(t)).toEqual([]); run(t, 1700);
    expect(t.characters.c3!.coins).toBe(kind === 'none' ? 100 : 104); expect(countItem(t, C('c1'), 'bread')).toBe(kind === 'bake' ? 6 : 0); expect(t.characters.c1!.coins).toBe(kind === 'none' ? 100 : 96); expect(audit(t)).toEqual([]);
  }
});
test('medicine that nobody is there to sell does not count as medicine the sick could buy', () => {
  const s = shops(); s.tick = 72_000 + 9 * 3000 - 900; for (const b of Object.values(s.buildings)) b.condition = 100; const c = s.characters.c3!; c.illUntil = s.tick + 90_000; s.treasury = 95 + 200; s.ledger.coins += 200; c.coins = 5;
  put(s, 'c1', 'medicine', 1, 2); away(s, 'c1', 11, 0); put(s, 'c2', 'medicine', 1, 10); const e = run(s, 700).filter(x => x.type === 'town_bought'); expect(e).toMatchObject([{ actorId: 'c2', targetId: 'c3', data: { use: 'sick' } }]); expect(audit(s)).toEqual([]);
});
test('when the town stops spending, it stops the same day, and a larger share counts what is spent already', () => {
  const spent = (then: number) => { const s = shops(); s.tick = 72_000 + 9 * 3000 - 300; for (const b of Object.values(s.buildings)) b.condition = 100; s.treasury = 200; s.ledger.coins += 200; const purse = (id: string, n: number) => { s.treasury += s.characters[id]!.coins - n; s.characters[id]!.coins = n; }; purse('c3', 3); purse('c2', 20); s.rules.values['town.spend_percent'] = 10; s.treasury -= 200; s.ledger.coins -= 200;
    give(s, 'c2', 'bread', 1); act(s, 'c2', { type: 'post_offer', side: 'sell', item: 'bread', qty: 1, unitPrice: 5 }); const n = run(s, 200).filter(e => e.type === 'town_bought').length; s.rules.values['town.spend_percent'] = then; purse('c1', 3); s.buildings.b2!.ownerId = null; put(s, 'c2', 'bread', 1, 5); return [n, run(s, 3000).filter(e => e.type === 'town_bought').length]; };
  expect(spent(0)).toEqual([1, 0]); expect(spent(50)).toEqual([1, 1]);
});
test('nobody is taken on to make what a law has moved to another kind of place since they asked', () => {
  const s = shops(); give(s, 'c1', 'flour', 3); away(s, 'c1'); const p = ask(s); s.rules = structuredClone(s.rules); s.rules.recipes.bread!.building = 'inn';
  act(s, 'c1', { type: 'trade', accept: p.id }); expect(s.characters.c1!.lastError).toBe('bad_target'); expect(s.characters.c1!.coins).toBe(100); expect(flour(s)).toBe(3);
});
test('whoever cannot pay for medicine together with what a law takes for buying it is helped', () => {
  const helped = (coins: number) => { const s = shops(); s.tick = 72_000 + 9 * 3000 - 300; for (const b of Object.values(s.buildings)) b.condition = 100; const c = s.characters.c3!; c.illUntil = s.tick + 90_000; s.treasury = 300 - coins; s.ledger.coins += 200; c.coins = coins; put(s, 'c2', 'medicine', 1, 10); s.rules = structuredClone(s.rules); s.rules.actions.take_offer.coins = 1; return run(s, 200).some(e => e.type === 'town_bought'); };
  expect([9, 10, 11].map(helped)).toEqual([true, true, false]);
});
test('a town saved in the middle of its shopping day by the version before spends no more than it had left', () => {
  const s = shops(); s.treasury = 135; s.ledger.coins += 135; s.shopping = { day: 1, left: 3, done: [] } as never; const t = deserialize(serialize(s)); expect(t.shopping).toEqual({ day: 1, spent: 10, done: [] }); expect(deserialize(serialize(t)).shopping).toEqual(t.shopping);
  t.rules.values['town.spend_percent'] = 100; const u = deserialize(serialize({ ...t, shopping: { day: 1, left: 3, done: [] } as never })); expect(Number.isFinite(u.shopping!.spent)).toBe(true);
});
