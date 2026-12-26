import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audit, createWorld } from '@metaville/sim';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { backup, restore } from '../scripts/backup';
import { BillingStore, Store, WorldLoop, accountsFrom, adminFrom, behindProxy, health, masterKey, startServer, type AccountSettings, type ServerOptions } from '../src/index';

let dir: string, open: (() => unknown)[], mails: { to: string; text: string }[];
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'metaville-online-')); open = []; mails = []; });
afterEach(async () => { for (const f of open.reverse()) await f(); });

const PUBLIC = { METAVILLE_MODE: 'public', METAVILLE_PUBLIC_URL: 'https://town.example', METAVILLE_SMTP_URL: 'smtps://me:hunter2@mail.example', METAVILLE_MAIL_FROM: 'town@town.example', METAVILLE_MASTER_KEY: Buffer.alloc(32, 7).toString('base64'), METAVILLE_ADMIN_PASSWORD: 'a long enough password' };
const mailer = { send: async (to: string, _: string, text: string) => { mails.push({ to, text }); } };
async function town(o: Partial<ServerOptions> = {}, accounts: Partial<AccountSettings> = {}) {
  const site = join(dir, 'site'); mkdirSync(site, { recursive: true }); writeFileSync(join(site, 'index.html'), '<!doctype html><title>x</title>');
  const s = await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, site, accounts: { mode: 'local', open: true, mailer, master: Buffer.alloc(32, 1), billing: join(dir, 'billing.db'), url: 'http://127.0.0.1:1', ...accounts }, ...o });
  let shut = false; const end = async () => { if (!shut) { shut = true; await s.close(); } }; open.push(end);
  // Not fetch, which will not send a Host of our choice.
  const call = (method: string, path: string, headers: Record<string, string> = {}, body?: object) => new Promise<{ status: number; headers: IncomingHttpHeaders; text: string }>((ok, no) => { const r = request({ port: s.port, host: '127.0.0.1', method, path, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers } }, x => { let text = ''; x.on('data', d => { text += d; }); x.on('end', () => ok({ status: x.statusCode!, headers: x.headers, text })); }); r.on('error', no); r.end(body ? JSON.stringify(body) : undefined); });
  return { s, call, end, at: `http://127.0.0.1:${s.port}` };
}

test('every answer keeps other sites and inline scripts out', async () => {
  const t = await town();
  for (const path of ['/', '/index.html', '/nothing', '/api/joining', '/api/me', '/admin/api/status', '/health']) {
    const { headers } = await t.call('GET', path), rules = Object.fromEntries(String(headers['content-security-policy']).split(';').map(r => { const [k, ...v] = r.trim().split(' '); return [k, v.join(' ')]; }));
    expect(rules, path).toMatchObject({ 'default-src': "'none'", 'script-src': "'self'", 'connect-src': "'self'", 'frame-ancestors': "'none'", 'base-uri': "'none'", 'object-src': "'none'" }); expect(String(headers['content-security-policy'])).not.toMatch(/https?:|\*|unsafe-eval/);
    expect(headers, path).toMatchObject({ 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }); expect(headers['strict-transport-security']).toBeUndefined();
  }
  await t.end(); const p = await town({}, { mode: 'public', publicUrl: 'https://town.example' }); expect((await p.call('GET', '/')).headers['strict-transport-security']).toMatch(/max-age=\d+/);
});

test('the address a visitor gives is only believed behind a proxy, and then only what the proxy itself added', async () => {
  const req = (forwarded: string | undefined, from = '172.17.0.1') => ({ headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded }, socket: { remoteAddress: from } }) as never;
  expect(behindProxy(req('6.6.6.6, 203.0.113.9'))).toBe('203.0.113.9'); expect(behindProxy(req('203.0.113.9'))).toBe('203.0.113.9'); expect(behindProxy(req('2001:db8:1:2:3:4:5:6'))).toBe('2001:db8:1:2'); expect(behindProxy(req('::ffff:203.0.113.9'))).toBe('203.0.113.9'); for (const bad of [undefined, '', 'nonsense', '203.0.113.9, ', '1.2.3.4, x']) expect(behindProxy(req(bad)), String(bad)).toBe('172.17.0.1');
  const lines = async (t: Awaited<ReturnType<typeof town>>, n: number) => { const all = await Promise.all(Array.from({ length: n }, (_, i) => new Promise<boolean>(ok => { const ws = new WebSocket(`${t.at.replace('http', 'ws')}/ws`, { headers: { 'x-forwarded-for': `203.0.113.${i + 1}` } }); open.push(() => ws.terminate()); ws.on('open', () => ok(true)); ws.on('error', () => ok(false)); }))); return all.filter(Boolean).length; };
  const plain = await town(); expect(await lines(plain, 22)).toBe(20); await plain.end(); const proxied = await town({ trustProxy: true }); expect(await lines(proxied, 22)).toBe(22);
});

