import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { createItem, createWorld } from '@metaville/sim';
import { observe, readPlans, readReply } from '../src/index';
import { atStall } from '../../sim/test/helpers';

const empty = { days: [], notes: [], recent: [] };
/** New land, where no healing house stands, and a healer with herbs. */
function wild(): { s: WorldState; h: Character; w: Character } {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), h = all.find(c => c.job === 'healer')!, w = all.find(c => c.job === 'hunter')!; w.hurtUntil = s.tick + 90000; createItem(s, { kind: 'character', id: h.id }, 'herbs', 9); return { s, h, w };
}
const plan = (s: WorldState, id: string, ...actions: object[]) => readReply(s, id, JSON.stringify({ thought: 'Brew first.', actions }));
const brew = { type: 'craft', recipe: 'medicine', targetId: null }, rest = { type: 'wait', ticks: 500 };

// Halden meant to brew medicine more than fifty times in a day, with 35 herbs and no healing house, while Kell lay wounded.
test('whoever has all it takes but the workshop is told so', () => {
  const { s, h } = wild(), line = 'You cannot make medicine now: that takes a healing house, and none stands here.'; expect(observe(s, h.id, empty)).toContain(line);
  // Once there is a reason they are shown how to begin, and while it is being built they are told that.
  h.troubles = { untreated: 2 }; expect(observe(s, h.id, empty)).toContain(line); expect(observe(s, h.id, empty)).toContain('You have a reason to build a healing house');
  const any = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...any, id: 'b900', kind: 'healer', ownerId: h.id, site: { step: 1, stock: [], coins: 0 } as never }; expect(observe(s, h.id, empty)).toContain('One is being built.');
  delete s.buildings.b900!.site; expect(observe(s, h.id, empty)).not.toContain('that takes a healing house');
});
test('a trade that can do its work by hand is not told that it cannot', () => {
  const { s } = wild(), b = Object.values(s.characters).find(c => c.job === 'baker')!; createItem(s, { kind: 'character', id: b.id }, 'flour', 9); createItem(s, { kind: 'character', id: b.id }, 'grain', 9); expect(observe(s, b.id, empty)).not.toContain('and none stands here');
});
test('a plan to make something without its workshop is turned down with the reason, and what else was planned goes on', () => {
  const { s, h, w } = wild(), r = plan(s, h.id, brew); expect(r).toEqual({ ok: false, why: 'Medicine takes a healing house, and none stands here. Nobody can make it now. Do something else.' });
  const cook = Object.values(s.characters).find(c => c.job === 'cook')!; expect(plan(s, cook.id, { type: 'craft', recipe: 'meal', targetId: null })).toMatchObject({ ok: false, why: expect.stringContaining('takes an inn, and none stands here') });
  // What was to be done with it falls away too.
  expect(plan(s, h.id, brew, { type: 'eat', item: 'medicine' }, { type: 'give', targetId: w.id, item: 'medicine', qty: 1 }, rest)).toMatchObject({ ok: true, actions: [rest] });
  expect(plan(s, h.id, brew, { type: 'eat', item: 'medicine' }).ok).toBe(false);
  createItem(s, { kind: 'character', id: h.id }, 'medicine', 1); expect(plan(s, h.id, brew, { type: 'eat', item: 'medicine' })).toMatchObject({ ok: true, actions: [{ type: 'eat', item: 'medicine' }] });
  const any = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...any, id: 'b900', kind: 'healer', ownerId: h.id }; expect(plan(s, h.id, { ...brew, targetId: 'b900' })).toMatchObject({ ok: true, actions: [{ type: 'craft', targetId: 'b900' }] });
});

