import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Input, RuleChange, WorldState } from '@metaville/shared';
import { createWorld, hashState, type TrialResult } from '@metaville/sim';
import { afterEach, expect, test, vi } from 'vitest';
import { History, LawKeeper, Store, WorldLoop, resume } from '../src/index';

afterEach(() => { vi.restoreAllMocks(); });
const file = (): string => join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db');
const good: TrialResult = { ok: true, without: [], with: [] };
const set = (key: string, to: unknown): RuleChange[] => [{ in: 'values', key, to }];
const announce = (title: string, changes: RuleChange[]): Input => ({ kind: 'announce_law', title, reason: 'R', prediction: 'P', changes });
const GROW = announce('Grow', set('nature.growth', 2)), SPOIL = announce('Spoil', set('food.spoil_days', 5)), FED = announce('Eat', set('needs.fed_per_day', 80));
type Trial = (s: WorldState, changes: RuleChange[]) => Promise<TrialResult>;

/** A town with a keeper, on a file that can be opened again. Laws are due after `notice` ticks. */
function open(path: string, trial: Trial = async () => good) {
  const store = new Store(path), history = new History(store), s = resume(store, history) ?? createWorld(1, 10), loop = new WorldLoop(s, store), tried: RuleChange[][] = [], failures: unknown[] = [];
  const keeper = new LawKeeper({ history, submit: i => loop.submit(i), trial: (st, c) => { tried.push(c); return trial(st, c); } }); loop.keep(keeper); loop.onFail(e => failures.push(e));
  const run = async (n: number) => { for (let i = 0; i < n; i++) { loop.step(); await new Promise(r => setImmediate(r)); } };
  const events = (type: string) => (store.db.prepare('SELECT body FROM events WHERE type = ? ORDER BY id').all(type) as { body: string }[]).map(r => JSON.parse(r.body));
  return { store, history, s, loop, keeper, tried, failures, run, events, laws: () => Object.values(s.laws) };
}
async function announced(path: string, inputs: Input[], notice = 40, trial?: Trial) {
  const t = open(path, trial); for (const i of inputs) t.loop.submit(i); await t.run(1); expect(t.laws()).toHaveLength(inputs.length);
  for (const l of t.laws()) l.effectTick = t.s.tick + notice; t.store.saveSnapshot(t.s); return { ...t, due: t.s.tick + notice, ids: t.laws().map(l => l.id) };
}

