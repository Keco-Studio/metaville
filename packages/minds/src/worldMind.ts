import { TICKS_PER_DAY, TICKS_PER_HOUR, type Id, type Input, type Law, type RuleChange, type WorldEvent, type WorldState } from '@metaville/shared';
import { lawRefusal, measure, same, type Measures, type TrialResult } from '@metaville/sim';
import { rhythm, type Digest, type PastLaw } from './digest';
import type { Line } from './line';
import { townNews } from './news';
import type { Message } from './prices';
import { copied, decisionPrompt, reviewPrompt, revisePrompt } from './worldPrompt';
import { readObject } from './reply';
import { readDecision, readProposal, type WorldProposal } from './worldReply';

const SPENT = { day: "today's money is used up", run: 'the money for this run is used up' };

/** Lives through some days on a copy of the town, with and without the changes. Never rejects. */
export type Trial = (s: WorldState, changes: RuleChange[], o?: { place?: { count: number } }) => Promise<TrialResult>;
export interface WorldHistory {
  stats(fromTick: number, toTick: number): Measures[];
  laws(limit: number): PastLaw[];
  record(p: PastLaw): void;
  addIdea(tick: number, text: string): void;
  reviews(limit: number): { tick: number; text: string }[];
  addReview(tick: number, text: string): void;
  news(sinceTick: number, limit: number): WorldEvent[];
  /** Whether a law's fate before the last trial is settled. */
  decided(id: Id): boolean;
  decide(id: Id, tick: number): void;
}

const REVIEW_EVERY = 6 * TICKS_PER_HOUR;
const DECIDE_BEFORE = TICKS_PER_HOUR;
/** A first answer and two revisions. */
const TRIES = 3;
const REVIEW_TOKENS = 3000, DECISION_TOKENS = 1500;
/** How a note begins that says what a law cost people on the copy of the town. */
const triedOut = (title: string): string => `Tried "${title}": `;
const PAST = 40, REVIEWS = 12, /** Enough for eight days of the town. */ NOTES = 60, EVENTS = 4000;

/** Looks at the town every real hour and may change one thing; and decides about each coming law in its last hour. */
export class WorldMind {
  private reviewing = false;
  /** Laws being decided, or decided and waiting for the world to take it in. */
  private readonly deciding = new Set<Id>();
  private readonly underWay = new Set<Promise<void>>();
  private stopped = false;
  private era = 0;

  constructor(private readonly o: { line: Line; history: WorldHistory; trial: Trial; submit(i: Input): void; unusable(reservationId: string): void; say(line: string): void; /** Whether the town may read this. */ proper?(text: string): boolean }) {}

  onTick(s: WorldState, events: WorldEvent[]): void {
    if (this.stopped) return;
    try {
      for (const e of events) if ((e.type === 'law_amended' || e.type === 'law_refused') && this.deciding.delete(String(e.data.law))) this.o.history.decide(String(e.data.law), s.tick);
      for (const id of this.deciding) if (!s.laws[id]) this.deciding.delete(id);
      for (const l of Object.values(s.laws)) if (l.effectTick - s.tick <= DECIDE_BEFORE && !this.deciding.has(l.id) && !this.o.history.decided(l.id)) { this.deciding.add(l.id); const era = this.era; this.start(this.decide(s, l, () => this.stopped || era !== this.era)); }
      if (s.tick % REVIEW_EVERY !== 0) return;
      if (this.reviewing) return this.note(s, 'Skipped: the last review is still under way.');
      if (this.o.line.state() !== 'open') return this.note(s, `Skipped: ${this.o.line.broke() ? SPENT[this.o.line.broke()!] : 'DeepSeek is not answering'}.`);
      this.reviewing = true;
      const era = this.era;
      this.start(this.review(s, () => this.stopped || era !== this.era).finally(() => { if (era === this.era) this.reviewing = false; }));
    } catch (e) { this.fault(e); }
  }
  /** Another world has taken the place of this one. What was begun in the old one is dropped. */
  reset(): void { this.era++; this.reviewing = false; this.deciding.clear(); }
  /** Lets go of calls under way; their answers are ignored. */
  stop(): void { this.stopped = true; }
  /** Resolves when nothing is under way. */
  async idle(): Promise<void> { while (this.underWay.size > 0) await Promise.all(this.underWay); }

