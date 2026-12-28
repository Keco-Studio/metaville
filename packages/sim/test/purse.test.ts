import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { applyTick, countItem, createItem, createWorld, distance, footprint, isWalkable, routinePlan } from '../src/index';

/** Somebody hungry some way off from a market where bread is for sale, with nothing to eat. */
function hungry(bread: number, coins: number, laws: { fee?: number; step?: number }): { s: WorldState; c: Character; steps: number } {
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
