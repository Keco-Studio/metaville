import { TICKS_PER_DAY, TICKS_PER_HOUR, type WorldEvent, type WorldState } from '@metaville/shared';
import type { Finding, Probe } from '@metaville/sim';
import type { History } from './history';

/** What one morning's experiments showed. */
export type Audit = { tick: number; tried: number; skipped: number; /** Which those were, and why. */ missed?: string[]; findings: Finding[]; /** The checks broke down before they had an answer. */ failed?: true };

/** The hour of the town at which it looks for nonsense, once a day. */
const HOUR = 6;

/** The same thing sold back and forth this often, each time within an hour, does nobody any good. */
const TO_AND_FRO = 4;
type Pass = { by: string; at: number; price: number; times: number };
/** Watches the sales as they happen: goods that only change hands, at one price, while neither of the two does anything with them. */
class Passing {
  private last = new Map<string, Pass>();
  private found = new Map<string, Finding>();
  see(s: WorldState, events: WorldEvent[]): void {
    for (const e of events) {
      if (e.type === 'item_sold' && e.actorId && e.targetId) {
        const item = String(e.data.item), price = Number(e.data.unitPrice), key = `${item} ${[e.actorId, e.targetId].sort().join(' ')}`, was = this.last.get(key);
        const times = was && was.by === e.targetId && was.price === price && e.tick - was.at <= TICKS_PER_HOUR ? was.times + 1 : 1;
        this.last.set(key, { by: e.actorId, at: e.tick, price, times }); if (times < TO_AND_FRO) continue;
        const name = (id: string): string => s.characters[id]?.name ?? id;
        this.found.set(key, { id: 'to_and_fro', principle: 'causality', question: 'Do goods go to and fro between two people for nothing?', evidence: `${name(e.actorId)} and ${name(e.targetId)} sold ${item} to each other ${times} times running at ${price}` });
      } else if (USES.has(e.type)) for (const key of this.last.keys()) if (key.split(' ').includes(e.actorId ?? '')) this.last.delete(key);
    }
  }
  take(): Finding[] { const out = [...this.found.values()]; this.found.clear(); this.last.clear(); return out; }
}
/** With these somebody has put what they had to use. */
const USES = new Set(['item_crafted', 'item_eaten', 'building_built', 'site_marked', 'healed']);

/** Looks for things that make no sense, each town day, by trying them in a copy. It reports to the owner and changes nothing. */
export class Auditor {
  private busy = false;
  private era = 0;
  private passing = new Passing();
  constructor(private readonly o: { history: History; probe(s: WorldState): Promise<Probe | 'failed' | null> }) {}
  /** Another world has taken the place of this one: what is still being tried is about the old one. */
  reset(): void { this.era++; this.busy = false; this.passing.take(); }

  onTick(s: WorldState, events: WorldEvent[] = []): void {
    this.passing.see(s, events);
    if (s.tick % TICKS_PER_DAY !== HOUR * TICKS_PER_HOUR || this.busy) return;
    const seen = this.passing.take(), { tick } = s, era = this.era;
    this.busy = true;
    void this.o.probe(s).then(p => {
      if (era !== this.era) return;
      this.busy = false;
      if (p === 'failed') this.o.history.addAudit({ tick, tried: 0, skipped: 0, findings: seen, failed: true });
      else if (p) this.o.history.addAudit({ tick, tried: p.tried, skipped: p.skipped.length, ...(p.skipped.length > 0 ? { missed: p.skipped } : {}), findings: [...p.findings, ...seen] });
    });
  }
}
