import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { Refusal, cookieIn } from '../http';
import type { Mailer } from './mail';

export type Account = { id: string; email: string; suspended: boolean; createdAt: number };
type Row = { id: string; email: string; suspended: number; created: number };
type Live = { sessionId: string; expiresAt: number };

const HOUR = 3_600_000, LINK_MS = 15 * 60_000, SESSION_MS = 30 * 24 * HOUR;
/** Links in an hour: for one mailbox from one address, so that a stranger cannot use up what its owner may ask for; for one mailbox from anywhere, so that nobody floods it; and from one address. */
const PER_PAIR = 3, PER_EMAIL = 12, PER_ADDRESS = 10;
/** The longest a timer can wait is under 25 days, so expiry is looked at at least this often. */
const LOOK_MS = 24 * HOUR;
const hash = (text: string): string => createHash('sha256').update(text).digest('hex');
const secret = (): string => randomBytes(32).toString('base64url');

/** One mailbox, however it is typed. Throws, in plain words, on what is not an address. */
export function mailbox(text: string): string {
  const email = text.trim().normalize('NFKC').toLowerCase();
  if (email.length > 254 || !/^[^\s@,;:<>()[\]\\"\p{C}]+@[^\s@,;:<>()[\]\\"\p{C}]+\.[^\s@.,;:<>()[\]\\"\p{C}]{2,}$/u.test(email)) throw new Refusal(400, 'That does not look like an email address.');
  return email;
}

/** Who has an account, and who is signed in. Only what links and cookies hash to is stored. */
export class Sessions {
  private readonly sql;
  private readonly listeners = new Set<(sessionId: string) => void>();
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly db: Database.Database, private readonly o: { mailer: Mailer; publicUrl: string; /** Whether new people may come in. */ open: boolean; now(): number }) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, suspended INTEGER NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS link_asks (who TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, account TEXT NOT NULL, expires INTEGER NOT NULL);`);
    this.sql = {
      byEmail: db.prepare('SELECT * FROM accounts WHERE email = ?'), byId: db.prepare('SELECT * FROM accounts WHERE id = ?'), add: db.prepare('INSERT INTO accounts VALUES (?, ?, 0, ?)'), suspend: db.prepare('UPDATE accounts SET suspended = ? WHERE id = ?'), remove: db.prepare('DELETE FROM accounts WHERE id = ?'),
      link: db.prepare('INSERT INTO links VALUES (?, ?, ?)'), findLink: db.prepare('SELECT email, expires FROM links WHERE hash = ?'), dropLinks: db.prepare('DELETE FROM links WHERE email = ?'), oldLinks: db.prepare('DELETE FROM links WHERE expires <= ?'),
      ask: db.prepare('INSERT INTO link_asks VALUES (?, ?)'), asks: db.prepare('SELECT COUNT(*) FROM link_asks WHERE who = ? AND at > ?').pluck(), oldAsks: db.prepare('DELETE FROM link_asks WHERE at <= ?'),
      begin: db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)'), byHash: db.prepare('SELECT s.id AS session, s.expires, a.* FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.hash = ? AND s.expires > ? AND a.suspended = 0'),
      bySession: db.prepare('SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.id = ? AND s.expires > ? AND a.suspended = 0'),
      end: db.prepare('DELETE FROM sessions WHERE hash = ? RETURNING id').pluck(), endAll: db.prepare('DELETE FROM sessions WHERE account = ? RETURNING id').pluck(), endOld: db.prepare('DELETE FROM sessions WHERE expires <= ? RETURNING id').pluck(), next: db.prepare('SELECT MIN(expires) FROM sessions').pluck(),
    };
    this.look();
  }

  /**
   * Sends one mail whatever becomes of the request, so that neither the answer nor the time it takes tells
   * whether someone has an account. Throws a Refusal that is the same for everyone.
   */
  async requestLink(address_: string, address: string): Promise<void> {
    const email = mailbox(address_), now = this.o.now(), since = now - HOUR, box = hash(`mail ${email}`), from = hash(`from ${address}`), pair = hash(`pair ${email} ${address}`), full = (who: string, most: number): boolean => (this.sql.asks.get(who, since) as number) >= most;
    this.sql.oldAsks.run(since); this.sql.oldLinks.run(now);
    if (full(pair, PER_PAIR) || full(box, PER_EMAIL) || full(from, PER_ADDRESS)) throw new Refusal(429, 'That is enough links for now. Look for the last one in your mail, or try again in an hour.');
    for (const who of [box, from, pair]) this.sql.ask.run(who, now);
    const who = this.sql.byEmail.get(email) as Row | undefined;
    let text: string;
    if (who?.suspended) text = 'Someone, probably you, asked to sign in to Metaville. This account is suspended, so there is no link this time.';
    else if (!who && !this.o.open) text = 'Someone, probably you, asked to join Metaville. The town is not taking new people at the moment. Please try again another day.';
    else {
      const token = secret();
      this.sql.link.run(hash(token), email, now + LINK_MS);
      // After the # it is not sent to any server on the way, nor told to other sites.
      text = `Here is your link to Metaville:\n\n${this.o.publicUrl}/signin.html#${token}\n\nIt works once, within 15 minutes. If you did not ask for it, do nothing.`;
    }
    try { await this.o.mailer.send(email, 'Your link to Metaville', text); } catch (e) {
      // What went wrong may name the address it was for, so only the kind is told.
      console.error(`Mail could not be sent (${(e as { code?: string }).code ?? 'unknown reason'}).`);
      throw new Refusal(503, 'The mail could not be sent just now. Please try again in a few minutes.');
    }
  }

  /** Null for a link that is used, old, made up, or for someone who may not come in. */
  useLink(token: string): { cookie: string } | null {
    const now = this.o.now(), value = secret();
    const ok = this.db.transaction((): boolean => {
      const link = this.sql.findLink.get(hash(token)) as { email: string; expires: number } | undefined;
      if (!link || link.expires <= now) return false;
      this.sql.dropLinks.run(link.email);
      let who = this.sql.byEmail.get(link.email) as Row | undefined;
      if (who?.suspended || (!who && !this.o.open)) return false;
      if (!who) { this.sql.add.run(randomUUID(), link.email, now); who = this.sql.byEmail.get(link.email) as Row; }
      this.sql.begin.run(randomUUID(), hash(value), who.id, now + SESSION_MS);
      return true;
    }).immediate();
    if (!ok) return null;
    this.look();
    return { cookie: this.cookie(value, SESSION_MS / 1000) };
  }
  /** What makes a browser forget it was signed in. */
  goodbye(): string { return this.cookie('', 0); }
  private cookie(value: string, seconds: number): string { return `me=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${this.o.publicUrl.startsWith('https:') ? '; Secure' : ''}`; }

  private find(header: string | undefined): (Row & { session: string; expires: number }) | undefined {
    const value = cookieIn(header, 'me');
    return value ? this.sql.byHash.get(hash(value), this.o.now()) as (Row & { session: string; expires: number }) | undefined : undefined;
  }
  accountFor(cookieHeader: string | undefined): Account | null { const r = this.find(cookieHeader); return r ? account(r) : null; }
  sessionFor(cookieHeader: string | undefined): Live | null { const r = this.find(cookieHeader); return r ? { sessionId: r.session, expiresAt: r.expires } : null; }
  /** For someone who has stayed connected: whether they still may. */
  activeAccount(sessionId: string): Account | null { const r = this.sql.bySession.get(sessionId, this.o.now()) as Row | undefined; return r ? account(r) : null; }
  byId(accountId: string): Account | null { const r = this.sql.byId.get(accountId) as Row | undefined; return r ? account(r) : null; }

  signOut(cookieHeader: string | undefined): void { const value = cookieIn(cookieHeader, 'me'); if (value) this.tell(this.sql.end.all(hash(value)) as string[]); }
  revokeAccount(accountId: string): void {
    const email = this.byId(accountId)?.email;
    this.tell(this.db.transaction(() => { if (email) this.sql.dropLinks.run(email); return this.sql.endAll.all(accountId) as string[]; })());
  }
  suspend(accountId: string, yes: boolean): void { this.sql.suspend.run(yes ? 1 : 0, accountId); if (yes) this.revokeAccount(accountId); }
  /** Forgets the account and its address. What else belongs to it is for others to clear away first. */
  remove(accountId: string): void {
    const gone = this.db.transaction(() => { const email = this.byId(accountId)?.email; if (email) this.sql.dropLinks.run(email); const ids = this.sql.endAll.all(accountId) as string[]; this.sql.remove.run(accountId); return ids; })();
    this.tell(gone);
  }

  /** Called the moment someone is no longer signed in, with an ID that is good for nothing else. */
  onRevoked(fn: (sessionId: string) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private tell(ids: string[]): void { for (const id of ids) for (const fn of this.listeners) fn(id); }

  /** Ends what has run out, and wakes again when the next one does. */
  private look(): void {
    clearTimeout(this.timer);
    this.tell(this.sql.endOld.all(this.o.now()) as string[]);
    const next = this.sql.next.get() as number | null;
    if (next !== null) { this.timer = setTimeout(() => this.look(), Math.min(LOOK_MS, Math.max(1, next - this.o.now()))); this.timer.unref(); }
  }
  close(): void { clearTimeout(this.timer); }
}
const account = (r: Row): Account => ({ id: r.id, email: r.email, suspended: r.suspended === 1, createdAt: r.created });
