import type { Input, RuleChange, WorldEvent } from '@metaville/shared';
import { applyTick, defaultRules, type TrialResult } from '@metaville/sim';
import { expect, test } from 'vitest';
import { Budget, EXAMPLES, Line, WorldMind, type Answer, type Failure, type Message, type PastLaw, type WorldHistory } from '../src/index';
import { marketWorld } from '../../sim/test/helpers';
import { testStore } from './memoryStore';

const NOON = Date.parse('2026-12-26T12:00:00Z'), usage = { hit: 0, miss: 1000, out: 100 };
const tax = (to: number): RuleChange[] => [{ in: 'values', key: 'tax.sale_percent', to }];
const law = (changes = tax(15), title = 'Fee') => ({ do: 'law', title, reason: 'R', prediction: 'P', changes });
const good: TrialResult = { ok: true, without: [], with: [] }, no = (reason: string): TrialResult => ({ ok: false, reason, without: [], with: [] });
type Script = object | string | Failure;

function history(events: WorldEvent[]) {
  const laws: PastLaw[] = [], reviews: { tick: number; text: string }[] = [], ideas: { tick: number; text: string }[] = [], done = new Set<string>();
  const h: WorldHistory = {
    stats: () => [], laws: n => laws.slice(-n), record: p => { laws.push(p); }, addIdea: (tick, text) => { ideas.push({ tick, text }); }, reviews: n => reviews.slice(-n), addReview: (tick, text) => { reviews.push({ tick, text }); },
    news: since => events.filter(e => e.tick > since), decided: id => done.has(id), decide: id => { done.add(id); },
  };
  return { ...h, all: laws, notes: reviews, wishes: ideas, done };
}
/** A town with a world mind that reads its answers from a list. The last one repeats. */
function town(answers: Script[], trials: TrialResult[] = [good], cap = 100) {
  const s = marketWorld(), clock = { now: NOON }, now = () => clock.now, store = testStore(), said: string[] = [], calls: Message[][] = [], tried: RuleChange[][] = [], events: WorldEvent[] = [], h = history(events);
  for (const c of Object.values(s.characters)) c.driver = 'human';
  s.tick = 17_999; let queue: Input[] = [];
  const next = <T>(xs: T[]): T => (xs.length > 1 ? xs.shift()! : xs[0]!), FAILURES = ['down', 'request', 'cut', 'blank', 'timeout', 'balance'];
  const line = new Line({ model: 'deepseek-v4-pro', store, now, say: l => said.push(l), budget: new Budget(store, cap, now), ask: async (messages): Promise<Answer> => {
    calls.push(messages); const a = next(answers);
    return typeof a === 'string' && FAILURES.includes(a) ? { ok: false, failure: a as Failure, usage: null } : { ok: true, text: typeof a === 'string' ? a : JSON.stringify(a), usage };
  } });
  const mind = new WorldMind({ line, history: h, unusable: id => store.unusable(id), submit: i => { queue.push(i); }, say: l => said.push(l), trial: async (_, changes) => { tried.push(changes); return next(trials); } });
  const step = async (n = 1) => { for (let i = 0; i < n; i++) { clock.now += 200; const inputs = queue; queue = []; const ev = applyTick(s, inputs); events.push(...ev); mind.onTick(s, ev); await mind.idle(); } };
  /** To the next review. */
  const hour = async () => { s.tick = (Math.floor(s.tick / 18_000) + 1) * 18_000 - 1; clock.now += 3_600_000; await step(2); };
  return { s, clock, store, said, calls, tried, h, mind, step, hour, laws: () => Object.values(s.laws), asked: (i: number) => calls[i]!.at(-1)!.content };
}
/** A town with one announced law about to take effect. */
async function announced(answers: Script[]) {
  const t = town([law(), ...answers]); await t.hour(); const l = t.laws()[0]!; expect(l.title).toBe('Fee');
  t.s.tick = l.effectTick - 3001; return { ...t, l };
}

