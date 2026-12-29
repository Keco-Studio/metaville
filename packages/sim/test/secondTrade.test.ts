import { applyTick, bringUpToDate, countItem, createItem, createWorld, destroyItem, routinePlan } from '../src/index';
import type { Character } from '@metaville/shared';
import { expect, test } from 'vitest';
import { atStall } from './helpers';

/** A forager with nothing to do of their own, a market, and a woodcutter who asks this much for plenty of wood. */
function dear(price: number, coins: number, land: 'wild' | 'settled' = 'wild') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), c = all.find(x => x.job === 'forager')!, b = all.find(x => x.job === 'woodcutter')!; s.creatures = {}; s.tick = 9 * 3000;
  for (const x of all) { x.items = []; x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; } s.offers = {}; for (const id in s.nodes) if (s.nodes[id]!.ownerId === c.id) delete s.nodes[id];
  if (land === 'wild') s.buildings.b900 = { ...Object.values(s.buildings)[0]!, id: 'b900', kind: 'market', ownerId: null, pos: { x: 47, y: 47 }, condition: 100 }; for (const x of Object.values(s.buildings)) x.condition = 100;
  s.ledger.coins += coins - c.coins; c.coins = coins; createItem(s, { kind: 'character', id: c.id }, 'tool', 1); createItem(s, { kind: 'character', id: c.id }, 'wood', 1); c.driver = 'routine'; c.job = 'idler';
  s.offers.o900 = { id: 'o900', by: b.id, side: 'sell', item: 'wood', qty: 12, unitPrice: price, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(s, { kind: 'offer', id: 'o900' }, 'wood', 12); s.sales = [1, 2, 3].map(() => ({ tick: s.tick - 10, item: 'wood', qty: 2, unitPrice: price })) as never; if (land === 'wild') atStall(s, b.id);
  return { s, c, all, goes: () => { const a = routinePlan(s, c.id)[0]!; return a.type === 'gather' && s.nodes[a.targetId]!.kind === 'tree'; } };
}
// Wood went from 3 coins to 10, the woodcutter had 465, and those with 15 stood beside the trees.
test('whoever has little and time to spare gathers what has become dear, and asks less for it', () => {
  const t = dear(9, 40); expect(t.goes()).toBe(true); createItem(t.s, { kind: 'character', id: t.c.id }, 'wood', 6);
  expect(routinePlan(t.s, t.c.id)[0]).toEqual({ type: 'post_offer', side: 'sell', item: 'wood', qty: 6, unitPrice: 8 });
});
test('not at a usual price, nor with a full purse, nor hurt, nor where enough others are at it, nor in old towns', () => {
  expect(dear(3, 40).goes()).toBe(false); expect(dear(9, 150).goes()).toBe(false); expect(dear(9, 40, 'settled').goes()).toBe(false); const h = dear(9, 40); h.c.hurtUntil = h.s.tick + 90_000; expect(h.goes()).toBe(false);
  const t = dear(9, 40), tree = Object.values(t.s.nodes).find(n => n.kind === 'tree')!, others = t.all.filter((x: Character) => x !== t.c && x.job !== 'woodcutter'); others[0]!.plan = [{ type: 'gather', targetId: tree.id }]; expect(t.goes()).toBe(true); others[1]!.plan = [{ type: 'gather', targetId: tree.id }]; expect(t.goes()).toBe(false);
});
test('left alone, they earn by it, and the price comes down', () => {
  const t = dear(9, 40); for (let i = 0; i < 30_000; i++) { t.c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(t.s, []); } const mine = Object.values(t.s.offers).filter(o => o.by === t.c.id && o.item === 'wood'); expect(mine).toHaveLength(1); expect(mine[0]!.unitPrice).toBe(8); expect(countItem(t.s, { kind: 'offer', id: mine[0]!.id }, 'wood')).toBeGreaterThan(3);
});
/** The same town, but it is bread that has become dear, and the farmer cannot sell the grain. */
function loaves(price: number, coins: number, grain: number, own = false) {
  const t = dear(3, coins), farmer = t.all.find(x => x.job === 'farmer')!, baker = t.all.find(x => x.job === 'baker')!, C = (id: string) => ({ kind: 'character' as const, id }); createItem(t.s, C(t.c.id), 'bread', 3);
  t.s.offers.o901 = { ...t.s.offers.o900!, id: 'o901', by: baker.id, item: 'bread', qty: 8, unitPrice: price }; createItem(t.s, { kind: 'offer', id: 'o901' }, 'bread', 8); if (grain) { t.s.offers.o902 = { ...t.s.offers.o900!, id: 'o902', by: own ? t.c.id : farmer.id, item: 'grain', qty: 30, unitPrice: grain }; createItem(t.s, { kind: 'offer', id: 'o902' }, 'grain', 30); }
  return { ...t, first: () => routinePlan(t.s, t.c.id)[0]!, give: (i: string, n: number) => createItem(t.s, C(t.c.id), i, n) };
}
// Grain lay unsold at one coin beside bread at twelve, and a farmer with seven coins looked on.
test('what can be made by hand is made to sell when it has become dear, from what is bought, taken back or at hand', () => {
  const t = loaves(12, 40, 1); expect(t.first()).toMatchObject({ type: 'take_offer', offerId: 'o902' }); expect(loaves(12, 40, 1, true).first()).toMatchObject({ type: 'take_offer', offerId: 'o902' });
  t.give('grain', 6); expect(t.first()).toEqual({ type: 'craft', recipe: 'bread_by_hand', targetId: null }); t.give('bread', 5); expect(t.first()).toEqual({ type: 'post_offer', side: 'sell', item: 'bread', qty: 5, unitPrice: 11 });
});
test('not at a usual price, nor when what goes into it costs too much, nor by somebody with plenty', () => {
  for (const [price, coins, grain] of [[8, 40, 1], [12, 40, 5], [12, 150, 1]] as const) { const t = loaves(price, coins, grain); expect(t.first(), `${price} ${coins} ${grain}`).not.toMatchObject({ offerId: 'o902' }); }
});
test('the poorest see what is dear too, though they could not buy it themselves', () => {
  expect(dear(9, 3).goes()).toBe(true); expect(loaves(12, 4, 1).first()).toMatchObject({ type: 'take_offer', offerId: 'o902' });
});
test('the price is seen from any purse, but a fee they cannot pay keeps them from selling', () => {
  const has = (coins: number, fee: number) => { const t = dear(9, coins); createItem(t.s, { kind: 'character', id: t.c.id }, 'wood', 6); t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, post_offer: { ...t.s.rules.actions.post_offer, coins: fee } } }; return routinePlan(t.s, t.c.id)[0]!; };
  for (const coins of [0, 8, 9]) expect(has(coins, 0), `${coins}`).toMatchObject({ type: 'post_offer', item: 'wood', qty: 6, unitPrice: 8 });
  expect(has(3, 5)).not.toMatchObject({ type: 'post_offer' }); expect(has(5, 5)).toMatchObject({ type: 'post_offer' });
});
// Rook took six grain off the market for bread and put them up again thirteen moments later, over and over.
test('what is fetched for handwork is worked up, not put up again', () => {
  for (const job of ['idler', 'farmer']) { const t = loaves(12, 40, 1, true); t.c.job = job; for (const id in t.s.nodes) if (t.s.nodes[id]!.kind === 'field') delete t.s.nodes[id]; const o = t.s.offers.o902!; o.unitPrice = 2; o.qty = 6; destroyItem(t.s, { kind: 'offer', id: 'o902' }, 'grain', 24); const seen: string[] = [];
    for (let i = 0; i < 9000; i++) { t.c.needs = { fed: 100, energy: 100, health: 100 }; for (const e of applyTick(t.s, [])) if (e.actorId === t.c.id && ['offer_withdrawn', 'offer_posted', 'item_crafted'].includes(e.type)) seen.push(`${e.type} ${String(e.data.item)}`); }
    expect(seen.slice(0, 4), job).toEqual(['offer_withdrawn grain', 'item_crafted bread', 'item_crafted bread', 'item_crafted bread']); expect(seen, job).not.toContain('offer_posted grain'); expect(seen, job).toContain('offer_posted bread'); }
});
test('nothing is got or made that the laws forbid or make dearer than it sells for', () => {
  const at = (craft: object, take = {}, grain = 0) => { const t = loaves(12, 60, 1); if (grain) t.give('grain', grain); t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, craft: { ...t.s.rules.actions.craft, ...craft }, take_offer: { ...t.s.rules.actions.take_offer, ...take } } }; const a = t.first() as { type: string; offerId?: string; recipe?: string }; return a.offerId === 'o902' || a.recipe === 'bread_by_hand'; };
  expect(at({})).toBe(true); expect(at({}, {}, 6)).toBe(true); for (const grain of [0, 6]) { expect(at({ enabled: false }, {}, grain)).toBe(false); expect(at({ requires: false }, {}, grain)).toBe(false); expect(at({ coins: 90 }, {}, grain)).toBe(false); expect(at({ coins: 10 }, {}, grain)).toBe(false); expect(at({ coins: 1 }, {}, grain)).toBe(true); }
  expect(at({}, { coins: 30 })).toBe(false);
});
test('a charge that goes by what they carry is reckoned with the goods they will have by then', () => {
  const at = (coins: number | object) => { const t = loaves(12, 60, 1); t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, craft: { ...t.s.rules.actions.craft, coins: coins as never } } }; const items = structuredClone(t.c.items), a = t.first() as { offerId?: string }; expect(t.c.items).toEqual(items); return a.offerId === 'o902'; };
  expect(at(0)).toBe(true); expect(at({ op: 'min', a: 10, b: { op: '*', a: 5, b: { count: 'grain', of: 'actor' } } })).toBe(false); expect(at({ op: 'min', a: 1, b: { count: 'grain', of: 'actor' } })).toBe(true);
});
// Lin had a tool and sat down to make three more for the market, where four lay that nobody bought; so did Zuri beside them.
test('nobody makes by hand what already lies unsold in plenty, nor more than there is room for', () => {
  /** This many tools on the board, and wood and stone at a coin apiece. */
  const at = (tools: number, before = false) => {
    const t = dear(1, 40), o = t.s.offers.o900!; if (before) delete t.s.roomFirst;
    t.s.offers.o903 = { ...o, id: 'o903', item: 'stone', qty: 12, unitPrice: 1 }; createItem(t.s, { kind: 'offer', id: 'o903' }, 'stone', 12);
    t.s.offers.o904 = { ...o, id: 'o904', item: 'tool', qty: tools, unitPrice: 20 }; createItem(t.s, { kind: 'offer', id: 'o904' }, 'tool', tools); destroyItem(t.s, { kind: 'character', id: t.c.id }, 'wood', 1); return { ...t, give: (i: string, n: number) => createItem(t.s, { kind: 'character', id: t.c.id }, i, n) };
  }, tools = (t: ReturnType<typeof at>): number => routinePlan(t.s, t.c.id).filter(a => a.type === 'craft' && a.recipe === 'tool_by_hand').length;
  expect([1, 2, 3, 4].map(n => tools(at(n)))).toEqual([2, 1, 0, 0]);
  const t = at(1); t.all.find(x => x !== t.c && x.job !== 'woodcutter')!.plan = [{ type: 'craft', recipe: 'tool_by_hand', targetId: null }]; expect(tools(t)).toBe(1);
  const ready = at(3); for (const i of ['wood', 'stone']) ready.give(i, 1); expect(tools(ready)).toBe(0);
  // Towns of before go on as they did until they are brought up to date.
  const old = at(4, true); expect(tools(old)).toBe(3); bringUpToDate(old.s); expect(tools(old)).toBe(0);
});
