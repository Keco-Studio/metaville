import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Billing, CallRecord, Reservation } from '@metaville/minds';
import Database from 'better-sqlite3';

const KEEP_CALLS_DAYS = 60;
/** Whole billionths of a dollar, so sums are exact. Always rounded up. */
const nano = (dollars: number): number => {
  if (!Number.isFinite(dollars) || dollars < 0) throw new Error(`Not an amount of money: ${dollars}`);
  return Math.ceil(Number((dollars * 1e9).toFixed(3)));
};

/** In the user's home, so that deleting the world's folder does not bring money back. */
export const billingPath = (env: NodeJS.ProcessEnv = process.env, home = homedir()): string =>
  env.METAVILLE_BILLING_DB || join(home, '.metaville', 'billing.db');

/** What has been spent on DeepSeek, shared by every world and script that pays with the same key. */
export class BillingStore implements Billing {
  private readonly db: Database.Database;
  private readonly sql;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new Database(path);
    this.db.pragma('journal_mode = WAL');
    // Money is on the disk before a request goes out, even if the power fails.
    this.db.pragma('synchronous = FULL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS spending (scope TEXT, day TEXT, amount INTEGER NOT NULL, PRIMARY KEY (scope, day));
      CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, cap INTEGER NOT NULL, amount INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS reservations (id TEXT PRIMARY KEY, scope TEXT NOT NULL, day TEXT NOT NULL, run TEXT, amount INTEGER NOT NULL, settled INTEGER);
      CREATE TABLE IF NOT EXISTS calls (reservation TEXT PRIMARY KEY, at INTEGER NOT NULL, result TEXT NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS caps (scope TEXT PRIMARY KEY, setting REAL NOT NULL, cap REAL NOT NULL);
      CREATE INDEX IF NOT EXISTS calls_at ON calls (at);`);
    this.sql = {
      spent: this.db.prepare('SELECT amount FROM spending WHERE scope = ? AND day = ?').pluck(),
      spend: this.db.prepare('INSERT INTO spending VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET amount = amount + excluded.amount'),
      run: this.db.prepare('SELECT cap, amount FROM runs WHERE id = ?'),
      spendRun: this.db.prepare('UPDATE runs SET amount = amount + ? WHERE id = ?'),
      reserve: this.db.prepare('INSERT INTO reservations VALUES (?, ?, ?, ?, ?, NULL)'),
      settle: this.db.prepare('UPDATE reservations SET settled = ? WHERE id = ? AND settled IS NULL'),
      call: this.db.prepare('INSERT INTO calls VALUES (?, ?, ?, ?)'),
      unusable: this.db.prepare("UPDATE calls SET result = 'unusable' WHERE reservation = ?"),
      calls: this.db.prepare('SELECT result, body FROM calls WHERE at >= ? ORDER BY at, rowid'),
    };
    const old = Date.now() - KEEP_CALLS_DAYS * 86_400_000;
    this.db.prepare('DELETE FROM calls WHERE at < ?').run(old);
    this.db.prepare('DELETE FROM reservations WHERE day < ?').run(new Date(old).toISOString().slice(0, 10));
  }

  spent(scope: string, day: string): number { return ((this.sql.spent.get(scope, day) as number | undefined) ?? 0) / 1e9; }

  tryReserve(scope: string, day: string, cap: number, worst: number, runId?: string): Reservation | 'day' | 'run' {
    const amount = nano(worst), id = randomUUID();
    // Immediate: the check and the spending cannot be split by another program.
    const no = this.db.transaction((): 'day' | 'run' | null => {
      if (((this.sql.spent.get(scope, day) as number | undefined) ?? 0) + amount > nano(cap)) return 'day';
      if (runId !== undefined) {
        const run = this.sql.run.get(runId) as { cap: number; amount: number } | undefined;
        if (!run) throw new Error(`There is no run "${runId}"`);
        if (run.amount + amount > run.cap) return 'run';
        this.sql.spendRun.run(amount, runId);
      }
      this.sql.spend.run(scope, day, amount);
      this.sql.reserve.run(id, scope, day, runId ?? null, amount);
      return null;
    }).immediate();
    if (no) return no;
    return {
      id,
      settle: actual => {
        const real = actual === null ? amount : nano(actual);
        this.db.transaction(() => {
          if (this.sql.settle.run(real, id).changes === 0) return;
          this.sql.spend.run(scope, day, real - amount);
          if (runId !== undefined) this.sql.spendRun.run(real - amount, runId);
        }).immediate();
      },
    };
  }

  /** Begins a run with a limit of its own, or carries on with one. */
  startRun(id: string, cap: number): void {
    this.db.prepare('INSERT INTO runs VALUES (?, ?, 0) ON CONFLICT DO NOTHING').run(id, nano(cap));
    if ((this.sql.run.get(id) as { cap: number }).cap !== nano(cap)) throw new Error(`The run "${id}" was started with another limit`);
  }
  runSpent(id: string): number { return ((this.sql.run.get(id) as { amount: number } | undefined)?.amount ?? 0) / 1e9; }

  /** Dollars this run took on each UTC date. */
  runDays(id: string): Record<string, number> {
    const rows = this.db.prepare('SELECT day, SUM(COALESCE(settled, amount)) AS n FROM reservations WHERE run = ? GROUP BY day ORDER BY day').all(id) as { day: string; n: number }[];
    return Object.fromEntries(rows.map(r => [r.day, r.n / 1e9]));
  }

  /** The daily cap the owner chose on their page, as long as the setting it replaced is still the same. */
  cap(scope: string, setting: number): number {
    const row = this.db.prepare('SELECT setting, cap FROM caps WHERE scope = ?').get(scope) as { setting: number; cap: number } | undefined;
    return row?.setting === setting ? row.cap : setting;
  }
  setCap(scope: string, setting: number, cap: number): void { this.db.prepare('INSERT OR REPLACE INTO caps VALUES (?, ?, ?)').run(scope, setting, cap); }
  /** What the calls of one scope have come to since a moment, and when the first of them was. */
  recent(scope: string, since: number): { cost: number; calls: number; from: number | null } {
    return this.db.prepare("SELECT COALESCE(SUM(json_extract(c.body, '$.cost')), 0) AS cost, COUNT(*) AS calls, MIN(c.at) AS \"from\" FROM calls c JOIN reservations r ON r.id = c.reservation WHERE r.scope = ? AND c.at >= ?").get(scope, since) as { cost: number; calls: number; from: number | null };
  }
  /** Dollars of the town's own since a moment, by what the calls were for. */
  spentOn(since: number): Record<string, number> {
    const rows = this.db.prepare("SELECT json_extract(body, '$.kind') AS kind, SUM(json_extract(body, '$.cost')) AS cost FROM calls JOIN reservations ON id = reservation WHERE at >= ? AND scope = 'town' GROUP BY kind").all(since) as { kind: string; cost: number }[];
    return Object.fromEntries(rows.map(r => [r.kind, r.cost]));
  }

  logCall(c: CallRecord): void { this.sql.call.run(c.reservationId, c.at, c.result, JSON.stringify(c)); }
  unusable(reservationId: string): void { this.sql.unusable.run(reservationId); }
  /** Every call since a moment, oldest first. */
  calls(since: number): CallRecord[] {
    return (this.sql.calls.all(since) as { result: CallRecord['result']; body: string }[]).map(r => ({ ...JSON.parse(r.body) as CallRecord, result: r.result }));
  }

  close(): void { this.db.close(); }
}
