import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Sessions, accountsFrom, smtpMailer, startServer, type Mailer, type RunningServer } from '../src/index';

const HOUR = 3_600_000, DAY = 24 * HOUR, URL_ = 'https://town.example';
let dir: string, db: Database.Database, now: number, sent: { to: string; subject: string; text: string }[], servers: RunningServer[], made: Sessions[];
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'metaville-door-')); db = new Database(join(dir, 'a.db')); now = Date.parse('2026-12-28T10:00:00Z'); sent = []; servers = []; made = []; });
afterEach(async () => { for (const m of made) m.close(); for (const s of servers) await s.close(); db.close(); vi.useRealTimers(); });
const post: Mailer = { send: async (to, subject, text) => { sent.push({ to, subject, text }); } };
const door = (o: { open?: boolean; mailer?: Mailer; url?: string } = {}): Sessions => { const s = new Sessions(db, { mailer: o.mailer ?? post, publicUrl: o.url ?? URL_, open: o.open ?? true, now: () => now }); made.push(s); return s; };
const token = (n = -1): string => /#(\S+)/.exec(sent.at(n)!.text)![1]!;
const enter = async (s: Sessions, email = 'a@example.com', from = '1.1.1.1'): Promise<string> => { await s.requestLink(email, from); return s.useLink(token())!.cookie.split(';')[0]!; };

