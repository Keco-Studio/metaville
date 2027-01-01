import { Inbox } from '@metaville/minds';
import { TICKS_PER_SECOND, type Id, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { applyTick, audit, squareTick } from '@metaville/sim';
import type { Controls } from './controls';
import type { LawKeeper } from './lawKeeper';
import { clean } from './moderation';
import { speedOf } from './night';
import type { Store } from './store';

const SNAPSHOT_EVERY = 3000;
const SAVE_TICK_EVERY = 5;
const TICK_MS = 1000 / TICKS_PER_SECOND;
/** Behind by more than this, the world slows down instead of rushing to catch up. */
const MAX_CATCH_UP = 10;

/** Whoever decides who comes and goes. All of it is saved together with the tick it belongs to. */
export interface Door {
  beforeTick(s: WorldState, tick: number): Input[];
  /** Within the transaction of the tick. */
  record(s: WorldState, events: WorldEvent[]): void;
  /** After it. */
  settled(): void;
  /** Instead, if the tick failed. */
  broke(): void;
}

/** Runs the world and records enough to bring it back. */
export class WorldLoop {
  private readonly inbox = new Inbox();
  private listeners = new Set<(s: WorldState, events: WorldEvent[]) => void>();
  private failListeners = new Set<(e: unknown) => void>();
  private timer: NodeJS.Timeout | undefined;
  private failed = false;
  private keeper: LawKeeper | null = null;
  private controls?: Controls;
  private door: Door | null = null;

  /** The owner has stopped the world. It stays stopped through a restart. */
  paused: boolean;
  /** What the owner asked for, or a player changed about their character while the world stood still, and no tick has taken in yet. Saved, so that a restart does not lose it. */
  waiting: Input[];
  /** When the world last moved, or was told to go on. By the clock of `performance`. */
  movedAt = performance.now();
  /** How late the last tick was. */
  behindMs = 0;
  private loadListeners = new Set<() => void>();

  /** `speed` is how many times faster than usual the days go by, for a quick test. */
  constructor(readonly state: WorldState, private readonly store: Store, public speed = 1) {
    store.saveSnapshot(state); this.paused = store.paused(); this.waiting = store.waiting();
    for (const x of this.waiting) this.inbox.submit(x);
  }

  pause(): void { this.paused = true; this.store.setPaused(true); }
  resume(): void { this.paused = false; if (!this.failed) this.movedAt = performance.now(); this.store.setPaused(false); }
  /** Puts another world in place of this one, in the same object, so that everyone who holds it sees the new one. */
  load(s: WorldState): void {
    this.inbox.dropAll(); this.waiting = [];
    for (const k of Object.keys(this.state)) delete (this.state as Record<string, unknown>)[k];
    Object.assign(this.state, s);
    for (const fn of this.loadListeners) fn();
  }
  onLoad(fn: () => void): void { this.loadListeners.add(fn); }

  /** Applied on the next tick. */
  submit(input: Input): void {
    const { input: i } = clean(input);
    if (!i) return;
    // A tick takes it in at once, unless the world stands still. Then it is saved, and a later change replaces an earlier one.
    if (!this.paused || i.kind !== 'edit_character') return this.inbox.submit(i);
    this.waiting = this.waiting.filter(x => x.kind !== 'edit_character' || x.characterId !== i.characterId);
    this.command(i);
  }
  /** From the owner: applied on the next tick, even if the program stops before then. */
  command(input: Input): void { this.waiting = [...this.waiting, input]; this.store.setWaiting(this.waiting); this.inbox.submit(input); }
  /** From a mind: applied on the next tick, whole, unless something has made it out of date by then. */
  submitBatch(id: Id, generation: number, inputs: Input[]): void { this.inbox.submitBatch(id, generation, inputs.flatMap(i => clean(i).input ?? [])); }
  generation(id: Id): number { return this.inbox.generation(id); }
  /** Makes every answer still on its way for this character worthless. */
  drop(id: Id): void { this.inbox.drop(id); }

  onTick(fn: (s: WorldState, events: WorldEvent[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** Whoever looks after the laws. */
  keep(keeper: LawKeeper): void { this.keeper = keeper; }
  welcome(door: Door): void { this.door = door; }
  control(controls: Controls): void { this.controls = controls; }
  onFail(fn: (e: unknown) => void): void { this.failListeners.add(fn); }

  step(): void {
    if (this.failed || this.paused) return;
    this.controls?.beforeTick();
    const s = this.state, tick = s.tick + 1, told = this.inbox.drain(s), dropped = new Set(told.flatMap(x => (x.kind === 'withdraw_law' ? [x.lawId] : [])));
    // A law withdrawn on its last tick does not take effect.
    const inputs = [...(this.door?.beforeTick(s, tick) ?? []), ...(this.keeper?.beforeTick(s, tick) ?? []).filter(x => x.kind !== 'enact_law' || !dropped.has(x.lawId)), ...told];
    const laws = inputs.flatMap(x => (x.kind === 'enact_law' ? [x.lawId] : []));
    const handover = inputs.some(input => {
      if (input.kind !== 'set_driver') return false;
      const character = s.characters[input.characterId];
      return character?.joined && (input.driver === 'human' || character.driver === 'human');
    });
    // Who comes, goes or changes hands is looked at more closely, and is saved with the tick.
    const moves = handover || inputs.some(x => x.kind === 'arrive' || x.kind === 'leave'), careful = laws.length > 0 || moves;
    if (laws.length > 0) this.store.beginAttempt(s, laws); else if (inputs.some(x => x.kind === 'set_rules' || x.kind === 'repeal_law')) this.store.saveSnapshot(s);

    let events: WorldEvent[] = [], moved = false;
    try {
      // All of a tick is saved at once, or none, and the world can always start again from just before.
      this.store.transaction(() => {
        if (inputs.length > 0) { this.store.logInputs(tick, inputs); this.taken(); }
        events = applyTick(s, inputs); moved = true;
        const problems = careful || tick % SNAPSHOT_EVERY === 0 ? audit(s) : [];
        if (problems.length > 0) throw new Error(`audit failed at tick ${tick}: ${problems.slice(0, 3).join('; ')}`);
        if (careful) this.store.recordDrivers(s, inputs, events);
        if (events.length > 0) { this.store.logEvents(events); this.keeper?.record(s, events); }
        if (careful) this.door?.record(s, events);
        if (inputs.length > 0 || events.length > 0 || tick % SAVE_TICK_EVERY === 0) this.store.setLastTick(tick);
        if (laws.length > 0) this.store.endAttempt();
      });
    } catch (e) {
      if (careful) this.door?.broke();
      if (laws.length > 0) {
        this.store.setAttempt({ lawIds: laws, reason: `The world stopped as it took effect: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) });
        return this.fail(new Error(`tick ${tick} failed as a law took effect`, { cause: e }));
      }
      if (moves) return this.fail(new Error(`tick ${tick} failed during an arrival, departure or handover`, { cause: e }));
      // What the owner asked for is still waiting. If the tick itself broke on it, asking again would break every start.
      const asked = moved ? [] : this.store.waiting();
      if (asked.length > 0) this.store.setWaiting([]);
      return this.fail(new Error(`tick ${tick} failed: ${e instanceof Error ? e.message : String(e)}${asked.length > 0 ? `. Let go, because it may be the cause: ${asked.map(x => x.kind).join(', ')}` : ''}`, { cause: e }));
    }
    this.inbox.seen(events);
    if (careful) this.door?.settled();
    this.done(tick, events);
  }

  /** What the owner asked for is in the log now, so it is done exactly once. */
  private taken(): void { if (this.waiting.length > 0) { this.waiting = []; this.store.setWaiting([]); } }

  private done(tick: number, events: WorldEvent[]): void {
    const s = this.state;
    this.movedAt = performance.now();
    if (tick % SNAPSHOT_EVERY === 0) this.store.saveSnapshot(s);
    this.keeper?.onTick(s);
    for (const fn of this.listeners) fn(s, events);
  }

  /** Run the regular simulation through the same time as the square.
   * A skip advances the rest of the valley too, with all its usual checks. */
  catchUpSquare(): void {
    if (!this.state.willow || this.state.willow.visitor !== null) return;
    const through = squareTick(this.state);
    while (this.state.tick < through && !this.failed && !this.paused) this.step();
    if (this.failed) throw new Error('The town stopped.');
    this.store.setLastTick(this.state.tick);
  }

  get waitingForTraveller(): boolean {
    return this.controls?.waitingForTraveller ?? false;
  }

  start(): void {
    this.movedAt = performance.now();
    let due = performance.now() + TICK_MS;
    this.timer = setInterval(() => {
      // The square advances from validated input batches. No second timer
      // moves the clock under it while the page is paused or closed.
      if (this.state.willow?.visitor === null) { due = performance.now()+TICK_MS; this.behindMs=0; return; }
      if (this.paused || this.waitingForTraveller) { this.controls?.expire(); due = performance.now() + TICK_MS; this.behindMs = 0; return; }
      this.behindMs = Math.max(0, performance.now() - due);
      for (let n = 0; n < MAX_CATCH_UP && performance.now() >= due && !this.failed; n++) { this.step(); due += TICK_MS / speedOf(this.state, this.speed); }
      if (performance.now() >= due + MAX_CATCH_UP * TICK_MS) due = performance.now() + TICK_MS;
    }, TICK_MS / 4);
  }

  stop(): void {
    clearInterval(this.timer);
    if (!this.failed) this.store.saveSnapshot(this.state);
  }

  private fail(e: Error): void {
    this.failed = true; this.movedAt = -Infinity;
    clearInterval(this.timer);
    for (const fn of this.failListeners) fn(e);
  }
}