/** The healing house is there, and has fallen into ruin. */
function ruin(planks: number, condition = 0): ReturnType<typeof wild> & { mend: object; make: object } {
  const t = wild(), any = Object.values(t.s.buildings)[0]!; t.s.buildings.b900 = { ...any, id: 'b900', kind: 'healer', ownerId: t.h.id, condition }; if (planks > 0) createItem(t.s, { kind: 'character', id: t.h.id }, 'plank', planks);
  return { ...t, mend: { type: 'build', repairId: 'b900' }, make: { ...brew, targetId: 'b900' } };
}
test('a plan that first repairs the workshop may use it afterwards', () => {
  { const { s, h, w, mend, make } = ruin(1), whole = [mend, make, { type: 'give', targetId: w.id, item: 'medicine', qty: 1 }]; expect(plan(s, h.id, ...whole)).toMatchObject({ ok: true, actions: whole }); expect(plan(s, h.id, make, mend)).toMatchObject({ ok: true, actions: [mend] }); }
  // With nothing to mend it with, or the wrong building mended, the work cannot be done.
  { const { s, h, mend, make } = ruin(0); expect(plan(s, h.id, mend, make).ok).toBe(false); expect(plan(s, h.id, mend, make, rest)).toMatchObject({ ok: true, actions: [rest] }); createItem(s, { kind: 'character', id: h.id }, 'plank', 1); s.buildings[h.homeId!]!.condition = 40; expect(plan(s, h.id, { ...mend, repairId: h.homeId }, make)).toMatchObject({ ok: true, actions: [{ repairId: h.homeId }] }); }
  // What it is mended with may be fetched on the way.
  { const { s, h, mend, make } = ruin(0), stone = Object.values(s.nodes).find(n => s.rules.nodes[n.kind]!.item === 'stone')!, whole = [{ type: 'gather', targetId: stone.id }, mend, make]; expect(plan(s, h.id, ...whole)).toMatchObject({ ok: true, actions: whole }); }
  { const { s, h, mend, make } = ruin(2); s.rules.values['property.min_condition'] = 40; expect(plan(s, h.id, mend, make)).toMatchObject({ ok: true, actions: [mend] }); expect(plan(s, h.id, mend, mend, make)).toMatchObject({ ok: true, actions: [mend, mend, make] }); }
  { const { s, h, make } = ruin(1); expect(plan(s, h.id, make)).toEqual({ ok: false, why: 'Medicine takes a healing house, and the one here has to be repaired first. Do something else.' }); }
});
// Halden sold and swapped medicine that was never brewed.
test('what cannot be made is not sold or swapped away either, unless they have it from elsewhere', () => {
  const { s, h, w } = wild(), sell = { type: 'post_offer', side: 'sell', item: 'medicine', qty: 1, unitPrice: 6 }, swap = { type: 'trade', targetId: w.id, give: { item: 'medicine', qty: 1, coins: 0 }, want: { item: null, qty: 0, coins: 6 } }, gift = (qty: number) => ({ type: 'give', targetId: w.id, item: 'medicine', qty });
  expect(plan(s, h.id, brew, sell).ok).toBe(false); expect(plan(s, h.id, brew, swap).ok).toBe(false); expect(plan(s, h.id, brew, sell, rest)).toMatchObject({ ok: true, actions: [rest] });
  const bid = { ...sell, side: 'buy' }; h.coins = 50; expect(plan(s, h.id, brew, bid)).toMatchObject({ ok: false }); s.buildings.b950 = { ...Object.values(s.buildings)[0]!, id: 'b950', kind: 'market', ownerId: null }; expect(plan(s, h.id, brew, bid)).toMatchObject({ ok: true, actions: [bid] });
  // Bought first, it is there to be given.
  atStall(s, w.id);
  s.offers.o900 = { id: 'o900', by: w.id, side: 'sell', item: 'medicine', qty: 1, unitPrice: 5, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 }; createItem(s, { kind: 'offer', id: 'o900' }, 'medicine', 1); const buy = { type: 'take_offer', offerId: 'o900', qty: 1 }; expect(plan(s, h.id, brew, buy, gift(1))).toMatchObject({ ok: true, actions: [buy, gift(1)] });
  createItem(s, { kind: 'character', id: h.id }, 'medicine', 1); expect(plan(s, h.id, brew, gift(1))).toMatchObject({ ok: true, actions: [gift(1)] }); expect(plan(s, h.id, brew, gift(2)).ok).toBe(false); expect(plan(s, h.id, brew, gift(1), sell)).toMatchObject({ ok: true, actions: [gift(1)] });
});