test('a link signs in once, within 15 minutes', async () => {
  const s = door(); await s.requestLink('a@example.com', '1.1.1.1'); expect(sent).toHaveLength(1); expect(sent[0]!.to).toBe('a@example.com'); expect(sent[0]!.text).toContain('15 minutes');
  const t = token(), first = s.useLink(t)!; expect(first.cookie).toMatch(/HttpOnly/); expect(first.cookie).toMatch(/SameSite=Lax/); expect(first.cookie).toMatch(/Secure/); expect(first.cookie).toMatch(/Max-Age=2592000/); expect(first.cookie).toMatch(/Path=\//);
  expect(s.useLink(t)).toBeNull(); expect(s.accountFor(`x=1; ${first.cookie.split(';')[0]}`)).toMatchObject({ email: 'a@example.com', suspended: false }); expect(s.accountFor('me=guess')).toBeNull(); expect(s.accountFor(undefined)).toBeNull(); expect(s.useLink('')).toBeNull(); expect(s.useLink('x'.repeat(9999))).toBeNull();
  await s.requestLink('a@example.com', '1.1.1.1'); now += 15 * 60_000 + 1; expect(s.useLink(token())).toBeNull(); expect(door({ url: 'http://127.0.0.1:8797' })).toBeDefined();
});
test('a newer link does not break the older one, and signing in uses up both', async () => { const s = door(); await s.requestLink('a@example.com', 'x'); await s.requestLink('a@example.com', 'x'); expect(s.useLink(token(0))).not.toBeNull(); expect(s.useLink(token(1))).toBeNull(); });
test('logout, expiry, suspension and deletion invalidate live sessions and notify subscribers', async () => {
  vi.useFakeTimers({ now }); const s = new Sessions(db, { mailer: post, publicUrl: URL_, open: true, now: Date.now }); made.push(s); const gone: string[] = [], off = s.onRevoked(id => gone.push(id));
  const live = async () => { const c = await enter(s, `p${gone.length}@example.com`, `${gone.length}`), { sessionId } = s.sessionFor(c)!; expect(c).not.toContain(sessionId); expect(s.activeAccount(sessionId)).not.toBeNull(); return { c, sessionId, account: s.accountFor(c)!.id }; };
  const dead = (x: { c: string; sessionId: string }) => { expect(gone.at(-1)).toBe(x.sessionId); expect(s.accountFor(x.c)).toBeNull(); expect(s.sessionFor(x.c)).toBeNull(); expect(s.activeAccount(x.sessionId)).toBeNull(); };
  const a = await live(); s.signOut(a.c); dead(a); const b = await live(); s.revokeAccount(b.account); dead(b); const c = await live(); s.suspend(c.account, true); dead(c); const d = await live(); s.remove(d.account); dead(d); expect(db.prepare('SELECT COUNT(*) FROM accounts WHERE id = ?').pluck().get(d.account)).toBe(0);
  const e = await live(); expect(s.sessionFor(e.c)!.expiresAt).toBe(Date.now() + 30 * DAY); await vi.advanceTimersByTimeAsync(30 * DAY - 1000); expect(gone).toHaveLength(4); await vi.advanceTimersByTimeAsync(2000); dead(e); expect(gone).toHaveLength(5); off(); s.signOut((await live()).c); expect(gone).toHaveLength(5);
});
test('a suspended account cannot come back in, not even with a link it already had', async () => {
  const s = door(), c = await enter(s); await s.requestLink('a@example.com', '1.1.1.1'); s.suspend(s.accountFor(c)!.id, true); expect(s.useLink(token())).toBeNull(); await s.requestLink('a@example.com', '1.1.1.1'); expect(sent.at(-1)!.text).not.toContain('#'); expect(sent.at(-1)!.text).toMatch(/suspended/);
});
test('the reply is the same for known, unknown and blocked addresses, and takes about as long', async () => {
  const s = door({ open: false }); db.prepare("INSERT INTO accounts VALUES ('k', 'known@example.com', 0, 0), ('b', 'blocked@example.com', 1, 0)").run();
  // One mail in every case, so that neither the words nor the time tell them apart.
  for (const who of ['known', 'unknown', 'blocked']) { const before: number = sent.length; expect(await s.requestLink(`${who}@example.com`, who)).toBeUndefined(); expect(sent.length - before).toBe(1); } expect(sent.map(m => m.text.includes('#'))).toEqual([true, false, false]); expect(sent[1]!.text).toMatch(/not taking new people/);
  await expect(s.requestLink('not an address', 'x')).rejects.toThrow(/email address/); for (const bad of ['a@b', 'a@b.c\r\nBcc: x@y.zz', 'a@b.com,c@d.com', `${'a'.repeat(300)}@b.com`, '<a@b.com>', '']) await expect(s.requestLink(bad, 'x'), bad).rejects.toThrow(/email address/);
});
test('too many links are not sent', async () => {
  const s = door(), full = (email: string, from: string) => expect(s.requestLink(email, from)).rejects.toThrow(/hour/);
  for (let i = 0; i < 3; i++) await s.requestLink('a@example.com', 'home'); await full('A@example.com', 'home'); expect(sent).toHaveLength(3); now += HOUR + 1; await s.requestLink('a@example.com', 'home'); expect(sent).toHaveLength(4);
  // From one place, for whatever mailboxes.
  for (let i = 0; i < 10; i++) await s.requestLink(`n${i}@example.com`, 'one'); await full('n11@example.com', 'one'); expect(sent).toHaveLength(14);
  // To one mailbox, from wherever.
  for (let i = 0; i < 12; i++) await s.requestLink('b@example.com', `h${i}`); await full('b@example.com', 'h99'); expect(sent).toHaveLength(26);
});
test('a stranger who asks for links to your mailbox does not keep you out', async () => {
  const s = door(); for (let i = 0; i < 3; i++) await s.requestLink('a@example.com', 'stranger'); await expect(s.requestLink('a@example.com', 'stranger')).rejects.toThrow(/hour/);
  await s.requestLink('a@example.com', 'home'); expect(s.useLink(token())).not.toBeNull();
});
test('the database holds neither links nor cookies that would work', async () => {
  const s = door(), c = await enter(s); await s.requestLink('b@example.com', '9.9.9.9'); db.pragma('wal_checkpoint(TRUNCATE)'); const bytes = readFileSync(join(dir, 'a.db')).toString('latin1');
  expect(bytes).toContain('b@example.com'); expect(bytes).not.toContain(token()); expect(bytes).not.toContain(c.slice(3)); expect(bytes).not.toContain('9.9.9.9');
});
test('A@Example.com and a@example.com are one account', async () => { const s = door(), a = s.accountFor(await enter(s, ' A@Example.com ')), b = s.accountFor(await enter(s, 'a@example.com')); expect(b!.id).toBe(a!.id); });
test('a mail server that is down gives a plain message and is not a crash', async () => {
  const down = door({ mailer: { send: async () => { throw new Error('connect ECONNREFUSED for a@example.com'); } } }); await expect(down.requestLink('a@example.com', 'x')).rejects.toMatchObject({ status: 503, message: expect.stringMatching(/could not be sent/) });
  const quiet = createServer(() => {}); await new Promise<void>(r => quiet.listen(0, '127.0.0.1', r)); const { port } = quiet.address() as { port: number }; quiet.close();
  await expect(door({ mailer: smtpMailer(`smtp://127.0.0.1:${port}`, 'town@example.com') }).requestLink('b@example.com', 'x')).rejects.toMatchObject({ status: 503 });
});
async function town(o: { url?: string; open?: boolean } = {}) {
  const s = await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, accounts: { mode: 'local', open: o.open ?? true, mailer: post, ...(o.url ? { publicUrl: o.url } : {}) } }); servers.push(s); const base = `http://127.0.0.1:${s.port}`;
  const call = (method: string, body?: unknown, headers: Record<string, string> = {}, what = 'session') => fetch(`${base}/api/${what}`, { method, headers: { origin: base, 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { base, call };
}
test('merely opening the link does not use it up', async () => {
  const t = await town(); expect((await t.call('POST', { email: 'a@example.com' }, {}, 'session/link')).status).toBe(200); const link = /http\S+/.exec(sent[0]!.text)![0]; expect(link.startsWith(`${t.base}/signin.html#`)).toBe(true);
  for (const method of ['GET', 'HEAD', 'GET']) expect((await fetch(link, { method })).status).toBeLessThan(500); const r = await t.call('POST', { token: token() }); expect(r.status).toBe(200); const me = r.headers.get('set-cookie')!; expect(me).not.toMatch(/Secure/); expect(await (await t.call('GET', undefined, { cookie: me.split(';')[0]! })).json()).toEqual({ email: 'a@example.com' });
  expect((await t.call('GET')).status).toBe(401); expect((await t.call('POST', { token: token() })).status).toBe(400); expect((await t.call('DELETE', undefined, { cookie: me.split(';')[0]! })).headers.get('set-cookie')).toMatch(/Max-Age=0/); expect((await t.call('GET', undefined, { cookie: me.split(';')[0]! })).status).toBe(401);
});
test('a link never points where the Host header says, and other sites can change nothing', async () => {
  const t = await town({ url: 'http://127.0.0.1:9999' }), http = await import('node:http'); await new Promise<void>(ok => { const { port } = new URL(t.base), r = http.request({ port, method: 'POST', path: '/api/session/link', headers: { host: 'evil.example', origin: 'http://evil.example' } }, x => { expect(x.statusCode).toBe(403); x.resume(); ok(); }); r.end(JSON.stringify({ email: 'a@example.com' })); });
  await t.call('POST', { email: 'a@example.com' }, {}, 'session/link'); expect(sent[0]!.text).toContain('http://127.0.0.1:9999/signin.html#'); for (const [m, w] of [['POST', 'session'], ['POST', 'session/link'], ['DELETE', 'session']] as const) for (const origin of ['https://evil.example', 'null', '']) expect((await t.call(m, m === 'POST' ? {} : undefined, { origin }, w)).status).toBe(403); expect((await t.call('PUT')).status).toBe(405);
});
test('settings that would let strangers in by accident are refused', () => {
  const from = (env: Record<string, string>) => accountsFrom({ ...env }); expect(from({})).toMatchObject({ mode: 'local', open: false }); expect(from({ METAVILLE_SIGNUPS: 'open' })).toMatchObject({ mode: 'local', open: true });
  for (const bad of [{ METAVILLE_MODE: 'Public' }, { METAVILLE_SIGNUPS: 'yes' }, { METAVILLE_SIGNUPS: 'open', METAVILLE_HOST: '0.0.0.0' }, { METAVILLE_PUBLIC_URL: 'https://town.example' }, { METAVILLE_PUBLIC_URL: 'nonsense' }, { METAVILLE_MODE: 'public' }, { METAVILLE_MODE: 'public', METAVILLE_PUBLIC_URL: 'http://town.example', METAVILLE_SMTP_URL: 'smtp://x', METAVILLE_MAIL_FROM: 'a@b.cc' }] as Record<string, string>[]) expect(() => from(bad), JSON.stringify(bad)).toThrow(/METAVILLE_/);
  expect(from({ METAVILLE_MODE: 'public', METAVILLE_PUBLIC_URL: 'https://town.example/', METAVILLE_SMTP_URL: 'smtp://x', METAVILLE_MAIL_FROM: 'a@b.cc', METAVILLE_MASTER_KEY: 'x', METAVILLE_ADMIN_PASSWORD: 'long enough it is' })).toMatchObject({ mode: 'public', open: false, publicUrl: 'https://town.example' }); try { from({ METAVILLE_MODE: 'public', METAVILLE_SMTP_URL: 'smtp://user:hunter2@x' }); } catch (e) { expect(String(e)).not.toContain('hunter2'); }
});
