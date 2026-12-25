import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Input, WorldEvent, WorldState } from '@metaville/shared';
import { applyTick, deserialize, serialize } from '@metaville/sim';
import Database from 'better-sqlite3';

const KEEP_SNAPSHOTS = 144;

/** The saved world: snapshots, plus every input since, so any later moment can be worked out again. */
export class Store {
  private readonly db: Database.Database;
  private readonly sql;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new Database(path);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS snapshots (tick INTEGER PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS inputs (tick INTEGER, seq INTEGER, body TEXT NOT NULL, PRIMARY KEY (tick, seq));
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, tick INTEGER NOT NULL, type TEXT NOT NULL, body TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS events_tick ON events (tick);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    this.sql = {
      snapshot: this.db.prepare('INSERT OR REPLACE INTO snapshots VALUES (?, ?)'),
      prune: this.db.prepare('DELETE FROM snapshots WHERE tick NOT IN (SELECT tick FROM snapshots ORDER BY tick DESC LIMIT ?)'),
      // Inputs from before the oldest snapshot can never be replayed.
      pruneInputs: this.db.prepare('DELETE FROM inputs WHERE tick <= (SELECT MIN(tick) FROM snapshots)'),
      input: this.db.prepare('INSERT INTO inputs VALUES (?, ?, ?)'),
      dropInputs: this.db.prepare('DELETE FROM inputs WHERE tick = ?'),
      event: this.db.prepare('INSERT INTO events (tick, type, body) VALUES (?, ?, ?)'),
      last: this.db.prepare("INSERT OR REPLACE INTO meta VALUES ('last_tick', ?)"),
    };
  }

  transaction(fn: () => void): void { this.db.transaction(fn)(); }

  saveSnapshot(s: WorldState): void {
    this.transaction(() => {
      this.sql.snapshot.run(s.tick, serialize(s));
      this.sql.prune.run(KEEP_SNAPSHOTS);
      this.sql.pruneInputs.run();
      this.setLastTick(s.tick);
    });
  }

  /** Records what will be applied in a tick, before it runs. */
  logInputs(tick: number, inputs: Input[]): void {
    this.transaction(() => inputs.forEach((x, i) => this.sql.input.run(tick, i, JSON.stringify(x))));
  }
  /** Forgets inputs that turned out to break the world, so a restart does not repeat them. */
  dropInputs(tick: number): void { this.sql.dropInputs.run(tick); }

  logEvents(events: WorldEvent[]): void {
    this.transaction(() => {
      for (const e of events) if (e.type !== 'action_failed') this.sql.event.run(e.tick, e.type, JSON.stringify(e));
    });
  }

  setLastTick(tick: number): void { this.sql.last.run(String(tick)); }

  /** The world as it was at the last recorded tick, or null if nothing has been saved. */
  restore(): WorldState | null {
    const row = this.db.prepare('SELECT body FROM snapshots ORDER BY tick DESC LIMIT 1').get() as { body: string } | undefined;
    if (!row) return null;
    const s = deserialize(row.body), inputs = new Map<number, Input[]>();
    for (const x of this.db.prepare('SELECT tick, body FROM inputs WHERE tick > ? ORDER BY tick, seq').all(s.tick) as { tick: number; body: string }[])
      inputs.set(x.tick, [...(inputs.get(x.tick) ?? []), JSON.parse(x.body) as Input]);
    const last = this.db.prepare("SELECT value FROM meta WHERE key = 'last_tick'").get() as { value: string } | undefined;
    const until = Math.max(Number(last?.value ?? 0), ...inputs.keys());
    while (s.tick < until) applyTick(s, inputs.get(s.tick + 1) ?? []);
    return s;
  }

  recentEvents(limit: number): WorldEvent[] {
    const rows = this.db.prepare('SELECT body FROM events ORDER BY id DESC LIMIT ?').all(limit) as { body: string }[];
    return rows.reverse().map(r => JSON.parse(r.body) as WorldEvent);
  }

  close(): void { this.db.close(); }
}
