import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Id, Input } from '@metaville/shared';
import { createWorld } from '@metaville/sim';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { fakeDeepSeek, type Fake, type FakeReply } from '../../minds/test/fake';
import { BillingStore, Sessions, Store, WorldLoop, startServer, startThinking, History, Admissions, Vault, unpack, type Form, type Players } from '../src/index';

const DAY = 86_400_000, KEY = 'sk-owner-key-0001', OTHER = 'sk-other-key-0002', PHRASE = 'zebra-lighthouse-42', MASTER = Buffer.alloc(32, 3);
// Short, so that they soon think again.
const wait = { type: 'wait', ticks: 1 }, plan = (thought: string, ...a: object[]) => ({ thought, actions: a.length ? a : [wait] });
const system = (b: any): string => b.messages[0].content, all = (b: any): string => JSON.stringify(b.messages);
const kind = (b: any): 'verify' | 'select' | 'plans' | 'thought' | 'diary' => (system(b).includes('"choice"') ? 'select' : system(b).includes('"plans"') ? 'plans' : system(b).includes('diary') ? 'diary' : system(b).includes('## You') ? 'thought' : 'verify');
const until = (ok: () => boolean) => vi.waitFor(() => { if (!ok()) throw new Error('not yet'); }, { timeout: 10_000, interval: 5 });
const form = (name: string): Form => ({ name, look: { hair: '#112233', shirt: '#445566' }, personality: 'Curious about everything', goals: ['Learn a trade'], job: 'farmer' });
let fake: Fake, dir: string, close: (() => unknown)[], bad: Map<string, FakeReply>, plans: object[], choice: string;
beforeEach(async () => {
  fake = await fakeDeepSeek(); dir = mkdtempSync(join(tmpdir(), 'metaville-players-')); close = []; bad = new Map(); plans = [plan('First.'), plan('Second.'), plan('Third.')]; choice = '{"choice":2}';
  fake.by = (b, key) => bad.get(`${key} ${kind(b)}`) ?? bad.get(key) ?? { usage: { hit: 0, miss: 100, out: kind(b) === 'verify' || kind(b) === 'select' ? 8 : 200 }, text: { verify: '{"ok":true}', select: choice, plans: JSON.stringify({ plans }), thought: JSON.stringify(plan('Alone.')), diary: '{"summary":"I worked.","notes":[]}' }[kind(b)] };
});
afterEach(async () => { for (const c of close.reverse()) await c(); await fake.close(); });

/** A town whose residents are driven by people, so that only those sent in think. */
async function town() {
  const store = new Store(join(dir, 'world.db')), saved = store.restore(), s = saved ?? createWorld(1, 10); if (!saved) { s.treasury += 9000; s.ledger.coins += 9000; for (const c of Object.values(s.characters)) c.driver = 'human'; }
  const clock = { now: Date.parse('2026-12-28T12:00:00Z') }, now = () => clock.now, mails: { to: string; subject: string; text: string }[] = [], said: string[] = [], loop = new WorldLoop(s, store), mailer = { send: async (to: string, subject: string, text: string) => { mails.push({ to, subject, text }); } };
  const door = new Admissions({ store, state: loop.state, secret: MASTER, now }), sessions = new Sessions(store.db, { mailer, publicUrl: 'http://town', open: true, now }), vault = new Vault(store.db, MASTER); loop.welcome(door);
  const thinking = startThinking(loop, store, new History(store), undefined, l => said.push(l), { door, sessions, vault, mailer, publicUrl: 'http://town', billing: join(dir, 'billing.db'), url: fake.url, now }), players: Players = thinking.players!;
  let shut = false; const end = async () => { if (shut) return; shut = true; await thinking.close(); sessions.close(); store.close(); }; close.push(end);
  const sent: Input[] = [], real = loop.submit.bind(loop); loop.submit = i => { sent.push(i); real(i); };
  const step = async (n = 1) => { for (let i = 0; i < n; i++) { clock.now += 200; loop.step(); await new Promise(r => setImmediate(r)); } };
  /** Someone with an account, a key and a character in town. */
  const join_ = async (who: string, key: string | null = KEY) => {
    const add = store.db.prepare('INSERT INTO accounts VALUES (?, ?, 0, ?)'); add.run(who, `${who}@example.com`, now()); if (key) await players.saveKey(who, key); door.ask({ account: who, email: `${who}@example.com`, from: who, request: who, form: form(`Guest ${who}`) });
    while (door.status(who).state !== 'living') loop.step(); return door.characterOf(who)!;
  };
  const bodies = (k: string) => fake.bodies.filter(b => kind(b) === k), who = (id: Id) => loop.state.characters[id]!;
  /** Steps until something is so. */
  const till = async (ok: () => boolean) => { for (let i = 0; i < 1500; i++) { if (ok()) return; clock.now += 1800; await step(); await new Promise(r => setTimeout(r, 2)); } throw new Error('it never happened'); };
  return { store, loop, door, sessions, vault, players, clock, mails, said, sent, step, join: join_, bodies, who, till, end, billing: () => new BillingStore(join(dir, 'billing.db')) };
}

