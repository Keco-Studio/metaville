import { actedMyself } from '@metaville/minds';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { TICKS_PER_DAY, own, type Id, type Input, type WorldEvent, type WorldState } from '@metaville/shared';
import { applyTick, audit, bringUpToDate, deserialize, hush, serialize } from '@metaville/sim';
import Database from 'better-sqlite3';

const KEEP_SNAPSHOTS = 144;
/** A saved moment is sound if the town can live on from it for this long. */
const TRY_TICKS = 3000;
const MILESTONES = ['law_announced', 'law_amended', 'law_withdrawn', 'law_enacted', 'law_repealed', 'character_collapsed', 'building_built', 'site_marked', 'elected', 'nobody_chosen', 'office_closed', 'area_marked', 'area_lifted', 'plan_ended', 'road_begun', 'road_finished', 'road_stopped', 'learned_building', 'new_trade', 'place_sold', 'befriended', 'wounded', 'disaster_warned', 'disaster_struck', 'region_opened', 'placed', 'season_changed', 'arrived', 'left'];
/** Not part of the world: what is known of the people who send characters in. Never in a copy of it, and never taken back with it. */
const ACCOUNTS = ['accounts', 'links', 'link_asks', 'sessions', 'bindings', 'arrivals', 'grants', 'requests', 'vault', 'players', 'reports', 'reported_by', 'suspensions'];
export type Attempt = { lawIds: Id[]; reason: string };

/** The saved world is not the one that was meant. */
export class WrongWorld extends Error {}

