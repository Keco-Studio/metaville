import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Input, RuleChange, ServerMessage } from '@metaville/shared';
import { bringUpToDate, createWorld, hashState } from '@metaville/sim';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { fakeDeepSeek, type Fake } from '../../minds/test/fake';
import { BillingStore, History, Store, startServer, type RunningServer, unpack } from '../src/index';

const PASSWORD = 'correct horse', KEY = 'sk-very-secret-key';
let fake: Fake, open: RunningServer[], sockets: WebSocket[];
beforeEach(async () => { fake = await fakeDeepSeek(); fake.reply({ text: JSON.stringify({ thought: 'Hm.', actions: [{ type: 'wait', ticks: 3000 }] }) }); open = []; sockets = []; });
afterEach(async () => { for (const w of sockets) w.terminate(); for (const s of open) await s.close(); await fake.close(); });
const until = (ok: () => unknown) => vi.waitFor(async () => { if (!await ok()) throw new Error('not yet'); }, { timeout: 10_000, interval: 40 });

async function start(o: { minds?: boolean; path?: string; cap?: number; said?: string[]; password?: string | null } = {}) {
  const path = o.path ?? join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), billing = `${path}.billing`;
  const s = await startServer({ port: 0, dbPath: path, seed: 1, residents: 10, say: l => o.said?.push(l), ...(o.password === null ? {} : { admin: { password: PASSWORD } }), ...(o.minds ? { minds: { key: KEY, url: fake.url, cap: o.cap ?? 1, billing } } : {}) });
  open.push(s); const base = `http://127.0.0.1:${s.port}`; let cookie = '';
  const call = async (method: string, what: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(`${base}/admin/api/${what}`, { method, headers: { origin: base, 'content-type': 'application/json', cookie, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]!; return { status: r.status, set, json: await r.json().catch(() => null) as any };
  };
  const post = (what: string, body: unknown = {}) => call('POST', what, body), login = () => post('login', { password: PASSWORD }), status = async () => (await call('GET', 'status')).json;
  const stop = async () => { await s.close(); open = open.filter(x => x !== s); };
  const watch = async () => { const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`), got: ServerMessage[] = []; sockets.push(ws); ws.on('message', (m, b) => got.push(unpack(m, b))); await new Promise(r => ws.once('open', r)); return { ws, got }; };
  return { s, path, billing, base, call, post, login, status, stop, watch };
}
const announce = (title: string, changes: RuleChange[]): Input => ({ kind: 'announce_law', title, reason: 'R', prediction: 'P', changes });
/** A saved world in which these laws were enacted one after the other. */
async function lawful(...laws: RuleChange[][]) {
  const path = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), { LawKeeper, WorldLoop } = await import('../src/index');
  const store = new Store(path), history = new History(store), s = createWorld(1, 10), loop = new WorldLoop(s, store); loop.keep(new LawKeeper({ history, submit: i => loop.submit(i), trial: async () => ({ ok: true, without: [], with: [] }) }));
  for (const [i, c] of laws.entries()) { loop.submit(announce(`Law ${i + 1}`, c)); loop.step(); for (const l of Object.values(s.laws)) l.effectTick = s.tick + 5; store.saveSnapshot(s); for (let k = 0; k < 6; k++) { loop.step(); await new Promise(r => setImmediate(r)); } }
  expect(history.laws(9).every(p => p.outcome === 'enacted')).toBe(true); loop.stop(); store.close(); return { path, ids: idsIn(path) };
}
const idsIn = (path: string): string[] => { const st = new Store(path), ids = new History(st).laws(9).map(p => p.law.id); st.close(); return ids; };
const GROW: RuleChange[] = [{ in: 'values', key: 'nature.growth', to: 2 }];

test('nothing under /admin/api works without the password, or from another site', async () => {
  const t = await start();
  for (const [m, w] of [['GET', 'status'], ['POST', 'pause'], ['POST', 'rewind'], ['POST', 'cap'], ['POST', 'repeal'], ['POST', 'withdraw'], ['POST', 'resume']] as const) expect((await t.call(m, w, m === 'POST' ? {} : undefined)).status, w).toBe(401);
  expect((await t.post('login', { password: 'wrong' })).status).toBe(401); expect((await t.post('login', { password: 5 })).status).toBe(400);
  const ok = await t.login(); expect(ok.status).toBe(200); expect(ok.set).toMatch(/HttpOnly/); expect(ok.set).toMatch(/SameSite=Strict/); expect(ok.set).toMatch(/Max-Age=43200/);
  for (const origin of ['https://evil.example', 'null', '']) expect((await t.call('POST', 'pause', {}, { origin })).status, origin).toBe(403);
  expect((await t.call('POST', 'login', { password: PASSWORD }, { origin: 'https://evil.example' })).status).toBe(403);
  expect((await t.status()).paused).toBe(false); expect((await t.call('GET', 'nothing')).status).toBe(404); expect((await t.call('GET', 'pause')).status).toBe(405);
  expect((await t.call('GET', 'status', undefined, { cookie: 'owner=guess' })).status).toBe(401);
  const big = await fetch(`${t.base}/admin/api/login`, { method: 'POST', headers: { origin: t.base }, body: 'x'.repeat(200_000) }).then(r => r.status, () => 413); expect(big).toBe(413);
});
test('guessing is slowed down', async () => {
  const t = await start(); for (let i = 0; i < 5; i++) expect((await t.post('login', { password: `no${i}` })).status).toBe(401);
  expect((await t.login()).status).toBe(429); const now = Date.now(); const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 61_000); expect((await t.login()).status).toBe(200); clock.mockRestore();
});
test('without a password in the settings a random one is made for this run', async () => {
  const said: string[] = [], t = await start({ said, password: null }), word = /password.*: (\S+)$/m.exec(said.join('\n'))![1]!; expect(word.length).toBeGreaterThan(11);
  expect((await t.post('login', { password: word })).status).toBe(200); expect(JSON.stringify(await t.status())).not.toContain(word);
});
test('pausing stops ticks and AI calls, resuming carries on, and a pause outlives a restart', async () => {
  const t = await start({ minds: true }); await t.login(); await until(() => fake.bodies.length === 10); await t.post('pause'); const at = t.s.tick(), asked = fake.bodies.length;
  await new Promise(r => setTimeout(r, 700)); expect(t.s.tick()).toBe(at); expect(fake.bodies).toHaveLength(asked); expect((await t.status()).paused).toBe(true);
  await t.stop(); const u = await start({ minds: true, path: t.path }); await new Promise(r => setTimeout(r, 500)); expect(u.s.tick()).toBe(at); await u.login(); await u.post('resume'); await until(() => u.s.tick() > at + 2);
});
test('paused viewers stay connected and are told', async () => {
  const t = await start(), { got } = await t.watch(); await t.login(); await t.post('pause'); await until(() => got.filter(m => m.t === 'paused' && m.paused).length >= 2);
  const late = await t.watch(); await until(() => late.got.some(m => m.t === 'paused' && m.paused)); await t.post('resume'); await until(() => got.some(m => m.t === 'paused' && !m.paused));
});
test('repeal puts the rules back and keeps what happened', async () => {
  const { path, ids } = await lawful(GROW), t = await start({ path }), { got } = await t.watch(); await t.login(); expect((await t.status()).past[0]).toMatchObject({ id: ids[0], outcome: 'enacted' });
  expect((await t.post('repeal', { lawId: ids[0] })).status).toBe(200); await until(async () => (await t.status()).past[0].outcome === 'repealed'); await until(() => got.some(m => m.t === 'events' && m.events.some(e => e.type === 'law_repealed')));
  expect((await t.post('repeal', { lawId: ids[0] })).status).toBe(409); const tick = t.s.tick(); await t.stop(); const s = new Store(path).restore()!; expect(s.rules.values['nature.growth']).toBe(1); expect(s.tick).toBeGreaterThanOrEqual(tick);
});
test('two repeals while paused both hold', async () => {
  const { path, ids } = await lawful(GROW, [{ in: 'values', key: 'food.spoil_days', to: 5 }]), t = await start({ path }); await t.login(); await t.post('pause'); for (const lawId of ids) expect((await t.post('repeal', { lawId })).status).toBe(200);
  await t.post('resume'); await until(async () => (await t.status()).past.every((p: any) => p.outcome === 'repealed')); await t.stop(); expect(new Store(path).restore()!.rules.values).toMatchObject({ 'nature.growth': 1, 'food.spoil_days': 0 });
});
test('repeal explains why it cannot', async () => {
  const node = { in: 'nodes' as const, key: 'reeds', to: { item: 'berries', max: 5, regrowPerDay: 1, ticks: 100, skill: 'foraging', tool: null } };
  const { path, ids } = await lawful(GROW, [{ in: 'values', key: 'nature.growth', to: 3 }], [node]); const st = new Store(path), s = st.restore()!; s.nodes.n9999 = { id: 'n9999', kind: 'reeds', pos: { x: 3, y: 3 }, amount: 1, ownerId: null }; st.saveSnapshot(s); st.close();
  const t = await start({ path }); await t.login(); const a = await t.post('repeal', { lawId: ids[0] }), b = await t.post('repeal', { lawId: ids[2] });
  expect([a.status, b.status]).toEqual([409, 409]); expect(a.json.error).toContain('Law 2'); expect(b.json.error).toContain('reeds'); expect((await t.post('repeal', { lawId: 'l0' })).status).toBe(404);
});
test('a pending law can be withdrawn by the owner', async () => {
  const t = await start(); t.s.submit(announce('Grow', GROW)); await t.login(); await until(async () => (await t.status()).pending.length === 1); await t.post('withdraw', { lawId: (await t.status()).pending[0].id });
  await until(async () => (await t.status()).pending.length === 0); expect((await t.status()).past[0]).toMatchObject({ title: 'Grow', outcome: 'withdrawn' });
});

test('rewind brings back the chosen time, keeps a copy, and keeps the money spent', async () => {
  const t = await start({ minds: true }), { got } = await t.watch(); await t.login(); await until(() => t.s.tick() > 18_010); const to = 18_005, spent = (await t.status()).spending.today; expect(spent).toBeGreaterThan(0);
  t.s.submit(announce('Later', GROW)); await until(async () => (await t.status()).pending.length === 1);
  expect((await t.post('rewind', { tick: to, confirm: 'yes' })).status).toBe(400); expect((await t.post('rewind', { tick: 5, confirm: 'rewind' })).status).toBe(400); expect((await t.post('rewind', { tick: 1e9, confirm: 'rewind' })).status).toBe(400); expect((await t.status()).paused).toBe(false);
  const from = got.length; expect((await t.post('rewind', { tick: to, confirm: 'rewind' })).status).toBe(200);
  const now = await t.status(); expect(now).toMatchObject({ tick: to, paused: true, pending: [] }); expect(now.spending.today).toBeGreaterThanOrEqual(spent);
  await until(() => got.slice(from).some(m => m.t === 'world' && m.tick === to)); expect(got.slice(from).filter(m => m.t === 'laws').at(-1)).toMatchObject({ laws: [] });
  expect(readdirSync(join(t.path, '..')).some(f => f.endsWith('.backup'))).toBe(true); await new Promise(r => setTimeout(r, 400)); expect(t.s.tick()).toBe(to);
  await t.post('resume'); await until(() => t.s.tick() > to + 5); const at = t.s.tick(); await t.stop(); const st = new Store(t.path), back = st.restore()!; expect(back.tick).toBeGreaterThanOrEqual(at); expect(st.recentEvents(999).filter(e => e.type === 'law_announced')).toEqual([]);
});
test('a rewound world is exactly the world of that moment', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), { WorldLoop } = await import('../src/index'), store = new Store(path), s = createWorld(1, 10), loop = new WorldLoop(s, store); let then = ''; bringUpToDate(s); // as the server does when it opens a town
  const id = Object.keys(s.characters)[0]!; for (let i = 0; i < 6500; i++) { if (i === 3200) loop.submit({ kind: 'set_driver', characterId: id, driver: 'human' }); loop.step(); if (s.tick === 21_777) then = hashState(s); }
  const world = store.worldId(); expect(hashState(store.rewind(21_777, `${path}.copy`))).toBe(then); expect(hashState(new Store(path).restore()!)).toBe(then); expect(store.worldId()).not.toBe(world); expect(new Store(`${path}.copy`).restore()!.tick).toBe(s.tick);
  expect(store.recentEvents(1e5).every(e => e.tick <= 21_777)).toBe(true);
});
test('answers from before a rewind and plans still waiting are ignored', async () => {
  fake.reply({ hang: true }); const t = await start({ minds: true }); await t.login(); await until(() => t.s.tick() > 18_010 && fake.bodies.length >= 10); await t.post('pause');
  t.s.submit(announce('Old', GROW)); await t.post('rewind', { tick: 18_002, confirm: 'rewind' }); await t.post('resume'); await until(() => t.s.tick() > 18_010); expect((await t.status()).pending).toEqual([]);
});
test('a new cap holds at once and after a restart, until the setting itself is changed', async () => {
  const t = await start({ minds: true, cap: 1 }); await t.login(); await until(() => fake.bodies.length === 10); for (const dollars of [0, -1, 'x', 1e9]) expect((await t.post('cap', { dollars })).status).toBe(400);
  expect((await t.post('cap', { dollars: 0.5 })).status).toBe(200); expect((await t.status()).spending.cap).toBe(0.5); await t.stop();
  const u = await start({ minds: true, cap: 1, path: t.path }); await u.login(); expect((await u.status()).spending.cap).toBe(0.5); await u.stop();
  const v = await start({ minds: true, cap: 2, path: t.path }); await v.login(); expect((await v.status()).spending.cap).toBe(2); expect(new BillingStore(t.billing).spent('town', new Date().toISOString().slice(0, 10))).toBeGreaterThan(0);
  const w = await start(); await w.login(); expect((await w.post('cap', { dollars: 1 })).status).toBe(409); expect((await w.status()).spending).toBeNull();
});
test('the page never shows the key', async () => { const t = await start({ minds: true }); await t.login(); expect(JSON.stringify(await t.status())).not.toContain(KEY); });

test('after a rewind without minds, people still live by habit', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), st = new Store(path), s = createWorld(1, 10); for (const c of Object.values(s.characters)) c.driver = 'ai'; st.saveSnapshot(s); st.close();
  const t = await start({ path }); await t.login(); await until(() => t.s.tick() > 18_004); await t.post('rewind', { tick: 18_000, confirm: 'rewind' }); await t.post('resume'); await until(() => t.s.tick() > 18_004); expect((await t.status()).thinking).toBe(0);
});
test('a law in force can always be repealed, however many were refused since', async () => {
  const { path, ids } = await lawful(GROW), st = new Store(path), h = new History(st), old = h.laws(1)[0]!; for (let i = 0; i < 45; i++) h.record({ ...old, law: { ...old.law, id: `r${i}` }, outcome: 'refused' }); st.close();
  const t = await start({ path }); await t.login(); const { past } = await t.status(); expect(past.filter((p: any) => p.outcome === 'enacted').map((p: any) => p.id)).toEqual(ids); expect(past).toHaveLength(21);
});
test('what the owner asked for while paused survives a restart, is shown, and happens once', async () => {
  const { path, ids } = await lawful(GROW), t = await start({ path }); await t.login(); t.s.submit(announce('Later', [{ in: 'values', key: 'food.spoil_days', to: 5 }])); await until(async () => (await t.status()).pending.length === 1); await t.post('pause');
  const lawId = (await t.status()).pending[0].id; await t.post('withdraw', { lawId }); await t.post('repeal', { lawId: ids[0] }); expect((await t.status()).waiting).toEqual([lawId, ids[0]]); expect((await t.post('repeal', { lawId: ids[0] })).status).toBe(409); await t.stop();
  const u = await start({ path }); await u.login(); expect((await u.status()).waiting).toEqual([lawId, ids[0]]); await u.post('resume'); await until(async () => (await u.status()).waiting.length === 0); await until(async () => (await u.status()).pending.length === 0); const at = u.s.tick(); await until(() => u.s.tick() > at + 6); await u.stop();
  const st = new Store(path); expect(st.restore()!.rules.values['nature.growth']).toBe(1); expect(st.recentEvents(999).filter(e => e.type === 'law_repealed')).toHaveLength(1); expect(st.waiting()).toEqual([]);
  const v = await start({ path }); await v.login(); await v.post('pause'); expect((await v.status()).waiting).toEqual([]);
});
test('a rewind also forgets what the owner had asked for', async () => {
  const t = await start(); await t.login(); t.s.submit(announce('Later', GROW)); await until(async () => (await t.status()).pending.length === 1); await t.post('pause'); await t.post('withdraw', { lawId: (await t.status()).pending[0].id }); await t.post('rewind', { tick: 18_001, confirm: 'rewind' }); expect((await t.status()).waiting).toEqual([]);
});
test('the page can be opened from another device at the address the owner set', async () => {
  const { adminFrom } = await import('../src/index'); expect(adminFrom({ METAVILLE_ORIGIN: 'http://192.168.1.5:8797/' })).toEqual({ origin: 'http://192.168.1.5:8797' }); expect(() => adminFrom({ METAVILLE_ORIGIN: 'my house' })).toThrow('METAVILLE_ORIGIN');
});
