import type { PastLaw } from '@metaville/minds';
import type { Measures } from '@metaville/sim';
import type { Store } from './store';

/** What the town was like, what its laws did, and what the world mind would like to have. Kept with the world, so going back in time takes it along. */
export class History {
  private readonly sql;

  constructor(store: Store) {
    const db = store.db;
    this.sql = {
      addStats: db.prepare('INSERT OR REPLACE INTO stats VALUES (?, ?)'),
      stats: db.prepare('SELECT body FROM stats WHERE tick BETWEEN ? AND ? ORDER BY tick'),
      record: db.prepare('INSERT INTO laws (tick, law, body) VALUES (?, ?, ?)'),
      laws: db.prepare('SELECT body FROM laws WHERE id IN (SELECT MAX(id) FROM laws GROUP BY law) ORDER BY id DESC LIMIT ?'),
      addIdea: db.prepare('INSERT INTO ideas (tick, text) VALUES (?, ?)'),
      ideas: db.prepare('SELECT tick, text FROM ideas ORDER BY id'),
    };
  }

  addStats(m: Measures): void { this.sql.addStats.run(m.tick, JSON.stringify(m)); }
  stats(fromTick: number, toTick: number): Measures[] { return (this.sql.stats.all(fromTick, toTick) as { body: string }[]).map(r => JSON.parse(r.body) as Measures); }

  /** Adds to what is known of a law. Nothing is overwritten, so a rewind finds it as it was then. */
  record(p: PastLaw): void { this.sql.record.run(Math.max(p.tick, p.after.day1?.tick ?? 0, p.after.day3?.tick ?? 0), p.law.id, JSON.stringify(p)); }
  /** Each law once, as last recorded, newest last. */
  laws(limit: number): PastLaw[] { return (this.sql.laws.all(limit) as { body: string }[]).reverse().map(r => JSON.parse(r.body) as PastLaw); }

  addIdea(tick: number, text: string): void { this.sql.addIdea.run(tick, text); }
  ideas(): { tick: number; text: string }[] { return this.sql.ideas.all() as { tick: number; text: string }[]; }
}
