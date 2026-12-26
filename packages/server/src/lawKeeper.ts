import { TICKS_PER_DAY, TICKS_PER_HOUR, own, type Id, type Input, type Law, type RuleChange, type WorldEvent, type WorldState } from '@metaville/shared';
import type { PastLaw, Trial } from '@metaville/minds';
import { LAW_DELAY, applyTick, measure, undoOf, type Measures } from '@metaville/sim';
import type { History, Verdict } from './history';
import type { Store } from './store';

/** The hour before a law takes effect is for the decision and the last trial. */
const LAST_HOUR = TICKS_PER_HOUR;
/** With this little time left the trial begins, whether or not a mind has decided. */
const LATEST = 1000;
const LATER = { day1: TICKS_PER_DAY, day3: 3 * TICKS_PER_DAY } as const;

/** What exactly was tried: these changes, on these rules. */
const keyOf = (s: WorldState, l: Law): string => `${s.ruleVersion} ${JSON.stringify(l.changes)}`;
const inOrder = (laws: Record<Id, Law>): Law[] => Object.values(laws).sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));

/** Sees to it that a law takes effect when it was promised, after a trial it passed, and writes down what came of it. Works without any AI. */
export class LawKeeper {
  /** The trial under way for each law, by what it tries. */
  private readonly running = new Map<Id, string>();
  private readonly leaving = new Set<Id>();
  private before: { laws: Record<Id, Law>; undo: Map<Id, RuleChange[]>; numbers: Measures | null } = { laws: {}, undo: new Map(), numbers: null };
  private measuring: PastLaw[] | null = null;
  private stopped = false;
  private era = 0;

  constructor(private readonly o: { history: History; trial: Trial; submit(i: Input): void }) {}

  stop(): void { this.stopped = true; }
  /** Another world has taken the place of this one. */
  reset(): void { this.era++; this.running.clear(); this.leaving.clear(); this.measuring = null; }

  /** What the laws ask of the coming tick. At most one takes effect in a tick; the next is then tried again on the new rules. */
  beforeTick(s: WorldState, tick: number): Input[] {
    this.before = { laws: { ...s.laws }, undo: new Map(), numbers: null };
    const inputs: Input[] = [];
    let one = false;
    for (const l of inOrder(s.laws)) {
      if (l.effectTick > tick) continue;
      const passed = !one && this.verdict(s, l)?.ok;
      if (passed) {
        one = true;
        this.before.undo.set(l.id, undoOf(s.rules, l.changes)); this.before.numbers = measure(s);
        inputs.push({ kind: 'enact_law', lawId: l.id });
      } else if (l.delayed && (one || this.o.history.laws(5).some(p => p.outcome === 'enacted' && tick - p.tick <= LAW_DELAY))) continue; // Another law came first. This one is being tried again.
      else inputs.push(l.delayed ? { kind: 'withdraw_law', lawId: l.id, reason: 'It could not be tried in time.' } : { kind: 'delay_law', lawId: l.id });
    }
    return inputs;
  }

  /** Writes down what became of laws. Saved together with the events it is told. */
  record(s: WorldState, events: WorldEvent[]): void {
    for (const e of events) {
      if (e.type === 'law_repealed') {
        const p = this.o.history.laws(1e6).find(x => x.law.id === e.data.law);
        if (p) this.o.history.record({ ...p, outcome: 'repealed', tick: s.tick });
        this.measuring = null;
        continue;
      }
      const law = own(this.before.laws, String(e.data.law));
      if (!law || (e.type !== 'law_enacted' && e.type !== 'law_withdrawn')) continue;
      const enacted = e.type === 'law_enacted';
      this.o.history.record({ law, outcome: enacted ? 'enacted' : this.leaving.has(law.id) ? 'refused' : 'withdrawn', tick: s.tick, undo: (enacted && this.before.undo.get(law.id)) || [], before: enacted ? this.before.numbers : null, after: { day1: null, day3: null } });
      this.measuring = null;
    }
  }

  onTick(s: WorldState): void {
    if (this.stopped) return;
    if (s.tick % TICKS_PER_HOUR === 0) this.o.history.addStats(measure(s));
    for (const l of inOrder(s.laws)) if (l.effectTick - s.tick <= LAST_HOUR) this.prepare(s, l);
    this.follow(s);
  }

  private verdict(s: WorldState, l: Law): Verdict | null {
    const v = this.o.history.verdict(l.id);
    return v?.key === keyOf(s, l) ? v : null;
  }

  private prepare(s: WorldState, l: Law): void {
    const v = this.verdict(s, l), key = keyOf(s, l);
    if (v) {
      if (v.ok || this.leaving.has(l.id)) return;
      this.leaving.add(l.id);
      return this.o.submit({ kind: 'withdraw_law', lawId: l.id, reason: `On a copy of the town it went badly: ${v.reason}`.slice(0, 300) });
    }
    if (this.running.get(l.id) === key || (!this.o.history.decided(l.id) && l.effectTick - s.tick > LATEST)) return;
    this.running.set(l.id, key);
    const era = this.era;
    void this.o.trial(s, l.changes, l.place ? { place: l.place } : {}).then(r => {
      if (this.stopped || era !== this.era) return;
      if (this.running.get(l.id) === key) this.running.delete(l.id);
      this.o.history.setVerdict(l.id, s.tick, { key, ok: r.ok, reason: r.ok ? '' : r.reason });
    });
  }

  /** One and three days on, sets what happened beside what was promised. */
  private follow(s: WorldState): void {
    this.measuring ??= this.o.history.laws(100).filter(p => p.outcome === 'enacted' && !p.after.day3);
    for (const p of this.measuring) for (const day of ['day1', 'day3'] as const) {
      if (p.after[day] || s.tick < p.tick + LATER[day]) continue;
      p.after[day] = measure(s);
      this.o.history.record(p);
      this.measuring = null;
    }
  }
}

/**
 * Brings the saved world back. If it died while a law was taking effect, that tick never happened: the world
 * stands just before it, and in its place the law is withdrawn. Safe to repeat at any point.
 */
export function resume(store: Store, history: History): WorldState | null {
  const s = store.restore(), attempt = store.attempting();
  if (!s || !attempt) return s;
  const laws = attempt.lawIds.flatMap(id => { const l = own(s.laws, id); return l ? [structuredClone(l)] : []; });
  const reason = attempt.reason.slice(0, 300), inputs = laws.map((l): Input => ({ kind: 'withdraw_law', lawId: l.id, reason })), events = applyTick(s, inputs);
  store.transaction(() => {
    store.logInputs(s.tick, inputs); store.logEvents(events); store.setLastTick(s.tick);
    for (const law of laws) history.record({ law, outcome: 'failed', tick: s.tick, undo: [], before: null, after: { day1: null, day3: null } });
    store.endAttempt();
  });
  return s;
}
