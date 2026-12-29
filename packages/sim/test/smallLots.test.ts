import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, bringUpToDate, countItem, createItem, createWorld, destroyItem, routinePlan } from '../src/index';
import { inVain, maySell, placeFor } from '../src/may';

/** A baker by a market, with this many coins and exactly these things. */
function baker(coins: number, goods: Record<string, number>, flag = true): { s: WorldState; c: Character } {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters).find(x => x.job === 'baker')!; s.creatures = {}; s.offers = {}; s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: c.pos.x + 3, y: c.pos.y + 3 }, ownerId: null, condition: 100 } as never; const me = { kind: 'character' as const, id: c.id };
  for (const k of new Set(c.items.map(i => i.item))) destroyItem(s, me, k, countItem(s, me, k)); for (const [k, n] of Object.entries({ tool: 1, wood: 1, ...goods })) createItem(s, me, k, n);
  s.treasury += c.coins - coins; c.coins = coins; c.needs = { fed: 95, energy: 95, health: 100 }; c.driver = 'routine'; c.plan = []; c.current = null; if (!flag) delete s.smallLots; return { s, c };
}
const first = (t: { s: WorldState; c: Character }): object | undefined => routinePlan(t.s, t.c.id)[0];

test('whoever has next to no coins sells the few pies they have made, and keeps enough to eat', () => {
  expect(first(baker(0, { pie: 4, bread: 3 }))).toMatchObject({ type: 'post_offer', side: 'sell', item: 'pie', qty: 4 });
  expect(first(baker(0, { pie: 5 }))).toMatchObject({ type: 'post_offer', side: 'sell', item: 'pie', qty: 2 });
  expect(first(baker(0, { pie: 4 }))).not.toMatchObject({ type: 'post_offer', item: 'pie' }); expect(first(baker(0, { pie: 1, bread: 3 }))).not.toMatchObject({ type: 'post_offer', item: 'pie' });
});
test('with coins in hand they wait for a proper load, and so do the towns of before', () => {
  expect(first(baker(60, { pie: 4, bread: 3 }))).not.toMatchObject({ type: 'post_offer', side: 'sell' }); expect(first(baker(0, { pie: 4, bread: 3 }, false))).not.toMatchObject({ type: 'post_offer', side: 'sell' });
  const old = baker(0, {}, false).s; bringUpToDate(old); expect(old.smallLots).toBe(true);
});
test('and it comes to market in truth, with every pie accounted for', () => {
  const { s, c } = baker(0, { pie: 4, bread: 3 }), was = audit(s); for (let i = 0; i < 3000 && !Object.values(s.offers).some(o => o.by === c.id); i++) applyTick(s, []);
  expect(Object.values(s.offers).find(o => o.by === c.id)).toMatchObject({ side: 'sell', item: 'pie', qty: 4 }); expect(audit(s)).toEqual(was);
});
test('what is only gathered is no reason: a farmer without coins keeps their few grains', () => {
  const t = baker(0, { grain: 3, bread: 3 }); t.c.job = 'farmer'; for (const n of Object.values(t.s.nodes)) if (n.kind === 'field') delete t.s.nodes[n.id]; expect(first(t)).not.toMatchObject({ type: 'post_offer', item: 'grain' });
});
test('where a law allows only small lots, a trade that can sell them is not taken for a hopeless one', () => {
  const cap = (t: ReturnType<typeof baker>, b: number): ReturnType<typeof baker> => { const r = t.s.rules; t.s.rules = { ...r, actions: { ...r.actions, post_offer: { ...r.actions.post_offer, requires: { cmp: '<=', a: { arg: 'qty' }, b } as never } } }; return t; }, no = (t: ReturnType<typeof baker>) => inVain(t.s, t.c, 'pie', (w, a) => actionError(w, t.c.id, a) === null);
  for (const b of [2, 3, 4]) { const t = cap(baker(0, { pie: 5, bread: 6 }), b); expect(first(t)).toMatchObject({ type: 'post_offer', item: 'pie', qty: b }); expect(maySell(t.s, t.c, 'pie'), String(b)).toBe(true); expect(no(t)).not.toBe('sell'); }
  // One at a time nobody goes to market with, nor with so few when they have coins, nor with what is only gathered.
  expect(maySell(cap(baker(0, { pie: 5 }), 1).s, baker(0, {}).c, 'pie')).toBe(false); const rich = cap(baker(20, { pie: 5 }), 2); expect(maySell(rich.s, rich.c, 'pie')).toBe(false); expect(no(rich)).toBe('sell'); const t = cap(baker(0, { grain: 9 }), 2); expect(maySell(t.s, t.c, 'grain')).toBe(false);
  // Somebody who thinks of taking up the trade asks as one who lives by it.
  t.c.job = 'farmer'; expect(maySell(t.s, t.c, 'pie')).toBe(false); expect(maySell(t.s, t.c, 'pie', 'baker')).toBe(true); expect(placeFor(t.s, t.c, 'pie', 'baker')).toBe(true);
  delete t.s.trueCounts; expect(maySell(t.s, t.c, 'pie', 'baker')).toBe(false); bringUpToDate(t.s); expect(t.s.trueCounts).toBe(true);
});