test('wrong passwords from one visitor do not lock the owner out behind a proxy', async () => {
  const origin = 'https://town.example', admin = { password: 'a long enough password', origin }, log = (t: Awaited<ReturnType<typeof town>>, from: string, password: string) => t.call('POST', '/admin/api/login', { origin, 'x-forwarded-for': from }, { password });
  const t = await town({ trustProxy: true, admin }); for (let i = 0; i < 5; i++) expect((await log(t, '203.0.113.1', 'wrong')).status).toBe(401); expect((await log(t, '203.0.113.1', admin.password)).status).toBe(429); const ok = await log(t, '203.0.113.2', admin.password); expect(ok.status).toBe(200); expect(String(ok.headers['set-cookie'])).toMatch(/Secure/);
  await t.end(); const plain = await town({ admin }); for (let i = 0; i < 5; i++) await log(plain, `203.0.113.${i}`, 'wrong'); expect((await log(plain, '203.0.113.9', admin.password)).status).toBe(429);
});

test('METAVILLE_TRUST_PROXY is 1 or nothing', () => { expect(accountsFrom({}).trustProxy).toBe(false); expect(accountsFrom({ METAVILLE_TRUST_PROXY: '0' }).trustProxy).toBe(false); expect(accountsFrom({ METAVILLE_TRUST_PROXY: '1' }).trustProxy).toBe(true); expect(() => accountsFrom({ METAVILLE_TRUST_PROXY: 'yes' })).toThrow('METAVILLE_TRUST_PROXY'); });

test('a town on this computer needs neither mail nor https, and nobody else can sign up', async () => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => {}); open.push(() => said.mockRestore()); const { mailer: own, ...local } = accountsFrom({ METAVILLE_SIGNUPS: 'open' }); expect(local).toMatchObject({ mode: 'local', open: true }); const t = await town({}, { mailer: own }), body = { email: 'ann@example.com' };
  expect((await t.call('POST', '/api/session/link', { origin: t.at }, body)).status).toBe(200); const link = /http:\/\/127\S+#(\S+)/.exec(said.mock.calls.join('\n'))!; expect((await t.call('POST', '/api/session', { origin: t.at }, { token: link[1]! })).status).toBe(200);
  for (const headers of [{ host: 'town.example', origin: 'http://town.example' }, { origin: t.at, 'x-forwarded-for': '203.0.113.9' }, { host: '192.168.1.5:8797', origin: 'http://192.168.1.5:8797' }] as Record<string, string>[]) { expect((await t.call('POST', '/api/session/link', headers, body)).status).toBe(403); expect((await t.call('GET', '/api/me', headers)).status).toBe(403); expect(JSON.parse((await t.call('GET', '/api/joining', headers)).text).open).toBe(false); }
  expect(() => accountsFrom({ METAVILLE_SIGNUPS: 'open', METAVILLE_HOST: '0.0.0.0' })).toThrow('METAVILLE_HOST');
});

test('a public town does not start until all it needs is there, and says what is missing but no values', () => {
  const why = (env: Record<string, string>): string => { try { accountsFrom(env); masterKey(env, join(dir, 'master.key')); return ''; } catch (e) { return (e as Error).message; } };
  for (const signups of ['open', 'closed']) {
    const all = { ...PUBLIC, METAVILLE_SIGNUPS: signups }; expect(why(all)).toBe('');
    for (const name of Object.keys(PUBLIC).filter(n => n !== 'METAVILLE_MODE')) { const { [name]: _, ...rest } = all as Record<string, string>, said = why(rest); expect(said, `${signups} ${name}`).toContain(name); for (const v of ['hunter2', PUBLIC.METAVILLE_MASTER_KEY, PUBLIC.METAVILLE_ADMIN_PASSWORD]) expect(said).not.toContain(v); }
  }
  const none = why({ METAVILLE_MODE: 'public' }); for (const name of Object.keys(PUBLIC).slice(1)) expect(none).toContain(name);
  expect(why({ ...PUBLIC, METAVILLE_PUBLIC_URL: 'http://town.example' })).toContain('https://'); expect(why({ ...PUBLIC, METAVILLE_MASTER_KEY: 'c2hvcnQ=' })).toContain('METAVILLE_MASTER_KEY'); expect(why({ ...PUBLIC, METAVILLE_MASTER_KEY: 'c2hvcnQ=' })).not.toContain('c2hvcnQ='); const short = why({ ...PUBLIC, METAVILLE_ADMIN_PASSWORD: 'hunter2' }); expect(short).toContain('METAVILLE_ADMIN_PASSWORD'); expect(short).not.toContain('hunter2');
  for (const mode of ['Public', 'prod', 'publik']) expect(why({ ...PUBLIC, METAVILLE_MODE: mode })).toContain('METAVILLE_MODE'); expect(existsSync(join(dir, 'master.key'))).toBe(false);
});

