import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type Database from 'better-sqlite3';

const HOW = 'aes-256-gcm', LENGTH = 32;
type Row = { nonce: Buffer; body: Buffer; tag: Buffer };

/** People's DeepSeek keys. Encrypted with a new random nonce each time, and tied to the account they belong to. */
export class Vault {
  private readonly sql;
  constructor(private readonly db: Database.Database, private readonly master: Buffer) {
    if (master.length !== LENGTH) throw new Error(`The master key must be ${LENGTH} bytes long`);
    // What is deleted is overwritten as well.
    db.pragma('secure_delete = ON');
    db.exec('CREATE TABLE IF NOT EXISTS vault (account TEXT PRIMARY KEY, nonce BLOB NOT NULL, body BLOB NOT NULL, tag BLOB NOT NULL, added INTEGER NOT NULL)');
    this.sql = {
      put: db.prepare('INSERT OR REPLACE INTO vault VALUES (?, ?, ?, ?, ?)'), get: db.prepare('SELECT nonce, body, tag FROM vault WHERE account = ?'), wipe: db.prepare('UPDATE vault SET nonce = zeroblob(length(nonce)), body = zeroblob(length(body)), tag = zeroblob(length(tag)) WHERE account = ?'),
      drop: db.prepare('DELETE FROM vault WHERE account = ?'), added: db.prepare('SELECT added FROM vault WHERE account = ?').pluck(), all: db.prepare('SELECT account FROM vault ORDER BY account').pluck(),
    };
  }
  put(accountId: string, key: string): void {
    this.drop(accountId);
    const nonce = randomBytes(12), c = createCipheriv(HOW, this.master, nonce).setAAD(Buffer.from(accountId)), body = Buffer.concat([c.update(key, 'utf8'), c.final()]);
    this.sql.put.run(accountId, nonce, body, c.getAuthTag(), Date.now());
  }
  /** Null if there is none, or if it cannot be read with this master key. */
  get(accountId: string): string | null {
    const r = this.sql.get.get(accountId) as Row | undefined;
    if (!r) return null;
    try {
      const d = createDecipheriv(HOW, this.master, r.nonce, { authTagLength: 16 }).setAAD(Buffer.from(accountId)).setAuthTag(r.tag);
      return Buffer.concat([d.update(r.body), d.final()]).toString('utf8');
    } catch { return null; }
  }
  has(accountId: string): boolean { return this.sql.get.get(accountId) !== undefined; }
  addedAt(accountId: string): number | null { return (this.sql.added.get(accountId) as number | undefined) ?? null; }
  drop(accountId: string): void {
    if (!this.has(accountId)) return;
    this.db.transaction(() => { this.sql.wipe.run(accountId); this.sql.drop.run(accountId); })();
    // The write-ahead log still holds what was there before, until it is emptied.
    if (!this.db.inTransaction) this.db.pragma('wal_checkpoint(TRUNCATE)');
  }
  /** Whose keys were kept under another master key. */
  unreadable(): string[] { return (this.sql.all.all() as string[]).filter(a => this.get(a) === null); }
}

const read = (text: string): Buffer | null => { const t = text.trim(), b = Buffer.from(t, 'base64'); return /^[A-Za-z0-9+/]{43}=?$/.test(t) && b.length === LENGTH ? b : null; };
/** The key that all others are locked with. Kept outside the database; a town of your own makes one the first time. */
export function masterKey(env: NodeJS.ProcessEnv, path: string, say: (line: string) => void = () => {}): Buffer {
  const given = env.METAVILLE_MASTER_KEY?.trim();
  if (given) { const k = read(given); if (!k) throw new Error('METAVILLE_MASTER_KEY must be 32 random bytes in base64. This makes one: openssl rand -base64 32'); return k; }
  if (env.METAVILLE_MODE?.trim() === 'public') throw new Error('METAVILLE_MODE=public also needs METAVILLE_MASTER_KEY, 32 random bytes in base64. This makes one: openssl rand -base64 32');
  let text: string | null = null;
  try { text = readFileSync(path, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  if (text !== null) { const k = read(text); if (!k) throw new Error(`${path} does not hold a master key any more. Put back the one it had, or remove the file to start with a new one; then everyone has to add their key again.`); return k; }
  const k = randomBytes(LENGTH);
  mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${k.toString('base64')}\n`, { mode: 0o600, flag: 'wx' });
  say(`Made ${path}, which locks the DeepSeek keys that people add. Keep a copy of it apart from any copies of the database.`);
  return k;
}
