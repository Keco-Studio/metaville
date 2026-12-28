import { expect, test } from 'vitest';
import type { Character } from '@metaville/shared';
import { applyTick, createItem, createWorld, footprint } from '@metaville/sim';
import { observe } from '../src/index';
import { atStall } from '../../sim/test/helpers';

const empty = { days: [], notes: [], recent: [] };
// Halden had 226 coins and lacked a few planks for the healing house. Fourteen were on sale, and nobody said so: it stood still for eighteen hours.
test('whoever lacks something for a building is told who sells it, or how to ask for it', () => {
  const s = createWorld(7, 11, 'wild'), [h, w, x] = Object.values(s.characters) as [never, never, never] as unknown as (typeof s.characters)[string][], hut = s.buildings[h!.homeId!]!; h!.coins = 100;
  s.buildings.b900 = { ...hut, id: 'b900', kind: 'healer', ownerId: h!.id, pos: { x: hut.pos.x + 8, y: hut.pos.y }, site: { step: 0, has: { stone: 8, plank: 7 } } };
  expect(observe(s, h!.id, empty)).not.toContain('post_offer","side":"buy'); // Not before there is a market.
  s.buildings.b901 = { ...hut, id: 'b901', kind: 'market', ownerId: null, pos: { x: hut.pos.x, y: hut.pos.y + 6 } } as never;
  atStall(s, x!.id); const told = (): string => observe(s, h!.id, empty).split('\n').find(l => l.includes('(b900)'))!;
  expect(told()).toContain('It still needs 5 plank.'); expect(told()).toContain('Nobody sells plank. Ask for it: {"type":"post_offer","side":"buy","item":"plank","qty":5,"unitPrice":');
  const sell = (id: string, by: string, qty: number, unitPrice: number): void => { s.offers[id] = { id, by, side: 'sell', item: 'plank', qty, unitPrice, coins: 0, tick: s.tick, items: [] } as never; createItem(s, { kind: 'offer', id } as never, 'plank', qty); };
  sell('o901', w!.id, 14, 4); sell('o902', x!.id, 2, 3); expect(told()).toContain(`${x!.name} sells plank for 3: {"type":"take_offer","offerId":"o902","qty":2}`); expect(told()).not.toContain('Ask for it');
  delete s.offers.o902; expect(told()).toContain('{"type":"take_offer","offerId":"o901","qty":5}');
  h!.coins = 9; expect(told()).toContain('{"type":"take_offer","offerId":"o901","qty":2}'); h!.coins = 3; expect(told()).not.toContain('take_offer'); expect(told()).not.toContain('post_offer'); h!.coins = 100;
  // What they carry already is brought, not bought.
  createItem(s, { kind: 'character', id: h!.id }, 'plank', 5); expect(told()).not.toContain('take_offer');
});

test('they are told to buy only as many as they can pay for once they are there', () => {
  for (const [coins, step, fee, qty] of [[20, 0, 0, 5], [20, 1, 0, 4], [22, 1, 0, 4], [20, 0, 1, 4], [5, 0, 1, 1], [4, 0, 1, 0]] as const) {
    const s = createWorld(1, 11), [h, w] = Object.values(s.characters) as [Character, Character], m = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, m); for (const c of [h, w]) { c.driver = 'human'; c.items = []; } s.ledger.coins += coins - h.coins; h.coins = coins; h.pos = { x: r.x, y: r.y + r.h + 3 };
    s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: step }, take_offer: { ...s.rules.actions.take_offer, coins: fee } } }; for (const id in s.offers) delete s.offers[id];
    s.buildings.b900 = { ...m, id: 'b900', kind: 'healer', ownerId: h.id, pos: { x: 2, y: 2 }, site: { step: 0, has: { stone: 8, plank: 7 } } };
    s.offers.o901 = { id: 'o901', by: w.id, side: 'sell', item: 'plank', qty: 14, unitPrice: 4, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90000 }; createItem(s, { kind: 'offer', id: 'o901' }, 'plank', 14);
    const line = observe(s, h.id, empty).split('\n').find(l => l.includes('(b900)'))!, a = /\{"type":"take_offer".*?\}/.exec(line)?.[0]; expect(a ? (JSON.parse(a) as { qty: number }).qty : 0, `${coins} ${step} ${fee}`).toBe(qty);
    if (a) { let got = 0; for (let i = 0; i < 400 && !got; i++) for (const e of applyTick(s, i ? [] : [{ kind: 'plan', characterId: h.id, actions: [JSON.parse(a)] }])) if (e.type === 'item_sold') got = Number(e.data.qty); expect(got).toBe(qty); }
  }
});
