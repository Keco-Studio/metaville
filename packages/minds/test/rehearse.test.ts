import type { Character, WorldState } from '@metaville/shared';
import { applyTick, countItem, createItem, createWorld, hashState } from '@metaville/sim';
import { expect, test } from 'vitest';
import { observe, readPlans, readReply } from '../src/index';

const cash = (coins: number) => ({ item: null, qty: 0, coins }), goods = (item: string, qty: number, coins = 0) => ({ item, qty, coins }), eat = { type: 'eat', item: 'medicine' }, rest = { type: 'wait', ticks: 30 };
function town(land: 'wild' | 'settled') {
  const s = createWorld(7, 11, land), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!, give = (c: Character, item: string, n: number): void => { createItem(s, { kind: 'character', id: c.id }, item, n); };
  s.creatures = {}; for (const c of all) { c.driver = 'human'; c.plan = []; }
  const run = (c: Character, ...actions: object[]): string[] => { const seen: string[] = []; for (let i = 0; i < 6000; i++) { seen.push(...applyTick(s, i ? [] : [{ kind: 'plan', characterId: c.id, actions: actions as never }]).filter(e => e.actorId === c.id || e.targetId === c.id).map(e => e.type)); if (!c.current && c.plan.length === 0) break; } return seen; };
  /** Both ways of answering, and the town as it was after either. */
  const read = (c: Character, ...actions: object[]) => { const before = hashState(s), one = readReply(s, c.id, JSON.stringify({ thought: 'x', actions })), many = readPlans(s, c.id, JSON.stringify({ plans: [{ thought: 'x', actions }] })); expect(hashState(s)).toBe(before); expect(many).toMatchObject(one.ok ? { ok: true, plans: [{ actions: one.actions }] } : { ok: false }); return one; };
  const post = (c: Character, side: 'sell' | 'buy', item: string, qty: number, unitPrice: number): string => { const had = new Set(Object.keys(s.offers)); run(c, { type: 'post_offer', side, item, qty, unitPrice }); return Object.keys(s.offers).find(id => !had.has(id))!; };
  /** What is left of a plan, and that all of it really can be done. */
  const good = (c: Character, ...actions: object[]): object[] => { const r = read(c, ...actions); if (!r.ok) throw new Error(r.why); expect(run(c, ...r.actions), JSON.stringify(r.actions)).not.toContain('action_failed'); return r.actions; };
  return { s, of, give, run, read, post, good };
}
const wound = (s: WorldState, c: Character): void => { c.hurtUntil = s.tick + 90_000; };
const advice = (s: WorldState, c: Character): string => observe(s, c.id, { days: [], notes: [], recent: [] }).split('\n').find(l => l.startsWith('A beast wounded you'))!;