test("each character's calls use its own key and count against its own limit, checking the key included", async () => {
  const t = await town(), a = await t.join('ann'), b = await t.join('bob', OTHER); await t.till(() => t.who(a).thought !== '' && t.who(b).thought !== '');
  const by = (k: string) => fake.bodies.filter((_, i) => fake.auth[i] === `Bearer ${k}`).map(x => /\((j\d+)\)/.exec(system(x))?.[1] ?? 'check'); expect(new Set(by(KEY))).toEqual(new Set(['check', a])); expect(new Set(by(OTHER))).toEqual(new Set(['check', b]));
  const m = t.billing(), day = '2026-12-28'; expect(m.spent('account ann', day)).toBeGreaterThan(0); expect(m.spent('account bob', day)).toBeGreaterThan(0); expect(m.spent('town', day)).toBe(0); expect(m.spentOn(0)).toEqual({}); expect(m.recent('account ann', 0).calls).toBeGreaterThanOrEqual(2); m.close();
});
test('a key is tried before it is kept, and a refused one is said to be so and does not replace a good one', async () => {
  const t = await town(); await t.join('ann'); bad.set(OTHER, { status: 401 }); await expect(t.players.saveKey('ann', OTHER)).rejects.toThrow(/did not accept/); expect(t.vault.get('ann')).toBe(KEY);
  bad.set(OTHER, { status: 402 }); await expect(t.players.saveKey('ann', OTHER)).rejects.toThrow(/no money/); bad.set(OTHER, { status: 500 }); await expect(t.players.saveKey('ann', OTHER)).rejects.toThrow(/not answering/); for (const k of ['', 'has space', 'x\r\nhost: evil', 'é'.repeat(20), 'k'.repeat(500)]) await expect(t.players.saveKey('ann', k)).rejects.toThrow(/does not look like/);
  for (let i = 0; i < 12; i++) await t.players.saveKey('ann', OTHER).catch(() => {}); const n = fake.bodies.length; await expect(t.players.saveKey('ann', OTHER)).rejects.toThrow(/an hour/); expect(fake.bodies).toHaveLength(n); expect([...t.said, ...t.mails.map(m => m.text)].join()).not.toContain(OTHER);
});
test('a unique private phrase reaches only the owner and their selector, whatever comes back', async () => {
  const t = await town(); const id = await t.join('ann'); t.players.setInstructions('ann', `Never sell bread. ${PHRASE}`);
  for (const echo of [`{"choice":2,"thought":"${PHRASE}"}`, PHRASE, `{"choice":9}`, `{"choice":"${PHRASE}"}`]) { choice = echo; const n = t.bodies('select').length; await t.till(() => t.bodies('select').length > n); await t.step(20); expect(t.who(id).thought).toBe(''); }
  choice = '{"choice":3}'; await t.till(() => t.who(id).thought === 'Third.'); t.loop.state.tick = 22 * 3000; await t.till(() => t.bodies('diary').length > 0); await t.step(5);
  for (const b of fake.bodies) if (kind(b) === 'select') { expect(all(b)).toContain(PHRASE); expect(all(b)).not.toContain('Learn a trade'); } else expect(all(b)).not.toContain(PHRASE);
  expect(t.players.forAccount('ann')!.instructions).toContain(PHRASE); const m = t.billing(); expect(JSON.stringify(m.calls(0))).not.toContain(PHRASE); m.close();
  for (const table of t.store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'players'").pluck().all() as string[]) expect(JSON.stringify(t.store.db.prepare(`SELECT * FROM "${table}"`).all()), table).not.toContain(PHRASE);
  expect(JSON.stringify([t.loop.state, t.said, t.mails])).not.toContain(PHRASE);
});
test('a valid selection publishes exactly one checked candidate and debits the owner for both calls; without instructions there is one call', async () => {
  const t = await town(), id = await t.join('ann'); await t.till(() => t.who(id).thought === 'Alone.'); expect(t.bodies('select')).toHaveLength(0); expect(t.bodies('plans')).toHaveLength(0);
  plans = [plan('Bad.', { type: 'gather', targetId: 'n99999' }), plan('First.'), plan('Second.')]; t.players.setInstructions('ann', 'Be quiet.'); await t.till(() => t.who(id).thought === 'Second.'); expect(all(t.bodies('select')[0])).not.toContain('Bad.');
  const m = t.billing(); expect(m.calls(0).filter(c => c.characterId === id).map(c => c.kind).slice(-2)).toEqual(['thought', 'selection']); expect(m.recent('account ann', 0).calls).toBe(4); m.close();
});
test('a key taken away, a new wish or a limit reached between the two calls prevents the private one', async () => {
  const t = await town(), id = await t.join('ann'); t.players.setInstructions('ann', PHRASE); const acts = [() => t.players.setInstructions('ann', `${PHRASE} two`), () => t.loop.submit({ kind: 'set_driver', characterId: id, driver: 'routine' }), () => t.players.pause('ann', true), () => t.players.removeKey('ann')];
  for (const act of acts) {
    t.players.pause('ann', false); let let_!: () => void; const asked = t.bodies('plans').length, chosen = t.bodies('select').length; const held = new Promise<void>(r => { let_ = r; }), real = globalThis.fetch, spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (u, i) => { const r = await real(u, i); if (String(i!.body).includes('\\"plans\\"')) await held; return r; });
    await t.till(() => t.bodies('plans').length > asked); act(); let_(); await t.step(10); await new Promise(r => setTimeout(r, 30)); spy.mockRestore(); expect(t.bodies('select').length, String(act)).toBe(chosen);
  }
  expect(t.who(id).thought).toBe('');
});
test('deleting a key stops its use at once, and its bytes are gone', async () => {
  const t = await town(), id = await t.join('ann'); await t.till(() => t.who(id).thought !== ''); t.players.removeKey('ann'); const n = fake.bodies.length; await t.step(700); expect(fake.bodies).toHaveLength(n); expect(t.vault.has('ann')).toBe(false); expect(t.players.forAccount('ann')).toMatchObject({ hasKey: false }); expect(t.who(id).driver).toBe('routine'); expect(t.mails).toEqual([]);
});
test('trouble sends one email, not one an hour, and one wrong key does not slow anyone else', async () => {
  const t = await town(), a = await t.join('ann'), b = await t.join('bob', OTHER); await t.till(() => t.who(a).thought !== ''); const before = t.bodies('thought').length; bad.set(KEY, { status: 401 }); await t.till(() => t.players.forAccount('ann')!.trouble === 'key' && t.bodies('thought').length > before + 4); const spent = fake.auth.filter(k => k.endsWith(KEY)).length;
  for (let h = 0; h < 5; h++) { t.clock.now += 3_600_000; t.players.everyHour(); await t.step(120); } expect(fake.auth.filter(k => k.endsWith(KEY)).length).toBeGreaterThan(spent); expect(t.mails).toHaveLength(1); expect(t.mails[0]).toMatchObject({ to: 'ann@example.com' }); expect(t.mails[0]!.text).toMatch(/key[\s\S]*http:\/\/town\/me\.html/); expect(t.mails[0]!.text).not.toContain(KEY);
  expect(t.players.forAccount('bob')!.trouble).toBeNull(); expect(t.who(a).driver).toBe('routine'); expect(t.who(b).thought).toBe('Alone.'); bad.set(KEY, { status: 402 }); t.clock.now += 700_000; await t.till(() => t.players.forAccount('ann')!.trouble === 'balance'); expect(t.mails).toHaveLength(2);
  // It rights itself, and what was told already is not told again after a restart.
  bad.clear(); t.clock.now += 700_000; await t.till(() => t.players.forAccount('ann')!.trouble === null);
});
test('after 7 days of trouble they lodge, also over a restart, and wake when it is put right', async () => {
  let t = await town(); const id = await t.join('ann'); bad.set(KEY, { status: 401 }); await t.till(() => t.players.forAccount('ann')!.trouble === 'key'); const since = t.players.forAccount('ann')!.troubleSince!, at = t.clock.now; while (t.loop.state.tick % 5) t.loop.step(); await t.end(); t = await town(); t.clock.now = at;
  await t.till(() => fake.auth.length > 2); expect(t.players.forAccount('ann')).toMatchObject({ trouble: 'key', troubleSince: since }); expect(t.mails).toEqual([]);
  t.clock.now = since + 7 * DAY - 60_000; t.players.everyHour(); await t.step(3); expect(t.who(id).lodged).toBe(false); t.clock.now = since + 7 * DAY; t.players.everyHour(); await t.step(3); expect(t.who(id).lodged).toBe(true); expect(t.players.forAccount('ann')!.state).toBe('lodged');
  const n = t.sent.length; t.players.everyHour(); expect(t.sent).toHaveLength(n); bad.clear(); await t.players.retry('ann'); await t.step(3); expect(t.who(id).lodged).toBe(false); expect(t.players.forAccount('ann')).toMatchObject({ state: 'living', trouble: null });
  t.players.pause('ann', true); expect(t.players.forAccount('ann')!.state).toBe('paused'); t.clock.now += 7 * DAY; t.players.everyHour(); await t.step(3); expect(t.who(id).lodged).toBe(true); t.players.pause('ann', false); await t.step(3); expect(t.who(id).lodged).toBe(false);
});
test('if a call costs more than it can, the owner of the town hears of it', async () => {
  const t = await town(); await t.join('ann'); t.players.setInstructions('ann', PHRASE); bad.set(`${KEY} select`, { text: choice, usage: { hit: 0, miss: 90_000, out: 20 } }); await t.till(() => t.said.some(l => l.includes('cost more than its limit'))); expect(t.said.join()).not.toContain(PHRASE);
});
test('at the limit they live by habit until the next day or a higher limit', async () => {
  const t = await town(), id = await t.join('ann'); for (const n of [0.09, 20.01, NaN, -1]) expect(() => t.players.setLimit('ann', n)).toThrow(/between/); expect(t.players.forAccount('ann')!.limit).toBe(1); t.players.setLimit('ann', 0.1);
  const m = t.billing(); m.tryReserve('account ann', '2026-12-28', 1, 0.0999); m.close(); await t.till(() => t.players.forAccount('ann')!.trouble === 'limit'); expect(t.mails).toHaveLength(1); const n = fake.bodies.length; await t.step(300); expect(fake.bodies).toHaveLength(n);
  t.players.setLimit('ann', 2); expect(t.players.forAccount('ann')).toMatchObject({ limit: 2, trouble: null }); await t.till(() => fake.bodies.length > n); expect(t.who(id).thought).toBe('Alone.');
});
test('a key that cannot be read any more is told as trouble, and someone who left thinks no more', async () => {
  const t = await town(), id = await t.join('ann'); t.store.db.prepare("UPDATE vault SET tag = zeroblob(16)").run(); t.players.reload(); await t.step(3); expect(t.players.forAccount('ann')!.trouble).toBe('key'); expect(t.mails).toHaveLength(1);
  await t.players.saveKey('ann', KEY); expect(t.players.forAccount('ann')!.trouble).toBeNull(); t.door.leave('ann', id); const n = fake.bodies.length; await t.step(20); expect(fake.bodies).toHaveLength(n); expect(t.players.forAccount('ann')).toMatchObject({ state: 'left', characterId: null });
});
test('what it may cost is told from what it did cost, or from what is usual', async () => {
  const t = await town(); await t.join('ann'); expect(t.players.estimate('ann')).toMatchObject({ from: 'usual' }); const usual = t.players.estimate('ann').perDay; t.players.setInstructions('ann', 'x'); expect(t.players.estimate('ann').perDay).toBeGreaterThan(usual);
  await t.till(() => { const m = t.billing(); const n = m.recent('account ann', 0).calls; m.close(); return n >= 12; }); expect(t.players.estimate('ann')).toMatchObject({ from: 'own' }); expect(t.players.estimate('ann').perDay).toBeGreaterThan(0);
});
test('the whole program: a private phrase and a key reach no socket, no public page and no line on the console', async () => {
  // Made beforehand, as someone who came in on an earlier day.
  const t = await town(), id = await t.join('ann'); t.players.setInstructions('ann', PHRASE); while (t.loop.state.tick % 5) t.loop.step(); await t.end();
  const said: string[] = [], log = vi.spyOn(console, 'log').mockImplementation((...a) => { said.push(a.join(' ')); }), s = await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, say: l => said.push(l), admin: { password: 'let me in' }, accounts: { mode: 'local', open: true, mailer: { send: async (...a) => { said.push(a.join(' ')); } }, master: MASTER, billing: join(dir, 'billing.db'), url: fake.url } }); close.push(() => s.close());
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`), got: string[] = []; ws.on('message', (m, b) => got.push(JSON.stringify(unpack(m, b)))); await new Promise(r => ws.once('open', r)); ws.send(JSON.stringify({ t: 'follow', id })); await until(() => got.some(m => m.includes('Second.')) && got.some(m => m.includes('"detail"')));
  const site = `http://127.0.0.1:${s.port}`, enter = await fetch(`${site}/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: site }, body: JSON.stringify({ password: 'let me in' }) }), cookie = enter.headers.get('set-cookie')?.split(';')[0] ?? ''; const pages = await Promise.all(['/api/facts', `/api/person/${id}`, `/api/people/${id}/diary`, '/admin/state', '/health', '/api/me'].map(async p => (await fetch(site + p, { headers: { cookie } })).text()));
  ws.close(); log.mockRestore(); expect(got.length).toBeGreaterThan(2); for (const x of [...got, ...said, ...pages]) { expect(x).not.toContain(PHRASE); expect(x).not.toContain(KEY); }
  const raw = ['', '-wal'].map(x => join(dir, `world.db${x}`)).filter(existsSync).map(p => readFileSync(p).toString('latin1')).join(''); expect(raw).not.toContain(KEY);
});
