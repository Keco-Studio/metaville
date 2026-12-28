import type { Action, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, optionsFor, routinePlan } from '../src/index';
import { takeRules } from '../src/laws';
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
  const t = ordered(); t.bring(); t.bring(); t.s.tick += 72_000 * 40; run(t.s, 5); expect(t.kept()).toEqual([]); expect(t.fish('c1')).toBe(0); expect(Object.values(t.s.piles).map(p => p.items.map(i => [i.item, i.qty]))).toEqual([[['fish', 2]]]); expect(audit(t.s)).toEqual([]);
});
test('nobody buys another while the one they paid for waits', () => {
  for (const [item, set] of [['medicine', 'ill'], ['bread', 'hungry'], ['tool', 'tool']] as const) {
    const s = marketWorld(); s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.tick = 36_000; s.weather = { kind: 'clear', untilTick: 1e9 }; const c = s.characters.c1!; give(s, 'c2', item, 1); act(s, 'c1', { type: 'post_offer', side: 'buy', item, qty: 1, unitPrice: 5 }); act(s, 'c1', { type: 'move', to: { x: 0, y: 0 } });
    act(s, 'c2', { type: 'take_offer', offerId: Object.keys(s.offers)[0]!, qty: 1 }); const kept = Object.values(s.offers)[0]!; expect(kept.side).toBe('kept'); give(s, 'c3', item, 1); act(s, 'c3', { type: 'post_offer', side: 'sell', item, qty: 1, unitPrice: 1 });
    c.job = 'woodcutter'; if (set === 'ill') c.illUntil = s.tick + 90_000; if (set === 'hungry') c.needs.fed = 40; expect(routinePlan(s, 'c1')[0], item).toEqual({ type: 'take_offer', offerId: kept.id, qty: 1 });
  }
});
test('a law against new offers leaves what was paid for where it is, to be fetched', () => {
  const t = ordered(); t.bring(); t.bring(); const { s } = t; act(s, 'c3', { type: 'post_offer', side: 'buy', item: 'wood', qty: 1, unitPrice: 5 }); const off = (what: 'post_offer' | 'take_offer', enabled: boolean) => { const r = structuredClone(s.rules); r.actions[what].enabled = enabled; takeRules(s, r); };
  off('post_offer', false); expect(t.kept()).toMatchObject([{ qty: 2 }]); expect(Object.keys(s.offers)).toHaveLength(1); off('take_offer', false); expect(t.kept()).toHaveLength(1); off('take_offer', true); const e = act(s, 'c1', { type: 'take_offer', offerId: t.kept()[0]!.id, qty: 2 }); expect(t.fish('c1')).toBe(2); expect(e.find(x => x.type === 'offer_withdrawn')?.data).toMatchObject({ kept: 1 }); expect(audit(s)).toEqual([]);
});
test('the sale says whether it was handed over or left at the market, and the buyer is told what waits', () => {
  const t = ordered(); expect(t.bring().find(e => e.type === 'item_sold')?.data).toMatchObject({ kept: 1 }); expect(optionsFor(t.s, 'c1').map(o => o.label)).toContain('Walk to the market, where 1 fish waits for you'); expect(optionsFor(t.s, 'c3').map(o => o.label).join()).not.toContain('waits');
  act(t.s, 'c1', { type: 'move', to: { x: 5, y: 6 } }); expect(t.bring().find(e => e.type === 'item_sold')?.data.kept).toBeUndefined();
});
test('when what they ordered comes while they are on the way to buy another, by habit they fetch it instead; a person at the keys does as they please', () => {
  const go = (driver: 'routine' | 'human', late: number) => {
    const s = marketWorld(); s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.tick = 36_000; s.weather = { kind: 'clear', untilTick: 1e9 }; const c = s.characters.c1!; give(s, 'c2', 'tool', 1); act(s, 'c1', { type: 'post_offer', side: 'buy', item: 'tool', qty: 1, unitPrice: 5 }); const order = Object.keys(s.offers)[0]!; act(s, 'c1', { type: 'move', to: { x: 0, y: 0 } });
    give(s, 'c3', 'tool', 1); act(s, 'c3', { type: 'post_offer', side: 'sell', item: 'tool', qty: 1, unitPrice: 9 }); act(s, 'c2', { type: 'move', to: { x: 6, y: 5 } }); const sale = Object.values(s.offers).find(o => o.side === 'sell')!.id;
    c.job = 'woodcutter'; applyTick(s, [plan('c1', { type: 'take_offer', offerId: sale, qty: 1 })]); run(s, late); c.driver = driver; applyTick(s, [plan('c2', { type: 'take_offer', offerId: order, qty: 1 })]); const e = run(s, 160).filter(x => x.actorId === 'c1' || x.targetId === 'c1');
    expect(e.some(x => x.type === 'action_failed')).toBe(false); expect(audit(s)).toEqual([]); return [c.coins, countItem(s, C('c1'), 'tool')];
  };
  expect(go('routine', 3)).toEqual([95, 1]); expect(go('human', 3)).toEqual([86, 1]);
});
test('whoever gets what they ordered into their hands does not go on to pay another seller for it', () => {
  const go = (driver: 'routine' | 'human', other = false) => {
    const s = marketWorld(); s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.tick = 36_000; s.weather = { kind: 'clear', untilTick: 1e9 }; const c = s.characters.c1!; give(s, 'c2', 'tool', 1); give(s, 'c3', 'tool', 1); give(s, 'c3', 'stone', 1);
    act(s, 'c1', { type: 'post_offer', side: 'buy', item: 'tool', qty: 1, unitPrice: 5 }); const order = Object.keys(s.offers)[0]!; for (const item of ['tool', 'stone']) act(s, 'c3', { type: 'post_offer', side: 'sell', item, qty: 1, unitPrice: 9 }); act(s, 'c2', { type: 'move', to: { x: 6, y: 5 } });
    c.job = 'woodcutter'; const sale = Object.values(s.offers).find(o => o.side === 'sell' && o.item === (other ? 'stone' : 'tool'))!.id; applyTick(s, [plan('c2', { type: 'take_offer', offerId: order, qty: 1 })]); run(s, 4); applyTick(s, [plan('c1', { type: 'take_offer', offerId: sale, qty: 1 })]); c.driver = driver; expect(c.current).toMatchObject({ phase: 'doing' });
    const before = c.coins, e = run(s, 40); expect(e.find(x => x.type === 'item_sold' && x.actorId === 'c2')).toBeDefined(); expect(e.some(x => x.type === 'action_failed' && x.actorId === 'c1')).toBe(false); expect(audit(s)).toEqual([]); return [before - c.coins, countItem(s, C('c1'), 'tool')];
  };
  expect(go('routine')).toEqual([0, 1]); expect(go('routine', true)).toEqual([9, 1]); expect(go('human')).toEqual([9, 2]);
});