test('what was to be made from something that cannot be made falls away with it', () => {
  const s = createWorld(7, 11, 'settled'), all = Object.values(s.characters), o = all.find(c => c.job === 'baker')!, w = all.find(c => c.job === 'farmer')!, at = (kind: string) => Object.values(s.buildings).find(b => b.kind === kind)!; o.items = []; at('mill').condition = 0; const hold = { kind: 'character', id: o.id } as const; createItem(s, hold, 'grain', 4);
  const grind = { type: 'craft', recipe: 'flour', targetId: at('mill').id }, bake = { type: 'craft', recipe: 'bread', targetId: at('bakery').id }, sell = { type: 'post_offer', side: 'sell', item: 'bread', qty: 2, unitPrice: 3 }, gift = { type: 'give', targetId: w.id, item: 'bread', qty: 1 };
  expect(plan(s, o.id, grind, bake, sell).ok).toBe(false); expect(plan(s, o.id, grind, bake, gift).ok).toBe(false); expect(plan(s, o.id, grind, bake, gift, rest)).toMatchObject({ ok: true, actions: [rest] });
  createItem(s, hold, 'flour', 1); expect(plan(s, o.id, grind, bake, gift)).toMatchObject({ ok: true, actions: [bake, gift] });
});
test('no more is counted on than an offer still holds', () => {
  const { s, h, w } = wild(), gift = (qty: number) => ({ type: 'give', targetId: w.id, item: 'medicine', qty }), buy = { type: 'take_offer', offerId: 'o900', qty: 2 }; h.coins = 50;
  s.offers.o900 = { id: 'o900', by: w.id, side: 'sell', item: 'medicine', qty: 1, unitPrice: 5, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9000 };
  s.buildings.b950 = { ...Object.values(s.buildings)[0]!, id: 'b950', kind: 'market', ownerId: null }; createItem(s, { kind: 'offer', id: 'o900' }, 'medicine', 1); atStall(s, w.id); expect(plan(s, h.id, brew, buy, gift(2))).toMatchObject({ ok: true, actions: [buy] }); expect(plan(s, h.id, brew, buy, gift(1))).toMatchObject({ ok: true, actions: [buy, gift(1)] });
});

test('a workshop left unnamed is one they may use, or the plan is turned down', () => {
  const s = createWorld(7, 11, 'settled'), all = Object.values(s.characters), o = all.find(c => c.job === 'baker')!, m = all.find(c => c.job === 'miller')!, at = (kind: string) => Object.values(s.buildings).find(b => b.kind === kind)!; o.items = []; createItem(s, { kind: 'character', id: o.id }, 'grain', 4);
  const bake = { type: 'craft', recipe: 'bread', targetId: at('bakery').id };
  for (const grind of [{ type: 'craft', recipe: 'flour' }, { type: 'craft', recipe: 'flour', targetId: null }, { type: 'craft', recipe: 'flour', targetId: at('mill').id }]) for (const read of [plan(s, o.id, grind, bake), readPlans(s, o.id, JSON.stringify({ plans: [{ thought: 'x', actions: [grind, bake] }] }))]) expect(read).toMatchObject({ ok: false, why: expect.stringContaining(`Only ${m.name} may use`) });
  createItem(s, { kind: 'character', id: m.id }, 'grain', 4); expect(plan(s, m.id, { type: 'craft', recipe: 'flour' })).toMatchObject({ ok: true, actions: [{ targetId: at('mill').id }] });
  // Mended first, and then not named again.
  const t = ruin(1); expect(plan(t.s, t.h.id, t.mend, { type: 'craft', recipe: 'medicine' })).toMatchObject({ ok: true, actions: [t.mend, { type: 'craft', targetId: 'b900' }] });
});
test('what was only asked for is not counted on yet', () => {
  const s = createWorld(7, 11, 'settled'), all = Object.values(s.characters), o = all.find(c => c.job === 'baker')!, m = all.find(c => c.job === 'miller')!, at = (kind: string) => Object.values(s.buildings).find(b => b.kind === kind)!; o.items = []; o.coins = 20; createItem(s, { kind: 'character', id: o.id }, 'grain', 4); createItem(s, { kind: 'character', id: m.id }, 'flour', 1);
  const grind = { type: 'craft', recipe: 'flour', targetId: at('mill').id }, ask = { type: 'trade', targetId: m.id, give: { item: null, qty: 0, coins: 3 }, want: { item: 'flour', qty: 1, coins: 0 } }, bake = { type: 'craft', recipe: 'bread', targetId: at('bakery').id };
  expect(plan(s, o.id, grind, ask, bake)).toMatchObject({ ok: true, actions: [ask] });
  // The other has offered just that already: it is a deal at once.
  s.proposals.p900 = { id: 'p900', kind: 'trade', from: m.id, to: o.id, give: { item: 'flour', qty: 1, coins: 0 }, want: { item: null, qty: 0, coins: 3 }, items: [], coins: 0, expiresTick: s.tick + 900 }; createItem(s, { kind: 'proposal', id: 'p900' }, 'flour', 1); expect(plan(s, o.id, grind, ask, bake)).toMatchObject({ ok: true, actions: [ask, bake] });
});