test('in public, the owner logs in from the public address unless told otherwise', () => { expect(adminFrom(PUBLIC).origin).toBe('https://town.example'); expect(adminFrom({ ...PUBLIC, METAVILLE_ORIGIN: 'https://own.example' }).origin).toBe('https://own.example'); expect(adminFrom({ METAVILLE_PUBLIC_URL: 'http://127.0.0.1:5173' }).origin).toBeUndefined(); });

test('people who are in already can come back to a public town that takes nobody new', async () => {
  const site = { origin: 'https://town.example', host: 'town.example' }, how = { mode: 'public', publicUrl: 'https://town.example' } as const, enter = async (t: Awaited<ReturnType<typeof town>>, email: string) => { mails = []; await t.call('POST', '/api/session/link', site, { email }); const token = /#(\S+)/.exec(mails[0]?.text ?? '')?.[1]; return token ? t.call('POST', '/api/session', site, { token }) : null; };
  let t = await town({}, how); expect((await enter(t, 'ann@example.com'))!.status).toBe(200); await t.end(); t = await town({}, { ...how, open: false }); const back = (await enter(t, 'ann@example.com'))!; expect(back.status).toBe(200); expect(String(back.headers['set-cookie'])).toMatch(/HttpOnly.*Secure/); expect((await t.call('GET', '/api/me', { cookie: String(back.headers['set-cookie']).split(';')[0]! })).status).toBe(200); expect(await enter(t, 'bob@example.com')).toBeNull();
});

test('/health tells whether the world is moving, and nothing else', async () => {
  const t = await town(), one = await t.call('GET', '/health'); expect(one.status).toBe(200); const said = JSON.parse(one.text); expect(said).toEqual({ ok: true, tick: expect.any(Number), paused: false }); await vi.waitFor(async () => { if (JSON.parse((await t.call('GET', '/health')).text).tick <= said.tick) throw new Error('still'); }, { timeout: 5000 }); expect((await t.call('POST', '/health')).status).toBe(405);
  const store = new Store(join(dir, 'other.db')), loop = new WorldLoop(createWorld(1, 10), store); open.push(() => store.close()); const now = performance.now(); expect(health(loop, now)).toMatchObject({ ok: true }); expect(health(loop, now + 11_000)).toMatchObject({ ok: false }); loop.step(); expect(health(loop, performance.now() + 9000)).toMatchObject({ ok: true });
  // Stopped on purpose: starting the program again would not help.
  loop.pause(); expect(health(loop, now + 60_000)).toMatchObject({ ok: true, paused: true }); loop.resume(); expect(health(loop, performance.now() + 9000)).toMatchObject({ ok: true }); const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}); loop.state.characters.c11!.coins = -5; loop.onFail(() => {}); for (let i = 0; i < 3000 && health(loop, performance.now()).ok; i++) loop.step(); quiet.mockRestore(); expect(health(loop, performance.now()).ok).toBe(false);
});