test('the hurt are pointed to a cure they can really have, not to the first one that is offered', () => {
  const t = town('wild'), kell = t.of('hunter'), halden = t.of('healer'), oren = t.of('baker'); wound(t.s, kell); t.give(halden, 'medicine', 1); t.give(oren, 'medicine', 1);
  t.run(halden, { type: 'trade', targetId: kell.id, give: goods('medicine', 1), want: goods('ore', 1, 2) }); expect(advice(t.s, kell)).not.toContain('"accept"');
  t.run(oren, { type: 'trade', targetId: kell.id, give: goods('medicine', 1), want: cash(3) }); const says = JSON.parse(/\{"type":"trade".*\}/.exec(advice(t.s, kell))![0]) as object; expect(advice(t.s, kell)).toContain(`${oren.name} offers you some`);
  expect(t.good(kell, says, eat)).toEqual([says, eat]); expect(kell.hurtUntil).toBeUndefined();
});
test('a fee is reckoned with in what they are pointed to', () => {
  for (const [purse, ok] of [[5, false], [6, true]] as const) {
    const t = town('wild'), kell = t.of('hunter'), halden = t.of('healer'); wound(t.s, kell); t.give(halden, 'medicine', 1); t.run(halden, { type: 'trade', targetId: kell.id, give: goods('medicine', 1), want: cash(5) });
    t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, trade: { ...t.s.rules.actions.trade, coins: 1 } } }; t.s.ledger.coins += purse - kell.coins; kell.coins = purse; expect(advice(t.s, kell).includes('"accept"'), `${purse}`).toBe(ok);
  }
});
test('what is up for sale cannot be eaten before it is taken back, and what was sold is gone', () => {
  const t = town('settled'), me = t.of('miller'), other = t.of('healer'); wound(t.s, me); t.give(me, 'medicine', 4); const mine = t.post(me, 'sell', 'medicine', 4, 12); t.give(other, 'medicine', 1); const theirs = t.post(other, 'sell', 'medicine', 1, 5), buy = { type: 'take_offer', offerId: theirs, qty: 1 }, back = { type: 'take_offer', offerId: mine, qty: 1 };
  expect(t.read(me, buy, eat)).toMatchObject({ ok: false, why: expect.stringContaining(`take some back: {"type":"take_offer","offerId":"${mine}","qty":1}`) }); expect(t.good(me, back, eat)).toEqual([back, eat]); expect(me.hurtUntil).toBeUndefined();
  const u = town('settled'), a = u.of('miller'), b = u.of('baker'); wound(u.s, a); u.give(a, 'medicine', 4); const asks = u.post(b, 'buy', 'medicine', 4, 6), sell = { type: 'take_offer', offerId: asks, qty: 4 }; expect(u.good(a, sell, eat)).toEqual([sell]);
});
test('several purchases in one plan are judged as they would be one by one', () => {
  const t = town('settled'), me = t.of('miller'), a = t.of('baker'), b = t.of('healer'); t.give(me, 'berries', 39 - countItem(t.s, { kind: 'character', id: me.id }, 'berries')); t.give(a, 'berries', 9); t.give(b, 'berries', 15);
  const one = { type: 'take_offer', offerId: t.post(a, 'sell', 'berries', 9, 1), qty: 1 }, lot = { type: 'take_offer', offerId: t.post(b, 'sell', 'berries', 15, 1), qty: 15 }, order = { type: 'post_offer', side: 'buy', item: 'berries', qty: 15, unitPrice: 1 }, ask = { type: 'trade', targetId: b.id, give: cash(5), want: goods('berries', 5) };
  // What was ordered or asked for may still come.
  expect(t.read(me, order, ask)).toMatchObject({ ok: true, actions: [order] }); expect(t.read(me, ask, order)).toMatchObject({ ok: true, actions: [ask] });
  expect(t.good(me, one, lot, rest)).toEqual([one, rest]); expect(countItem(t.s, { kind: 'character', id: me.id }, 'berries')).toBe(40);
});
test('nothing is repaired or built with what has not come yet, nor given away once it is used', () => {
  const scene = () => { const t = town('settled'), h = t.of('healer'), c = t.of('carpenter'), b = Object.values(t.s.buildings).find(x => x.kind === 'healer')!; b.condition = 0; h.items = []; t.give(c, 'plank', 1); return { t, h, c, b, ask: { type: 'trade', targetId: c.id, give: cash(4), want: goods('plank', 1) }, mend: { type: 'build', repairId: b.id } }; };
  const p = scene(); expect(p.t.good(p.h, p.ask, p.mend, rest)).toEqual([p.ask, rest]);
  const q = scene(); q.t.run(q.c, { type: 'trade', targetId: q.h.id, give: goods('plank', 1), want: cash(4) }); expect(q.t.good(q.h, q.ask, q.mend)).toEqual([q.ask, q.mend]); expect(q.b.condition).toBeGreaterThan(0);
  const r = scene(); r.t.give(r.h, 'stone', 1); expect(r.t.good(r.h, r.ask, r.mend)).toEqual([r.ask, r.mend]);
  const u = scene(); u.t.give(u.h, 'plank', 1); expect(u.t.good(u.h, u.mend, { type: 'give', targetId: u.c.id, item: 'plank', qty: 1 }, rest)).toEqual([u.mend, rest]);
});
test('a plan of which nothing can be done is sent back with the reason', () => {
  const t = town('settled'), me = t.of('miller'), o = t.of('baker'); me.items = []; expect(t.read(me, { type: 'give', targetId: o.id, item: 'stone', qty: 3 }, { type: 'talk', targetId: o.id, text: 'Here are your stones.' })).toMatchObject({ ok: false, why: expect.stringContaining('You do not have') });
});
