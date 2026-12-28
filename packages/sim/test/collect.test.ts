import type { Action, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, routinePlan } from '../src/index';
import { C, give, marketWorld, plan, run } from './helpers';

const act = (s: WorldState, id: string, a: Action) => [...applyTick(s, [plan(id, a)]), ...run(s, 200)];
/** c1 has ordered two fish and gone far away, and c2 brings one of them. */
function ordered(fresh = true) {
  const s = marketWorld(); if (fresh) s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.tick = 36_000; s.weather = { kind: 'clear', untilTick: 1e9 }; give(s, 'c2', 'fish', 2);
  act(s, 'c1', { type: 'post_offer', side: 'buy', item: 'fish', qty: 2, unitPrice: 5 }); const o = Object.keys(s.offers)[0]!; act(s, 'c1', { type: 'move', to: { x: 0, y: 0 } });
  return { s, bring: () => act(s, 'c2', { type: 'take_offer', offerId: o, qty: 1 }), kept: () => Object.values(s.offers).filter(x => x.side === 'kept'), fish: (id: string) => countItem(s, C(id), 'fish') };
}
test('what somebody ordered waits for them at the market, and whoever brought it is paid at once', () => {
  const t = ordered(), had = t.s.characters.c2!.coins; t.bring(); expect(t.fish('c1')).toBe(0); expect(t.s.characters.c2!.coins).toBe(had + 5); expect(t.kept()).toMatchObject([{ by: 'c1', item: 'fish', qty: 1 }]); t.bring(); expect(t.kept()).toMatchObject([{ qty: 2 }]); expect(Object.keys(t.s.offers)).toHaveLength(1);
  // It is nobody else's.
  act(t.s, 'c3', { type: 'take_offer', offerId: t.kept()[0]!.id, qty: 1 }); expect(t.s.characters.c3!.lastError).toBe('bad_target'); expect(audit(t.s)).toEqual([]);
  expect(routinePlan(t.s, 'c1')).toEqual([{ type: 'take_offer', offerId: t.kept()[0]!.id, qty: 2 }]); act(t.s, 'c1', routinePlan(t.s, 'c1')[0]!); expect(t.fish('c1')).toBe(2); expect(t.s.offers).toEqual({}); expect(audit(t.s)).toEqual([]);
});
test('whoever stands there gets it in their hands, and in towns of old it is as it was', () => {
  const t = ordered(); act(t.s, 'c1', { type: 'move', to: { x: 5, y: 6 } }); t.bring(); expect(t.fish('c1')).toBe(1); expect(t.kept()).toEqual([]); const u = ordered(false); u.bring(); expect(u.fish('c1')).toBe(1);
});
test('nobody orders again what already waits for them, and it is not lost when it is left for long', () => {
  const t = ordered(); t.bring(); t.bring(); t.s.tick += 72_000 * 40; run(t.s, 5); expect(t.kept()).toEqual([]); expect(t.fish('c1')).toBe(2); expect(audit(t.s)).toEqual([]);
});