test('a backup made while the town runs opens and passes the audit, with everyone in it', async () => {
  const t = await town(); await t.call('POST', '/api/session/link', { origin: t.at }, { email: 'ann@example.com' }); await t.call('POST', '/api/session', { origin: t.at }, { token: /#(\S+)/.exec(mails[0]!.text)![1]! }); const to = join(dir, 'backups'), b = new BillingStore(join(dir, 'billing.db')); b.close(); await vi.waitFor(() => { if (t.s.tick() < 18_010) throw new Error('early'); }, { timeout: 10_000 });
  const made = backup({ world: join(dir, 'world.db'), billing: join(dir, 'billing.db'), to, now: Date.UTC(2026, 11, 25, 3) }), before = t.s.tick(); expect(readdirSync(to).sort()).toEqual(['billing-2026-12-25T03-00-00Z.db', 'world-2026-12-25T03-00-00Z.db']); expect(made.tick).toBeGreaterThanOrEqual(18_005); if (process.platform !== 'win32') { expect(statSync(to).mode & 0o077).toBe(0); for (const f of readdirSync(to)) expect(statSync(join(to, f)).mode & 0o077).toBe(0); }
  const copy = new Store(made.world), s = copy.restore()!; expect(audit(s)).toEqual([]); expect(Object.keys(s.characters)).toHaveLength(10); expect(copy.db.prepare('SELECT email FROM accounts').pluck().all()).toEqual(['ann@example.com']); copy.close(); await vi.waitFor(() => { if (t.s.tick() <= before) throw new Error('stopped'); }, { timeout: 5000 });
});

test('backups are kept for 14 days, and an old one only goes once there is a new one', () => {
  const world = join(dir, 'world.db'), billing = join(dir, 'billing.db'), to = join(dir, 'backups'), day = (n: number) => Date.UTC(2026, 11, n), s = new Store(world); s.saveSnapshot(createWorld(1, 10)); s.close(); new BillingStore(billing).close(); for (const n of [1, 2, 10]) backup({ world, billing, to, now: day(n) }); writeFileSync(join(to, 'notes.txt'), 'mine'); writeFileSync(join(to, 'world-old.db'), 'mine');
  backup({ world, billing, to, now: day(16) }); expect(readdirSync(to).filter(f => f.startsWith('world-2'))).toEqual(['world-2026-12-02T00-00-00Z.db', 'world-2026-12-10T00-00-00Z.db', 'world-2026-12-16T00-00-00Z.db']); expect(readdirSync(to)).toEqual(expect.arrayContaining(['notes.txt', 'world-old.db']));
  writeFileSync(world, 'this is not a database at all'); expect(() => backup({ world, billing, to, now: day(30) })).toThrow(); expect(readdirSync(to).filter(f => f.startsWith('world-2'))).toHaveLength(3); expect(() => backup({ world: join(dir, 'none.db'), billing, to, now: day(30) })).toThrow(/none\.db/); expect(existsSync(join(dir, 'none.db'))).toBe(false);
});

test('a backup is only put back where there is no world, and then everyone signs in again', async () => {
  const t = await town(), to = join(dir, 'backups'); await t.call('POST', '/api/session/link', { origin: t.at }, { email: 'ann@example.com' }); const cookie = String((await t.call('POST', '/api/session', { origin: t.at }, { token: /#(\S+)/.exec(mails[0]!.text)![1]! })).headers['set-cookie']).split(';')[0]!; expect((await t.call('GET', '/api/session', { cookie })).status).toBe(200); await t.call('POST', '/api/session/link', { origin: t.at }, { email: 'ann@example.com' });
  const made = backup({ world: join(dir, 'world.db'), billing: join(dir, 'billing.db'), to, now: Date.now() }); expect(() => restore(made.world, join(dir, 'world.db'))).toThrow(/already/); await t.end(); expect(() => restore(made.world, join(dir, 'world.db'))).toThrow(/already/); expect(() => restore(join(to, 'nothing.db'), join(dir, 'new', 'world.db'))).toThrow(/nothing\.db/);
  const kept = readFileSync(made.world); restore(made.world, join(dir, 'new', 'world.db')); expect(readFileSync(made.world).equals(kept)).toBe(true); const db = new Database(join(dir, 'new', 'world.db')); expect(db.prepare('SELECT COUNT(*) FROM sessions').pluck().get()).toBe(0); expect(db.prepare('SELECT COUNT(*) FROM links').pluck().get()).toBe(0); expect(db.prepare('SELECT COUNT(*) FROM accounts').pluck().get()).toBe(1); db.close();
  const again = await town({ dbPath: join(dir, 'new', 'world.db') }); expect(again.s.tick()).toBeGreaterThanOrEqual(made.tick); expect((await again.call('GET', '/api/session', { cookie })).status).toBe(401);
});

test('looking for lines that were never said is limited too', async () => {
  const t = await town({ trustProxy: true }), ask = (from: string) => t.call('POST', '/api/report', { origin: t.at, 'x-forwarded-for': from }, { characterId: 'c11', tick: 18_000, text: 'never said' }), all: number[] = [];
  for (let i = 0; i < 70; i++) all.push((await ask('203.0.113.1')).status); expect(all.filter(s => s === 404)).toHaveLength(60); expect(all.at(-1)).toBe(429); expect((await ask('203.0.113.2')).status).toBe(404);
});
test.skipIf(process.platform === 'win32')('others on the machine cannot read a world that holds accounts', async () => {
  await town(); for (const f of readdirSync(dir).filter(f => f.startsWith('world.db') && !f.includes('.lock'))) expect(statSync(join(dir, f)).mode & 0o077, f).toBe(0);
});
