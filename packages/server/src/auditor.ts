import { TICKS_PER_DAY, TICKS_PER_HOUR, own, type WorldEvent, type WorldState } from '@metaville/shared';
import type { Finding, Probe } from '@metaville/sim';
import type { History } from './history';

/** What one morning's experiments showed. */
export type Audit = { tick: number; tried: number; skipped: number; /** Which those were, and why. */ missed?: string[]; findings: Finding[]; /** The checks broke down before they had an answer. */ failed?: true };

/** The hour of the town at which it looks for nonsense, once a day. */
const HOUR = 6;

/** The same thing sold back and forth this often, each time within an hour, does nobody any good. */
const TO_AND_FRO = 4;
type Pass = { item: string; between: [string, string]; by: string; at: number; price: number; times: number; /** Already told to the owner. */ told: boolean };
/** What was put to use by this, as the event says. */
function used(s: WorldState, e: WorldEvent): string[] {
  switch (e.type) {
    case 'item_crafted': return Object.keys(own(s.rules.recipes, String(e.data.recipe))?.in ?? {});
    case 'item_eaten': case 'plot_sown': return [String(e.data.item)];
    case 'site_worked': case 'building_built': case 'repaired': return String(e.data.goods ?? '').split(' ');
    case 'furnished': return ['plank'];
    case 'built_on': return ['plank', 'stone'];
    case 'flute': case 'skittles': return e.data.what === 'carved' ? ['wood'] : [];
    case 'garden_worked': return e.data.step === 2 ? ['berries'] : [];
    case 'road_finished': return ['stone'];
    default: return [];
  }
}
/** Watches the sales as they happen: goods that only change hands, at one price, while neither of the two does anything with them. A run goes on over the morning, and is told of once. */
class Passing {
  private runs = new Map<string, Pass>();
  see(s: WorldState, events: WorldEvent[]): void {
    for (const e of events) {
      if (e.type === 'item_sold' && e.actorId && e.targetId) {
        const item = String(e.data.item), price = Number(e.data.unitPrice), between = [e.actorId, e.targetId].sort() as [string, string], key = `${item} ${between.join(' ')}`, was = this.runs.get(key);
        if (was && was.by === e.targetId && was.price === price && e.tick - was.at <= TICKS_PER_HOUR) { was.by = e.actorId; was.at = e.tick; was.times++; }
        else { if (was) this.end(key, was); this.runs.set(key, { item, between, by: e.actorId, at: e.tick, price, times: 1, told: false }); }
      } else if (e.actorId) for (const item of used(s, e)) for (const [key, r] of this.runs) if (r.item === item && r.between.includes(e.actorId)) this.end(key, r);
    }
  }
  private over: Pass[] = [];
  private end(key: string, r: Pass): void { this.runs.delete(key); if (r.times >= TO_AND_FRO && !r.told) this.over.push(r); }
  take(s: WorldState): Finding[] {
    for (const [key, r] of this.runs) if (s.tick - r.at > TICKS_PER_HOUR) this.end(key, r);
    const now = [...this.runs.values()].filter(r => r.times >= TO_AND_FRO && !r.told), name = (id: string): string => own(s.characters, id)?.name ?? id; for (const r of now) r.told = true;
    return [...this.over.splice(0), ...now].map(r => ({ id: 'to_and_fro', principle: 'causality', question: 'Do goods go to and fro between two people for nothing?', evidence: `${name(r.between[0])} and ${name(r.between[1])} sold ${r.item} to each other ${r.times} times running at ${r.price}`, live: true }));
  }
  clear(): void { this.runs.clear(); this.over = []; }
}

/** Looks for things that make no sense, each town day, by trying them in a copy. It reports to the owner and changes nothing. */
export class Auditor {
  private busy = false;
  private era = 0;
  private passing = new Passing();
  constructor(private readonly o: { history: History; probe(s: WorldState): Promise<Probe | 'failed' | null> }) {}
  /** Another world has taken the place of this one: what is still being tried is about the old one. */
  reset(): void { this.era++; this.busy = false; this.passing.clear(); }

  onTick(s: WorldState, events: WorldEvent[] = []): void {
    this.passing.see(s, events);
    if (s.tick % TICKS_PER_DAY !== HOUR * TICKS_PER_HOUR || this.busy) return;
    const seen = this.passing.take(s), { tick } = s, era = this.era;
    this.busy = true;
    void this.o.probe(s).then(p => {
      if (era !== this.era) return;
      this.busy = false;
      if (p === 'failed') this.o.history.addAudit({ tick, tried: 0, skipped: 0, findings: seen, failed: true });
      else if (p) this.o.history.addAudit({ tick, tried: p.tried, skipped: p.skipped.length, ...(p.skipped.length > 0 ? { missed: p.skipped } : {}), findings: [...p.findings, ...seen] });
    });
  }
}
