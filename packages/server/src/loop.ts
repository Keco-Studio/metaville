import { Inbox } from '@metaville/minds';
import { TICKS_PER_SECOND, type Id, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { applyTick, audit } from '@metaville/sim';
import type { Store } from './store';

const SNAPSHOT_EVERY = 3000;
const SAVE_TICK_EVERY = 5;
const TICK_MS = 1000 / TICKS_PER_SECOND;
/** Behind by more than this, the world slows down instead of rushing to catch up. */
const MAX_CATCH_UP = 10;

/** Runs the world and records enough to bring it back. */
export class WorldLoop {
  private readonly inbox = new Inbox();
  private listeners = new Set<(s: WorldState, events: WorldEvent[]) => void>();
  private failListeners = new Set<(e: unknown) => void>();
  private timer: NodeJS.Timeout | undefined;
  private failed = false;

  constructor(readonly state: WorldState, private readonly store: Store) { store.saveSnapshot(state); }

  /** Applied on the next tick. */
  submit(input: Input): void { this.inbox.submit(input); }
  /** From a mind: applied on the next tick, whole, unless something has made it out of date by then. */
  submitBatch(id: Id, generation: number, inputs: Input[]): void { this.inbox.submitBatch(id, generation, inputs); }
  generation(id: Id): number { return this.inbox.generation(id); }

  onTick(fn: (s: WorldState, events: WorldEvent[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  onFail(fn: (e: unknown) => void): void { this.failListeners.add(fn); }

  step(): void {
    if (this.failed) return;
    const s = this.state, inputs = this.inbox.drain(this.state), tick = s.tick + 1;
    if (inputs.some(x => x.kind === 'set_rules')) this.store.saveSnapshot(s);
    if (inputs.length > 0) this.store.logInputs(tick, inputs);
    let events: WorldEvent[];
    try {
      events = applyTick(s, inputs);
    } catch (e) {
      this.store.dropInputs(tick);
      return this.fail(new Error(`tick ${tick} failed`, { cause: e }));
    }
    this.inbox.seen(events);
    if (tick % SNAPSHOT_EVERY === 0) {
      const problems = audit(s);
      // The saved world is still good: it is replayed from an earlier snapshot, not from this one.
      if (problems.length > 0) return this.fail(new Error(`audit failed at tick ${tick}: ${problems.join('; ')}`));
    }
    // Saved together, so a restart neither loses nor repeats an event.
    if (events.length > 0 || tick % SAVE_TICK_EVERY === 0) this.store.transaction(() => {
      this.store.logEvents(events);
      this.store.setLastTick(tick);
    });
    if (tick % SNAPSHOT_EVERY === 0) this.store.saveSnapshot(s);
    for (const fn of this.listeners) fn(s, events);
  }

  start(): void {
    let due = performance.now() + TICK_MS;
    this.timer = setInterval(() => {
      for (let n = 0; n < MAX_CATCH_UP && performance.now() >= due && !this.failed; n++) { this.step(); due += TICK_MS; }
      if (performance.now() >= due + MAX_CATCH_UP * TICK_MS) due = performance.now() + TICK_MS;
    }, TICK_MS / 4);
  }

  stop(): void {
    clearInterval(this.timer);
    if (!this.failed) this.store.saveSnapshot(this.state);
  }

  private fail(e: Error): void {
    this.failed = true;
    clearInterval(this.timer);
    for (const fn of this.failListeners) fn(e);
  }
}
