import type { Id, WorldEvent } from '@metaville/shared';
import type { Ask, Answer, Failure } from './deepseek';
import { costOf, worstCost, type Message, type Model, type Usage } from './prices';

export type Purpose = 'thought' | 'summary' | 'review' | 'decision' | 'verification' | 'selection';
export type CallRecord = {
  reservationId: string; at: number; tick: number; characterId: Id | null; model: Model; kind: Purpose;
  result: 'ok' | 'unusable' | Failure; usage: Usage | null; cost: number; ms: number;
};
/** `settle(null)`, for a cost nobody knows, keeps the whole amount. Only the first settling counts. */
export type Reservation = { id: string; settle(actual: number | null): void };

/** Who has spent what. Kept apart from the world, so no fresh start or rewind can bring money back. */
export interface Billing {
  /** Dollars spent or set aside on a UTC day. */
  spent(scope: string, day: string): number;
  /** Sets the amount aside, for good, before anything is sent. Or names the limit it would pass: the day's, or the run's. */
  tryReserve(scope: string, day: string, cap: number, worst: number, runId?: string): Reservation | 'day' | 'run';
  logCall(c: CallRecord): void;
  /** The answer arrived but made no sense. */
  unusable(reservationId: string): void;
}
export type Memory = { characterId: Id; tick: number; kind: 'day' | 'note' | 'own'; about: Id | null; text: string };
export interface MemoryStore {
  /** The latest day summaries, newest last. */
  handover?(id: Id): Memory | undefined;
  days(id: Id, limit: number): Memory[];
  /** The latest note about each person. */
  notes(id: Id): Memory[];
  remember(m: Memory): void;
  /** What they did or had done to them after a tick, newest last. */
  eventsAbout(id: Id, sinceTick: number, limit: number): WorldEvent[];
}
export type MindStore = Billing & MemoryStore;

export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const SLOW_AT = 0.8;

export class Budget {
  constructor(private readonly store: Billing, private limit: number, private readonly now: () => number, readonly scope = 'town', private readonly runId?: string) {
    this.cap = limit;
  }
  get cap(): number { return this.limit; }
  set cap(dollars: number) {
    if (!Number.isFinite(dollars) || dollars <= 0) throw new Error(`The daily cap must be more than 0 dollars, not ${dollars}`);
    this.limit = dollars;
  }
  /** Or the limit it does not fit under. */
  reserve(worst: number): Reservation | 'day' | 'run' { return this.store.tryReserve(this.scope, utcDay(this.now()), this.cap, worst, this.runId); }
  pace(): 'full' | 'half' | 'stop' {
    const part = this.store.spent(this.scope, utcDay(this.now())) / this.cap;
    return part >= 1 ? 'stop' : part >= SLOW_AT ? 'half' : 'full';
  }
}

/** budget: no room under the day's cap. run: none under the run's. off: the prices turned out to be wrong, so nothing more is sent. */
export type PaidAnswer = (Answer & { reservationId: string }) | { ok: false; failure: 'budget' | 'run' | 'off'; usage: null };
export type Paid = (messages: Message[], maxTokens: number, about: { characterId: Id | null; tick: number; kind: Purpose }) => Promise<PaidAnswer>;

/** The only way to spend money: set aside the worst case, ask, then settle for what it really cost. */
export function paid(o: { ask: Ask; budget: Budget; store: Billing; model: Model; now(): number; say(line: string): void }): Paid {
  let broken = false;
  return async (messages, maxTokens, { characterId, tick, kind }) => {
    if (broken) return { ok: false, failure: 'off', usage: null };
    const worst = worstCost(messages, maxTokens, o.model), hold = o.budget.reserve(worst);
    if (typeof hold === 'string') return { ok: false, failure: hold === 'day' ? 'budget' : 'run', usage: null };
    const from = o.now(), a = await o.ask(messages, maxTokens), to = o.now();
    // A call across a change of price is counted at the higher one.
    const cost = a.usage && Math.max(costOf(a.usage, new Date(from), o.model), costOf(a.usage, new Date(to), o.model));
    hold.settle(cost);
    o.store.logCall({ reservationId: hold.id, at: from, tick, characterId, model: o.model, kind, result: a.ok ? 'ok' : a.failure, usage: a.usage, cost: cost ?? worst, ms: to - from });
    if (cost !== null && cost > worst && !broken) {
      broken = true;
      o.say(`A DeepSeek call cost more than its limit allowed for ($${cost.toFixed(4)}, not $${worst.toFixed(4)}). AI calls are off until the server restarts; check the prices in packages/minds/src/prices.ts.`);
    }
    return { ...a, reservationId: hold.id };
  };
}
