import type { Character, WorldState } from '@metaville/shared';
import { applyTick, cloneState, countItem, createItem, createWorld, hashState, holdStill } from '@metaville/sim';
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
test('work that cannot be broken off is finished first, and what it takes and brings is counted', () => {
  const scene = () => { const t = town('settled'), o = t.of('baker'), other = t.of('miller'), oven = Object.values(t.s.buildings).find(b => b.kind === 'bakery')!; o.items = []; t.give(o, 'bread', 2); t.give(o, 'flour', 1); applyTick(t.s, [{ kind: 'plan', characterId: o.id, actions: [{ type: 'craft', recipe: 'bread', targetId: oven.id }] }]); return { t, o, gift: (item: string, qty: number) => ({ type: 'give', targetId: other.id, item, qty }) }; };
  const busy = scene(); while (busy.o.current?.phase !== 'doing') applyTick(busy.t.s, []); for (let i = 0; i < 20; i++) applyTick(busy.t.s, []);
  expect(busy.t.read(busy.o, busy.gift('flour', 1)).ok).toBe(false); expect(busy.t.good(busy.o, busy.gift('bread', 4))).toHaveLength(1);
  // On the way there it can still be broken off.
  const going = scene(); expect(going.o.current?.phase).toBe('walking'); expect(going.t.good(going.o, going.gift('flour', 1))).toHaveLength(1);
});
test('nobody speaks of a deed that was taken out of their plan', () => {
  const t = town('settled'), me = t.of('miller'), other = t.of('healer'); t.give(me, 'medicine', 4); t.post(me, 'sell', 'medicine', 4, 12); t.give(other, 'medicine', 1); const buy = { type: 'take_offer', offerId: t.post(other, 'sell', 'medicine', 1, 5), qty: 1 }, say = (text: string) => ({ type: 'talk', targetId: other.id, text });
  expect(t.read(me, buy, say('I bought your medicine.'), say('Thank you.'), rest, say('Good day.'))).toMatchObject({ ok: true, actions: [rest, say('Good day.')] });
});
test('a step that is taken out takes no time either', () => {
  const t = town('settled'), me = t.of('miller'); wound(t.s, me); t.give(me, 'medicine', 1); const back = { type: 'take_offer', offerId: t.post(me, 'sell', 'medicine', 1, 5), qty: 1 }, o = t.s.offers[back.offerId]!; me.pos = { ...t.of('hunter').pos }; o.expiresTick = t.s.tick + 5; t.s.nextId++;
  expect(t.read(me, back, eat).ok).toBe(false); expect(t.good(me, back, rest, eat)).toEqual([rest, eat]); expect(me.hurtUntil).toBeUndefined();
});
test('the hurt are told of a sale only if they would get there in time, and of their own first', () => {
  const t = town('settled'), kell = t.of('hunter'), a = t.of('miller'), b = t.of('healer'); wound(t.s, kell); t.give(a, 'medicine', 1); t.give(b, 'medicine', 1); const soon = t.post(a, 'sell', 'medicine', 1, 5), later = t.post(b, 'sell', 'medicine', 1, 6); t.s.offers[soon]!.expiresTick = t.s.tick + 5;
  expect(advice(t.s, kell)).toContain(`"offerId":"${later}"`); expect(advice(t.s, kell)).not.toContain(soon);
  t.give(kell, 'medicine', 4); const own = t.post(kell, 'sell', 'medicine', 4, 9); expect(advice(t.s, kell)).toContain(`You have some up for sale: {"type":"take_offer","offerId":"${own}","qty":1}`);
});
// Whatever is left of a plan really can be done, with everybody else standing still.
test('plans of all kinds, thought of at any moment, go as they were rehearsed', () => {
  let tried = 0, x = 7; const roll = (n: number): number => (x = (x * 48271) % 2147483647) % n, pick = <T>(xs: T[]): T => xs[roll(xs.length)]!;
  for (const [seed, land] of [[7, 'settled'], [19, 'wild'], [4, 'wild']] as const) {
    const s = createWorld(seed, 11, land); for (let i = 0; i < 90_000; i++) applyTick(s, []);
    for (let round = 0; round < 25; round++) {
      for (let i = 0; i < 97; i++) applyTick(s, []);
      const me = pick(Object.values(s.characters).filter(c => c.status === 'awake')); if (!me) continue;
      const o = pick(Object.values(s.characters).filter(c => c !== me)), items = Object.keys(s.rules.items), item = (): string => (me.items.length && roll(2) ? pick(me.items).item : pick(items)), n = (): number => 1 + roll(4), b = (): string => pick(Object.keys(s.buildings)), kinds: (() => object)[] = [
        () => ({ type: 'gather', targetId: pick(Object.values(s.nodes).filter(k => Math.abs(k.pos.x - me.pos.x) + Math.abs(k.pos.y - me.pos.y) < 20).map(k => k.id).concat(Object.keys(s.nodes)[0]!)) }), () => ({ type: 'craft', recipe: pick(Object.keys(s.rules.recipes)) }), () => ({ type: 'eat', item: item() }), () => ({ type: 'give', targetId: o.id, item: item(), qty: n() }),
        () => ({ type: 'trade', targetId: o.id, give: goods(item(), n()), want: cash(n()) }), () => ({ type: 'post_offer', side: pick(['buy', 'sell']), item: item(), qty: n(), unitPrice: n() }), () => ({ type: 'take_offer', offerId: pick(Object.keys(s.offers).concat('o1')), qty: n() }), () => ({ type: 'talk', targetId: o.id, text: 'Well then.' }), () => ({ type: 'build', repairId: b() }), () => ({ type: 'build', siteId: b() }), () => ({ type: 'wait', ticks: 1 + roll(60) })];
      const actions = Array.from({ length: 5 }, () => pick(kinds)()), r = readReply(s, me.id, JSON.stringify({ thought: 'x', actions })); if (!r.ok) continue; tried++;
      const w = structuredClone(s), c = w.characters[me.id]!, wrong: string[] = []; for (const k of Object.values(w.characters)) if (k.id !== me.id) { k.driver = 'human'; k.plan = []; if (k.status !== 'asleep') holdStill(w, k); } c.driver = 'ai';
      for (let i = 0; i < 2900 && (!i || c.current || c.plan.length) && c.status === 'awake'; i++) for (const e of applyTick(w, i ? [] : [{ kind: 'plan', characterId: c.id, actions: r.actions }])) if (e.type === 'action_failed' && e.actorId === c.id && !['asleep', 'busy'].includes(String(e.data.error))) wrong.push(JSON.stringify(e.data));
      expect(wrong, `${seed} ${s.tick} ${me.name} ${JSON.stringify(r.actions)} of ${JSON.stringify(actions)}`).toEqual([]);
    }
  }
  expect(tried).toBeGreaterThan(40);
});
const law = (s: WorldState, heals: number): void => { s.rules = { ...s.rules, items: { ...s.rules.items, medicine: { ...s.rules.items.medicine!, heals } } }; };
test('asking for work is no pay yet, and what follows is judged by the purse they have', () => {
  const t = town('settled'), kell = t.of('hunter'), mira = t.of('farmer'); wound(t.s, kell); t.give(t.of('healer'), 'medicine', 1); const buy = { type: 'take_offer', offerId: t.post(t.of('healer'), 'sell', 'medicine', 1, 6), qty: 1 }, ask = { type: 'work_for', employerId: mira.id, wage: 6 };
  const purse = (n: number): void => { t.s.ledger.coins += n - kell.coins; kell.coins = n; }; purse(1); expect(t.read(kell, ask, buy, eat)).toMatchObject({ ok: true, actions: [ask] }); purse(7); expect(t.good(kell, ask, buy, eat)).toEqual([ask, buy, eat]); expect(kell.hurtUntil).toBeUndefined();
});
test('coins that come in on the way may be paid out again, and no others', () => {
  const t = town('settled'), me = t.of('miller'), other = t.of('healer'), oren = t.of('baker'), purse = (n: number): void => { t.s.ledger.coins += n - me.coins; me.coins = n; }, pay = (coins: number) => ({ type: 'trade', targetId: oren.id, give: cash(coins), want: cash(0) });
  me.items = []; t.give(me, 'bread', 1); purse(1); const fill = { type: 'take_offer', offerId: t.post(other, 'buy', 'bread', 1, 8), qty: 1 }; expect(t.read(me, pay(5)).ok).toBe(false); expect(t.read(me, fill, pay(5), pay(5)).ok).toBe(false); expect(t.good(me, fill, pay(5))).toEqual([fill, pay(5)]); expect(me.coins).toBe(4);
});
test('a sleep that is taken out is not spoken of', () => {
  const t = town('settled'), me = t.of('hunter'), say = (text: string) => ({ type: 'talk', targetId: t.of('miller').id, text }), bed = { type: 'sleep' }; t.s.tick = 30_000; me.needs.energy = 99;
  expect(t.read(me, bed, say('I just slept.'), say('So well.')).ok).toBe(false); expect(t.read(me, bed, say('I just slept.'), rest, say('Good day.'))).toMatchObject({ ok: true, actions: [rest, say('Good day.')] });
});
test('the hurt are told of what they carry first, only once, and of no medicine that would not cure them', () => {
  const t = town('settled'), kell = t.of('hunter'), see = (): string => observe(t.s, kell.id, { days: [], notes: [], recent: [] }); wound(t.s, kell); t.give(t.of('healer'), 'medicine', 1); const id = t.post(t.of('healer'), 'sell', 'medicine', 1, 6), sale = `sells some for 6: {"type":"take_offer","offerId":"${id}"`;
  kell.illUntil = t.s.tick + 90_000; expect(see().split(sale)).toHaveLength(2); t.give(kell, 'medicine', 1); expect(see()).toContain('You carry some: {"type":"eat","item":"medicine"}'); expect(see()).not.toContain(sale); kell.items = [];
  law(t.s, 19); expect(see()).not.toContain('heals it at once'); expect(see()).not.toContain('cures it at once'); expect(see()).not.toContain(sale); law(t.s, 20); expect(see()).toContain(sale);
  // What closes by itself before they are there needs no medicine.
  delete kell.illUntil; kell.hurtUntil = t.s.tick + 20; expect(see()).not.toContain(sale);
});
test('a payment they will not have the coins for is found, whatever else failed before and however late it comes', () => {
  const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'), purse = (n: number): void => { t.s.ledger.coins += n - kell.coins; kell.coins = n; }, say = { type: 'talk', targetId: oren.id, text: 'Five coins, as promised.' }, pay = { type: 'trade', targetId: oren.id, give: cash(5), want: cash(0) }, wait = (ticks: number) => ({ type: 'wait', ticks });
  t.give(t.of('healer'), 'medicine', 1); const buy = { type: 'take_offer', offerId: t.post(t.of('healer'), 'sell', 'medicine', 1, 6), qty: 1 };
  purse(1); expect(t.read(kell, buy, rest, say, pay)).toMatchObject({ ok: false, why: expect.stringContaining(`cannot give ${oren.name} 5`) }); for (const n of [2000, 3000]) expect(t.read(kell, wait(n), say, pay), `${n}`).toMatchObject({ ok: false, why: expect.stringContaining(`cannot give ${oren.name} 5`) });
  purse(5); expect(t.read(kell, wait(3000), say, pay)).toMatchObject({ ok: true, actions: [wait(3000), say, pay] }); expect(t.read(kell, wait(3000), pay, pay).ok).toBe(false); expect(t.good(kell, buy, rest, say, pay)).toEqual([rest, say, pay]); expect(kell.coins).toBe(0);
});
test('the hurt are only told to take what they still have once they can, and whatever they carry that cures', () => {
  const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'); t.give(t.of('healer'), 'medicine', 1); const sale = t.post(t.of('healer'), 'sell', 'medicine', 1, 6); wound(t.s, kell); kell.items = []; t.give(kell, 'medicine', 1); expect(advice(t.s, kell)).toContain('You carry some');
  const midway = (a: object): void => { applyTick(t.s, [{ kind: 'plan', characterId: kell.id, actions: [a] as never }]); while (kell.current?.phase !== 'doing') applyTick(t.s, []); };
  const other = structuredClone(t.s); midway({ type: 'give', targetId: oren.id, item: 'medicine', qty: 1 }); expect(advice(t.s, kell)).not.toContain('You carry some'); expect(advice(t.s, kell)).toContain(sale);
  // Already swallowing it.
  const me = other.characters[kell.id]!; applyTick(other, [{ kind: 'plan', characterId: me.id, actions: [eat] as never }]); while (me.current?.phase !== 'doing') applyTick(other, []); expect(advice(other, me)).not.toContain('"type"');
  me.current = null; me.items = []; createItem(other, { kind: 'character', id: me.id }, 'herbs', 1); other.rules = { ...other.rules, items: { ...other.rules.items, herbs: { ...other.rules.items.herbs!, heals: 25 } } }; expect(advice(other, me)).toContain('{"type":"eat","item":"herbs"}'); expect(advice(other, me)).not.toContain(sale);
});
// The purse was not followed beyond the look-ahead: what they bought, ordered or were charged by then was forgotten.
test('beyond what can be looked ahead at, purchases, orders and fees still count, and so does what they earn', () => {
  const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'), purse = (n: number): void => { t.s.ledger.coins += n - kell.coins; kell.coins = n; }, say = { type: 'talk', targetId: oren.id, text: 'Five coins, as promised.' }, pay = { type: 'trade', targetId: oren.id, give: cash(5), want: cash(0) }, wait = (ticks: number) => ({ type: 'wait', ticks });
  t.give(t.of('healer'), 'medicine', 1); const buy = { type: 'take_offer', offerId: t.post(t.of('healer'), 'sell', 'medicine', 1, 6), qty: 1 }, order = { type: 'post_offer', side: 'buy', item: 'flour', qty: 1, unitPrice: 6 }, no = { ok: false, why: expect.stringContaining(`cannot give ${oren.name} 5`) };
  for (const n of [2900, 2960, 3000]) for (const a of [buy, order]) { purse(10); expect(t.read(kell, wait(n), a, say, pay), `${n} ${a.type}`).toMatchObject(no); purse(11); expect(t.read(kell, wait(n), a, say, pay), `${n} ${a.type}`).toMatchObject({ ok: true, actions: [wait(n), a, say, pay] }); }
  purse(9); expect(t.read(kell, wait(3000), pay, say, pay)).toMatchObject(no); purse(10); expect(t.read(kell, wait(3000), pay, say, pay).ok).toBe(true);
  // Somebody buys what they carry: with that they can pay.
  t.give(kell, 'fish', 1); const sell = { type: 'take_offer', offerId: t.post(t.of('miller'), 'buy', 'fish', 1, 4), qty: 1 }; purse(1); expect(t.read(kell, wait(3000), sell, say, pay).ok).toBe(true); expect(t.read(kell, wait(3000), say, pay)).toMatchObject(no);
  t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, trade: { ...t.s.rules.actions.trade, coins: 1 } } }; purse(5); expect(t.read(kell, wait(3000), say, pay)).toMatchObject({ ok: false, why: expect.stringContaining('costs 1 more') }); purse(6); expect(t.read(kell, wait(3000), say, pay).ok).toBe(true);
});
// A law may charge for resting too, and beyond the look-ahead that was forgotten.
test('what a long wait or a night costs is counted before anything is promised', () => {
  const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'), purse = (n: number): void => { t.s.ledger.coins += n - kell.coins; kell.coins = n; }, say = { type: 'talk', targetId: oren.id, text: 'Five coins, as promised.' }, pay = { type: 'trade', targetId: oren.id, give: cash(5), want: cash(0) }, wait = (ticks: number) => ({ type: 'wait', ticks }), again = { type: 'wait', ticks: 40 };
  const law = (type: 'wait' | 'sleep') => { t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, wait: { ...t.s.rules.actions.wait, coins: 0 }, sleep: { ...t.s.rules.actions.sleep, coins: 0 }, [type]: { ...t.s.rules.actions[type], coins: 1 } } }; };
  law('wait'); for (const n of [1200, 2998, 3000]) { purse(6); expect(t.read(kell, wait(n), again, say, pay).ok, `${n}`).toBe(false); purse(7); expect(t.read(kell, wait(n), again, say, pay).ok, `${n}`).toBe(true); }
  law('sleep'); kell.needs.energy = 20; purse(5); expect(t.read(kell, { type: 'sleep' }, rest, say, pay).ok).toBe(false); purse(6); expect(t.read(kell, { type: 'sleep' }, rest, say, pay).ok).toBe(true);
});
// Three veins of ore with bare hands and a wound took longer than any plan can be followed, and the promise after them was let through.
test('a promise after work of many hours is let through only with the coins for it', () => {
  const t = town('wild'), oren = t.of('baker'), mira = t.of('farmer'); wound(t.s, oren); oren.items = []; t.s.ledger.coins += 4 - oren.coins; oren.coins = 4; const vein = Object.values(t.s.nodes).find(n => n.kind === 'ore_vein')!, dig = { type: 'gather', targetId: vein.id }, say = { type: 'talk', targetId: mira.id, text: 'Five coins, as promised.' }, pay = { type: 'trade', targetId: mira.id, give: cash(5), want: cash(0) };
  for (const n of [1, 2, 3]) { const digs = Array.from({ length: n }, () => dig); oren.coins = 4; expect(t.read(oren, ...digs, say, pay).ok, `${n}`).toBe(false); oren.coins = 5; expect(t.read(oren, ...digs, say, pay), `${n}`).toMatchObject({ ok: true, actions: [...digs, say, pay] }); }
});
// Kell promised 95 coins for after the night, had 95 on waking, and paid three more on the way back from bed.
test('what comes after a night begins at the bed, with what the way there has left', () => {
  const scene = (coins: number, atHome: boolean) => { const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'), home = t.s.buildings[kell.homeId!]!; for (const c of Object.values(t.s.characters)) c.current = null;
    kell.pos = { x: home.pos.x, y: home.pos.y + 12 }; oren.pos = atHome ? { x: home.pos.x + 1, y: home.pos.y + 3 } : { x: kell.pos.x + 1, y: kell.pos.y }; kell.needs.energy = 27; t.s.ledger.coins += 100 - kell.coins; kell.coins = 100;
    t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, move: { ...t.s.rules.actions.move, coins: { op: 'min', a: 1, b: { op: 'max', a: 0, b: { op: '-', a: { stat: 'coins', of: 'actor' }, b: 90 } } } as never } } };
    return { t, kell, oren, plan: [{ type: 'sleep' }, { type: 'talk', targetId: oren.id, text: `${coins} coins, as promised.` }, { type: 'trade', targetId: oren.id, give: cash(coins), want: cash(0) }] }; };
  /** What really comes of it, whatever the readers say. */
  const really = (atHome: boolean): number => { for (let n = 100; n > 0; n--) { const { t, kell, oren, plan } = scene(n, atHome), was = oren.coins; applyTick(t.s, [{ kind: 'plan', characterId: kell.id, actions: plan as never }]); for (let i = 0; i < 60_000 && (kell.current || kell.plan.length); i++) { for (const c of Object.values(t.s.characters)) if (c !== kell) c.needs = { fed: 100, energy: 100, health: 100 }; kell.needs.fed = 100; applyTick(t.s, []); } if (oren.coins - was === n) return n; } return 0; };
  for (const atHome of [true, false]) { const most = really(atHome); expect(most).toBeGreaterThan(80); expect(most).toBeLessThan(100); const ok = (n: number): boolean => { const { t, kell, plan } = scene(n, atHome), r = t.read(kell, ...plan) as { ok: boolean; actions?: object[] }; return r.ok && r.actions!.length === 3; }; expect([ok(most), ok(most + 1)], `${atHome} ${most}`).toEqual([true, false]); }
});
// The law asked more for a night the hungrier they woke. Kell went to bed at 73, woke at 36, and paid six coins where two had been reckoned.
test('what a night costs is reckoned as they will be when they wake', () => {
  const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'), home = t.s.buildings[kell.homeId!]!; for (const c of Object.values(t.s.characters)) c.current = null;
  t.s.rules = { ...t.s.rules, actions: { ...t.s.rules.actions, sleep: { ...t.s.rules.actions.sleep, coins: { op: '/', a: { op: '-', a: 100, b: { stat: 'fed', of: 'actor' } }, b: 10 } as never } } }; kell.pos = { x: home.pos.x, y: home.pos.y + 3 }; oren.pos = { x: home.pos.x + 1, y: home.pos.y + 3 }; kell.needs = { fed: 73, energy: 27, health: 100 }; t.s.ledger.coins += 100 - kell.coins; kell.coins = 100;
  const plan = (n: number) => [{ type: 'sleep' }, { type: 'talk', targetId: oren.id, text: `${n} coins, as promised.` }, { type: 'trade', targetId: oren.id, give: cash(n), want: cash(0) }], ok = (n: number): boolean => { const r = t.read(kell, ...plan(n)) as { ok: boolean; actions?: object[] }; return r.ok && r.actions!.length === 3; };
  const w = structuredClone(t.s), k = w.characters[kell.id]!; applyTick(w, [{ kind: 'plan', characterId: k.id, actions: [{ type: 'sleep' }] }]); for (let i = 0; i < 60_000 && (k.current || k.plan.length); i++) applyTick(w, []); expect(k.coins).toBeLessThan(97); expect([ok(k.coins), ok(k.coins + 1)]).toEqual([true, false]);
});
// Every morning a law took one coin of each who had thirty. Kell promised a hundred for after the night, and had ninety-nine.
test('what is due at dawn is gone before they wake', () => {
  const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'), home = t.s.buildings[kell.homeId!]!; for (const c of Object.values(t.s.characters)) c.current = null; t.s.tick = 22 * 3000;
  t.s.rules = { ...t.s.rules, triggers: [...t.s.rules.triggers, { id: 'levy', on: 'character_day', when: { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: 30 }, effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 1 }] } as never] }; kell.pos = { x: home.pos.x, y: home.pos.y + 3 }; oren.pos = { x: home.pos.x + 1, y: home.pos.y + 3 }; kell.needs = { fed: 100, energy: 27, health: 100 }; t.s.ledger.coins += 100 - kell.coins; kell.coins = 100;
  const ok = (n: number): boolean => { const r = t.read(kell, { type: 'sleep' }, { type: 'talk', targetId: oren.id, text: `${n} coins, as promised.` }, { type: 'trade', targetId: oren.id, give: cash(n), want: cash(0) }) as { ok: boolean; actions?: object[] }; return r.ok && r.actions!.length === 3; };
  expect([ok(99), ok(100)]).toEqual([true, false]);
});
// Awake a moment before the bell, or asleep across it: the coin is taken once, at the hour it really is.
test('what is due at dawn is taken once, whether they are up by then or not', () => {
  const at = (tick: number, energy: number, coins: number): [boolean, boolean] => { const t = town('settled'), kell = t.of('hunter'), oren = t.of('baker'), home = t.s.buildings[kell.homeId!]!; for (const c of Object.values(t.s.characters)) { c.current = null; c.driver = 'human'; } t.s.tick = tick; t.s.creatures = {};
    t.s.rules = { ...t.s.rules, triggers: [...t.s.rules.triggers, { id: 'levy', on: 'character_day', when: { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: 30 }, effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 1 }] } as never] }; kell.pos = { x: home.pos.x, y: home.pos.y + 3 }; oren.pos = { x: home.pos.x - 9, y: home.pos.y + 3 }; kell.needs = { fed: 100, energy, health: 100 }; t.s.ledger.coins += 100 - kell.coins; kell.coins = 100;
    const list = [{ type: 'sleep' }, { type: 'talk', targetId: oren.id, text: `${coins} coins, as promised.` }, { type: 'trade', targetId: oren.id, give: cash(coins), want: cash(0) }] as const, r = t.read(kell, ...(list as unknown as object[])) as { ok: boolean; actions?: object[] };
    const w = cloneState(t.s); let paid = false; for (let i = 0; i < 40_000 && !paid; i++) for (const e of applyTick(w, i ? [] : [{ kind: 'plan', characterId: kell.id, actions: list as never }])) if (e.type === 'traded' && e.actorId === kell.id) paid = true;
    return [r.ok && r.actions!.length === 3, paid]; };
  // They sleep until they are rested, so going to bed a little later is waking a little later.
  for (const start of [66_000, 60_000]) for (const energy of [60, 70, 80, 90]) for (const coins of [99, 100]) { const [says, does] = at(start, energy, coins); expect([start, energy, coins, says]).toEqual([start, energy, coins, does]); }
  for (let start = 86_900; start < 87_000; start += 10) for (const coins of [99, 100]) { const [says, does] = at(start, 99.9, coins); expect([start, coins, says]).toEqual([start, coins, does]); }
});