/** The saved world: snapshots, plus every input since, so any later moment can be worked out again. */
export class Store {
  readonly db: Database.Database;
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
      CREATE INDEX IF NOT EXISTS events_type ON events (type, tick);
      CREATE INDEX IF NOT EXISTS events_actor ON events (json_extract(body, '$.actorId'), tick);
      CREATE INDEX IF NOT EXISTS events_target ON events (json_extract(body, '$.targetId'), tick);
      CREATE INDEX IF NOT EXISTS events_made ON events (json_extract(body, '$.data.item'), id) WHERE type = 'item_crafted';
      CREATE TABLE IF NOT EXISTS control_intervals (character TEXT, tick INTEGER, cursor INTEGER, ended INTEGER, PRIMARY KEY(character, tick));
      CREATE TABLE IF NOT EXISTS memories (id INTEGER PRIMARY KEY, character TEXT NOT NULL, tick INTEGER NOT NULL, kind TEXT NOT NULL, about TEXT, text TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS memories_character ON memories (character, kind, tick);
      CREATE TABLE IF NOT EXISTS stats (tick INTEGER PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS laws (id INTEGER PRIMARY KEY, tick INTEGER NOT NULL, law TEXT NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, tick INTEGER NOT NULL, text TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS decisions (law TEXT PRIMARY KEY, tick INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS verdicts (law TEXT PRIMARY KEY, tick INTEGER NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ideas (id INTEGER PRIMARY KEY, tick INTEGER NOT NULL, text TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS audits (tick INTEGER PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS bindings (account TEXT PRIMARY KEY, character TEXT NOT NULL UNIQUE, kit INTEGER NOT NULL, coins INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS arrivals (seq INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL UNIQUE, who TEXT NOT NULL, address TEXT NOT NULL, character TEXT NOT NULL UNIQUE, form TEXT NOT NULL, broken INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS grants (who TEXT PRIMARY KEY, account TEXT, at INTEGER NOT NULL, tick INTEGER NOT NULL, world TEXT NOT NULL, coins INTEGER NOT NULL, address TEXT, left INTEGER, erased INTEGER NOT NULL, forget INTEGER);
      CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, account TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS players (account TEXT PRIMARY KEY, instructions TEXT NOT NULL, cap REAL NOT NULL, paused INTEGER, trouble TEXT, since INTEGER, told TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    this.sql = {
      snapshot: this.db.prepare('INSERT OR REPLACE INTO snapshots VALUES (?, ?)'),
      prune: this.db.prepare('DELETE FROM snapshots WHERE tick NOT IN (SELECT tick FROM snapshots ORDER BY tick DESC LIMIT ?)'),
      // Inputs from before the oldest snapshot can never be replayed.
      pruneInputs: this.db.prepare('DELETE FROM inputs WHERE tick <= (SELECT MIN(tick) FROM snapshots)'),
      input: this.db.prepare('INSERT INTO inputs VALUES (?, ?, ?)'),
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

  logEvents(events: WorldEvent[]): void {
    this.transaction(() => {
      for (const e of events) if (e.type !== 'action_failed') this.sql.event.run(e.tick, e.type, JSON.stringify(e));
    });
  }

  /** Saves the world as it is, and that these laws are about to take effect. */
  beginAttempt(s: WorldState, lawIds: Id[]): void {
    this.transaction(() => { this.saveSnapshot(s); this.setAttempt({ lawIds, reason: 'The world stopped as it took effect.' }); });
  }
  setAttempt(a: Attempt): void { this.db.prepare("INSERT OR REPLACE INTO meta VALUES ('attempting', ?)").run(JSON.stringify(a)); }
  endAttempt(): void { this.db.prepare("DELETE FROM meta WHERE key = 'attempting'").run(); }
  /** Laws that were about to take effect when the world stopped. */
  attempting(): Attempt | null {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'attempting'").get() as { value: string } | undefined;
    return row ? JSON.parse(row.value) as Attempt : null;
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

  /**
   * Takes the world back to just before the last rule change, for when a law has broken it past replaying.
   * If the rules have not changed in the saved history and the world is broken all the same, to the last sound moment.
   * A full copy is written first. Returns the tick it went back to, or null if there is nothing to go back to.
   */
  recover(backupPath: string): number | null {
    const changed = this.db.prepare("SELECT MAX(tick) AS tick FROM inputs WHERE json_extract(body, '$.kind') IN ('set_rules', 'enact_law', 'repeal_law')").get() as { tick: number | null };
    const row = this.db.prepare('SELECT tick FROM snapshots WHERE tick < ? ORDER BY tick DESC LIMIT 1').get(changed.tick) as { tick: number } | undefined ?? this.lastSound();
    if (!row) return null;
    const enacted = this.db.prepare("SELECT json_extract(body, '$.lawId') AS id FROM inputs WHERE tick = ? AND json_extract(body, '$.kind') = 'enact_law'").all(changed.tick) as { id: Id }[];
    const lawIds = [...enacted.map(x => x.id), ...(this.attempting()?.lawIds ?? [])];
    this.copyTo(backupPath);
    this.transaction(() => {
      this.forgetAfter(row.tick);
      // Those laws must not simply take effect again. The next start withdraws them.
      if (lawIds.length > 0) this.setAttempt({ lawIds, reason: 'The world was taken back to before it.' });
      const s = this.restore()!;
      if (this.hideAgain(s)) this.saveSnapshot(s);
    });
    return row.tick;
  }

  /** The newest saved moment from which the world can go on, or undefined if it can go on from where it is, or from nowhere. */
  private lastSound(): { tick: number } | undefined {
    const sound = (load: () => WorldState | null): boolean => {
      try { const s = load(); if (!s || audit(s).length > 0) return false; for (let i = 0; i < TRY_TICKS; i++) applyTick(s, []); return audit(s).length === 0; } catch { return false; }
    };
    if (sound(() => this.restore())) return undefined;
    const body = this.db.prepare('SELECT body FROM snapshots WHERE tick = ?').pluck();
    return (this.db.prepare('SELECT tick FROM snapshots ORDER BY tick DESC').all() as { tick: number }[]).find(x => sound(() => deserialize(body.get(x.tick) as string)));
  }

  /** A copy of the world alone. */
  copyTo(path: string): void {
    this.db.prepare('VACUUM INTO ?').run(path);
    const copy = new Database(path);
    // What is dropped is overwritten, so nothing of it is left in the file. Writing the whole file once more would hold up the town for longer.
    try { copy.pragma('secure_delete = ON'); copy.transaction(() => { for (const t of ACCOUNTS) copy.exec(`DROP TABLE IF EXISTS ${t}`); })(); } finally { copy.close(); }
  }

  /** Called inside the tick transaction before writing its events: who took over or gave back control, and who is gone. No session data enters the world log. */
  recordDrivers(s: WorldState, inputs: Input[], events: WorldEvent[]): void {
    for (const input of inputs) {
      if (input.kind !== 'set_driver') continue;
      const id = input.characterId, c = s.characters[id];
      if (!c?.joined) continue;
      const row = this.db.prepare('SELECT tick, cursor FROM control_intervals WHERE character=? AND ended IS NULL').get(id) as { tick: number; cursor: number } | undefined;
      if (c.driver === 'human') {
        if (!row) this.db.prepare('INSERT INTO control_intervals SELECT ?, ?, COALESCE(MAX(id),0), NULL FROM events').run(id, s.tick);
      } else if (row) {
        this.db.prepare('UPDATE control_intervals SET ended=? WHERE character=? AND ended IS NULL').run(s.tick, id);
        const lived = (cursor: number): WorldEvent[] => (this.db.prepare(`SELECT id, body FROM events WHERE json_extract(body,'$.actorId') = @id AND tick >= @from AND id > @cursor
          UNION SELECT id, body FROM events WHERE json_extract(body,'$.targetId') = @id AND tick >= @from AND id > @cursor ORDER BY id`).all({ id, cursor, from: s.tick - TICKS_PER_DAY }) as { body: string }[]).map(x => JSON.parse(x.body) as WorldEvent);
        if (!actedMyself(s, id, row.tick, s.tick, [...lived(row.cursor), ...events])) continue;
        // Turns at the wheel that they have not thought about yet are told together, so that a short one does not hide what was promised before.
        const thought = this.db.prepare("SELECT MAX(tick) FROM events WHERE json_extract(body,'$.actorId') = ? AND type = 'thought'").pluck().get(id) as number | null;
        const turns = this.db.prepare('SELECT tick, cursor, ended FROM control_intervals WHERE character = ? AND ended > ? ORDER BY tick').all(id, Math.max(thought ?? -1, s.tick - TICKS_PER_DAY)) as { tick: number; cursor: number; ended: number }[];
        const all = [...lived(turns[0]!.cursor), ...events].filter(e => turns.some(t => e.tick >= t.tick && e.tick <= t.ended));
        this.db.prepare("INSERT INTO memories(character,tick,kind,text) VALUES (?,?,'own',?)").run(id, s.tick, actedMyself(s, id, turns[0]!.tick, s.tick, all));
      }
    }
    // Again, now that they are really gone: a diary may have been under way when their owner took them out.
    for (const e of events) if (e.type === 'left' && e.actorId) this.forgetMemories(e.actorId);
  }

  /** What someone who is gone remembered. */
  forgetMemories(id: Id): void { this.db.prepare('DELETE FROM control_intervals WHERE character = ?').run(id); this.db.prepare('DELETE FROM memories WHERE character = ?').run(id); }
  /** Now that it holds accounts, nobody else on this computer may read it. */
  keepPrivate(): void { for (const p of [this.db.name, `${this.db.name}-wal`, `${this.db.name}-shm`]) if (existsSync(p)) chmodSync(p, 0o600); }
  /** Empties the log of changes, so that what was deleted is not still in it. */
  tidy(): void { this.db.pragma('wal_checkpoint(TRUNCATE)'); }

  /** A world taken back holds again what was hidden since. It goes before anyone can see it. */
  private hideAgain(s: WorldState): boolean {
    if (!this.db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'reports'").get()) return false;
    const rows = this.db.prepare("SELECT character, text FROM reports WHERE state = 'hidden' AND tick <= ? AND tick > ?").all(s.tick, s.tick - TICKS_PER_DAY) as { character: Id; text: string }[];
    for (const r of rows) { const c = own(s.characters, r.character); if (c) hush(s, c, r.text); }
    return rows.length > 0;
  }

  private forgetAfter(tick: number): void {
    // What was given after that moment is not in the world any more, so it may be given once more.
    this.db.prepare('UPDATE grants SET erased = 1, left = NULL WHERE tick > ?').run(tick);
    this.db.prepare('UPDATE control_intervals SET ended=NULL WHERE ended > ?').run(tick);
    for (const table of ['control_intervals', 'snapshots', 'inputs', 'events', 'memories', 'stats', 'laws', 'ideas', 'audits', 'reviews', 'decisions', 'verdicts']) this.db.prepare(`DELETE FROM ${table} WHERE tick > ?`).run(tick);
    this.setLastTick(tick);
    this.endAttempt();
    this.db.prepare("DELETE FROM meta WHERE key IN ('world_id', 'waiting')").run();
  }

  /** The earliest moment the world can be taken back to. */
  oldest(): number { return (this.db.prepare('SELECT MIN(tick) AS tick FROM snapshots').get() as { tick: number }).tick; }

  /** Takes the world back to a moment, and forgets all that came after. A full copy is written first. What was spent is kept elsewhere, and stays spent. */
  rewind(tick: number, backupPath: string): WorldState {
    if (tick < this.oldest()) throw new Error(`Nothing is known from before tick ${this.oldest()}`);
    this.copyTo(backupPath);
    let s!: WorldState;
    this.transaction(() => {
      this.forgetAfter(tick);
      s = this.restore()!;
      // Its past is as it was. From here on it lives by the prices and customs of now, like any old town that is opened.
      bringUpToDate(s, this.sizedByLaw(s));
      this.hideAgain(s);
      this.saveSnapshot(s);
    });
    return s;
  }

  /** The kinds of buildings whose size a law has ever changed, or undefined if the laws on record do not account for every change of the rules. */
  sizedByLaw(s: WorldState): Set<string> | undefined {
    type Entry = { in: string; key: string; to: { w?: number; h?: number } | null };
    const rows = this.db.prepare('SELECT body FROM laws WHERE id IN (SELECT MAX(id) FROM laws GROUP BY law)').all() as { body: string }[], kinds = new Set<string>(); let changes = 0;
    for (const { body } of rows) {
      const { law, outcome, undo } = JSON.parse(body) as { law: { changes?: Entry[] }; outcome: string; undo: Entry[] }; if (outcome !== 'enacted' && outcome !== 'repealed') continue; changes += outcome === 'repealed' ? 2 : 1;
      for (const c of law.changes ?? []) if (c.in === 'buildings') { const was = undo.find(u => u.in === c.in && u.key === c.key)?.to; if (!was || !c.to || was.w !== c.to.w || was.h !== c.to.h) kinds.add(c.key); }
    }
    return changes === s.ruleVersion - 1 ? kinds : undefined;
  }

  /** What the owner asked for and no tick has taken in yet, oldest first. */
  waiting(): Input[] {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'waiting'").get() as { value: string } | undefined;
    return row ? JSON.parse(row.value) as Input[] : [];
  }
  setWaiting(xs: Input[]): void {
    if (xs.length > 0) this.db.prepare("INSERT OR REPLACE INTO meta VALUES ('waiting', ?)").run(JSON.stringify(xs));
    else this.db.prepare("DELETE FROM meta WHERE key = 'waiting'").run();
  }

  /** Names this course of events. A world that was taken back gets a new one. */
  worldId(): string {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'world_id'").get() as { value: string } | undefined, id = row?.value ?? randomUUID();
    if (!row) this.db.prepare("INSERT INTO meta VALUES ('world_id', ?)").run(id);
    return id;
  }

  /** Marks an empty world as part of a run. Throws if it has been lived in as part of another, or of none. */
  belongsTo({ run, phase }: { run: string; phase: string }): void {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'run'").get() as { value: string } | undefined, is = row && JSON.parse(row.value) as { run: string; phase: string };
    if (is && (is.run !== run || is.phase !== phase)) throw new WrongWorld(`This world belongs to another run, ${is.run}`);
    if (is) return;
    const s = this.restore();
    if (s) throw new WrongWorld(`This world, with ${Object.keys(s.characters).length} people, was not made for the run ${run}`);
    this.db.prepare("INSERT INTO meta VALUES ('run', ?)").run(JSON.stringify({ run, phase }));
  }
  /** Counts what the owner has done on their page. */
  ownerDid(what: string): void {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'owner_acts'").get() as { value: string } | undefined, acts = row ? JSON.parse(row.value) as Record<string, number> : {};
    this.db.prepare("INSERT OR REPLACE INTO meta VALUES ('owner_acts', ?)").run(JSON.stringify({ ...acts, [what]: (acts[what] ?? 0) + 1 }));
  }

  /** Whether the owner has stopped the world. */
  paused(): boolean { return this.db.prepare("SELECT 1 FROM meta WHERE key = 'paused'").get() !== undefined; }
  setPaused(yes: boolean): void { this.db.prepare(yes ? "INSERT OR REPLACE INTO meta VALUES ('paused', '1')" : "DELETE FROM meta WHERE key = 'paused'").run(); }

  /** The mean price of each thing in each stretch of `each` ticks in which any was sold, oldest first. */
  sales(from: number, each: number): { item: string; slot: number; price: number }[] {
    return this.db.prepare(`SELECT json_extract(body, '$.data.item') AS item, tick / ? AS slot, SUM(json_extract(body, '$.data.total')) * 1.0 / SUM(json_extract(body, '$.data.qty')) AS price
      FROM events WHERE type = 'item_sold' AND tick >= ? GROUP BY item, slot ORDER BY slot`).all(BigInt(each), from) as { item: string; slot: number; price: number }[];
  }
  /** What will still matter later, newest first: laws, disasters, collapses, buildings, and the first of each kind of thing made. `more` is where the next page begins. */
  milestones(before: number, limit: number): { events: WorldEvent[]; more: number | null } {
    const rows = this.db.prepare(`SELECT id, type, body FROM events WHERE id < ? AND (type IN (${MILESTONES.map(t => `'${t}'`).join()})
      OR id IN (SELECT MIN(id) FROM events INDEXED BY events_made WHERE type = 'item_crafted' GROUP BY json_extract(body, '$.data.item'))) ORDER BY id DESC LIMIT ?`).all(before, limit + 1) as { id: number; type: string; body: string }[];
    const page = rows.slice(0, limit);
    return { events: page.map(r => ({ ...JSON.parse(r.body) as WorldEvent, ...(r.type === 'item_crafted' ? { type: 'first_made' } : {}) })), more: rows.length > limit ? page.at(-1)!.id : null };
  }

  /** Events of these kinds since a tick, oldest first. */
  since(tick: number, types: string[]): WorldEvent[] {
    return (this.db.prepare(`SELECT body FROM events WHERE type IN (${types.map(() => '?').join()}) AND tick > ? ORDER BY id`).pluck().all(...types, tick) as string[]).map(b => JSON.parse(b) as WorldEvent);
  }
  /** How many coins everyone had at the last snapshot up to a tick, or null if it is too long ago. */
  coinsAt(tick: number): Map<Id, number> | null {
    const row = this.db.prepare('SELECT body FROM snapshots WHERE tick <= ? ORDER BY tick DESC LIMIT 1').get(tick) as { body: string } | undefined;
    return row ? new Map(Object.values((JSON.parse(row.body) as WorldState).characters).map(c => [c.id, c.coins])) : null;
  }

  /** The latest news. Thoughts are kept too, but are not news. */
  recentEvents(limit: number): WorldEvent[] {
    const rows = this.db.prepare("SELECT body FROM events WHERE type <> 'thought' ORDER BY id DESC LIMIT ?").all(limit) as { body: string }[];
    return rows.reverse().map(r => JSON.parse(r.body) as WorldEvent);
  }

  close(): void { this.db.close(); }
}

/** Makes sure only one program runs a world. The lock goes away with the program, even if it is killed. */
export function lockWorld(path: string): { release(): void } {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(`${path}.lock`, { timeout: 0 });
  try { db.exec('BEGIN EXCLUSIVE'); } catch (e) {
    db.close();
    if ((e as { code?: string }).code?.startsWith('SQLITE_BUSY')) throw new Error(`The world in ${path} is already running`);
    throw e;
  }
  return { release: () => db.close() };
}
