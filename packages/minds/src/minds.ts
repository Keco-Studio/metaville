import { TICKS_PER_DAY, dayOf, hourOf, own, type Action, type Character, type Id, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { distance, hired, keepOn, stallTurn, tile } from '@metaville/sim';
import type { MindStore } from './budget';
import { eligible } from './inbox';
import type { Line } from './line';
import { plainSummary, recall, tellAll } from './memory';
import { quoted } from './observe';
import type { Message } from './prices';
import { plansPrompt, summaryPrompt, thoughtPrompt } from './prompt';
import { pointless } from './sense';
import { readPlans, readReply, readSummary, type Plan } from './reply';

const REFUSED_MS = 600_000;
const EARN_MS = 120_000, SAVED = 3, GAP_MS = 20_000;
/** How long they keep at the same work without a new thought. */
const KEEP_MS = 3 * EARN_MS;
const THOUGHT_TOKENS = 500, PLANS_TOKENS = 1200, SUMMARY_TOKENS = 700;
const LOW = 20, NEARBY = 8;
const DIARY_HOUR = 22, DAY_EVENTS = 600, DAY_LINES = 60;

/** Picks one of several plans, in private. Null if it could not, or may not any more. */
export type SelectPlan = (choices: readonly Plan[], generation: number) => Promise<number | null>;
export type Mind = { line: Line; select?: SelectPlan; /** Whose key it is. Null: the town's own. */ account: string | null };
export type MindsOptions = {
  /** Asked again before every call. Null: live by habit. */
  mindOf(id: Id): Mind | null;
  store: MindStore; now(): number; say(line: string): void;
  /** Moves on when something makes answers still on their way worthless. */
  generation(id: Id): number;
  /** All or nothing, and nothing if the generation has passed by the next tick. */
  submit(id: Id, generation: number, inputs: Input[]): void;
  /** Whether others may read this. Without it, everything may be read. */
  proper?(text: string): boolean;
};

/** Everything with a name that can come and go. */
const things = (s: WorldState): Set<Id> => new Set([s.nodes, s.piles, s.offers, s.proposals, s.creatures, s.buildings, s.characters, s.laws].flatMap(r => Object.keys(r)));

type Moment = { why: string; urgent: boolean };
type Head = {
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
  /** What they last set out to do. */
  did: readonly Action[];
  /** And when. */
  setOut: number;
  /** Going on with that since it is done. */
  keeping: boolean; /** Until when others have their turn at the stall. */ stallFrom: number;
};

/** Decides who thinks and when, and passes on what they decide. The world never waits for it. */
export class Minds {
  private readonly minds = new Map<Id, Head>();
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
    const now = this.o.now(), past = Math.max(0, now - this.last), minds = new Map<Id, Mind | null>(), paces = new Map<Line, string>();
    this.last = now;
    for (const c of Object.values(s.characters)) {
      const m = this.mind(c), mind = c.driver === 'human' || c.lodged || c.visit ? null : this.o.mindOf(c.id), pace = mind && (paces.get(mind.line) ?? mind.line.pace());
      minds.set(c.id, mind); if (mind) paces.set(mind.line, pace!);
      m.thoughts = Math.min(SAVED, m.thoughts + past / (pace === 'full' || !pace ? EARN_MS : 2 * EARN_MS));
    }
    for (const id of this.minds.keys()) if (!own(s.characters, id)) this.minds.delete(id);
    this.notice(s, events);

    const ready: Character[] = [], idle: Character[] = []; let staffed = false;
    for (const c of Object.values(s.characters)) {
      const m = this.mind(c);
      if (!eligible(s, c.id)) { m.since = null; if (c.status !== 'asleep') m.moment = null; continue; }
      if (m.thinking) continue;
      const free = !c.current && c.plan.length === 0, job = hired(s, c.id);
      if (job) {
        // A promise comes first. The job is lost from the plan if a person took over for a while.
        if (free) this.submit(c.id, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'work_for', employerId: job.to, wage: job.coins }] }]);
        if (!m.moment?.urgent) continue;
      } else if (free && c.driver === 'ai') {
        // Goods on the stall and nobody to sell them: the next who is free and has some there takes a turn, and then others do.
        const turn = !staffed && !m.moment?.urgent && s.tick >= m.stallFrom ? stallTurn(s, c) : null;
        if (turn?.type === 'wait') { staffed = true; m.keeping = false; m.since = null; m.stallFrom = s.tick + 4 * turn.ticks; this.submit(c.id, [{ kind: 'plan', characterId: c.id, actions: [turn] }]); continue; }
        idle.push(c);
      }
      if (!minds.get(c.id)) { m.since = null; m.moment = null; continue; }
      if (!free && c.driver === 'ai' && !m.moment && !m.keeping) { m.since = null; continue; }
      m.since ??= now;
      if (m.thoughts > 1 - 1e-9 && now - m.lastThought >= GAP_MS && now >= m.restUntil) ready.push(c);
    }
    ready.sort((a, b) => this.mind(a).since! - this.mind(b).since!);
    // One line being full or shut is nothing to those on another.
    const shut = new Set<Line>();
    for (const c of ready) {
      const mind = minds.get(c.id)!;
      if (shut.has(mind.line)) continue;
      if (mind.line.state() === 'open') this.start(this.think(s, c, mind)); else shut.add(mind.line);
    }
    // Whoever has nothing to do and cannot think yet keeps at the work they chose, or else lives by habit, until they can.
    for (const c of idle) {
      const m = this.mind(c), more = now - m.setOut < KEEP_MS ? this.goOn(s, c, m.did) : null;
      m.keeping = more !== null;
      if (more) this.submit(c.id, [{ kind: 'plan', characterId: c.id, actions: [more] }]);
      else if (!m.thinking) this.submit(c.id, [{ kind: 'set_driver', characterId: c.id, driver: 'routine' }]);
    }

    if (hourOf(s.tick) >= DIARY_HOUR) for (const c of Object.values(s.characters)) if (!c.lodged) this.diary(s, c, minds.get(c.id)?.line);
  }

  private mind(c: Character): Head {
    let m = this.minds.get(c.id);
    if (!m) {
      const day = this.o.store.days(c.id, 1).at(-1);
      m = { thoughts: 1, lastThought: -Infinity, thinking: false, moment: null, since: null, low: { fed: false, energy: false }, written: day ? dayOf(day.tick) : 0, writing: false, forgotten: 0, restUntil: 0, did: [], setOut: -Infinity, keeping: false, stallFrom: 0 };
      this.minds.set(c.id, m);
    }
    return m;
  }

  /** More of the same work, unless they would be told that there is no sense in it. */
  private goOn(s: WorldState, c: Character, did: readonly Action[]): Action | null { const a = keepOn(s, c.id, did); return a && !pointless(s, c, a) ? a : null; }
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
      case 'builder_invited': tell(e.targetId, `${name(e.actorId)} asked you to come and build.`); break;
      case 'elected': tell(e.actorId, `You were chosen as ${quoted(String(e.data.office), 40)}.`); break;
      case 'office_open': if (e.data.by === 'vote') for (const id in s.characters) tell(id, `The town is to choose a ${quoted(String(e.data.office), 40)}.`); break;
      case 'learned_building': tell(e.actorId, 'You have learned to build.'); break;
      case 'wounded': tell(e.actorId, 'A beast has just wounded you.', true); break;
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

  private async think(s: WorldState, c: Character, mind: Mind): Promise<void> {
    const { store } = this.o, { line, select } = mind, id = c.id, m = this.mind(c), generation = this.o.generation(id);
    const why = m.moment?.why ?? (c.lastError ? 'Your plan stopped halfway.' : 'You are free to decide.');
    m.thinking = true; m.thoughts--; m.lastThought = this.o.now(); m.moment = null; m.since = null;
    const wanted = (): boolean => !this.stopped && this.o.generation(id) === generation && eligible(s, id);
    /** The same, and the key they began with is still theirs to use. */
    const allowed = (): boolean => wanted() && this.o.mindOf(id)?.line === line;
    try {
      const ask = (): Message[] => (select ? plansPrompt : thoughtPrompt)(s, id, recall(store, s, id, m.forgotten), why);
      let messages = ask(), there = things(s);
      for (let tries = 0; tries < 2; tries++) {
        const a = await line.call(messages, select ? PLANS_TOKENS : THOUGHT_TOKENS, { characterId: id, tick: s.tick, kind: 'thought' });
        let wrong: string;
        if (a.ok) {
          // Judged even if it is no longer wanted, so the report on how good the answers are stays true.
          const r = !own(s.characters, id) ? { ok: false as const, why: '' } : select ? readPlans(s, id, a.text) : readReply(s, id, a.text);
          if (r.ok) {
            const fit = ('plans' in r ? r.plans : [r]).map(p => this.fit(p));
            const at = 'plans' in r ? await this.choose(fit.map(f => f.plan), select!, generation, allowed) : 0;
            if (at === null || !own(s.characters, id)) return;
            const { plan, changed } = fit[at]!;
            if (changed) m.moment ??= { why: 'You thought better of saying it: what you wanted to say has no place in this town.', urgent: false };
            if (plan.actions.length === 0 && !plan.thought) return;
            const driver: Input[] = s.characters[id]!.driver === 'ai' ? [] : [{ kind: 'set_driver', characterId: id, driver: 'ai' }];
            if (wanted()) { m.did = plan.actions; m.setOut = this.o.now(); m.keeping = false; }
            if (wanted()) this.o.submit(id, generation, [...driver, { kind: 'plan', characterId: id, actions: plan.actions, ...(plan.thought ? { thought: plan.thought } : {}) }]);
            return;
          }
          // The town went on while they thought. What was there when they were asked and is gone now is not their mistake.
          if (!('missing' in r && r.missing !== undefined && there.has(r.missing))) store.unusable(a.reservationId);
          wrong = r.why;
        } else if (a.failure === 'cut') wrong = 'It was too long. Give fewer actions and shorter texts.';
        else if (a.failure === 'blank') wrong = 'It was empty.';
        else {
          m.thoughts = Math.min(SAVED, m.thoughts + 1);
          if (a.failure === 'request') { m.forgotten = s.tick; m.restUntil = this.o.now() + REFUSED_MS; }
          return;
        }
        if (!allowed() || line.state() !== 'open') return;
        there = things(s);
        messages = [...ask(), ...(a.ok && this.proper(a.text) ? [{ role: 'assistant' as const, content: a.text.slice(0, 2000) }] : []),
          { role: 'user', content: `That answer could not be used. ${wrong} Answer again, in json, in the shape you were shown.` }];
      }
    } finally { m.thinking = false; }
  }

  /** Nothing that comes from the owner's private wishes gets further than which plan it is. */
  private async choose(plans: Plan[], select: SelectPlan, generation: number, allowed: () => boolean): Promise<number | null> {
    if (plans.length === 1) return 0;
    if (!allowed()) return null;
    try { const i = await select(plans, generation); return i !== null && plans[i] ? i : null; } catch { return null; }
  }

  private proper(text: string): boolean { return this.o.proper?.(text) ?? true; }
  /** A plan without what nobody should hear. */
  private fit({ thought, actions }: Plan): { plan: Plan; changed: boolean } {
    const kept = actions.filter(a => (a.type !== 'talk' && a.type !== 'petition') || this.proper(a.text));
    return { plan: { thought: this.proper(thought) ? thought : '', actions: kept }, changed: kept.length < actions.length };
  }

  /** At ten in the evening everyone writes down their day. A human driver uses the plain summary. */
  private diary(s: WorldState, c: Character, line: Line | undefined): void {
    const m = this.mind(c), day = dayOf(s.tick);
    if (m.writing || m.written >= day) return;
    const state = line?.state();
    if (state !== 'full') this.start(this.write(s, c.id, m, day, state === 'open' ? line! : null));
  }
  private async write(s: WorldState, id: Id, m: Head, day: number, line: Line | null): Promise<void> {
    const { store } = this.o, tick = s.tick, generation = this.o.generation(id), era = this.era;
    m.writing = true; m.written = day;
    try {
      const lines = tellAll(s, store.eventsAbout(id, (day - 1) * TICKS_PER_DAY, DAY_EVENTS), id).slice(-DAY_LINES);
      const a = line ? await line.call(summaryPrompt(s, id, day, lines, store.notes(id)), SUMMARY_TOKENS, { characterId: id, tick, kind: 'summary' }) : null;
      const read = a?.ok && own(s.characters, id) ? readSummary(s, id, a.text) : null, got = read && this.proper(read.summary) ? { ...read, notes: read.notes.filter(n => this.proper(n.text)) } : null;
      const notes = got?.notes ?? read?.notes.filter(n => this.proper(n.text)) ?? [];
      if (a?.ok && !got) store.unusable(a.reservationId);
      if (this.stopped || era !== this.era || !own(s.characters, id)) return;
      const keep = this.o.generation(id) === generation ? got : null;

      store.remember({ characterId: id, tick, kind: 'day', about: null, text: keep?.summary ?? plainSummary(day, lines) });
      for (const n of this.o.generation(id) === generation ? notes : []) store.remember({ characterId: id, tick, kind: 'note', about: n.about, text: n.text });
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
    this.o.say(`Someone in town could not think: ${text}`);
  }
}
