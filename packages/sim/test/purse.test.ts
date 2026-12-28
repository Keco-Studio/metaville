import { expect, test } from 'vitest';
import type { Character, Expr, WorldState } from '@metaville/shared';
import { actionError, applyTick, countItem, createItem, createWorld, distance, footprint, isWalkable, routinePlan } from '../src/index';

/** Somebody hungry some way off from a market where bread is for sale, with nothing to eat. */
function hungry(bread: number, coins: number, laws: { fee?: Expr; step?: Expr }): { s: WorldState; c: Character; steps: number } {
  const s = createWorld(1, 11), [c, seller] = Object.values(s.characters) as [Character, Character], market = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, market);
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; } s.creatures = {}; s.nodes = {}; s.offers = {};
  s.rules = { ...s.rules, actions: { ...s.rules.actions, take_offer: { ...s.rules.actions.take_offer, coins: laws.fee ?? 0 }, move: { ...s.rules.actions.move, coins: laws.step ?? 0 } } };
  c.items = []; c.needs = { fed: 20, energy: 100, health: 100 }; s.ledger.coins += coins - c.coins; c.coins = coins; c.pos = [...Array(9).keys()].map(i => ({ x: r.x + i, y: r.y + r.h + 3 })).find(p => isWalkable(s, p) && distance(p, r) === 4) ?? { x: r.x, y: r.y + r.h + 3 };
  s.nextId++; s.offers.o1 = { id: 'o1', by: seller.id, side: 'sell', item: 'bread', qty: bread, unitPrice: 3, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90000 }; createItem(s, { kind: 'offer', id: 'o1' }, 'bread', bread);
  return { s, c, steps: distance(c.pos, r) - 1 };
}
const wants = (s: WorldState, c: Character) => routinePlan(s, c.id).find(a => a.type === 'take_offer');

test('people ask for as much as they can pay for, with the fee for buying', () => {
  // With no fee it is as many as the coins buy.
  { const { s, c } = hungry(6, 6, {}); expect(wants(s, c)).toMatchObject({ qty: 2 }); }
  { const { s, c } = hungry(6, 6, { fee: 1 }); expect(wants(s, c)).toMatchObject({ qty: 1 }); c.driver = 'routine'; const had = countItem(s, { kind: 'character', id: c.id }, 'bread'); let got = 0; for (let i = 0; i < 600 && !got; i++) for (const e of applyTick(s, [])) if (e.type === 'item_sold') got++; expect([had, got, c.coins]).toEqual([0, 1, 2]); }
  // Not even one: they look for something else.
  { const { s, c } = hungry(6, 3, { fee: 1 }); expect(wants(s, c)).toBeUndefined(); }
});
test('they count in what the walk there costs', () => {
  const { steps } = hungry(6, 6, { step: 1 }); expect(steps).toBeGreaterThan(1);
  { const { s, c } = hungry(6, 6 + steps, { step: 1 }); expect(wants(s, c)).toMatchObject({ qty: 2 }); }
  { const { s, c } = hungry(6, 5 + steps, { step: 1 }); expect(wants(s, c)).toMatchObject({ qty: 1 }); }
  { const { s, c } = hungry(6, 2 + steps, { step: 1 }); expect(wants(s, c)).toBeUndefined(); }
});
test('where a step costs less the less one has, they count each step as it will be charged', () => {
  // One coin for whoever has seven or more, and nothing below that.
  const step: Expr = { op: 'min', a: 1, b: { op: '/', a: { stat: 'coins', of: 'actor' }, b: 7 } };
  for (const [coins, qty] of [[2, 0], [3, 1], [6, 2], [7, 2], [8, 2]] as const) { const { s, c } = hungry(6, coins, { step }), a = wants(s, c); expect(a && 'qty' in a ? a.qty : 0, `${coins}`).toBe(qty); expect(c.coins).toBe(coins); }
  { const { s, c } = hungry(6, 7, { step }); c.driver = 'routine'; let got = 0; for (let i = 0; i < 600 && !got; i++) for (const e of applyTick(s, [])) if (e.type === 'item_sold') got++; expect([got, c.coins]).toEqual([1, 0]); }
  // The fee is asked for by what is left then.
  { const { s, c } = hungry(6, 7, { step, fee: { op: 'min', a: 1, b: { op: '/', a: { stat: 'coins', of: 'actor' }, b: 7 } } }); expect(wants(s, c)).toMatchObject({ qty: 2 }); }
});

test('what they set out to buy is asked for by what is left when they are there, not before they start', () => {
  // A coin a step from seven up, and two for buying from seven up: with seven they arrive with six, and buying is free.
  const step: Expr = { op: 'min', a: 1, b: { op: '/', a: { stat: 'coins', of: 'actor' }, b: 7 } }, fee: Expr = { op: 'min', a: 2, b: { op: '*', a: 2, b: { op: '-', a: { stat: 'coins', of: 'actor' }, b: 6 } } };
  const { s, c } = hungry(6, 7, { step, fee }), a = wants(s, c); expect(a).toMatchObject({ qty: 2 }); c.driver = 'routine'; let got = 0; const failed: string[] = [];
  for (let i = 0; i < 600 && !got; i++) for (const e of applyTick(s, [])) { if (e.type === 'item_sold') got++; if (e.type === 'action_failed') failed.push(String(e.data.error)); }
  expect([got, c.coins, failed, Object.keys(c.avoid)]).toEqual([1, 0, [], []]);
  // Whoever would still have too little there is told before they start.
  const poor = hungry(6, 5, { step, fee }), dear = wants(poor.s, poor.c); expect(actionError(poor.s, poor.c.id, { ...(dear as object), qty: 2 } as never)).toBe('no_coins');
});