  private digest(s: WorldState): Digest {
    const { history } = this.o, at = (ago: number): Measures | null => history.stats(s.tick - ago - TICKS_PER_HOUR, s.tick - ago).at(-1) ?? null;
    const pending = Object.values(s.laws), past = history.laws(PAST), notes = history.reviews(NOTES);
    return {
      now: measure(s), dayAgo: at(TICKS_PER_DAY), threeDaysAgo: at(3 * TICKS_PER_DAY), pending, past,
      events: townNews(s, history.news(s.tick - REVIEW_EVERY, EVENTS)), lastReviews: notes.slice(-REVIEWS).map(r => r.text),
      rhythm: rhythm(s, notes, [...pending, ...past.filter(p => p.outcome !== 'refused').map(p => p.law)]),
    };
  }

  /** `gone` says whether the world has moved on without us. */
  private async review(s: WorldState, gone: () => boolean): Promise<void> {
    let last = 'nothing usable came back';
    const failure = await this.ask(s, 'review', REVIEW_TOKENS, reviewPrompt(s, this.digest(s)), gone, async (text, reservation) => {
      const r = readProposal(s, text);
      if (!r.ok) { this.o.unusable(reservation); return last = r.why; }
      // Twice the town got the very mushrooms that the instructions only show the form with.
      if (copied(r.proposal)) { this.o.unusable(reservation); return last = 'That is only an example of the form. Propose something of your own that answers what you see in this town, or do nothing'; }
      const no = await this.carryOut(s, r.proposal, gone);
      if (no) last = no;
      return no;
    });
    if (failure && !gone()) this.note(s, failure === 'refused' ? `Changed nothing: ${last}` : `Skipped: ${failure === 'budget' ? SPENT.day : failure === 'run' ? SPENT.run : `DeepSeek gave no answer (${failure})`}.`);
  }

  /** Does what was proposed, or says why not. */
  private async carryOut(s: WorldState, p: WorldProposal, gone: () => boolean): Promise<string | null> {
    const { history, submit } = this.o;
    switch (p.do) {
      case 'nothing': this.note(s, `Did nothing: ${p.reason}`); return null;
      case 'idea': history.addIdea(s.tick, p.text); this.note(s, `Had an idea for the owner: ${p.text}`); return null;
      case 'nature': submit(p.input); this.note(s, `${what(p.input)}: ${p.reason}`); return null;
    }
    const { title, reason, prediction, changes } = p, place = p.do === 'content' ? p.place : undefined, tick = s.tick;
    // A law that broke the town once is not given another chance to.
    const before = history.laws(Infinity).find(x => (x.outcome === 'refused' || x.outcome === 'failed' || x.outcome === 'repealed') && same(x.law.changes, changes));
    if (before) return `you already proposed exactly this as "${before.law.title}", and it did not work`;
    const r = await this.o.trial(s, changes, place ? { place } : {});
    if (gone()) return null;
    if (!r.ok) {
      const law: Law = { id: `r${tick}.${history.laws(1e6).length}`, title, reason, prediction, changes, announced: changes, major: false, announcedTick: tick, effectTick: tick, petitions: [], delayed: false };
      history.record({ law, outcome: 'refused', tick, undo: [], before: null, after: { day1: null, day3: null } });
      return `tried on a copy of the town for six days, ${r.reason}`;
    }
    // The town went on during the trial.
    const no = lawRefusal(s, changes);
    if (no) return no;
    submit({ kind: 'announce_law', title, reason, prediction, changes, ...(place ? { place } : {}) });
    this.note(s, `Announced "${title}": ${reason}`);
    if (r.warning) this.note(s, `${triedOut(title)}${r.warning}.`);
    return null;
  }

