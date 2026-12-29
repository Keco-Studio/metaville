import type { Action, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, bringUpToDate, countItem, createItem, createWorld, destroyItem, routinePlan } from '../src/index';
import { inVain, maySell } from '../src/may';
import { actionError } from '../src/actions';
import { atStall } from './helpers';

const bag = (c: Character) => ({ kind: 'character' as const, id: c.id });
/** A market of a dry morning, a hungry miner, and somebody who sells from the stall. */
function market(coins: number, goods: [string, number, number][], ate?: string, flag = true): { s: WorldState; c: Character; law: (requires: object | true) => void; until: (type: string) => { type: string; actorId?: string; data?: object }[] } {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), c = all.find(x => x.job === 'miner')!, o = all.find(x => x.job === 'carpenter')!; s.creatures = {}; s.offers = {}; s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 };
  s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: c.pos.x + 3, y: c.pos.y + 3 }, ownerId: null, condition: 100 } as never; for (const x of all) { if (x !== c) x.driver = 'human'; x.plan = []; x.current = null; } for (const k of new Set(c.items.map(i => i.item))) if (k !== 'tool') destroyItem(s, bag(c), k, countItem(s, bag(c), k));
  for (const [i, [item, qty, unitPrice]] of goods.entries()) { const id = `o9${i}`; s.offers[id] = { id, by: o.id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: 9e6 }; createItem(s, { kind: 'offer', id }, item, qty); }
  atStall(s, o.id); s.treasury += c.coins - coins; c.coins = coins; if (ate) c.ate = ate; else delete c.ate; c.needs = { fed: 45, energy: 95, health: 100 }; c.driver = 'routine'; if (!flag) { delete s.soundPlans; delete s.trueTerms; }
  return { s, c, law: requires => { s.rules = { ...s.rules, actions: { ...s.rules.actions, take_offer: { ...s.rules.actions.take_offer, requires: requires as never } } }; }, until: type => { const seen: { type: string; actorId?: string; data?: object }[] = []; for (let i = 0; i < 3000 && !seen.some(e => e.type === type); i++) seen.push(...(applyTick(s, []) as typeof seen).filter(e => e.actorId === c.id || (e as { targetId?: string }).targetId === c.id)); return seen; } };
}
test('whoever buys something because they are hungry eats it before they buy again', () => {
  for (const ate of [undefined, 'berries', 'pie']) { const t = market(154, [['pie', 6, 16], ['bread', 6, 6], ['meal', 6, 18]], ate), seen = t.until('item_eaten'); expect(seen.filter(e => e.type === 'item_sold'), String(ate)).toHaveLength(1); expect(t.c.coins, String(ate)).toBeGreaterThanOrEqual(154 - 52); expect(seen.some(e => e.type === 'action_failed')).toBe(false); expect(audit(t.s)).toEqual([]); }
  const t = market(108, [['meal', 6, 18]]); t.until('item_eaten'); expect(t.c.coins).toBe(72); const old = market(108, [['meal', 6, 18]], undefined, false); old.until('item_eaten'); expect(old.c.coins).toBe(54);
});
test('whoever finds the meal gone does not try to eat it', () => {
  const t = market(108, [['meal', 6, 18]]); while (!t.c.current) applyTick(t.s, []); expect(t.c.plan.at(-1)).toEqual({ type: 'eat', item: 'meal' }); destroyItem(t.s, { kind: 'offer', id: 'o90' }, 'meal', 6); delete t.s.offers.o90;
  const seen = t.until('action_failed'); expect(seen.at(-1)).toMatchObject({ type: 'action_failed' }); expect(t.c.plan).not.toContainEqual({ type: 'eat', item: 'meal' });
});
const qty = (cmp: string, b: number): object => ({ cmp, a: { arg: 'qty' }, b });
test('they buy as many as the law allows, fewer or more, and where it allows none they look elsewhere', () => {
  const buys = (requires: object | true, coins = 108, goods: [string, number, number][] = [['meal', 6, 18]], flag = true): [string, number] | null => { const t = market(coins, goods, 'berries', flag); t.law(requires); const a = routinePlan(t.s, t.c.id)[0]; return a?.type === 'take_offer' ? [t.s.offers[a.offerId]!.item, a.qty] : null; };
  expect(buys(true)).toEqual(['meal', 2]); expect(buys({ not: qty('=', 2) })).toEqual(['meal', 1]); expect(buys({ any: [qty('=', 3), qty('=', 6)] })).toEqual(['meal', 3]); expect(buys(qty('>=', 2), 40)).toEqual(['meal', 2]); expect(buys(qty('>=', 3), 40, [['meal', 6, 18], ['bread', 6, 6]])).toEqual(['bread', 3]); expect(buys(qty('>=', 7))).toBeNull();
  expect(buys({ not: qty('=', 2) }, 108, [['meal', 6, 18]], false)).toEqual(['meal', 2]);
  const t = market(108, [['meal', 6, 18]], 'berries'); t.law({ not: qty('=', 2) }); expect(t.until('item_eaten').some(e => e.type === 'action_failed')).toBe(false); expect(t.c.coins).toBe(90);
});
test('a small sale is held possible only for somebody who would still have next to nothing', () => {
  const may = (least: number, cap: number, fee = 0, coins = 3, flag = true): [boolean, string | null] => {
    const t = market(coins, []), r = t.s.rules; t.c.job = 'baker'; if (!flag) delete t.s.soundPlans; t.s.rules = { ...r, actions: { ...r.actions, post_offer: { ...r.actions.post_offer, coins: fee, requires: { all: [qty('<=', cap), { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: least }] } as never } } };
    return [maySell(t.s, t.c, 'pie'), inVain(t.s, t.c, 'pie', (w, a) => audit(w).length === 0 && actionError(w, t.c.id, a) === null)]; };
  expect(may(20, 2)[0]).toBe(false); expect(may(20, 2)[1]).toBe('sell'); expect(may(0, 2, 20)[0]).toBe(false); expect(may(0, 2, 20)[1]).toBe('sell');
  expect(may(19, 2)[0]).toBe(true); expect(may(19, 2)[1]).not.toBe('sell'); expect(may(20, 5)[0]).toBe(true); expect(may(20, 5)[1]).not.toBe('sell'); expect(may(20, 2, 0, 3, false)[0]).toBe(true);
  const old = createWorld(7, 11, 'wild'); delete old.soundPlans; bringUpToDate(old); expect(old.soundPlans).toBe(true);
});