test('a proposal goes from review to announcement', async () => {
  const t = town([law()]); await t.step(2);
  expect(t.calls).toHaveLength(1); expect(t.tried).toEqual([tax(15)]); expect(t.laws()[0]).toMatchObject({ title: 'Fee', changes: tax(15), major: true });
  expect(t.h.notes.at(-1)!.text).toContain('Fee'); expect(t.store.calls[0]).toMatchObject({ kind: 'review', model: 'deepseek-v4-pro', characterId: null });
  await t.step(500); expect(t.calls).toHaveLength(1);
});
test('a refused proposal can be revised twice and no more', async () => {
  const t = town([law(tax(5)), law(tax(90)), law(tax(80))], [no('6 of 10 people had collapsed at once'), no('worse')]); await t.step(2);
  expect(t.calls).toHaveLength(3); expect(t.asked(1)).toContain('changes nothing'); expect(t.asked(2)).toContain('6 of 10'); expect(t.tried).toHaveLength(2);
  expect(t.laws()).toEqual([]); expect(t.h.all.map(p => [p.outcome, p.law.changes])).toEqual([['refused', tax(90)], ['refused', tax(80)]]);
  expect(t.store.calls[0]!.result).toBe('unusable'); expect(new Set(t.h.all.map(p => p.law.id)).size).toBe(2);
});
test('what was refused or broke the world is not tried again', async () => {
  const t = town([law(tax(90)), { do: 'nothing', reason: 'Rest.' }]); t.h.all.push({ law: { id: 'l1', title: 'Old', prediction: 'P', changes: tax(90) }, outcome: 'failed', tick: 5, undo: [], before: null, after: { day1: null, day3: null } } as never);
  await t.step(2); expect(t.tried).toEqual([]); expect(t.asked(1)).toContain('already'); expect(t.h.notes.at(-1)!.text).toContain('Rest.');
});
test('with too little money left it says so, and does not blame DeepSeek', async () => {
  const t = town([law()], [good], 0.0001); await t.step(2); expect(t.calls).toEqual([]); expect(t.h.notes.at(-1)!.text).toBe("Skipped: today's money is used up.");
  t.s.tick = 35_999; await t.step(2); expect(t.h.notes).toHaveLength(2); expect(t.h.notes.at(-1)!.text).toBe("Skipped: today's money is used up.");
});
test('the examples in its instructions are not ideas of its own, whatever name it gives them', async () => {
  const shown = EXAMPLES.find(e => e.do === 'content')! as Extract<(typeof EXAMPLES)[number], { do: 'content' }>, own = { do: 'nothing', reason: 'Then I wait.' };
  const t = town([shown, { ...shown, title: 'Something in the grass' }, own]);
  for (const [i, kind] of ['mill', 'inn'].entries()) t.s.buildings[`b${50 + i}`] = { id: `b${50 + i}`, kind, pos: { x: 1 + 5 * i, y: 9 }, ownerId: null, condition: 100 };
  t.s.nodes.n50 = { id: 'n50', kind: 'field', pos: { x: 10, y: 2 }, amount: 5, ownerId: null }; await t.step(2);
  expect(t.tried).toEqual([]); expect(t.laws()).toEqual([]); expect(t.asked(1)).toContain('only an example'); expect(t.asked(2)).toContain('only an example'); expect(t.h.notes.at(-1)!.text).toContain('Then I wait.');
  const u = town([EXAMPLES.find(e => e.do === 'idea')!, own]); await u.step(2); expect(u.h.wishes).toEqual([]);
  // Rain is rain: what nature does is not somebody's invention.
  const v = town([EXAMPLES[0]!]); await v.step(2); expect(v.calls).toHaveLength(1);
});
test('nature happens without a trial, and an idea is kept for the owner and changes nothing', async () => {
  const t = town([{ do: 'nature', reason: 'Dry.', input: { kind: 'set_weather', weather: 'rain', hours: 3 } }, { do: 'idea', text: 'Boats' }]);
  await t.step(2); expect(t.s.weather.kind).toBe('rain'); expect(t.tried).toEqual([]);
  const rules = JSON.stringify(t.s.rules); await t.hour(); expect(t.h.wishes).toEqual([{ tick: 36_000, text: 'Boats' }]); expect(JSON.stringify(t.s.rules)).toBe(rules); expect(t.laws()).toEqual([]);
  expect(t.asked(1)).toContain('It began to rain'); expect(t.asked(1)).toContain('Dry.');
});
test('petitions reach the decision, and a softened law is amended before it counts as decided', async () => {
  const t = await announced([{ do: 'soften', reason: 'They are right.', changes: tax(9) }]);
  t.l.petitions.push({ by: 'c2', stance: 'against', text: 'Ruin!', tick: 20_000 }); await t.step(); expect(t.asked(1)).toContain('"Ruin!"'); expect(t.h.done.size).toBe(0);
  await t.step(); expect(t.l.changes).toEqual(tax(9)); expect(t.h.done.has(t.l.id)).toBe(true); expect(t.store.calls.at(-1)!.kind).toBe('decision');
  await t.step(50); expect(t.calls).toHaveLength(2);
});
test('a law can be taken back after hearing people out', async () => {
  const t = await announced([{ do: 'withdraw', reason: 'Nobody wants it.' }]); await t.step(3); expect(t.laws()).toEqual([]); expect(t.calls).toHaveLength(2);
});
test.each<Script[]>([['down'], ['nonsense', 'nonsense', 'nonsense'], ['request']])('without a usable answer the law stands as announced: %s', async (...answers) => {
  const t = await announced(answers); await t.step(3); expect(t.l.changes).toEqual(tax(15)); expect(t.h.done.has(t.l.id)).toBe(true); expect(t.laws()).toHaveLength(1);
});
test('at the cap reviews are skipped, and start again the next day', async () => {
  const t = town([{ do: 'nothing', reason: 'Fine.' }], [good], 1); t.store.total.set('town 2026-12-26', 1);
  await t.step(2); expect(t.calls).toEqual([]); expect(t.h.notes.at(-1)!.text).toContain('Skipped');
  t.clock.now += 86_400_000; await t.hour(); expect(t.calls).toHaveLength(1); expect(t.h.notes.at(-1)!.text).toContain('Fine.');
});
test('one bad hour does not stop the next review', async () => {
  const t = town(['down', law()]); await t.step(2); expect(t.h.notes.at(-1)!.text).toContain('Skipped'); await t.hour(); expect(t.laws()).toHaveLength(1);
  const u = town([law()]); u.h.stats = () => { throw new Error('disk'); }; (u.mind as unknown as { o: { history: WorldHistory } }).o.history = u.h; await u.step(2); expect(u.said.join()).toContain('disk'); u.h.stats = () => []; await u.hour(); expect(u.laws()).toHaveLength(1);
});
test('a review still under way is not overtaken by the next', async () => {
  const t = town([law()]); let go = (_: TrialResult): void => {}; (t.mind as unknown as { o: { trial: unknown } }).o.trial = () => new Promise<TrialResult>(r => { go = r; });
  const once = () => { t.mind.onTick(t.s, []); return new Promise(r => setTimeout(r, 5)); };
  t.s.tick = 18_000; await once(); t.s.tick = 36_000; await once(); expect(t.calls).toHaveLength(1); expect(t.h.notes.at(-1)!.text).toContain('still'); go(good); await t.mind.idle();
});
test('a law that no longer fits when its trial ends is not announced', async () => {
  const t = town([law(), { do: 'nothing', reason: 'x' }]); (t.mind as unknown as { o: { trial: unknown } }).o.trial = async () => { t.s.rules = defaultRules(); t.s.rules.values['tax.sale_percent'] = 15; return good; };
  await t.step(2); expect(t.laws()).toEqual([]); expect(t.asked(1)).toContain('changes nothing');
});
test('once stopped it does nothing more', async () => { const t = town([law()]); t.mind.stop(); await t.step(3); expect(t.calls).toEqual([]); });
test('a review from before a reset changes nothing, and the next one is not held up by it', async () => {
  const t = town([law()]); let go = (_: TrialResult): void => {}; (t.mind as unknown as { o: { trial: unknown } }).o.trial = () => new Promise<TrialResult>(r => { go = r; });
  const once = () => { t.mind.onTick(t.s, []); return new Promise(r => setTimeout(r, 5)); }; t.s.tick = 18_000; await once(); const first = go; t.mind.reset(); const notes = t.h.notes.length; first(good); await new Promise(r => setTimeout(r, 5));
  expect(t.h.notes).toHaveLength(notes); t.s.tick = 36_000; await once(); expect(t.calls).toHaveLength(2); t.mind.onTick(t.s, []); expect(t.h.notes.at(-1)!.text).toContain('still'); go(good); await t.mind.idle();
});
test('a law that failed is remembered however many were refused since', async () => {
  const t = town([law(tax(15))]), old = { law: { id: 'l1', title: 'Fee', reason: 'R', prediction: 'P', changes: tax(15), announced: tax(15), major: true, announcedTick: 0, effectTick: 0, petitions: [], delayed: false }, outcome: 'failed' as const, tick: 1, undo: [], before: null, after: { day1: null, day3: null } };
  t.h.record(old); for (let i = 0; i < 60; i++) t.h.record({ ...old, law: { ...old.law, id: `r${i}`, changes: tax(16 + i) }, outcome: 'refused' }); await t.hour(); expect(t.laws()).toEqual([]); expect(t.tried).toEqual([]); expect(t.asked(1)).toContain('already proposed exactly this');
});

