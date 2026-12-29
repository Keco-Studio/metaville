import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, bringUpToDate, countItem, createItem, createWorld, destroyItem, routinePlan } from '../src/index';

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