  private async decide(s: WorldState, l: Law, gone: () => boolean): Promise<void> {
    const { history, submit } = this.o;
    const settled = (): void => { if (gone()) return; this.deciding.delete(l.id); history.decide(l.id, s.tick); };
    try {
      const failure = await this.ask(s, 'decision', DECISION_TOKENS, decisionPrompt(s, l, this.digest(s), history.reviews(NOTES).filter(n => n.tick >= l.announcedTick - TICKS_PER_HOUR && n.text.startsWith(triedOut(l.title))).at(-1)?.text), gone, async (text, reservation) => {
        const r = readDecision(s, l, text);
        if (!r.ok) { this.o.unusable(reservation); return r.why; }
        const d = r.decision;
        this.note(s, `${d.do === 'proceed' ? 'Kept' : d.do === 'soften' ? 'Softened' : 'Withdrew'} "${l.title}": ${d.reason}`);
        // The other two are settled once the world has taken them in, so a crash in between asks again.
        if (d.do === 'proceed') settled();
        else submit(d.do === 'soften' ? { kind: 'amend_law', lawId: l.id, changes: d.changes, reason: d.reason } : { kind: 'withdraw_law', lawId: l.id, reason: d.reason });
        return null;
      });
      // Nobody objected in a way we understood, so it stands as announced, if it passes its last trial.
      if (failure) settled();
    } catch (e) { settled(); throw e; }
  }

  /** Asks until an answer is taken, telling each time what was wrong. Returns why it gave up, or null. */
  private async ask(s: WorldState, kind: 'review' | 'decision', tokens: number, messages: Message[], gone: () => boolean, take: (text: string, reservation: string) => Promise<string | null>): Promise<string | null> {
    for (let i = 0; i < TRIES; i++) {
      if (this.o.line.state() !== 'open') return i > 0 ? 'refused' : 'unreachable';
      const a = await this.o.line.call(messages, tokens, { characterId: null, tick: s.tick, kind });
      if (gone()) return 'stopped';
      if (!a.ok && a.failure !== 'cut' && a.failure !== 'blank') return a.failure;
      const improper = a.ok && !this.proper(readObject(a.text));
      if (a.ok && improper) this.o.unusable(a.reservationId);
      const wrong = improper ? 'it held a word, an address or a number that may not be shown in town' : a.ok ? await take(a.text, a.reservationId) : a.failure === 'cut' ? 'it was too long' : 'it was empty';
      if (gone()) return 'stopped';
      if (wrong === null) return null;
      messages = revisePrompt(messages, a.ok && !improper ? a.text : '{}', wrong);
    }
    return 'refused';
  }

  /** Every text in an answer, however deep. */
  private proper(x: unknown): boolean { return typeof x === 'string' ? this.o.proper?.(x) ?? true : typeof x !== 'object' || x === null || Object.values(x).every(y => this.proper(y)); }
  private note(s: WorldState, text: string): void { this.o.history.addReview(s.tick, text); }
  private start(work: Promise<void>): void {
    const p: Promise<void> = work.catch(e => this.fault(e)).finally(() => this.underWay.delete(p));
    this.underWay.add(p);
  }
  /** The town goes on as it is, and the next review is another chance. */
  private fault(e: unknown): void { if (!this.stopped) this.o.say(`The world mind stumbled: ${e instanceof Error ? e.message : String(e)}`); }
}

function what(i: Input): string {
  switch (i.kind) {
    case 'set_weather': return `Sent ${i.weather === 'clear' ? 'clear skies' : i.weather} for ${i.hours} hours`;
    case 'set_season': return `Turned the season to ${i.season}`;
    case 'warn_disaster': return `Announced a ${i.disaster}`;
    case 'open_region': return `Opened a ${i.region} in the ${i.side}`;
    case 'place': return `Placed ${i.count} ${'node' in i.what ? i.what.node : i.what.species}`;
    default: return 'Changed nature';
  }
}
