import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { applyTick, createItem, createWorld, fee, footprint, routinePlan } from '../src/index';

/** Mira's house waits for its next step: everything is there and Fenn has been asked, and there is a market. */
function waiting(coins: number, carried: [string, number][]): { s: WorldState; mira: Character; fenn: Character; id: string } {
  const s = createWorld(3, 11, 'wild'), all = Object.values(s.characters), mira = all.find(c => c.name === 'Mira')!, fenn = all.find(c => c.job === 'carpenter')!, id = 'b900';
  s.creatures = {}; for (const n of Object.values(s.nodes)) if (n.ownerId === mira.id) { n.amount = 0; delete n.tilled; } s.buildings['b901'] = { id: 'b901', kind: 'market', pos: { x: mira.pos.x + 8, y: mira.pos.y }, ownerId: null, condition: 100 };
  s.buildings[id] = { id, kind: 'house', pos: { x: mira.pos.x + 3, y: mira.pos.y + 6 }, ownerId: mira.id, condition: 100, why: 'x', site: { step: 3, has: { ...s.rules.buildings.house!.cost }, builder: fenn.id } };
  s.ledger.coins += coins - mira.coins; mira.coins = coins; mira.needs = { fed: 90, energy: 90, health: 100 };
  for (const [item, n] of [['bread', 1] as [string, number], ...carried]) createItem(s, { kind: 'character', id: mira.id }, item, n); fenn.pos = { x: 5, y: 5 };
  s.tick = 72_000 * 3 + 30_000; return { s, mira, fenn, id };
}
const sells = (s: WorldState, c: Character): string[] => { const out: string[] = []; for (const a of routinePlan(s, c.id)) if (a.type === 'post_offer' && a.side === 'sell') out.push(`${a.qty} ${a.item}`); return out; };
test('whoever cannot pay the builder who waits for them offers the odd things they carry', () => {
  const { s, mira } = waiting(0, [['ore', 4]]); expect(sells(s, mira)).toEqual(['4 ore']);
  s.offers['o1'] = { id: 'o1', by: mira.id, side: 'sell', item: 'ore', qty: 4, unitPrice: 5, items: [{ item: 'ore', qty: 4, bornDay: 1, wear: 0 }], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9 }; s.nextId++; expect(sells(s, mira)).toEqual([]);
});
test('they keep their tool and what they need to eat, and whoever can pay sells nothing for it', () => {
  const poor = waiting(0, [['tool', 1], ['fish', 2]]); expect(sells(poor.s, poor.mira)).toEqual([]);
  const able = waiting(5, [['ore', 4]]); expect(able.mira.coins).toBeGreaterThanOrEqual(fee(able.s)); expect(sells(able.s, able.mira)).toEqual([]);
  const none = waiting(0, [['ore', 4]]); delete none.s.buildings[none.id]; expect(sells(none.s, none.mira)).toEqual([]);
  // What is built for everyone, the town pays for.
  const town = waiting(0, [['ore', 4]]); Object.assign(town.s.buildings[town.id]!, { ownerId: null, forTown: true }); expect(sells(town.s, town.mira)).toEqual([]);
});
test('a builder who has gone away for now is not waited for: another is asked', () => {
  const { s, mira, fenn, id } = waiting(60, []), other = Object.values(s.characters).find(c => c.job === 'miner')!; other.skills.building = 9; other.status = 'awake';
  const asks = () => routinePlan(s, mira.id).find(a => a.type === 'build' && 'inviteId' in a); expect(asks()).toBeUndefined();
  fenn.lodged = true; expect(asks()).toMatchObject({ siteId: id, inviteId: other.id });
});
