import { paid, utcDay, type Billing, type Budget, type Paid, type PaidAnswer } from './budget';
import type { Ask } from './deepseek';
import type { Model } from './prices';

const AT_ONCE = 10;
/** One refused prompt is that resident's trouble. So many different ones in a row are everyone's. */
const REFUSED_BEFORE_REST = 3;
const RETRY_FROM = 2000, RETRY_MOST = 60_000, REFUSED = 600_000, NO_ROOM = 60_000;

export type Trouble = 'key' | 'balance' | 'request' | 'outage' | 'cap' | 'run';
const NEWS: Record<Trouble, (cap: number) => string> = {
  key: () => 'DeepSeek refused the key. The residents live by habit; the key is tried again every 10 minutes.',
  balance: () => 'The DeepSeek account has no money left. The residents live by habit; it is tried again every 10 minutes.',
  request: () => 'DeepSeek did not accept the requests of several residents, which may be a fault in Metaville. The residents live by habit; it is tried again every 10 minutes.',
  outage: () => 'DeepSeek is not answering. The residents live by habit until it does.',
  run: () => 'The limit of this run, METAVILLE_RUN_LIMIT, is used up. The residents live by habit. To go on, start again without METAVILLE_RUN or with a new name for it.',
  cap: cap => `Today's limit of $${cap} is used up. The residents live by habit until the next day begins, at 00:00 UTC.`,
};

/** How many calls may go on at once, over several lines; and within a larger crowd, if there is one. */
export class Crowd {
  private busy = 0;
  constructor(private readonly most: number, private readonly within?: Crowd) {}
  get open(): boolean { return this.busy < this.most && (this.within?.open ?? true); }
  enter(): void { this.busy++; this.within?.enter(); }
  leave(): void { this.busy--; this.within?.leave(); }
}

/** One key's connection to DeepSeek: how much may go on at once, and when to leave it alone. */
export class Line {
  private busy = 0;
  private trouble: Trouble | null = null;
  private quietUntil = 0;
  private capDay = '';
  private failures = 0;
  private lastFailure = -Infinity;
  private readonly refused = new Set<string>();
  private readonly paid: Paid;

  /** `quiet` leaves news about DeepSeek to another line. `heard` is told of trouble as it begins, and null whenever all is well. */
  constructor(private readonly o: { ask: Ask; budget: Budget; store: Billing; model: Model; now(): number; say(line: string): void; quiet?: boolean; crowd?: Crowd; heard?(t: Trouble | null): void }) { this.paid = paid(o); }

  say(line: string): void { this.o.say(line); }
  /** The money ran out, the day's or the run's: nothing is wrong with DeepSeek. */
  broke(): 'day' | 'run' | null { return this.trouble === 'run' ? 'run' : this.trouble === 'cap' || this.pace() === 'stop' ? 'day' : null; }
  pace(): 'full' | 'half' | 'stop' { return this.o.budget.pace(); }

  /** full: worth waiting a moment. shut: not for a while. */
  state(): 'open' | 'full' | 'shut' {
    if (this.pace() === 'stop') { this.enter('cap'); return 'shut'; }
    if (this.o.now() < this.quietUntil) return 'shut';
    // In trouble, one call finds out whether it is over.
    return this.busy < (this.trouble ? 1 : AT_ONCE) && (this.o.crowd?.open ?? true) ? 'open' : 'full';
  }

  /** The cap was raised. If that makes room, the wait is over for everyone at once. */
  moreMoney(): void {
    if (this.trouble !== 'cap' || this.pace() === 'stop') return;
    this.trouble = null; this.quietUntil = 0;
    this.news('There is money again. The residents think for themselves.');
    this.o.heard?.(null);
  }

  /** Ask only when the state is open. */
  async call(...args: Parameters<Paid>): Promise<PaidAnswer> {
    this.busy++; this.o.crowd?.enter();
    const from = this.o.now();
    try {
      const a = await this.paid(...args);
      this.learn(a, from, args[2].characterId ?? args[2].kind);
      return a;
    } finally { this.busy--; this.o.crowd?.leave(); }
  }

  private learn(a: PaidAnswer, from: number, who: string): void {
    const now = this.o.now(), why = a.ok ? null : a.failure;
    switch (why) {
      case null: case 'blank': case 'cut':
        this.refused.clear();
        // An answer to something asked before the trouble began says nothing about now.
        if (from < this.lastFailure) return;
        this.failures = 0; this.quietUntil = 0;
        // Under the cap a small question may still fit now and then; that does not make it a new day.
        if (this.trouble && this.trouble !== 'run' && !(this.trouble === 'cap' && this.capDay === utcDay(now))) { this.trouble = null; this.news('DeepSeek answers again. The residents think for themselves.'); }
        if (!this.trouble) this.o.heard?.(null);
        return;
      case 'off': this.quietUntil = Infinity; return;
      case 'budget': case 'run':
        // The others under way may give back enough.
        if (this.busy > 1) return;
        this.quietUntil = now + NO_ROOM;
        return this.enter(why === 'run' ? 'run' : 'cap');
      case 'request':
        this.refused.add(who);
        if (this.trouble !== 'request' && this.refused.size < REFUSED_BEFORE_REST) return;
        this.lastFailure = now; this.quietUntil = now + REFUSED;
        return this.enter(why);
      case 'key': case 'balance': this.lastFailure = now; this.quietUntil = now + REFUSED; return this.enter(why);
      default:
        // Calls that fail together count as one failure.
        if (from >= this.lastFailure) { this.quietUntil = Math.max(this.quietUntil, now + Math.min(RETRY_MOST, RETRY_FROM * 2 ** this.failures++)); this.lastFailure = now; }
        this.enter('outage');
    }
  }
  private enter(t: Trouble): void {
    if (this.trouble === t) return;
    this.trouble = t;
    this.capDay = utcDay(this.o.now());
    this.news(NEWS[t](this.o.budget.cap));
    this.o.heard?.(t);
  }
  private news(line: string): void { if (!this.o.quiet) this.say(line); }
}
