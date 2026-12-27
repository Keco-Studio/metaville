import { TICKS_PER_DAY, TICKS_PER_HOUR, type WorldState } from '@metaville/shared';
import type { Finding, Probe } from '@metaville/sim';
import type { History } from './history';

/** What one morning's experiments showed. */
export type Audit = { tick: number; tried: number; skipped: number; /** Which those were, and why. */ missed?: string[]; findings: Finding[]; /** The checks broke down before they had an answer. */ failed?: true };

/** The hour of the town at which it looks for nonsense, once a day. */
const HOUR = 6;

/** Looks for things that make no sense, each town day, by trying them in a copy. It reports to the owner and changes nothing. */
export class Auditor {
  private busy = false;
  private era = 0;
  constructor(private readonly o: { history: History; probe(s: WorldState): Promise<Probe | 'failed' | null> }) {}
  /** Another world has taken the place of this one: what is still being tried is about the old one. */
  reset(): void { this.era++; this.busy = false; }

  onTick(s: WorldState): void {
    if (s.tick % TICKS_PER_DAY !== HOUR * TICKS_PER_HOUR || this.busy) return;
    const { tick } = s, era = this.era;
    this.busy = true;
    void this.o.probe(s).then(p => {
      if (era !== this.era) return;
      this.busy = false;
      if (p === 'failed') this.o.history.addAudit({ tick, tried: 0, skipped: 0, findings: [], failed: true });
      else if (p) this.o.history.addAudit({ tick, tried: p.tried, skipped: p.skipped.length, ...(p.skipped.length > 0 ? { missed: p.skipped } : {}), findings: p.findings });
    });
  }
}
