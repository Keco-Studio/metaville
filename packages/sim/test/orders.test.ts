import { applyTick, audit, countItem, createItem, createWorld, routinePlan } from '../src/index';
import type { Action, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { atStall } from './helpers';

/** A wild town with a market, where one has ordered something and another has nothing to do. */
function board(item: string, qty: number, unitPrice: number, land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!, rich = of('healer'), c = of('fisher'), purse = (x: Character, n: number): void => { s.ledger.coins += n - x.coins; x.coins = n; }, give = (x: Character, i: string, n: number): void => { createItem(s, { kind: 'character', id: x.id }, i, n); };
  s.creatures = {}; s.tick = 9 * 3000; for (const x of all) { x.items = []; x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; } for (const id in s.offers) delete s.offers[id]; for (const id in s.nodes) if (s.nodes[id]!.ownerId === c.id || s.nodes[id]!.ownerId === rich.id) delete s.nodes[id];
  if (land === 'wild') { const b = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...b, id: 'b900', kind: 'market', ownerId: null, pos: { x: 47, y: 47 }, condition: 100 }; } for (const b of Object.values(s.buildings)) b.condition = 100;
  // This errand needs a rock within the safety of the market, even when the hills are far away.
  if (land === 'wild') Object.values(s.nodes).find(n => n.kind === 'rock')!.pos = { x: 46, y: 47 };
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
  for (const [item, price] of [['stone', 3], ['wood', 4], ['plank', 7]] as const) { const t = board(item, 2, price); t.live(t.c, 24_000); expect(t.s.offers[t.order], item).toBeUndefined(); expect(t.c.coins, item).toBe(40 + 2 * price); expect(countItem(t.s, { kind: 'character', id: t.rich.id }, item) + Object.values(t.s.offers).reduce((n, o) => n + (o.by === t.rich.id && o.side === 'kept' && o.item === item ? o.qty : 0), 0)).toBe(2); expect(audit(t.s).filter(x => x.includes('coin'))).toEqual([]); }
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
// The healer, hurt as well, fetched eight stones and split twelve planks alone for two days, with a hundred coins in the purse and nearly everybody waiting for medicine.
test('whoever is building a place to work in has what it takes brought, as far as the purse goes', () => {
  const scene = (kind: string, coins: number, stone = 0) => { const t = board('', 0, 0), b = Object.values(t.s.buildings)[0]!; t.purse(t.rich, coins); t.s.buildings.b901 = { ...b, id: 'b901', kind, ownerId: t.rich.id, pos: { x: 60, y: 60 }, site: { step: 0, has: {} } as never }; if (stone) t.give(t.rich, 'stone', stone); t.rich.driver = 'routine'; return t; };
  const posts = (t: ReturnType<typeof scene>) => { const a = t.first(t.rich); return a.type === 'post_offer' && a.side === 'buy' ? `${a.qty} ${a.item}@${a.unitPrice}` : null; }, need = scene('healer', 100).s.rules.buildings.healer!.cost;
  expect(posts(scene('healer', 300))).toMatch(new RegExp(`^(${need.stone} stone|${need.plank} plank)@`)); expect(posts(scene('healer', 45))).toMatch(/^1 /); expect(posts(scene('healer', 40))).toBeNull(); expect(posts(scene('house', 100))).toBeNull();
  // What came in the meantime is not paid for twice.
  const t = scene('healer', 300); for (let i = 0; i < 3000 && !Object.values(t.s.offers).some(o => o.item === 'stone'); i++) applyTick(t.s, []); const o = Object.values(t.s.offers).find(x => x.item === 'stone')!; expect(o.qty).toBe(need.stone); t.rich.plan = []; t.rich.current = null; t.rich.items = t.rich.items.filter(k => k.item === 'tool');
  t.s.buildings.b901!.site!.has = { stone: need.stone! - 3 }; expect(t.first(t.rich)).toEqual({ type: 'take_offer', offerId: o.id, qty: need.stone! - 3 });
});
// The carpenter had 230 coins and a workshop that wanted seven planks, and sold every plank they made for five days.
test('what their own building still wants is not sold, and is taken back from the market', () => {
  const scene = (site: boolean, carried: number, listed: number) => { const t = board('', 0, 0), k = t.of('carpenter'), b = Object.values(t.s.buildings)[0]!, cost = t.s.rules.buildings.workshop!.cost; for (const id in t.s.nodes) if (t.s.nodes[id]!.ownerId === k.id) delete t.s.nodes[id]; t.give(k, 'tool', 1); t.s.offers.o906 = { id: 'o906', by: k.id, side: 'sell', item: 'tool', qty: 1, unitPrice: 18, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o906' }, 'tool', 1);
    if (site) t.s.buildings.b901 = { ...b, id: 'b901', kind: 'workshop', ownerId: k.id, pos: { x: 60, y: 60 }, site: { step: 4, has: { ...cost, plank: cost.plank! - 7 } } as never };
    if (carried) t.give(k, 'plank', carried); if (listed) { t.s.offers.o905 = { id: 'o905', by: k.id, side: 'sell', item: 'plank', qty: listed, unitPrice: 7, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o905' }, 'plank', listed); } k.driver = 'routine'; return t.first(k); };
  expect(scene(false, 12, 0)).toMatchObject({ type: 'post_offer', side: 'sell' }); expect(scene(true, 7, 0)).toMatchObject({ type: 'build', siteId: 'b901' }); expect(scene(true, 0, 9)).toEqual({ type: 'take_offer', offerId: 'o905', qty: 7 });
  const more = scene(true, 14, 0); expect(more).toMatchObject({ type: 'post_offer', item: 'plank' }); expect((more as { qty: number }).qty).toBeLessThanOrEqual(7);
});
// A beast lay by the rocks. For want of one stone for a tool the carpenter walked about for five days beside a half-built workshop, with 236 coins.
test('without a stone for a tool they buy one, order one, and meanwhile do what can be done by hand', () => {
  const scene = (offered: boolean, coins = 200) => { const t = board('', 0, 0), k = t.of('carpenter'), b = Object.values(t.s.buildings)[0]!, cost = t.s.rules.buildings.workshop!.cost; for (const id in t.s.nodes) if (t.s.nodes[id]!.ownerId === k.id || ['rock', 'ore_vein'].includes(t.s.nodes[id]!.kind)) delete t.s.nodes[id]; t.purse(k, coins); t.give(k, 'wood', 3);
    t.s.buildings.b901 = { ...b, id: 'b901', kind: 'workshop', ownerId: k.id, pos: { x: 60, y: 60 }, site: { step: 4, has: { ...cost, plank: cost.plank! - 7 } } as never };
    if (offered) { t.s.offers.o905 = { id: 'o905', by: t.c.id, side: 'sell', item: 'stone', qty: 4, unitPrice: 3, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o905' }, 'stone', 4); atStall(t.s, t.s.offers.o905!.by); } k.driver = 'routine'; return { ...t, k }; };
  const a = scene(true); expect(a.first(a.k)).toEqual({ type: 'take_offer', offerId: 'o905', qty: 1 });
  const b = scene(false), seen: string[] = []; for (let i = 0; i < 9000; i++) { b.k.needs = { fed: 100, energy: 100, health: 100 }; applyTick(b.s, []); const x = b.k.current?.action as { type: string; side?: string; item?: string; recipe?: string } | undefined; if (x) seen.push([x.type, x.side, x.item ?? x.recipe].filter(Boolean).join(' ')); }
  expect(seen).toContain('post_offer buy stone'); expect(seen).toContain('craft plank_by_hand'); expect(Object.values(b.s.offers).filter(o => o.item === 'stone').map(o => o.qty)).toEqual([1]);
  const poor = scene(false, 10); expect(poor.first(poor.k)).toMatchObject({ type: 'craft', recipe: 'plank_by_hand' });
});
// Petra and Mira, neither with a tool, sold one stone to each other five times in a quarter of an hour.
test('the stone and the wood for a tool are kept for it, a tool is ordered for only when there is work for one, and nobody orders what they have on sale', () => {
  const t = board('stone', 1, 3); t.c.items = t.c.items.filter(k => k.item !== 'tool'); t.give(t.c, 'stone', 1); expect(t.first(t.c)).not.toMatchObject({ type: 'take_offer' }); t.give(t.c, 'stone', 1); expect(t.first(t.c)).toMatchObject({ type: 'take_offer', offerId: t.order, qty: 1 });
  const u = board('', 0, 0), k = u.of('cook'); u.purse(k, 100); u.give(k, 'wood', 2); k.driver = 'routine'; for (const id in u.s.nodes) if (u.s.nodes[id]!.ownerId === k.id) delete u.s.nodes[id]; expect(u.first(k)).not.toMatchObject({ side: 'buy', item: 'stone' });
  const v = board('', 0, 0); v.rich.items = v.rich.items.filter(i => i.item !== 'wood'); v.s.offers.o905 = { id: 'o905', by: v.rich.id, side: 'sell', item: 'wood', qty: 2, unitPrice: 4, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(v.s, { kind: 'offer', id: 'o905' }, 'wood', 2); v.rich.driver = 'routine'; expect(v.first(v.rich)).toEqual({ type: 'take_offer', offerId: 'o905', qty: 2 });
});
// Oren bought the last planks with the coins that the builder was to have, and the bakery stood still for thirty hours with everything there.
test('what the builder is owed is not spent on materials', () => {
  const scene = (coins: number, step = 0) => { const t = board('', 0, 0), b = Object.values(t.s.buildings)[0]!, cost = t.s.rules.buildings.healer!.cost; t.purse(t.rich, coins); t.s.buildings.b901 = { ...b, id: 'b901', kind: 'healer', ownerId: t.rich.id, pos: { x: 60, y: 60 }, site: { step, has: { ...cost, plank: 0 } } as never };
    t.s.offers.o905 = { id: 'o905', by: t.c.id, side: 'sell', item: 'plank', qty: 12, unitPrice: 5, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o905' }, 'plank', 12); atStall(t.s, t.s.offers.o905!.by); t.rich.driver = 'routine'; const a = t.first(t.rich); return a.type === 'take_offer' ? a.qty : 0; };
  const wage = 4; expect(scene(5 * wage + 35)).toBe(7); expect(scene(5 * wage + 35, 4)).toBeGreaterThan(9); expect(scene(5 * wage + 200)).toBe(12);
});
test('nor on more firewood than is left over', () => {
  const logs = (coins: number): number => { const t = board('', 0, 0), b = Object.values(t.s.buildings)[0]!, cost = t.s.rules.buildings.healer!.cost; t.rich.items = t.rich.items.filter(k => k.item !== 'wood'); t.purse(t.rich, coins); t.s.buildings.b901 = { ...b, id: 'b901', kind: 'healer', ownerId: t.rich.id, pos: { x: 60, y: 60 }, site: { step: 0, has: { ...cost }, builder: t.of('healer').id } as never };
    t.s.offers.o905 = { id: 'o905', by: t.c.id, side: 'sell', item: 'wood', qty: 12, unitPrice: 3, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o905' }, 'wood', 12); atStall(t.s, t.s.offers.o905!.by); t.rich.driver = 'routine'; t.s.tick = 13 * 3000; const a = routinePlan(t.s, t.rich.id).find(a => a.type === 'take_offer' && a.offerId === 'o905') as { qty: number } | undefined; return a?.qty ?? 0; };
  expect(logs(60)).toBe(3); expect(logs(24)).toBe(1); expect(logs(21)).toBe(0);
});
// With a fee of one coin on the market Oren was left with nineteen of the twenty coins for the builder.
test('the fees of the market come out of what is left over as well', () => {
  const left = (coins: number, charge: number): [number, number] => { const t = board('', 0, 0), b = Object.values(t.s.buildings)[0]!, cost = t.s.rules.buildings.healer!.cost; t.purse(t.rich, coins); t.s.buildings.b901 = { ...b, id: 'b901', kind: 'healer', ownerId: t.rich.id, pos: { x: 60, y: 60 }, site: { step: 0, has: { ...cost, plank: 0 } } as never };
    t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, take_offer: { ...t.s.rules.actions.take_offer, coins: charge } } }; t.s.offers.o905 = { id: 'o905', by: t.c.id, side: 'sell', item: 'plank', qty: 12, unitPrice: 5, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o905' }, 'plank', 12); atStall(t.s, t.s.offers.o905!.by); t.rich.driver = 'routine';
    const a = t.first(t.rich), qty = a.type === 'take_offer' ? a.qty : 0; return [qty, coins - qty * 5 - (qty ? charge : 0)]; };
  expect(left(55, 0)).toEqual([7, 20]); expect(left(55, 1)).toEqual([6, 24]); expect(left(56, 1)).toEqual([7, 20]); expect(left(55, 5)).toEqual([6, 20]);
});
// The same coin, asked for by a law's effect, or by what happens after a sale, or on the way.
test('whatever a law takes on the way to the market is counted, however it takes it', () => {
  const levy = [{ do: 'transfer_coins' as const, from: 'actor' as const, to: 'treasury' as const, amount: 1 }], left = (coins: number, law: (r: WorldState['rules']) => WorldState['rules']): number => { const t = board('', 0, 0), b = Object.values(t.s.buildings)[0]!, cost = t.s.rules.buildings.healer!.cost; t.purse(t.rich, coins); t.s.creatures = {}; for (const c of Object.values(t.s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; } t.s.buildings.b901 = { ...b, id: 'b901', kind: 'healer', ownerId: t.rich.id, pos: { x: 60, y: 60 }, site: { step: 0, has: { ...cost, plank: 0 } } as never };
    t.s.rules = law(t.s.rules); t.s.offers.o905 = { id: 'o905', by: t.c.id, side: 'sell', item: 'plank', qty: 12, unitPrice: 5, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o905' }, 'plank', 12); atStall(t.s, t.s.offers.o905!.by);
    const plan = routinePlan(t.s, t.rich.id), had = t.rich.items.filter(k => k.item === 'plank').length; expect(plan[0]).toMatchObject({ type: 'take_offer', offerId: 'o905' }); for (let i = 0; i < 1500 && t.s.offers.o905?.qty === 12; i++) applyTick(t.s, i ? [] : [{ kind: 'plan', characterId: t.rich.id, actions: [plan[0]!] }]); expect(t.s.offers.o905?.qty ?? 0).toBeLessThan(12); void had; return t.rich.coins; };
  expect(left(55, r => r)).toBe(20); expect(left(55, r => ({ ...r, actions: { ...r.actions, take_offer: { ...r.actions.take_offer, effects: [...r.actions.take_offer.effects, ...levy] } } }))).toBe(24);
  expect(left(55, r => ({ ...r, triggers: [...r.triggers, { id: 'due', on: 'item_sold', when: true, effects: [{ ...levy[0]!, from: 'target' }] }] as never }))).toBe(24);
  // Eleven planks would cost 55, and from there on ten more: ten planks leave the wages whole, and nine would be one too few.
  expect(left(75, r => ({ ...r, triggers: [...r.triggers, { id: 'large', on: 'item_sold', when: { cmp: '>=', a: { arg: 'total' }, b: 55 }, effects: [{ ...levy[0]!, from: 'target', amount: 10 }] }] as never }))).toBe(25);
  expect(left(120, r => ({ ...r, actions: { ...r.actions, move: { ...r.actions.move, effects: [...r.actions.move.effects, ...levy] } } }))).toBeGreaterThanOrEqual(20);
});
// Halden had twenty-six coins, owed twenty, and bought three fish: the house for the sick stood still for two days and a half.
test('whoever owes the builder buys one meal and not three', () => {
  const buys = (coins: number, site: boolean): number => { const t = board('', 0, 0), b = Object.values(t.s.buildings)[0]!, cost = t.s.rules.buildings.healer!.cost; t.rich.items = []; t.purse(t.rich, coins); t.rich.needs = { fed: 40, energy: 100, health: 100 }; for (const id in t.s.nodes) delete t.s.nodes[id]; if (site) t.s.buildings.b901 = { ...b, id: 'b901', kind: 'healer', ownerId: t.rich.id, pos: { x: 60, y: 60 }, site: { step: 0, has: { ...cost } } as never };
    t.s.offers.o905 = { id: 'o905', by: t.c.id, side: 'sell', item: 'fish', qty: 6, unitPrice: 4, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(t.s, { kind: 'offer', id: 'o905' }, 'fish', 6); atStall(t.s, t.s.offers.o905!.by); t.rich.driver = 'routine'; const a = t.first(t.rich); return a.type === 'take_offer' ? a.qty : 0; };
  expect(buys(40, false)).toBe(3); expect(buys(40, true)).toBe(1); expect(buys(8, true)).toBe(1); expect(buys(110, true)).toBe(3);
});
test('stone broken out of a vein counts for an order of stone and not for one of ore', () => {
  const goes = (item: 'stone' | 'ore', other: 'stone' | 'ore' | null, queued: boolean, flag = true): boolean => {
    const t = board(item, 2, 5), o = t.of('farmer'); for (const n of Object.values(t.s.nodes)) if (n.kind === 'rock' || n.kind === 'ore_vein') n.amount = 0; t.s.nodes.v9 = { id: 'v9', kind: 'ore_vein', pos: { x: 46, y: 47 }, amount: 20, ownerId: null }; if (!flag) delete t.s.trueCounts;
    const dig: Action = { type: 'gather', targetId: 'v9', ...(other === 'stone' ? { stone: true as const } : {}) }; if (other) { o.plan = queued ? [dig, dig] : [dig]; if (!queued) o.current = { action: dig, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; }
    t.c.job = 'hunter'; return routinePlan(t.s, t.c.id).some(a => a.type === 'gather' && a.targetId === 'v9' && !!a.stone === (item === 'stone'));
  };
  for (const item of ['stone', 'ore'] as const) for (const queued of [true, false]) { expect(goes(item, null, queued)).toBe(true); expect(goes(item, item, queued), `${item} ${queued}`).toBe(false); expect(goes(item, item === 'ore' ? 'stone' : 'ore', queued), `other than ${item} ${queued}`).toBe(true); }
  expect(goes('ore', 'stone', true, false)).toBe(false);
});
/** An order at the market, a vein beside it with no rocks about, and a hunter with time on their hands. */
function vein(item: 'stone' | 'ore', qty: number, flag = true) {
  const t = board(item, qty, 5), o = t.of('farmer'); for (const n of Object.values(t.s.nodes)) if (n.kind === 'rock' || n.kind === 'ore_vein') n.amount = 0; t.s.nodes.v9 = { id: 'v9', kind: 'ore_vein', pos: { x: 46, y: 47 }, amount: 20, ownerId: null }; if (!flag) { delete t.s.soundPlans; delete t.s.trueLots; } t.c.job = 'hunter';
  const dig: Action = { type: 'gather', targetId: 'v9', ...(item === 'stone' ? { stone: true as const } : {}) }, digs = (): number => routinePlan(t.s, t.c.id).filter(a => a.type === 'gather' && a.targetId === 'v9').length; return { ...t, o, dig, digs };
}
test('an order draws no more work than it asks for, and what somebody has already got for it counts', () => {
  for (const item of ['stone', 'ore'] as const) {
    expect(vein(item, 2).digs()).toBe(2); expect(vein(item, 1).digs()).toBe(1); expect(vein(item, 9).digs()).toBe(4); expect(vein(item, 2, false).digs()).toBe(4);
    // One is in the bag and the second is being broken out.
    const at = (flag: boolean): number => { const t = vein(item, 2, flag); t.o.driver = 'routine'; t.give(t.o, item, 1); t.give(t.o, 'tool', 1); t.o.current = { action: t.dig, path: [], phase: 'doing', ticksLeft: 900, repaths: 0 }; return t.digs(); }; expect(at(true), item).toBe(0); expect(at(false), item).toBe(4);
    // Both are in the bag, and nothing is said yet about bringing them.
    const both = vein(item, 2); both.o.driver = 'routine'; both.give(both.o, item, 2); both.give(both.o, 'tool', 1); expect(both.digs(), item).toBe(0);
  }
});
test('whoever is out on an errand stops when nobody wants it any more', () => {
  const run = (flag: boolean): number => { const t = vein('stone', 4, flag); t.c.driver = 'routine'; let got = 0; const go = (n: number): void => { for (let i = 0; i < n; i++) { t.c.needs = { fed: 100, energy: 100, health: 100 }; got += applyTick(t.s, []).filter(e => e.type === 'item_gathered' && e.actorId === t.c.id).length; } }; while (got < 1) go(1);
    const o = Object.values(t.s.offers).find(x => x.side === 'buy')!; t.rich.coins += o.coins; delete t.s.offers[o.id]; expect(t.c.plan.length).toBeGreaterThan(0); go(3000); return got; };
  expect(run(true)).toBeLessThanOrEqual(2); expect(run(false)).toBeGreaterThan(2);
});
