import { TICKS_PER_DAY, dayOf, hourOf, own, type Character, type Id, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { distance, hired, tile } from '@metaville/sim';
import type { MindStore } from './budget';
import { eligible } from './inbox';
import type { Line } from './line';
import { plainSummary, recall, tellAll } from './memory';
import { quoted } from './observe';
import type { Message } from './prices';
import { summaryPrompt, thoughtPrompt } from './prompt';
import { readReply, readSummary } from './reply';

const REFUSED_MS = 600_000;
const EARN_MS = 120_000, SAVED = 3, GAP_MS = 20_000;
const THOUGHT_TOKENS = 500, SUMMARY_TOKENS = 700;
const LOW = 20, NEARBY = 8;
const DIARY_HOUR = 22, DAY_EVENTS = 600, DAY_LINES = 60;

export type MindsOptions = {
  line: Line; store: MindStore; now(): number;
  /** Moves on when something makes answers still on their way worthless. */
  generation(id: Id): number;
  /** All or nothing, and nothing if the generation has passed by the next tick. */
  submit(id: Id, generation: number, inputs: Input[]): void;
};

type Moment = { why: string; urgent: boolean };
type Mind = {
  /** Thoughts they may still have; a part of one while it is being earned. */
  thoughts: number;
  lastThought: number;
  thinking: boolean;
  /** Something that cannot wait for the plan to end. */
  moment: Moment | null;
  /** Since when they have wanted to think. */
  since: number | null;
  low: { fed: boolean; energy: boolean };
  /** The last day they wrote down, and whether they are writing now. */
  written: number;
  /** DeepSeek would not take what they had just heard, so it is left out from here back, and they rest a while. */
  forgotten: number;
  restUntil: number;
  writing: boolean;
};

/** Decides who thinks and when, and passes on what they decide. The world never waits for it. */
export class Minds {
  private readonly minds = new Map<Id, Mind>();
  private readonly underWay = new Set<Promise<void>>();
  private stopped = false;
  private era = 0;
  private last: number;
  private lastFault = '';

  constructor(private readonly o: MindsOptions) { this.last = o.now(); }

  onTick(s: WorldState, events: WorldEvent[]): void {
    if (this.stopped) return;
    try { this.look(s, events); } catch (e) { this.fault(e); }
  }
  /** Another world has taken the place of this one. What was thought in the old one is forgotten. */
  reset(): void { this.minds.clear(); this.era++; this.last = this.o.now(); }
  /** Lets go of calls under way; their answers are ignored. */
  stop(): void { this.stopped = true; }
  /** Resolves when nothing is under way. */
  async idle(): Promise<void> { while (this.underWay.size > 0) await Promise.all(this.underWay); }

  private look(s: WorldState, events: WorldEvent[]): void {
    const now = this.o.now(), pace = this.o.line.pace();
    const earned = Math.max(0, now - this.last) / (pace === 'full' ? EARN_MS : 2 * EARN_MS);
    this.last = now;
    for (const c of Object.values(s.characters)) { const m = this.mind(c); m.thoughts = Math.min(SAVED, m.thoughts + earned); }
    for (const id of this.minds.keys()) if (!own(s.characters, id)) this.minds.delete(id);
    this.notice(s, events);

    const ready: Character[] = [], idle: Character[] = [];
    for (const c of Object.values(s.characters)) {
      const m = this.mind(c);
      if (!eligible(s, c.id)) { m.since = null; if (c.status !== 'asleep') m.moment = null; continue; }
      if (m.thinking) continue;
      const free = !c.current && c.plan.length === 0, job = hired(s, c.id);
      if (job) {
        // A promise comes first. The job is lost from the plan if a person took over for a while.
        if (free) this.submit(c.id, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'work_for', employerId: job.to, wage: job.coins }] }]);
        if (!m.moment?.urgent) continue;
      } else if (free && c.driver === 'ai') idle.push(c);
      if (!free && c.driver === 'ai' && !m.moment) { m.since = null; continue; }
      m.since ??= now;
      if (m.thoughts > 1 - 1e-9 && now - m.lastThought >= GAP_MS && now >= m.restUntil) ready.push(c);
    }
    ready.sort((a, b) => this.mind(a).since! - this.mind(b).since!);
    for (const c of ready) { if (this.o.line.state() !== 'open') break; this.start(this.think(s, c)); }
    // Whoever has nothing to do and cannot think yet lives by habit until they can.
    for (const c of idle) if (!this.mind(c).thinking) this.submit(c.id, [{ kind: 'set_driver', characterId: c.id, driver: 'routine' }]);

    if (hourOf(s.tick) >= DIARY_HOUR) for (const c of Object.values(s.characters)) this.diary(s, c);
  }

  private mind(c: Character): Mind {
    let m = this.minds.get(c.id);
    if (!m) {
      const day = this.o.store.days(c.id, 1).at(-1);
      m = { thoughts: 1, lastThought: -Infinity, thinking: false, moment: null, since: null, low: { fed: false, energy: false }, written: day ? dayOf(day.tick) : 0, writing: false, forgotten: 0, restUntil: 0 };
      this.minds.set(c.id, m);
    }
    return m;
  }

  /** Marks everyone to whom something important just happened. */
  private notice(s: WorldState, events: WorldEvent[]): void {
    const tell = (id: Id | undefined, why: string, urgent = false): void => {
      const m = id === undefined ? undefined : this.minds.get(id);
      if (m && !(m.moment?.urgent && !urgent)) m.moment = { why, urgent };
    };
    const name = (id: Id | undefined): string => quoted(own(s.characters, id)?.name ?? 'Someone', 30);
    for (const e of events) switch (e.type) {
      case 'talked': tell(e.targetId, `${name(e.actorId)} spoke to you.`); break;
      case 'trade_proposed': tell(e.targetId, `${name(e.actorId)} proposed a trade.`); break;
      case 'work_proposed': tell(e.targetId, `${name(e.actorId)} asked you for work.`); break;
      case 'recovered': tell(e.actorId, 'You have just recovered from a collapse.'); break;
      case 'character_collapsed': {
        const at = own(s.characters, e.actorId);
        if (at) for (const c of Object.values(s.characters)) if (c !== at && distance(c.pos, tile(at.pos)) <= NEARBY) tell(c.id, `${name(at.id)} has collapsed near you.`);
      }
    }
    for (const c of Object.values(s.characters)) {
      const { low } = this.mind(c);
      for (const [need, why] of [['fed', 'You are very hungry.'], ['energy', 'You are exhausted.']] as const) {
        const is = c.needs[need] < LOW;
        if (is && !low[need]) tell(c.id, why, true);
        low[need] = is;
      }
    }
  }

  private async think(s: WorldState, c: Character): Promise<void> {
    const { line, store } = this.o, id = c.id, m = this.mind(c), generation = this.o.generation(id);
    const why = m.moment?.why ?? (c.lastError ? 'Your plan stopped halfway.' : 'You are free to decide.');
    m.thinking = true; m.thoughts--; m.lastThought = this.o.now(); m.moment = null; m.since = null;
    const wanted = (): boolean => !this.stopped && this.o.generation(id) === generation && eligible(s, id);
    try {
      let messages: Message[] = thoughtPrompt(s, id, recall(store, s, id, m.forgotten), why);
      for (let tries = 0; tries < 2; tries++) {
        const a = await line.call(messages, THOUGHT_TOKENS, { characterId: id, tick: s.tick, kind: 'thought' });
        let wrong: string;
        if (a.ok) {
          // Judged even if it is no longer wanted, so the report on how good the answers are stays true.
          const r = own(s.characters, id) ? readReply(s, id, a.text) : { ok: false as const, why: '' };
          if (r.ok) {
            const driver: Input[] = s.characters[id]!.driver === 'ai' ? [] : [{ kind: 'set_driver', characterId: id, driver: 'ai' }];
            if (wanted()) this.o.submit(id, generation, [...driver, { kind: 'plan', characterId: id, actions: r.actions, ...(r.thought ? { thought: r.thought } : {}) }]);
            return;
          }
          store.unusable(a.reservationId);
          wrong = r.why;
        } else if (a.failure === 'cut') wrong = 'It was too long. Give fewer actions and shorter texts.';
        else if (a.failure === 'blank') wrong = 'It was empty.';
        else {
          m.thoughts = Math.min(SAVED, m.thoughts + 1);
          if (a.failure === 'request') { m.forgotten = s.tick; m.restUntil = this.o.now() + REFUSED_MS; }
          return;
        }
        if (!wanted() || line.state() !== 'open') return;
        messages = [...messages, ...(a.ok ? [{ role: 'assistant' as const, content: a.text.slice(0, 2000) }] : []),
          { role: 'user', content: `That answer could not be used. ${wrong} Answer again, in json, in the shape you were shown.` }];
      }
    } finally { m.thinking = false; }
  }

  /** At ten in the evening everyone writes down their day, asleep or not. */
  private diary(s: WorldState, c: Character): void {
    const m = this.mind(c), day = dayOf(s.tick);
    if (m.writing || m.written >= day) return;
    const state = this.o.line.state();
    if (state !== 'full') this.start(this.write(s, c.id, m, day, state === 'open'));
  }
  private async write(s: WorldState, id: Id, m: Mind, day: number, ask: boolean): Promise<void> {
    const { line, store } = this.o, tick = s.tick, generation = this.o.generation(id), era = this.era;
    m.writing = true; m.written = day;
    try {
      const lines = tellAll(s, store.eventsAbout(id, (day - 1) * TICKS_PER_DAY, DAY_EVENTS), id).slice(-DAY_LINES);
      const a = ask ? await line.call(summaryPrompt(s, id, day, lines, store.notes(id)), SUMMARY_TOKENS, { characterId: id, tick, kind: 'summary' }) : null;
      const got = a?.ok && own(s.characters, id) ? readSummary(s, id, a.text) : null;
      if (a?.ok && !got) store.unusable(a.reservationId);
      if (this.stopped || era !== this.era || !own(s.characters, id)) return;
      const keep = this.o.generation(id) === generation ? got : null;

      store.remember({ characterId: id, tick, kind: 'day', about: null, text: keep?.summary ?? plainSummary(day, lines) });
      for (const n of keep?.notes ?? []) store.remember({ characterId: id, tick, kind: 'note', about: n.about, text: n.text });
    } finally { m.writing = false; }
  }

  private submit(id: Id, inputs: Input[]): void { this.o.submit(id, this.o.generation(id), inputs); }
  private start(work: Promise<void>): void {
    const p: Promise<void> = work.catch(e => this.fault(e)).finally(() => this.underWay.delete(p));
    this.underWay.add(p);
  }
  /** Tells the owner once. The town goes on by habit. */
  private fault(e: unknown): void {
    const text = e instanceof Error ? e.message : String(e);
    if (this.stopped || text === this.lastFault) return;
    this.lastFault = text;
    this.o.line.say(`A resident could not think: ${text}`);
  }
}