test('each review hears how long nothing has changed, and what was refused does not count', async () => {
  const t = town([law(tax(90)), { do: 'nothing', reason: 'Rest.' }, { do: 'nothing', reason: 'Rest.' }, { do: 'nature', reason: 'Dry.', input: { kind: 'set_weather', weather: 'rain', hours: 3 } }, { do: 'nothing', reason: 'Rest.' }], [no('worse')]);
  await t.step(2); await t.hour(); expect(t.asked(2)).toMatch(/not changed anything yet/); await t.hour(); await t.hour(); expect(t.asked(4)).toContain('last change was 6 hours ago');
});

test('a law that would leave people poor is announced, and the figures are before it when it decides, however much it noted since', async () => {
  const warning = 'after 6 days people had 249 coins left between them, and 1134 without it; the treasury held 900, and 15 without it';
  const t = town([law(), { do: 'proceed', reason: 'Yes' }], [{ ...good, warning } as TrialResult]); await t.hour(); const l = t.laws()[0]!; expect(l.title).toBe('Fee'); expect(t.h.notes.map(n => n.text).join()).toContain(warning);
  for (let i = 0; i < 20; i++) t.h.addReview(t.s.tick, 'Did nothing: x'); t.s.tick = l.effectTick - 3001; const n = t.calls.length; await t.step(2); expect(t.calls.length).toBeGreaterThan(n);
  const asked = t.asked(n); expect(asked.slice(asked.indexOf('Now decide only'))).toContain(warning);
  const u = await announced([{ do: 'proceed', reason: 'Yes' }]), m = u.calls.length; await u.step(2); expect(u.asked(m)).not.toContain('left between them');
});