test('what is asked for or not to be had is not used in the same plan, with or without a workshop missing', () => {
  const s = createWorld(7, 11, 'settled'), all = Object.values(s.characters), o = all.find(c => c.job === 'baker')!, m = all.find(c => c.job === 'miller')!, oven = Object.values(s.buildings).find(b => b.kind === 'bakery')!; o.items = []; o.coins = 20; createItem(s, { kind: 'character', id: m.id }, 'flour', 9);
  const ask = { type: 'trade', targetId: m.id, give: { item: null, qty: 0, coins: 3 }, want: { item: 'flour', qty: 1, coins: 0 } }, order = { type: 'post_offer', side: 'buy', item: 'flour', qty: 1, unitPrice: 3 }, bake = { type: 'craft', recipe: 'bread', targetId: oven.id }, sell = { type: 'post_offer', side: 'sell', item: 'bread', qty: 1, unitPrice: 4 }, rest = { type: 'wait', ticks: 50 };
  const both = (...a: object[]) => { const one = plan(s, o.id, ...a), many = readPlans(s, o.id, JSON.stringify({ plans: [{ thought: 'x', actions: a }] })); expect(many).toMatchObject(one.ok ? { ok: true, plans: [{ actions: one.actions }] } : { ok: false }); return one; };
  for (const get of [ask, order]) { expect(both(get, bake)).toMatchObject({ ok: true, actions: [get] }); expect(both(get, bake, sell, rest)).toMatchObject({ ok: true, actions: [get, rest] }); }
  s.proposals.p900 = { id: 'p900', kind: 'trade', from: m.id, to: o.id, give: { item: 'flour', qty: 1, coins: 0 }, want: { item: null, qty: 0, coins: 3 }, items: [], coins: 0, expiresTick: s.tick + 900 }; createItem(s, { kind: 'proposal', id: 'p900' }, 'flour', 1); for (const get of [ask, { type: 'trade', accept: 'p900' }]) expect(both(get, bake)).toMatchObject({ ok: true, actions: [get, bake] }); delete s.proposals.p900;
  createItem(s, { kind: 'character', id: o.id }, 'flour', 1); expect(both(ask, bake)).toMatchObject({ ok: true, actions: [ask, bake] }); expect(both(ask, bake, bake)).toMatchObject({ ok: true, actions: [ask, bake] });
});
test('a practised gatherer brings two at a time, and can count on both', () => {
  const s = createWorld(7, 11, 'settled'), [me, o] = Object.values(s.characters) as [Character, Character], bush = Object.values(s.nodes).find(n => s.rules.nodes[n.kind]!.item === 'berries' && n.amount > 2 && !n.ownerId)!; me.items = []; me.coins = 20;
  const ask = { type: 'trade', targetId: o.id, give: { item: null, qty: 0, coins: 3 }, want: { item: 'berries', qty: 3, coins: 0 } }, pick = { type: 'gather', targetId: bush.id }, gift = { type: 'give', targetId: o.id, item: 'berries', qty: 2 }, skill = s.rules.nodes[bush.kind]!.skill;
  me.skills[skill] = 0; expect(plan(s, me.id, ask, pick, gift)).toMatchObject({ ok: true, actions: [ask, pick] }); me.skills[skill] = 10; expect(plan(s, me.id, ask, pick, gift)).toMatchObject({ ok: true, actions: [ask, pick, gift] });
});
