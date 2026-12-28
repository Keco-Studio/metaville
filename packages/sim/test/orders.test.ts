import { applyTick, audit, countItem, createItem, createWorld, routinePlan } from '../src/index';
import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';

/** A wild town with a market, where one has ordered something and another has nothing to do. */
function board(item: string, qty: number, unitPrice: number, land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!, rich = of('healer'), c = of('fisher'), purse = (x: Character, n: number): void => { s.ledger.coins += n - x.coins; x.coins = n; }, give = (x: Character, i: string, n: number): void => { createItem(s, { kind: 'character', id: x.id }, i, n); };
  s.creatures = {}; s.tick = 9 * 3000; for (const x of all) { x.items = []; x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; } for (const id in s.offers) delete s.offers[id]; for (const id in s.nodes) if (s.nodes[id]!.ownerId === c.id || s.nodes[id]!.ownerId === rich.id) delete s.nodes[id];
  if (land === 'wild') { const b = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...b, id: 'b900', kind: 'market', ownerId: null, pos: { x: 47, y: 47 }, condition: 100 }; } for (const b of Object.values(s.buildings)) b.condition = 100;
  purse(rich, 300); purse(c, 40); give(c, 'fish', 20); give(c, 'wood', 1); give(c, 'tool', 1); give(rich, 'tool', 1);
  if (qty) { applyTick(s, [{ kind: 'plan', characterId: rich.id, actions: [{ type: 'post_offer', side: 'buy', item, qty, unitPrice }] }]); while (rich.current || rich.plan.length) applyTick(s, []); }
  const order = Object.keys(s.offers)[0]!; s.tick = 9 * 3000; c.driver = 'routine'; return { s, c, rich, order, of, purse, give, first: (x: Character) => routinePlan(s, x.id)[0]!, live: (x: Character, ticks: number) => { x.driver = 'routine'; for (let i = 0; i < ticks; i++) { x.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, []); } } };
}
// Six people put orders on the board in the paid town. Nobody filled one, and their neighbours stood about.
test('whoever has what somebody ordered, and can spare it, brings it', () => {
  const t = board('stone', 6, 3); t.give(t.c, 'stone', 4); expect(t.first(t.c)).toEqual({ type: 'take_offer', offerId: t.order, qty: 4 });
  // Not the log for tonight, nor the only tool; and what they live by not for next to nothing.
  for (const item of ['wood', 'tool']) { const u = board(item, 1, 5); u.c.job = 'miner'; expect(u.first(u.c)).not.toMatchObject({ type: 'take_offer', offerId: u.order }); }
  const v = board('fish', 5, 1); expect(v.first(v.c)).not.toMatchObject({ offerId: v.order }); const w = board('fish', 5, 4); expect(w.first(w.c)).toMatchObject({ type: 'take_offer', offerId: w.order, qty: 5 });
});
test('whoever has nothing else to do fetches it, or makes it by hand, and is paid', () => {
  for (const [item, price] of [['stone', 3], ['wood', 4], ['plank', 7]] as const) { const t = board(item, 2, price); t.live(t.c, 24_000); expect(t.s.offers[t.order], item).toBeUndefined(); expect(t.c.coins, item).toBe(40 + 2 * price); expect(countItem(t.s, { kind: 'character', id: t.rich.id }, item)).toBe(2); expect(audit(t.s).filter(x => x.includes('coin'))).toEqual([]); }
});
test('nobody sets out for an order that others are already fetching for, or that is not worth the way', () => {
  const t = board('stone', 2, 3); t.c.job = 'hunter'; const goes = (): boolean => { for (let i = 0; i < 30; i++) { const a = t.first(t.c); if (a.type === 'gather' && t.s.rules.nodes[t.s.nodes[a.targetId]!.kind]!.item === 'stone') return true; } return false; }; expect(goes()).toBe(true);
  const rock = Object.values(t.s.nodes).find(n => t.s.rules.nodes[n.kind]!.item === 'stone')!, o = t.of('farmer'); o.plan = [1, 2].map(() => ({ type: 'gather' as const, targetId: rock.id })); expect(goes()).toBe(false); o.plan = []; t.c.hurtUntil = t.s.tick + 90_000; expect(goes()).toBe(false);
  const u = board('plank', 2, 1); u.live(u.c, 12_000); expect(u.s.offers[u.order]).toBeDefined();
});
test('the well-off order what they lack and nobody sells, once, for a fair price; others and old towns do not', () => {
  const t = board('wood', 0, 0), asks = () => t.first(t.rich); expect(asks()).toMatchObject({ type: 'post_offer', side: 'buy', item: 'wood' });
  t.c.driver = 'human'; t.live(t.rich, 3000); const mine = Object.values(t.s.offers).filter(o => o.by === t.rich.id && o.side === 'buy'); expect(mine).toHaveLength(1); expect(mine[0]!.unitPrice).toBeGreaterThanOrEqual(3); expect(mine[0]!.unitPrice * mine[0]!.qty).toBeLessThan(60);
  const poor = board('wood', 0, 0); poor.purse(poor.rich, 100); expect(poor.first(poor.rich)).not.toMatchObject({ type: 'post_offer', side: 'buy' }); const old = board('wood', 0, 0, 'settled'); expect(old.first(old.rich)).not.toMatchObject({ type: 'post_offer', side: 'buy' });
  // A woodcutter fetches their own.
  const own = board('wood', 0, 0), b = own.of('woodcutter'); own.purse(b, 400); expect(own.first(b)).not.toMatchObject({ type: 'post_offer', side: 'buy', item: 'wood' });
});
// Two who had each ordered wood sold each other the same logs, over and over.
test('who is still waiting for something does not sell theirs, and takes an order back once there is enough', () => {
  const t = board('wood', 6, 4); t.purse(t.c, 80); t.give(t.c, 'wood', 2); const mine = 'o901'; expect(t.first(t.c)).toMatchObject({ type: 'take_offer', offerId: t.order, qty: 2 });
  t.s.offers[mine] = { ...t.s.offers[t.order]!, id: mine, by: t.c.id, qty: 4, coins: 16 }; t.purse(t.c, 64); expect(t.first(t.c)).not.toMatchObject({ type: 'take_offer', offerId: t.order });
  const u = board('wood', 6, 4); u.give(u.rich, 'wood', 2); u.rich.driver = 'routine'; expect(u.first(u.rich)).toEqual({ type: 'take_offer', offerId: u.order, qty: 2 }); u.give(u.rich, 'wood', 9); expect(u.first(u.rich)).toEqual({ type: 'take_offer', offerId: u.order, qty: 6 });
  // What somebody asked for themselves, at a price of their own, is theirs to take back.
  const v = board('wood', 6, 9); v.give(v.rich, 'wood', 9); v.rich.driver = 'routine'; expect(v.first(v.rich)).not.toMatchObject({ offerId: v.order });
});
test('nobody delivers at a loss: what the law and the way cost is counted against what it brings', () => {
  const fee = (type: 'take_offer' | 'move', coins: number, have: number) => { const t = board('stone', 6, 3); t.give(t.c, 'stone', have); t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, [type]: { ...t.s.rules.actions[type], coins } } }; const a = t.first(t.c); return a.type === 'take_offer' && a.offerId === t.order; };
  expect(fee('take_offer', 1, 1)).toBe(true); expect(fee('take_offer', 5, 1)).toBe(false); expect(fee('take_offer', 5, 5)).toBe(true); expect(fee('move', 1, 1)).toBe(false);
});
test('no more set out than are needed, somebody else goes if one turns back, and whoever comes too late knows at once', () => {
  const t = board('stone', 2, 3), o = t.of('farmer'), p = t.of('miner'); for (const x of [t.c, o, p]) t.give(x, 'stone', 3); const goes = () => t.first(t.c).type === 'take_offer'; expect(goes()).toBe(true);
  o.plan = [{ type: 'take_offer', offerId: t.order, qty: 1 }]; expect(t.first(t.c)).toMatchObject({ qty: 1 }); p.plan = [{ type: 'take_offer', offerId: t.order, qty: 1 }]; expect(goes()).toBe(false); p.plan = []; expect(goes()).toBe(true); o.plan = [];
  t.c.driver = 'ai'; t.c.pos = { x: 60, y: 60 }; t.c.plan = [{ type: 'take_offer', offerId: t.order, qty: 2 }]; for (let i = 0; i < 6; i++) applyTick(t.s, []); expect(t.c.current?.phase).toBe('walking'); t.s.ledger.coins -= t.s.offers[t.order]!.coins; delete t.s.offers[t.order];
  for (let i = 0; i < 6; i++) applyTick(t.s, []); expect(t.c.current).toBeNull(); expect(t.c.lastError).toBe('bad_target');
});
// Halden sold the eight planks for the bookcase, ordered five new ones, and bought the same five back.
test('what was bought for a purpose is kept for it, and what is over can still be sold', () => {
  const t = board('plank', 5, 7); t.purse(t.c, 200); t.give(t.c, 'plank', 8); const home = t.s.buildings[t.c.homeId!]!; home.kind = 'house'; const gives = () => { const a = t.first(t.c); return a.type === 'take_offer' && a.offerId === t.order ? a.qty : 0; };
  expect(gives()).toBe(0); t.give(t.c, 'plank', 2); expect(gives()).toBe(2); t.purse(t.c, 40); expect(gives()).toBe(5); t.purse(t.c, 200); home.comfort = 9; expect(gives()).toBe(5);
  const u = board('wood', 6, 4); u.purse(u.c, 200); u.give(u.c, 'wood', 5); expect(u.first(u.c)).not.toMatchObject({ offerId: u.order }); u.give(u.c, 'wood', 2); expect(u.first(u.c)).toMatchObject({ offerId: u.order, qty: 2 });
});
test('an order that shrinks while they stand at the counter is not filled at a loss', () => {
  for (const [driver, sells] of [['routine', false], ['human', true]] as const) { const t = board('stone', 6, 3); t.give(t.c, 'stone', 5); t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, take_offer: { ...t.s.rules.actions.take_offer, coins: 5 } } }; t.c.driver = driver; t.c.pos = { x: 47, y: 51 }; t.c.plan = [{ type: 'take_offer', offerId: t.order, qty: 5 }];
    for (let i = 0; i < 200 && t.c.current?.phase !== 'doing'; i++) applyTick(t.s, []); const o = t.s.offers[t.order]!; expect(o.qty).toBe(6); t.s.ledger.coins -= 15; o.coins -= 15; o.qty = 1; const was = t.c.coins; for (let i = 0; i < 20 && t.c.current?.phase === 'doing' && t.c.current.action.type === 'take_offer'; i++) applyTick(t.s, []); expect(countItem(t.s, { kind: 'character', id: t.c.id }, 'stone')).toBe(sells ? 4 : 5); expect(t.c.coins).toBe(sells ? was - 2 : was); }
});
