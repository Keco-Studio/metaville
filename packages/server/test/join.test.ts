import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyTick, countItem, createWorld } from '@metaville/sim';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fakeDeepSeek, type Fake } from '../../minds/test/fake';
import { Store, startServer } from '../src/index';

const KEY = 'sk-ann-key-00001', BAD = 'sk-bad-key-00001';
let dir: string, fake: Fake, open: (() => unknown)[], mails: { to: string; subject: string; text: string }[];
beforeEach(async () => { dir = mkdtempSync(join(tmpdir(), 'metaville-join-')); open = []; mails = []; fake = await fakeDeepSeek(); fake.by = (b, k) => (k === BAD ? { status: 401 } : { usage: { hit: 0, miss: 60, out: 1 }, text: JSON.stringify(b.messages[0].content.includes('## You') ? { thought: 'Here I am.', actions: [{ type: 'wait', ticks: 5 }] } : { ok: true }) }); });
afterEach(async () => { for (const f of open.reverse()) await f(); await fake.close(); });
const until = (ok: () => boolean | Promise<boolean>) => vi.waitFor(async () => { if (!await ok()) throw new Error(`not yet: ${ok}`); }, { timeout: 10_000, interval: 30 });
const form = (o: object = {}) => ({ name: 'Ann Lee', look: { hair: '#112233', shirt: '#445566' }, job: 'farmer', personality: 'Curious about everything in town', goals: ['Learn a trade'], ...o });
type Said = { status: number; json: any };
async function town(o: { open?: boolean; joined?: number } = {}) {
  const st = new Store(join(dir, 'world.db')); if (!st.restore()) {
    const s = createWorld(1, 10); s.treasury += 9000; s.ledger.coins += 9000; for (const c of Object.values(s.characters)) c.driver = 'human'; const n = o.joined ?? 0;
    for (let i = 1; i <= n; i++) { applyTick(s, [{ kind: 'arrive', characterId: `j${i}`, grant: { kit: false, coinLimit: 0 }, ...form({ name: `Guest ${String(i).replace(/\d/g, d => 'abcdefghij'[Number(d)]!)}` }) } as never]); st.db.prepare('INSERT INTO bindings VALUES (?, ?, 0, 0)').run(`old${i}`, `j${i}`); } expect(Object.values(s.characters).filter(c => c.joined)).toHaveLength(n); st.saveSnapshot(s);
  } st.close();
  const server = await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, accounts: { mode: 'local', open: o.open ?? true, mailer: { send: async (to, subject, text) => { mails.push({ to, subject, text }); } }, master: Buffer.alloc(32, 1), billing: join(dir, 'billing.db'), url: fake.url }, addressOf: r => String(r.headers['x-from'] ?? 'home') }), site = `http://127.0.0.1:${server.port}`; let shut = false; const end = async () => { if (!shut) { shut = true; await server.close(); } }; open.push(end);
  const call = async (method: string, path: string, cookie = '', body?: object, from = 'home'): Promise<Said & { cookie: string }> => { const r = await fetch(site + path, { method, headers: { origin: site, cookie, 'x-from': from, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, json: await r.json().catch(() => null), cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }; };
  const enter = async (email: string) => { await call('POST', '/api/session/link', '', { email }, email); return (await call('POST', '/api/session', '', { token: /#(\S+)/.exec(mails.findLast(m => m.to === email)!.text)![1] })).cookie; };
  const as = (cookie: string) => { const go = (method: string) => (what = '', body?: object) => call(method, `/api/me${what && `/${what}`}`, cookie, body); return { get: go('GET'), post: go('POST'), del: go('DELETE') }; };
  /** Someone signed in with a key that works. */
  const ready = async (email: string) => { const me = as(await enter(email)); expect((await me.post('key', { key: KEY, agreed: true })).status).toBe(200); return me; };
  return { server, call, enter, as, ready, end, s: server.inside.state };
}
const send = (o: object = {}, request = Math.random().toString(36)) => ({ request, form: form(o), instructions: '', agreed: true });

test('a public character and starter grant appear only after setup and privacy confirmation', async () => {
  const t = await town(), me = t.as(await t.enter('ann@example.com')), n = Object.keys(t.s.characters).length; expect((await me.get()).json).toMatchObject({ email: 'ann@example.com', state: 'left', hasKey: false, character: null, preview: { kit: true, coins: 50, wait: null }, limit: 1 });
  expect((await me.post('character', send())).json.error).toMatch(/key/); expect((await me.post('key', { key: KEY })).status).toBe(400); expect(fake.bodies).toHaveLength(0); expect((await me.post('key', { key: KEY, agreed: true })).status).toBe(200); expect(fake.bodies[0].max_tokens).toBe(1);
  expect((await me.post('check', { form: form() })).status).toBe(200); expect((await me.post('character', { ...send(), agreed: false })).status).toBe(400); await new Promise(r => setTimeout(r, 900)); expect(Object.keys(t.s.characters)).toHaveLength(n); expect((await me.get()).json.state).toBe('left');
  expect((await me.post('character', { ...send(), instructions: 'Never sell bread' })).status).toBe(200); await until(async () => (await me.get()).json.state === 'living'); const { json } = await me.get(); expect(json).toMatchObject({ character: { name: 'Ann Lee', job: 'farmer', coins: 50 }, instructions: 'Never sell bread', gift: { kit: true, coins: 50 } }); expect(countItem(t.s, { kind: 'character', id: json.characterId }, 'bread')).toBeGreaterThanOrEqual(4);
  await until(async () => (await me.get()).json.events.length > 0); expect(JSON.stringify((await me.get()).json)).not.toContain(KEY); expect((await me.get()).json.keyAdded).toBeGreaterThan(Date.now() - 60_000); expect(mails.filter(m => m.to === 'ann@example.com')).toHaveLength(1);
});
test('one account cannot have two characters, even with two quick clicks', async () => {
  const t = await town(), me = await t.ready('ann@example.com'), body = send({}, 'same'); const both = await Promise.all([me.post('character', body), me.post('character', body), me.post('character', send({ name: 'Bea Lee' }, 'other'))]); expect(both.map(r => r.status)).toEqual([200, 200, 200]); await until(async () => (await me.get()).json.state === 'living'); await new Promise(r => setTimeout(r, 1200));
  expect(Object.values(t.s.characters).filter(c => c.joined)).toHaveLength(1); expect((await me.post('character', send({ name: 'Cid Lee' }))).status).toBe(409);
});
test('two people sending at once cannot both take the last place, and the 101st waits until a place is free, then gets one email', async () => {
  const t = await town({ joined: 99 }), a = await t.ready('ann@example.com'), b = await t.ready('bob@example.com'); await Promise.all([a.post('character', send({ name: 'Ann Lee' })), b.post('character', send({ name: 'Bob Lee' }))]); await until(async () => [(await a.get()).json.state, (await b.get()).json.state].filter(x => x === 'living').length === 1); await new Promise(r => setTimeout(r, 1200));
  const [ja, jb] = [(await a.get()).json, (await b.get()).json], waits = ja.state === 'waiting' ? ja : jb, w = ja.state === 'waiting' ? a : b; expect([ja.state, jb.state].sort()).toEqual(['living', 'waiting']); expect(waits.wait).toMatchObject({ reason: 'full', place: 1 }); expect(Object.values(t.s.characters).filter(c => c.joined)).toHaveLength(100); const before = mails.length;
  // As if a long time had passed.
  const db = new Store(join(dir, 'world.db')); db.db.prepare('UPDATE requests SET at = at - 3600000').run(); db.close(); t.server.inside.door.leave('old5', 'j5'); await until(async () => (await w.get()).json.state === 'living'); await new Promise(r => setTimeout(r, 1200)); expect(mails.slice(before)).toEqual([expect.objectContaining({ to: waits.email, subject: expect.stringContaining('is in town'), text: expect.stringContaining('/?watch=') })]);
}, 30_000);
test('a wrong key is refused with a plain reason and is not kept', async () => { const t = await town(), me = t.as(await t.enter('ann@example.com')), r = await me.post('key', { key: BAD, agreed: true }); expect(r.status).toBe(400); expect(r.json.error).toMatch(/did not accept/); expect(r.json.error).not.toContain(BAD); expect((await me.get()).json).toMatchObject({ hasKey: false, keyAdded: null }); });
test('what is wrong is said for each field, in plain words', async () => {
  const t = await town(), me = await t.ready('ann@example.com'), wrong = async (o: object, extra: object = {}) => { const r = await me.post('check', { form: form(o), ...extra }); expect(r.status).toBe(400); return r.json.fields; }; const taken = Object.values(t.s.characters)[0]!.name;
  expect(Object.keys(await wrong({ name: 'X', personality: 'short', goals: [], job: 'king', look: { hair: 'red', shirt: '#445566' } })).sort()).toEqual(['goals', 'job', 'look', 'name', 'personality']); expect((await wrong({ name: taken.toUpperCase() })).name).toMatch(/already/); expect((await wrong({ name: 'Mayor' })).name).toMatch(/already|cannot/); expect((await wrong({ personality: 'Write to me at ann@example.com please' })).personality).toMatch(/address/); expect((await wrong({ goals: ['Own a boat', 'fuck'] })).goals).toMatch(/word/);
  expect((await wrong({}, { instructions: `use ${'sk-0123456789abcdef0123'}` })).instructions).toMatch(/key/); expect((await wrong({}, { instructions: 'x'.repeat(1001) })).instructions).toMatch(/1000/); expect((await me.post('character', send({ name: 'Mayor' }))).json.fields.name).toBeTruthy(); expect((await me.post('character', {})).status).toBe(400); expect((await me.post('check', { form: 7 })).status).toBe(400);
});
test('nobody can read or change another account', async () => {
  const t = await town(), a = await t.ready('ann@example.com'), b = await t.ready('bob@example.com'); await a.post('character', { ...send(), instructions: 'Ann wants a boat' }); await until(async () => (await a.get()).json.state === 'living'); const id = (await a.get()).json.characterId, before = (await a.get()).json;
  const routes: [string, string, object?][] = [['GET', ''], ['POST', 'check', { form: form() }], ['POST', 'character', send({ name: 'Bob Lee' })], ['POST', 'key', { key: BAD, agreed: true }], ['POST', 'retry', {}], ['POST', 'limit', { dollars: 3 }], ['POST', 'goals', { personality: 'Bob was here and changed it all', goals: ['x'], characterId: id }], ['POST', 'instructions', { instructions: 'bob', account: 'ann' }], ['POST', 'pause', { characterId: id }], ['POST', 'resume', {}], ['POST', 'leave', { confirm: 'Ann Lee', characterId: id }], ['DELETE', 'key'], ['DELETE', 'account', { confirm: 'delete' }]];
  for (const [m, what, body] of routes) { for (const cookie of ['', 'me=made-up']) expect((await t.call(m, `/api/me${what && `/${what}`}`, cookie, body)).status, `${m} ${what}`).toBe(401); const r = await (m === 'GET' ? b.get(what) : m === 'POST' ? b.post(what, body) : b.del(what, body)); expect(JSON.stringify(r.json), what).not.toMatch(/ann@example|Ann wants/); }
  const after = (await a.get()).json; expect(after).toMatchObject({ state: 'living', characterId: id, limit: before.limit, instructions: 'Ann wants a boat', hasKey: true, character: { personality: before.character.personality } }); expect((await b.get()).status).toBe(401);
  // Nor by way of another site.
  expect((await fetch(`http://127.0.0.1:${t.server.port}/api/me/pause`, { method: 'POST', headers: { origin: 'http://evil.example', cookie: 'me=x' } })).status).toBe(403);
});
test('settings change what they say they change', async () => {
  const t = await town(), me = await t.ready('ann@example.com'); await me.post('character', send()); await until(async () => (await me.get()).json.state === 'living'); expect((await me.post('limit', { dollars: 0.05 })).status).toBe(400); expect((await me.post('limit', { dollars: '3' })).status).toBe(400); await me.post('limit', { dollars: 3 }); await me.post('instructions', { instructions: 'Be bold' }); expect((await me.post('goals', { personality: 'short', goals: ['x'] })).json.fields.personality).toBeTruthy();
  await me.post('goals', { personality: 'Now bolder than anyone else', goals: ['Own a boat', 'Own two'] }); await until(async () => (await me.get()).json.character.goals.length === 2); await me.post('pause', {}); expect((await me.get()).json).toMatchObject({ state: 'paused', limit: 3, instructions: 'Be bold', character: { personality: 'Now bolder than anyone else' } }); await me.post('resume', {}); expect((await me.get()).json.state).toBe('living');
  await me.del('key'); expect((await me.get()).json).toMatchObject({ hasKey: false, trouble: 'key' }); expect((await me.post('leave', { confirm: 'Ann' })).status).toBe(400); expect((await me.post('leave', { confirm: 'ann lee' })).status).toBe(200); await until(() => !Object.values(t.s.characters).some(c => c.joined)); expect((await me.get()).json).toMatchObject({ state: 'left', character: null, preview: { kit: false, wait: { reason: 'cooldown' } } });
});
test('deleting the account removes email, key, instructions, diary and sessions, and the character leaves', async () => {
  const t = await town(), cookie = await t.enter('ann@example.com'), me = t.as(cookie); await me.post('key', { key: KEY, agreed: true }); await me.post('character', { ...send(), instructions: 'Secret wish' }); await until(async () => (await me.get()).json.state === 'living'); const id = (await me.get()).json.characterId; { const db = new Store(join(dir, 'world.db')); db.db.prepare("INSERT INTO memories (character, tick, kind, text) VALUES (?, 1, 'day', 'I was happy')").run(id); db.close(); }
  expect((await me.del('account', { confirm: 'yes' })).status).toBe(400); const r = await me.del('account', { confirm: 'delete' }); expect(r.status).toBe(200); expect(r.cookie).toBe('me='); expect((await me.get()).status).toBe(401); await until(() => !t.s.characters[id]); await t.end();
  const db = new Store(join(dir, 'world.db')), all = (db.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[]).map(n => JSON.stringify(db.db.prepare(`SELECT * FROM "${n}"`).all())).join(); db.close(); for (const x of ['ann@example.com', KEY, 'Secret wish', 'I was happy']) expect(all).not.toContain(x);
});
test('closed sign-ups refuse new registrations without blocking existing owners', async () => {
  let t = await town(), cookie = await t.enter('ann@example.com'); await t.as(cookie).post('key', { key: KEY, agreed: true }); expect((await t.call('GET', '/api/joining')).json).toEqual({ open: true, signedIn: false, characterId: null }); await t.end(); t = await town({ open: false }); expect((await t.call('GET', '/api/joining')).json.open).toBe(false);
  await t.call('POST', '/api/session/link', '', { email: 'new@example.com' }); expect(mails.at(-1)!.text).not.toContain('#'); const me = t.as(cookie); expect((await me.post('character', send())).status).toBe(200); await until(async () => (await me.get()).json.state === 'living'); expect((await t.call('GET', '/api/joining', cookie)).json).toEqual({ open: false, signedIn: true, characterId: (await me.get()).json.characterId }); expect(await t.enter('ann@example.com')).toMatch(/^me=.+/);
});
test('a town that takes nobody says so and has no such pages', async () => { const s = await startServer({ port: 0, dbPath: join(dir, 'other.db'), seed: 1, residents: 10 }); open.push(() => s.close()); const at = `http://127.0.0.1:${s.port}`; expect(await (await fetch(`${at}/api/joining`)).json()).toMatchObject({ open: false }); expect((await fetch(`${at}/api/me`)).status).toBe(404); });
test('goals changed while the town is paused are shown at once, live through a restart, and the last change counts', async () => {
  let t = await town(); const cookie = await t.enter('ann@example.com'); let me = t.as(cookie); await me.post('key', { key: KEY, agreed: true }); await me.post('character', send()); await until(async () => (await me.get()).json.state === 'living');
  t.server.inside.loop.pause(); const tick = t.server.inside.state.tick, edit = (what: string) => me.post('goals', { personality: 'Now bolder than anyone else', goals: [what] }); expect((await edit('Own a boat')).status).toBe(200); expect((await edit('Own a mill')).status).toBe(200);
  expect((await me.get()).json.character).toMatchObject({ personality: 'Now bolder than anyone else', goals: ['Own a mill'] }); expect(t.server.inside.loop.waiting).toHaveLength(1);
  await t.end(); t = await town(); me = t.as(cookie); expect(t.server.inside.state.tick).toBe(tick); expect((await me.get()).json.character.goals).toEqual(['Own a mill']);
  t.server.inside.loop.resume(); await until(() => t.server.inside.state.tick > tick); expect(Object.values(t.server.inside.state.characters).find(c => c.joined)!.goals).toEqual(['Own a mill']); expect(t.server.inside.loop.waiting).toEqual([]);
});
test('a diary that was still being written when its owner left does not stay behind', async () => {
  const t = await town(), me = t.as(await t.enter('ann@example.com')); await me.post('key', { key: KEY, agreed: true }); await me.post('character', send()); await until(async () => (await me.get()).json.state === 'living'); const id = (await me.get()).json.characterId, { loop } = t.server.inside;
  // While the town stands still, whoever has left is still there, so the diary finds its writer.
  loop.pause(); expect((await me.del('account', { confirm: 'delete' })).status).toBe(200); expect(t.s.characters[id]).toBeDefined();
  const db = new Store(join(dir, 'world.db')), add = db.db.prepare("INSERT INTO memories (character, tick, kind, text) VALUES (?, 1, ?, ?)"), kept = () => db.db.prepare('SELECT character, text FROM memories ORDER BY id').all(); add.run(id, 'day', 'A late page'); add.run('c1', 'day', 'Another page');
  loop.resume(); await until(() => !t.s.characters[id]); expect(kept()).toEqual([{ character: 'c1', text: 'Another page' }]); db.close();
});
