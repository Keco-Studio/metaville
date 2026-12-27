import type { Id, WorldEvent } from '@metaville/shared';
import type { PastLaw, WorldHistory } from '@metaville/minds';
import type { Measures } from '@metaville/sim';
import type { Audit } from './auditor';
import type { Store } from './store';

/** How a law did in its last trial. `key` says which changes were tried on which rules. */
export type Verdict = { key: string; ok: boolean; reason: string };

/** What the town was like, what its laws did, and what the world mind would like to have. Kept with the world, so going back in time takes it along. */
export class History implements WorldHistory {
  private readonly sql;

  constructor(readonly store: Store) {
    const db = store.db;
    this.sql = {
      addStats: db.prepare('INSERT OR REPLACE INTO stats VALUES (?, ?)'),
      stats: db.prepare('SELECT body FROM stats WHERE tick BETWEEN ? AND ? ORDER BY tick'),
      record: db.prepare('INSERT INTO laws (tick, law, body) VALUES (?, ?, ?)'),
      laws: db.prepare('SELECT body FROM laws WHERE id IN (SELECT MAX(id) FROM laws GROUP BY law) ORDER BY id DESC LIMIT ?'),
      addReview: db.prepare('INSERT INTO reviews (tick, text) VALUES (?, ?)'),
      reviews: db.prepare('SELECT tick, text FROM reviews ORDER BY id DESC LIMIT ?'),
      news: db.prepare("SELECT body FROM events WHERE tick > ? AND type NOT IN ('thought', 'hour_start', 'character_day') ORDER BY id DESC LIMIT ?"),
      decide: db.prepare('INSERT OR REPLACE INTO decisions VALUES (?, ?)'),
      decided: db.prepare('SELECT 1 FROM decisions WHERE law = ?'),
      setVerdict: db.prepare('INSERT OR REPLACE INTO verdicts VALUES (?, ?, ?)'),
      verdict: db.prepare('SELECT body FROM verdicts WHERE law = ?'),
      addIdea: db.prepare('INSERT INTO ideas (tick, text) VALUES (?, ?)'),
      addAudit: db.prepare('INSERT OR REPLACE INTO audits VALUES (?, ?)'),
      audits: db.prepare('SELECT body FROM audits ORDER BY tick DESC LIMIT ?'),
      ideas: db.prepare('SELECT tick, text FROM ideas ORDER BY id'),
    };
  }

  addStats(m: Measures): void { this.sql.addStats.run(m.tick, JSON.stringify(m)); }
  stats(fromTick: number, toTick: number): Measures[] { return (this.sql.stats.all(fromTick, toTick) as { body: string }[]).map(r => JSON.parse(r.body) as Measures); }

  /** Adds to what is known of a law. Nothing is overwritten, so a rewind finds it as it was then. */
  record(p: PastLaw): void { this.sql.record.run(Math.max(p.tick, p.after.day1?.tick ?? 0, p.after.day3?.tick ?? 0), p.law.id, JSON.stringify(p)); }
  /** Each law once, as last recorded, newest last. Infinity gives them all. */
  laws(limit: number): PastLaw[] { return (this.sql.laws.all(Number.isFinite(limit) ? limit : -1) as { body: string }[]).reverse().map(r => JSON.parse(r.body) as PastLaw); }

  /** What the world mind did at each review, newest last. */
  reviews(limit: number): { tick: number; text: string }[] { return (this.sql.reviews.all(limit) as { tick: number; text: string }[]).reverse(); }
  addReview(tick: number, text: string): void { this.sql.addReview.run(tick, text); }
  /** The latest events after a tick, newest last. */
  news(sinceTick: number, limit: number): WorldEvent[] { return (this.sql.news.all(sinceTick, limit) as { body: string }[]).reverse().map(r => JSON.parse(r.body) as WorldEvent); }

  decide(id: Id, tick: number): void { this.sql.decide.run(id, tick); }
  decided(id: Id): boolean { return this.sql.decided.get(id) !== undefined; }
  setVerdict(id: Id, tick: number, v: Verdict): void { this.sql.setVerdict.run(id, tick, JSON.stringify(v)); }
  verdict(id: Id): Verdict | null { const r = this.sql.verdict.get(id) as { body: string } | undefined; return r ? JSON.parse(r.body) as Verdict : null; }

  addAudit(a: Audit): void { this.sql.addAudit.run(a.tick, JSON.stringify(a)); }
  /** What the auditor's last mornings showed, newest last. */
  audits(limit: number): Audit[] { return (this.sql.audits.all(limit) as { body: string }[]).reverse().map(r => JSON.parse(r.body) as Audit); }
  addIdea(tick: number, text: string): void { this.sql.addIdea.run(tick, text); }
  ideas(): { tick: number; text: string }[] { return this.sql.ideas.all() as { tick: number; text: string }[]; }
}