test('a law takes effect on its tick, with a snapshot from just before', async () => {
  const path = file(), t = await announced(path, [GROW]); await t.run(39); expect(t.s.rules.values['nature.growth']).toBe(1); await t.run(1);
  expect(t.s.tick).toBe(t.due); expect(t.s.rules.values['nature.growth']).toBe(2); expect(t.store.db.prepare('SELECT 1 FROM snapshots WHERE tick = ?').get(t.due - 1)).toBeTruthy();
  expect(t.history.laws(9)[0]).toMatchObject({ outcome: 'enacted', tick: t.due, undo: set('nature.growth', 1), before: { tick: t.due - 1 } }); expect(t.store.attempting()).toBeNull();
  await t.run(5 - t.s.tick % 5); expect(hashState(new Store(path).restore()!)).toBe(hashState(t.s));
});
test('nothing is enacted without a trial it has passed, and a refusal withdraws it', async () => {
  const t = await announced(file(), [GROW], 40, async () => ({ ok: false, reason: 'the world stopped working', without: [], with: [] })); await t.run(5);
  expect(t.laws()).toEqual([]); expect(t.events('law_withdrawn')[0].data.reason).toContain('stopped working'); expect(t.history.laws(9)[0]).toMatchObject({ outcome: 'refused' }); expect(t.tried).toHaveLength(1);
});
test('the final trial waits for the decision, but not for ever', async () => {
  const t = await announced(file(), [GROW], 1100); await t.run(50); expect(t.tried).toHaveLength(0); t.history.decide(t.ids[0]!, t.s.tick); await t.run(2); expect(t.tried).toHaveLength(1);
  const u = await announced(file(), [GROW], 1100); await u.run(99); expect(u.tried).toHaveLength(0); await u.run(2); expect(u.tried).toHaveLength(1);
});
test('an amendment after the trial is tried again', async () => {
  const t = await announced(file(), [GROW]); await t.run(5); t.loop.submit({ kind: 'amend_law', lawId: t.ids[0]!, changes: set('nature.growth', 1.5), reason: 'x' }); await t.run(36);
  expect(t.tried).toEqual([set('nature.growth', 2), set('nature.growth', 1.5)]); expect(t.s.rules.values['nature.growth']).toBe(1.5);
});
test('a law that became major while waiting is withdrawn', async () => {
  const t = await announced(file(), [announce('Mood', [{ in: 'values', key: 'mood', to: 3 }])]); await t.run(5);
  t.s.rules.values.mood = 1; t.s.rules.triggers.push({ id: 'pay', on: 'day_start', when: true, effects: [{ do: 'mint_coins', to: 'treasury', amount: { val: 'mood' } }] }); await t.run(36);
  expect(t.laws()).toEqual([]); expect(t.s.rules.values.mood).toBe(1); expect(t.events('law_withdrawn')[0].data.reason).toContain('major'); expect(t.failures).toEqual([]);
});
test('a law taking effect a minute before another does not cancel it: the second is tried again and enacted', async () => {
  const t = await announced(file(), [GROW, SPOIL]); t.laws()[1]!.effectTick += 300; await t.run(341);
  expect(t.tried).toHaveLength(3); expect(t.s.rules.values).toMatchObject({ 'nature.growth': 2, 'food.spoil_days': 5 }); expect(t.events('law_delayed')).toEqual([]);
});
test('laws due together take effect one after the other, each tried on what the last one left', async () => {
  const t = await announced(file(), [GROW, SPOIL, FED]); await t.run(40); expect(t.events('law_enacted').map(e => e.data.title)).toEqual(['Grow']); expect(t.events('law_delayed')).toHaveLength(2);
  await t.run(620); expect(t.events('law_enacted').map(e => e.data.title)).toEqual(['Grow', 'Spoil', 'Eat']); expect(t.failures).toEqual([]);
});
test('a trial still running when the law is due delays it once', async () => {
  let go = (_: TrialResult): void => {}; const t = await announced(file(), [GROW], 40, () => new Promise(r => { go = r; }));
  await t.run(41); expect(t.laws()[0]).toMatchObject({ delayed: true, effectTick: t.due + 300 }); go(good); await t.run(300); expect(t.s.rules.values['nature.growth']).toBe(2); expect(t.events('law_delayed')).toHaveLength(1);
});
test('without a passing trial after the one delay the law is withdrawn, even if no mind ever answered', async () => {
  const t = await announced(file(), [GROW], 40, () => new Promise(() => {})); await t.run(342); expect(t.laws()).toEqual([]); expect(t.s.rules.values['nature.growth']).toBe(1); expect(t.events('law_withdrawn')[0].data.reason).toContain('in time');
});
test('a restart before the decision, during the final trial and just before the tick keeps the trial and the notice', async () => {
  const path = file(); let t: ReturnType<typeof open> = await announced(path, [GROW], 40, () => new Promise(() => {})); const due = t.laws()[0]!.effectTick;
  await t.run(3); t.store.saveSnapshot(t.s); t = open(path); await t.run(10); expect(t.tried).toHaveLength(1);
  await t.run(due - 1 - t.s.tick); t.store.saveSnapshot(t.s); t = open(path); expect(t.s.rules.values['nature.growth']).toBe(1);
  await t.run(1); expect(t.s.tick).toBe(due); expect(t.s.rules.values['nature.growth']).toBe(2); expect(t.tried).toHaveLength(0);
});
test.each(['after marker', 'after staged inputs', 'after apply', 'before commit', 'after commit'])('killed %s, and opened twice', async when => {
  const path = file(), t = await announced(path, [GROW, SPOIL]); await t.run(39);
  const die = (): never => { throw new Error('power cut'); }, { store } = t, log = store.logInputs.bind(store), end = store.endAttempt.bind(store);
  if (when === 'after marker') store.logInputs = die;
  if (when === 'after staged inputs') store.logInputs = (a, b) => { log(a, b); die(); };
  if (when === 'after apply') store.logEvents = die;
  if (when === 'before commit') store.endAttempt = () => { end(); die(); };
  const heard: number[] = []; t.loop.onTick(s => heard.push(s.tick)); t.loop.step();
  const did = when === 'after commit'; expect(t.failures).toHaveLength(did ? 0 : 1); expect(heard).toHaveLength(did ? 1 : 0);
  const hashes = [1, 2, 3].map(() => { const st = new Store(path), s = resume(st, new History(st))!; st.close(); return hashState(s); });
  expect(new Set(hashes).size).toBe(1);
  const b = open(path); expect(b.s.tick).toBe(t.due); expect(b.store.attempting()).toBeNull(); expect(b.s.rules.values['nature.growth']).toBe(did ? 2 : 1); if (did) expect(hashState(b.s)).toBe(hashState(t.s));
  expect(b.events('law_enacted')).toHaveLength(did ? 1 : 0); expect(b.events('law_withdrawn')).toHaveLength(did ? 0 : 1);
  expect(b.history.laws(9).map(p => p.outcome)).toEqual([did ? 'enacted' : 'failed']); if (!did) expect(b.events('law_withdrawn')[0].data.reason).toContain('power cut');
  await b.run(700); expect(b.failures).toEqual([]); expect(b.s.rules.values).toMatchObject({ 'food.spoil_days': 5, 'nature.growth': did ? 2 : 1 });
});
test('going back by hand to before a law also withdraws it', async () => {
  const path = file(), t = await announced(path, [GROW]); await t.run(3100); t.store.close();
  const st = new Store(path); expect(st.recover(`${path}.copy`)).toBe(t.due - 1); st.close();
  const b = open(path); expect(b.s.tick).toBe(t.due); expect(b.laws()).toEqual([]); expect(b.s.rules.values['nature.growth']).toBe(1); expect(b.history.laws(9)[0]!.outcome).toBe('failed'); await b.run(50); expect(b.s.rules.values['nature.growth']).toBe(1);
});
test('what a law did is written next to what it promised, also after a restart', async () => {
  const path = file(); let t: ReturnType<typeof open> = await announced(path, [GROW]); await t.run(40); const at = t.s.tick;
  t.s.tick = at + 72_000 - 2; t.store.saveSnapshot(t.s); t = open(path); await t.run(3); expect(t.history.laws(1)[0]).toMatchObject({ after: { day1: { tick: at + 72_000 }, day3: null } });
  t.s.tick = at + 216_000 - 1; await t.run(3); expect(t.history.laws(1)[0]).toMatchObject({ outcome: 'enacted', law: { prediction: 'P' }, after: { day1: { tick: at + 72_000 }, day3: { tick: at + 216_000 } } });
});
test('the town is measured every hour', async () => {
  const t = open(file()); t.s.tick = 20_998; await t.run(4); expect(t.history.stats(0, 1e9).map(m => m.tick)).toEqual([21_000]);
});
test('a withdrawal that arrives with the last tick still counts', async () => {
  const t = await announced(file(), [GROW]); await t.run(39); t.loop.submit({ kind: 'withdraw_law', lawId: t.ids[0]!, reason: 'No.' }); await t.run(2);
  expect(t.s.rules.values['nature.growth']).toBe(1); expect(t.history.laws(9)[0]).toMatchObject({ outcome: 'withdrawn' }); expect(t.failures).toEqual([]);
});
