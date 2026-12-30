import type { Id, Input, WorldEvent, WorldState } from '@metaville/shared';
import { TICKS_PER_HOUR, hourOf } from '@metaville/shared';
import { applyTick, createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import { Budget, Inbox, Line, Minds, type Answer, type Failure, type Message } from '../src/index';
import { field, marketWorld } from '../../sim/test/helpers';
import { testStore } from './memoryStore';

const NOON = Date.parse('2026-12-26T12:00:00Z'), usage = { hit: 0, miss: 1000, out: 100 };
type Call = { id: Id; at: number; messages: Message[]; summary: boolean; retry: boolean };
const say = (...actions: object[]): Answer => ({ ok: true, text: JSON.stringify({ thought: 'Right.', actions }), usage });
const bad = (failure: Failure): Answer => ({ ok: false, failure, usage: null });
const wait = { type: 'wait', ticks: 3000 };

/** A town with minds, whose clock moves 200 ms a tick. */
function town(s: WorldState, answer: (c: Call) => Answer | Promise<Answer>, cap = 100) {
  const clock = { now: NOON }, now = () => clock.now, store = testStore(), inbox = new Inbox(), said: string[] = [], calls: Call[] = [], logged: Input[] = [];
  const line = new Line({
    model: 'deepseek-flash', store, now, say: l => said.push(l), budget: new Budget(store, cap, now),
    ask: async messages => {
      const c: Call = { id: /\((c\d+)\)/.exec(messages[0]!.content.slice(messages[0]!.content.lastIndexOf('## You')))?.[1] ?? '', at: clock.now, messages, summary: messages[0]!.content.includes('diary'), retry: messages.length > 2 };
      calls.push(c); return answer(c);
    },
  });
  const minds = new Minds({ mindOf: () => ({ line, account: null }), say: l => said.push(l), store, now, generation: id => inbox.generation(id), submit: (id, g, inputs) => inbox.submitBatch(id, g, inputs) });
  const step = (): WorldEvent[] => {
    clock.now += 200;
    const inputs = inbox.drain(s); logged.push(...inputs);
    const events = applyTick(s, inputs);
    store.events.push(...events); inbox.seen(events); minds.onTick(s, events);
    return events;
  };
  const flush = () => new Promise<void>(r => setImmediate(r));
  const run = async (ticks: number) => { const all: WorldEvent[] = []; for (let i = 0; i < ticks; i++) { all.push(...step()); await flush(); } return all; };
  return { s, clock, store, inbox, said, calls, logged, line, minds, step, run, flush, thoughts: (id?: Id) => calls.filter(c => !c.summary && !c.retry && (!id || c.id === id)) };
}
const ai = (n = 1): WorldState => {
  const s = marketWorld(); for (const c of Object.values(s.characters)) c.driver = 'human';
  for (const id of ['c1', 'c2', 'c3'].slice(0, n)) s.characters[id]!.driver = 'routine';
  return s;
};
/** An answer held back until it is let go. */
function held() { const open: ((a: Answer) => void)[] = []; return { ask: () => new Promise<Answer>(r => open.push(r)), let: (a: Answer) => open.shift()!(a), get waiting() { return open.length; } }; }

test('an idle character thinks, and the plan reaches the world', async () => {
  const t = town(ai(), () => say({ type: 'talk', targetId: 'c2', text: 'Morning' }, wait));
  const events = await t.run(30);
  expect(t.s.characters.c1).toMatchObject({ driver: 'ai', thought: 'Right.' });
  expect(events).toContainEqual(expect.objectContaining({ type: 'talked', actorId: 'c1', targetId: 'c2' }));
  expect(t.logged).toEqual([{ kind: 'set_driver', characterId: 'c1', driver: 'ai' }, expect.objectContaining({ kind: 'plan', thought: 'Right.' })]);
});
test('an hour of constant short plans costs at most 33 thoughts each', async () => {
  const t = town(ai(), () => say({ type: 'wait', ticks: 1 }));
  await t.run(18_000);
  expect(t.thoughts().length).toBeLessThanOrEqual(33); expect(t.thoughts().length).toBeGreaterThan(25);
});
test('two people who always answer each other cannot talk faster than the limit', async () => {
  const t = town(ai(2), c => say({ type: 'talk', targetId: c.id === 'c1' ? 'c2' : 'c1', text: 'And you?' }));
  await t.run(3000);
  for (const id of ['c1', 'c2']) {
    const at = t.thoughts(id).map(c => c.at);
    expect(at.length).toBeLessThanOrEqual(8); expect(at.length).toBeGreaterThan(2);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(20_000);
  }
});
test('while waiting for the next thought they live by habit, not standing still', async () => {
  const t = town(ai(), () => say({ type: 'wait', ticks: 1 }));
  await t.run(20); expect(t.s.characters.c1!.driver).toBe('routine');
  await t.run(100); expect(t.s.characters.c1!.current).not.toBeNull(); expect(t.calls).toHaveLength(1);
});
test('thinking happens half as often once most of the money is spent', async () => {
  const t = town(ai(), () => say({ type: 'wait', ticks: 1 }), 1);
  t.store.tryReserve('town', '2026-12-26', 1, 0.85);
  await t.run(9000);
  expect(t.thoughts().length).toBeGreaterThan(5); expect(t.thoughts().length).toBeLessThanOrEqual(9);
});
test('an answer for someone who has collapsed is dropped, and still paid for', async () => {
  const h = held(), t = town(ai(), h.ask); await t.run(2);
  t.s.characters.c1!.needs = { fed: 0, energy: 50, health: 0 }; await t.run(60);
  expect(t.s.characters.c1!.status).toBe('collapsed');
  h.let(say(wait)); await t.run(5);
  expect(t.logged.filter(i => i.kind === 'plan')).toEqual([]);
  expect(t.store.calls[0]!.cost).toBeCloseTo(0.00021, 9); expect(t.store.spent('town', '2026-12-26')).toBeCloseTo(0.00021, 9);
});
test('an answer for someone a person now controls is dropped', async () => {
  const h = held(), t = town(ai(), h.ask); await t.run(2);
  t.inbox.submit({ kind: 'set_driver', characterId: 'c1', driver: 'human' }); await t.run(1);
  h.let(say(wait)); await t.run(5);
  expect(t.logged).toEqual([{ kind: 'set_driver', characterId: 'c1', driver: 'human' }]); expect(h.waiting).toBe(0);
});
test('take and release before the old answer returns drops it but settles its charge once', async () => {
  const h = held(), t = town(ai(), h.ask); await t.run(2);
  t.inbox.submit({ kind: 'set_driver', characterId: 'c1', driver: 'human' }); await t.run(1);
  t.inbox.submit({ kind: 'set_driver', characterId: 'c1', driver: 'routine' }); await t.run(1);
  h.let(say(wait)); await t.run(5);
  expect(t.logged.some(i => i.kind === 'plan')).toBe(false);
  expect(t.store.calls).toHaveLength(1); expect(t.store.spent('town', '2026-12-26')).toBeCloseTo(0.00021, 9);
});
test('a handover before the tick discards the entire queued AI batch before logging', async () => {
  const h = held(), t = town(ai(), h.ask); await t.run(2);
  h.let(say(wait)); await t.flush();
  t.inbox.submit({ kind: 'set_driver', characterId: 'c1', driver: 'human' }); await t.run(1);
  expect(t.logged).toEqual([{ kind: 'set_driver', characterId: 'c1', driver: 'human' }]);
});
test('being spoken to twice during a call causes one more thought', async () => {
  const h = held(), t = town(ai(), h.ask); await t.run(2);
  const talk = (text: string): Input => ({ kind: 'plan', characterId: 'c2', actions: [{ type: 'talk', targetId: 'c1', text }] });
  t.inbox.submit(talk('one')); await t.run(20); t.inbox.submit(talk('two')); await t.run(20);
  h.let(say(wait)); await t.run(620);
  expect(t.calls).toHaveLength(2);
  expect(t.calls[1]!.messages[1]!.content).toContain('spoke to you');
  h.let(say(wait)); await t.run(620); expect(t.calls).toHaveLength(2);
});
test('important things make them think again before the plan is done', async () => {
  for (const cause of ['hunger', 'collapse', 'trade'] as const) {
    const t = town(ai(), () => say(wait)); await t.run(700); expect(t.calls, cause).toHaveLength(1);
    if (cause === 'hunger') t.s.characters.c1!.needs.fed = 19.9;
    if (cause === 'collapse') t.s.characters.c2!.needs = { fed: 0, energy: 50, health: 0 };
    if (cause === 'trade') t.inbox.submit({ kind: 'plan', characterId: 'c2', actions: [{ type: 'trade', targetId: 'c1', give: { item: null, qty: 0, coins: 1 }, want: { item: null, qty: 0, coins: 2 } }] });
    await t.run(100); expect(t.calls, cause).toHaveLength(2);
  }
});
test('a bad answer is retried once with the reason, then habit takes over', async () => {
  const t = town(ai(), () => say({ type: 'fly' })); await t.run(10);
  expect(t.calls).toHaveLength(2); expect(t.calls[1]!.messages.at(-1)!.content).toContain('no action "fly"');
  expect(t.store.calls.map(c => c.result)).toEqual(['unusable', 'unusable']);
  expect(t.s.characters.c1!.driver).toBe('routine');
  await t.run(300); expect(t.calls).toHaveLength(2);
});
test('a blank or cut-off answer is retried too', async () => {
  let n = 0; const t = town(ai(), () => (n++ === 0 ? { ok: false, failure: 'cut', usage } : say(wait))); await t.run(10);
  expect(t.calls).toHaveLength(2); expect(t.calls[1]!.messages.at(-1)!.content).toContain('too long'); expect(t.s.characters.c1!.driver).toBe('ai');
});
test('no retry for someone who has been taken over', async () => {
  const h = held(), t = town(ai(), h.ask); await t.run(2);
  t.inbox.submit({ kind: 'set_driver', characterId: 'c1', driver: 'human' });
  h.let(say({ type: 'fly' })); await t.run(5); expect(t.calls).toHaveLength(1);
});
test.each(['key', 'balance', 'request'] as const)('a "%s" refusal is reported once, and tried again after 10 minutes', async why => {
  let ok = false; const t = town(ai(3), () => (ok ? say(wait) : bad(why)));
  await t.run(2990); const first = t.calls.length; expect(first).toBeLessThanOrEqual(3); expect(t.said).toHaveLength(1);
  await t.run(100); expect(t.calls).toHaveLength(first + 1); expect(t.said).toHaveLength(1);
  ok = true; await t.run(3100); expect(t.said).toHaveLength(2); expect(t.s.characters.c1!.driver).toBe('ai');
});
test('an outage backs off, and recovers without a restart', async () => {
  let ok = false; const t = town(ai(3), () => (ok ? say(wait) : bad('down')));
  await t.run(3000); expect(t.said).toHaveLength(1);
  const at = t.calls.map(c => c.at); expect(at.length).toBeLessThan(20);
  expect(at.at(-1)! - at.at(-2)!).toBeGreaterThanOrEqual(60_000);
  expect(t.s.characters.c1!.driver).toBe('routine');
  ok = true; await t.run(400); expect(t.said).toHaveLength(2); expect(t.thoughts().length).toBeGreaterThan(at.length);
});
test('at the cap everyone goes back to habit, and thinks again the next day', async () => {
  const t = town(ai(3), () => say({ type: 'wait', ticks: 1 }), 0.005); t.clock.now = Date.parse('2026-12-26T23:30:00Z');
  await t.run(8000); const spent = t.calls.length;
  expect(spent).toBeGreaterThan(3); expect(t.store.spent('town', '2026-12-26')).toBeLessThanOrEqual(0.005);
  for (const id of ['c1', 'c2', 'c3']) expect(t.s.characters[id]!.driver).toBe('routine');
  expect(t.said).toHaveLength(1);
  await t.run(1500); expect(t.calls.length).toBeGreaterThan(spent);
});
test('no more than 10 calls are under way with 25 residents', async () => {
  const s = createWorld(1, 25), h = held(), t = town(s, h.ask);
  await t.run(50); expect(h.waiting).toBe(10); const first = new Set(t.calls.map(c => c.id));
  while (h.waiting) h.let(say(wait)); await t.run(2);
  expect(h.waiting).toBe(10); expect(t.calls.slice(10).every(c => !first.has(c.id))).toBe(true);
});
test.each(['up', 'down'])('each day is remembered once, with the AI %s', async state => {
  const s = ai(1), t = town(s, c => (state === 'down' ? bad('down') : c.summary ? { ok: true, text: '{"summary":"I rested.","notes":[{"about":"c2","text":"Kind."}]}', usage } : say(wait)));
  s.tick = 21 * TICKS_PER_HOUR + 2000; s.characters.c3!.status = 'asleep';
  await t.run(1500); expect(hourOf(s.tick)).toBe(22);
  const days = t.store.memories.filter(m => m.kind === 'day');
  expect(days.map(m => m.characterId).sort()).toEqual(['c1', 'c2', 'c3']);
  expect(t.store.calls.filter(x => x.kind === 'summary' && x.characterId !== 'c1')).toHaveLength(0);
  for (const m of days) expect(m.text).toContain(state === 'up' && m.characterId === 'c1' ? 'I rested.' : 'Day 1');
  if (state === 'up') expect(t.store.notes('c1')).toEqual([expect.objectContaining({ about: 'c2', text: 'Kind.' })]);
  await t.run(1000); expect(t.store.memories.filter(m => m.kind === 'day')).toHaveLength(3);
});
test('a restart at night does not remember the day twice', async () => {
  const s = ai(1), t = town(s, () => bad('down')); s.tick = 22 * TICKS_PER_HOUR + 100;
  for (const characterId of ['c1', 'c2', 'c3']) t.store.remember({ characterId, tick: 22 * TICKS_PER_HOUR + 5, kind: 'day', about: null, text: 'done' });
  await t.run(50); expect(t.store.memories).toHaveLength(3);
});

function hiring() {
  const s = ai(1); s.nodes.n1 = { ...field('n1', 5, 5, 20), ownerId: 'c2' };
  const propose: Input = { kind: 'plan', characterId: 'c1', actions: [{ type: 'work_for', employerId: 'c2', wage: 5 }] };
  const accept = (): Input => ({ kind: 'plan', characterId: 'c2', actions: [{ type: 'trade', accept: Object.keys(s.proposals)[0]! }] });
  return { s, propose, accept };
}
test('a hired worker finishes the job before thinking about something else', async () => {
  const { s, propose, accept } = hiring(), h = held(), t = town(s, h.ask);
  t.inbox.submit(propose); await t.run(30); expect(t.calls).toHaveLength(1);
  t.inbox.submit(accept()); const events = await t.run(60); expect(events.some(e => e.type === 'hired')).toBe(true);
  h.let(say(wait)); await t.run(1000);
  t.inbox.submit({ kind: 'plan', characterId: 'c2', actions: [{ type: 'talk', targetId: 'c1', text: 'Faster!' }] });
  expect((await t.run(1000)).some(e => e.type === 'worked')).toBe(true);
  const before = s.characters.c1!.coins; expect(before).toBe(105); expect(t.logged.filter(i => i.kind === 'plan' && i.characterId === 'c1')).toEqual([propose]);
  await t.run(10); expect(t.calls).toHaveLength(2);
});
test('a reply queued before the hire is known is dropped', async () => {
  const { s, propose, accept } = hiring(), h = held(), t = town(s, h.ask);
  t.inbox.submit(propose); await t.run(30); t.inbox.submit(accept());
  let hired = false;
  while (!hired) {
    const g = t.inbox.generation('c1'); hired = t.step().some(e => e.type === 'hired');
    if (hired) t.inbox.submitBatch('c1', g, [{ kind: 'plan', characterId: 'c1', actions: [{ type: 'wait', ticks: 9 }] }]);
  }
  const job = [...s.characters.c1!.plan]; t.step(); expect(t.logged.at(-1)).toMatchObject({ characterId: 'c2' }); expect(job).toMatchObject([{ type: 'work_for' }]);
});
test('a hired worker set down by a person goes back to the job, and hunger still comes first', async () => {
  const { s, propose, accept } = hiring(), t = town(s, () => say({ type: 'wait', ticks: 1 }));
  t.inbox.submit(propose); await t.run(30); t.inbox.submit(accept()); await t.run(60); expect(s.proposals).not.toEqual({});
  for (const driver of ['human', 'routine'] as const) { t.inbox.submit({ kind: 'set_driver', characterId: 'c1', driver }); await t.run(1); }
  s.characters.c1!.current = null; await t.run(600); expect(s.characters.c1!.current).toMatchObject({ action: { type: 'work_for' } });
  const n = t.calls.length; s.characters.c1!.needs.fed = 10; await t.run(200); expect(t.calls).toHaveLength(n + 1);
});
test('after stop, late answers change nothing', async () => {
  const h = held(), t = town(ai(), h.ask); await t.run(2);
  t.minds.stop(); h.let(say(wait)); await t.minds.idle(); await t.run(400);
  expect(t.logged).toEqual([]); expect(t.calls).toHaveLength(1); expect(t.store.calls).toHaveLength(1);
});
test('a fault in storage does not bring the town down', async () => {
  const t = town(ai(), () => say(wait)); t.store.logCall = () => { throw new Error('disk full'); };
  await t.run(20); expect(t.said.join()).toContain('disk full');
});
test('one resident whose prompt is refused does not stop the others, and leaves out what was said when trying again', async () => {
  const s = ai(3), t = town(s, c => (c.messages[1]!.content.includes('forbidden words') ? bad('request') : say({ type: 'wait', ticks: 100 })));
  t.store.events.push({ tick: 1, type: 'talked', actorId: 'c2', targetId: 'c1', data: { text: 'forbidden words' } }); s.tick = 1;
  await t.run(2900); expect(t.thoughts('c1')).toHaveLength(1); expect(t.thoughts('c3').length).toBeGreaterThan(3); expect(t.said).toEqual([]);
  await t.run(400); expect(t.thoughts('c1').length).toBeGreaterThan(1); expect(t.thoughts('c1')[1]!.messages[1]!.content).not.toContain('forbidden words'); expect(s.characters.c1!.driver).toBe('ai');
});
test('an older answer does not end the rest after a refusal', async () => {
  const h = held(), t = town(ai(3), h.ask); await t.run(2); expect(h.waiting).toBe(3);
  h.let(bad('balance')); await t.run(5); h.let(say(wait)); await t.run(5); h.let(say(wait)); await t.run(1500);
  expect(t.said).toHaveLength(1); expect(t.calls).toHaveLength(3);
});
test('a run that has used up its own limit says so, not that the day is over', async () => {
  const t = town(ai(), () => say(wait)); t.store.tryReserve = () => 'run';
  await t.run(700); expect(t.said).toHaveLength(1); expect(t.said[0]).toContain('METAVILLE_RUN_LIMIT'); expect(t.said[0]).not.toContain('Today');
});
test('a diary written before a reset is not kept', async () => {
  const s = ai(3), h = held(); s.tick = 22 * TICKS_PER_HOUR; for (const c of Object.values(s.characters)) c.status = 'asleep'; const t = town(s, h.ask); await t.run(1); expect(h.waiting).toBeGreaterThan(0);
  t.minds.reset(); const n = h.waiting; for (let i = 0; i < n; i++) h.let({ ok: true, text: '{"summary":"I was there."}', usage }); await t.flush(); expect(t.store.memories).toEqual([]);
});

test('the next thought after handover includes the promise in character memory', async () => {
  const s = ai(), t = town(s, () => say(wait));
  s.tick = 20;
  s.characters.c1!.driver = 'human';
  t.store.remember({ characterId: 'c1', tick: 21, kind: 'own', about: null, text: 'You decided for yourself. You said to Bea: "I will bring bread."' });
  await t.run(2);
  expect(t.calls).toHaveLength(0);
  t.inbox.submit({ kind: 'set_driver', characterId: 'c1', driver: 'ai' });
  await t.run(2);
  expect(t.thoughts('c1')[0]?.messages[1]?.content).toContain('I will bring bread.');
});
test('an answer about something that has gone meanwhile is not held against it, and the second question shows the town as it is now', async () => {
  const s = ai(); s.characters.c1!.coins = 50;
  s.offers.o900 = { id: 'o900', by: 'c2', side: 'buy', item: 'bread', qty: 1, unitPrice: 0, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 9e4 };
  const h = held(), t = town(s, h.ask); await t.run(2);
  expect(t.calls[0]!.messages.at(-1)!.content).toContain('o900'); delete s.offers.o900;
  h.let(say({ type: 'take_offer', offerId: 'o900', qty: 1 })); await t.run(3);
  expect(t.calls).toHaveLength(2); expect(t.store.calls[0]!.result).toBe('ok');
  const again = t.calls[1]!.messages; expect(again).toHaveLength(4); expect(again[1]!.content).not.toContain('o900'); expect(again.at(-1)!.content).toContain('o900');
  // One that was never there is still its own mistake.
  h.let(say({ type: 'take_offer', offerId: 'o901', qty: 1 })); await t.run(3); expect(t.store.calls[1]!.result).toBe('unusable');
});

test('whoever is wounded by a beast thinks again, whatever they were at', async () => {
  const s = ai(), t = town(s, () => say(wait)); await t.run(3); const before = t.thoughts('c1').length; expect(before).toBe(1);
  t.minds.onTick(s, [{ tick: s.tick, type: 'wounded', actorId: 'c1', data: { by: 'cragcat', hunting: 0 } }]); await t.run(4000);
  expect(t.thoughts('c1').slice(before).some(c => c.messages[1]!.content.includes('A beast has just wounded you.'))).toBe(true);
});
// In the paid run people were done with their plan long before they could think again, and stood about for a third of the first day.
const berries = (amount: number): WorldState => { const s = ai(); s.tick = 30_000; s.nodes.n1 = field('n1', 5, 5, amount); s.characters.c1!.needs = { fed: 90, energy: 90, health: 100 }; return s; };
const lapses = (inputs: Input[]): number => inputs.filter(i => i.kind === 'set_driver' && i.driver === 'routine').length;
test('between two thoughts they keep at the work they chose, and no thought is spent on it', async () => {
  const t = town(berries(50), () => say({ type: 'gather', targetId: 'n1' })), ev = await t.run(560), got = ev.filter(e => e.type === 'item_gathered' && e.actorId === 'c1').length;
  expect(t.thoughts('c1').length).toBeLessThanOrEqual(2); expect(got).toBeGreaterThan(t.thoughts('c1').length); expect(lapses(t.logged)).toBe(0);
  // They think again as soon as they may, though they are not idle.
  await t.run(700); expect(t.thoughts('c1').length).toBeGreaterThan(1);
  // A plan with no work in it is over when it is over.
  const u = town(berries(50), () => say({ type: 'wait', ticks: 1 })); await u.run(560); expect(lapses(u.logged)).toBeGreaterThan(0);
});
test('when no more thoughts can be had, nobody works on at one old plan for ever', async () => {
  let n = 0; const t = town(berries(5000), () => (n++ === 0 ? say({ type: 'gather', targetId: 'n1' }) : bad('down')));
  const c = t.s.characters.c1!; for (let i = 0; i < 12; i++) { c.items = []; c.needs.fed = 90; await t.run(100); } expect(c.driver).toBe('ai');
  for (let i = 0; i < 24; i++) { c.items = []; c.needs.fed = 90; await t.run(100); } expect(c.driver).toBe('routine');
});
test('goods on the stall do not lie there with nobody to sell them: those who are free and have some there take turns, whatever they think of', async () => {
  const s = ai(3); s.rules.buildings.hut = { ...s.rules.buildings.house! }; s.tick = 9 * TICKS_PER_HOUR; s.weather = { kind: 'clear', untilTick: 1e9 };
  const t = town(s, () => say({ type: 'wait', ticks: 200 })), market = Object.values(s.buildings).find(b => b.kind === 'market')!.id;
  for (const id of ['c1', 'c2']) { s.characters[id]!.driver = 'ai'; s.offers[`o${id}`] = { id: `o${id}`, by: id, side: 'sell', item: 'bread', qty: 3, unitPrice: 4, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 1e6 }; }
  const who = new Set<Id>(); let kept = 0, two = 0; for (let i = 0; i < 90; i++) { await t.run(100); const at = Object.values(s.characters).filter(c => c.current?.action.type === 'wait' && c.current.action.shopId === market); if (at.length) kept++; if (at.length > 1) two++; at.forEach(c => who.add(c.id)); }
  expect(kept).toBeGreaterThan(40); expect(two).toBe(0); expect([...who].sort()).toEqual(expect.arrayContaining(['c1', 'c2'])); expect(t.thoughts().length).toBeGreaterThan(3);
});
