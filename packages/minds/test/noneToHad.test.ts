import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { applyTick, createItem, createWorld, footprint, isWalkable } from '@metaville/sim';
import { observe, readReply } from '../src/index';

const empty = { days: [], notes: [], recent: [] }, NONE = 'Nobody in town can sell you any medicine now, and it cannot be made before a healing house stands: do not ask for it.';
function hurt(): { s: WorldState; me: Character; other: Character } {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), me = all.find(c => c.job === 'hunter')!, other = all.find(c => c.job === 'healer')!; me.hurtUntil = s.tick + 90000; me.coins = 40; return { s, me, other };
}
const plan = (s: WorldState, id: string, ...actions: object[]) => readReply(s, id, JSON.stringify({ thought: 'I need a bottle.', actions }));
// Thirty of ninety-eight proposals in two days asked for medicine, in a town that had none and could make none.
test('the hurt and the ill are told when there is no medicine to be had', () => {
  const { s, me, other } = hurt(); expect(observe(s, me.id, empty)).toContain(NONE); delete me.hurtUntil; expect(observe(s, me.id, empty)).not.toContain(NONE); me.illUntil = s.tick + 9000; expect(observe(s, me.id, empty)).toContain(NONE);
  createItem(s, { kind: 'character', id: other.id }, 'medicine', 1); expect(observe(s, me.id, empty)).not.toContain('Nobody in town can sell you any medicine');
});
test('nobody proposes a swap for what is nowhere to be had', () => {
  const { s, me, other } = hurt(), ask = { type: 'trade', targetId: other.id, give: { item: null, qty: 0, coins: 10 }, want: { item: 'medicine', qty: 1, coins: 0 } }, rest = { type: 'wait', ticks: 300 };
  expect(plan(s, me.id, ask)).toEqual({ ok: false, why: 'Nobody in town can sell you medicine, and nobody can make it now. Do something else than ask for it.' }); expect(plan(s, me.id, ask, rest)).toMatchObject({ ok: true, actions: [rest] });
  // An order on the board may wait for it, and what somebody has, or could make, may be asked for.
  s.buildings.b950 = { ...Object.values(s.buildings)[0]!, id: 'b950', kind: 'market', ownerId: null }; expect(plan(s, me.id, { type: 'post_offer', side: 'buy', item: 'medicine', qty: 1, unitPrice: 8 }).ok).toBe(true); expect(plan(s, me.id, { ...ask, want: { item: 'plank', qty: 1, coins: 0 } }).ok).toBe(true);
  createItem(s, { kind: 'character', id: other.id }, 'medicine', 1); expect(plan(s, me.id, ask)).toMatchObject({ ok: true, actions: [ask] });
  const t = hurt(), any = Object.values(t.s.buildings)[0]!; t.s.buildings.b900 = { ...any, id: 'b900', kind: 'healer', ownerId: other.id }; expect(plan(t.s, t.me.id, ask).ok).toBe(true);
});
test('a dose they could not pay for once there is not put forward as an order', () => {
  for (const [coins, step, fee, says] of [[10, 0, 0, true], [10, 1, 0, false], [14, 1, 0, true], [8, 0, 1, false], [9, 0, 1, true]] as const) {
    const s = createWorld(1, 11), [me, h] = Object.values(s.characters) as [Character, Character], m = Object.values(s.buildings).find(b => b.kind === 'market')!, r = footprint(s.rules, m); for (const c of Object.values(s.characters)) c.driver = 'human'; s.ledger.coins += coins - me.coins; me.coins = coins; me.pos = { x: r.x, y: r.y + r.h + 3 }; me.hurtUntil = s.tick + 90000; for (const id in s.offers) delete s.offers[id];
    s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: step }, take_offer: { ...s.rules.actions.take_offer, coins: fee } } };
    s.offers.o900 = { id: 'o900', by: h.id, side: 'sell', item: 'medicine', qty: 1, unitPrice: 8, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90000 }; createItem(s, { kind: 'offer', id: 'o900' }, 'medicine', 1);
    const line = observe(s, me.id, empty).split('\n').find(l => l.startsWith('A beast wounded you'))!; expect(line.includes('take_offer'), `${coins} ${step} ${fee}`).toBe(says); if (!says) expect(line).toContain(`${h.name} sells some for 8, more than you can pay with the way there and the fees.`);
    let got = false; for (let i = 0; i < 400 && !got; i++) got = applyTick(s, i ? [] : [{ kind: 'plan', characterId: me.id, actions: [{ type: 'take_offer', offerId: 'o900', qty: 1 }] }]).some(e => e.type === 'item_sold'); expect(got, `${coins} ${step} ${fee}`).toBe(says);
  }
});
// Halden held the last dose out to Kell, who was told that nobody had any, and whose answer was thrown away.
test('a dose held out to them is one they can have; one held out to somebody else is not', () => {
  const { s, me, other } = hurt(), third = Object.values(s.characters).find(c => c !== me && c !== other)!, eat = { type: 'eat', item: 'medicine' }, ask = { type: 'trade', targetId: other.id, give: { item: null, qty: 0, coins: 5 }, want: { item: 'medicine', qty: 1, coins: 0 } };
  expect(plan(s, me.id, ask, eat)).toMatchObject({ ok: false, why: expect.stringContaining('Nobody in town can sell you medicine') });
  const offer = { id: 'p900', kind: 'trade' as const, from: other.id, to: me.id, give: { item: 'medicine', qty: 1, coins: 0 }, want: { item: null, qty: 0, coins: 5 }, items: [], coins: 0, expiresTick: s.tick + 900 }; s.proposals.p900 = offer; createItem(s, { kind: 'proposal', id: 'p900' }, 'medicine', 1);
  expect(observe(s, me.id, empty)).toContain(` ${other.name} offers you some: {"type":"trade","accept":"p900"}`); expect(observe(s, me.id, empty)).not.toContain('Nobody in town can sell you any medicine');
  expect(plan(s, me.id, ask, eat)).toMatchObject({ ok: true, actions: [ask, eat] }); expect(plan(s, me.id, { type: 'trade', accept: 'p900' }, eat)).toMatchObject({ ok: true, actions: [{ accept: 'p900' }, eat] });
  s.proposals.p900 = { ...offer, items: s.proposals.p900.items, to: third.id }; expect(observe(s, me.id, empty)).toContain(NONE); expect(plan(s, me.id, ask, eat).ok).toBe(false);
  s.proposals.p900 = { ...s.proposals.p900, to: me.id, expiresTick: s.tick }; expect(observe(s, me.id, empty)).toContain(NONE); expect(plan(s, me.id, ask, eat).ok).toBe(false);
});
test('a dose lying where they can get to it is pointed out, though nobody sells it', () => {
  const { s, me, other } = hurt(); s.piles.g900 = { id: 'g900', pos: { ...me.pos }, items: [], day: 1 }; createItem(s, { kind: 'pile', id: 'g900' }, 'medicine', 1);
  expect(observe(s, me.id, empty)).toContain(' Some lies on the ground: {"type":"gather","targetId":"g900"}'); expect(observe(s, me.id, empty)).not.toContain('Nobody in town can sell you any medicine');
  const ask = { type: 'trade', targetId: other.id, give: { item: null, qty: 0, coins: 5 }, want: { item: 'medicine', qty: 1, coins: 0 } }, take = { type: 'gather', targetId: 'g900' }, eat = { type: 'eat', item: 'medicine' }; expect(plan(s, me.id, ask).ok).toBe(false); expect(plan(s, me.id, ask, take, eat)).toMatchObject({ ok: true, actions: [take, eat] });
  let well = false; for (let i = 0; i < 600 && !well; i++) { applyTick(s, i ? [] : [{ kind: 'set_driver', characterId: me.id, driver: 'human' }, { kind: 'plan', characterId: me.id, actions: [take, eat] as never }]); well = me.hurtUntil === undefined; } expect(well).toBe(true);
  const w = hurt(), sea = { x: 0, y: 0 }; for (let y = 0; y < w.s.height; y++) for (let x = 0; x < w.s.width; x++) if (!isWalkable(w.s, { x, y }) && !isWalkable(w.s, { x: x + 1, y }) && !isWalkable(w.s, { x: x - 1, y }) && !isWalkable(w.s, { x, y: y + 1 }) && !isWalkable(w.s, { x, y: y - 1 })) Object.assign(sea, { x, y });
  w.s.piles.g900 = { id: 'g900', pos: sea, items: [], day: 1 }; createItem(w.s, { kind: 'pile', id: 'g900' }, 'medicine', 1); expect(observe(w.s, w.me.id, empty)).toContain(NONE);
});
