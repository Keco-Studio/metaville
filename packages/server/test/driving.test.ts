import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClientMessage, ServerMessage } from '@metaville/shared';
import { createWorld } from '@metaville/sim';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { fakeDeepSeek, type Fake } from '../../minds/test/fake';
import { Store, startServer, unpack } from '../src/index';

let dir: string, fake: Fake, open: (() => unknown)[];
beforeEach(async () => { dir = mkdtempSync(join(tmpdir(), 'metaville-drive-')); fake = await fakeDeepSeek(); open = []; });
afterEach(async () => { for (const f of open.reverse()) await f(); await fake.close(); });
const until = (ok: () => boolean | Promise<boolean>) => vi.waitFor(async () => { if (!await ok()) throw new Error(`not yet: ${ok}`); }, { timeout: 10_000, interval: 20 });

/** The whole program, with Ann's character j1 in town. */
async function town() {
  const s = createWorld(1, 10); s.treasury += 900; s.ledger.coins += 900; for (const c of Object.values(s.characters)) c.driver = 'human'; const st = new Store(join(dir, 'world.db')); st.saveSnapshot(s); st.close();
  fake.by = b => ({ usage: { hit: 0, miss: 90, out: 9 }, text: JSON.stringify(b.messages[0].content.includes('## You') ? { thought: 'My own quiet thought.', actions: [{ type: 'wait', ticks: 5 }] } : { ok: true }) });
  const mails: string[] = [], start = () => startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, admin: { password: 'pw' }, accounts: { mode: 'local', open: true, mailer: { send: async (_, __, text) => { mails.push(text); } }, master: Buffer.alloc(32, 1), billing: join(dir, 'billing.db'), url: fake.url } });
  let server = await start(), shut = false; const end = async () => { if (!shut) { shut = true; await server.close(); } }; open.push(end); const site = () => `http://127.0.0.1:${server.port}`, call = (method: string, path: string, body?: object, cookie = '') => fetch(site() + path, { method, headers: { 'content-type': 'application/json', origin: site(), cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
  await call('POST', '/api/session/link', { email: 'ann@example.com' }); const me = (await call('POST', '/api/session', { token: /#(\S+)/.exec(mails[0]!)![1] })).headers.get('set-cookie')!.split(';')[0]!, ann = server.inside.sessions.accountFor(me)!; await server.inside.players!.saveKey(ann.id, 'sk-ann-key-1234');
  server.inside.door.ask({ account: ann.id, email: ann.email, from: 'x', request: 'r', form: { name: 'Ann Lee', look: { hair: '#112233', shirt: '#445566' }, personality: 'Curious about everything', goals: ['Learn'], job: 'farmer' } }); await until(() => server.inside.door.status(ann.id).state === 'living'); expect(server.inside.door.characterOf(ann.id)).toBe('j1');
  const line = async (cookie = me, origin = site()) => { const ws = new WebSocket(`${site().replace('http', 'ws')}/ws`, { headers: { cookie, origin } }), got: ServerMessage[] = []; ws.on('message', (m, b) => got.push(unpack(m, b))); await new Promise(r => ws.once('open', r)); open.push(() => ws.terminate()); return { ws, got, send: (m: ClientMessage | object) => ws.send(JSON.stringify(m)), last: () => got.findLast(m => m.t === 'control') as Extract<ServerMessage, { t: 'control' }> | undefined }; };
  const owner = async () => (await call('POST', '/admin/api/login', { password: 'pw' })).headers.get('set-cookie')!.split(';')[0]!, who = () => server.inside.state.characters.j1;
  return { get server() { return server; }, call, me, ann, line, owner, who, end, again: async () => { await server.close(); server = await start(); } };
}

const ways: Record<string, (t: Awaited<ReturnType<typeof town>>) => Promise<unknown>> = {
  logout: t => t.call('DELETE', '/api/session', undefined, t.me), suspension: async t => t.server.inside.sessions.suspend(t.ann.id, true), deletion: t => t.call('DELETE', '/api/me/account', { confirm: 'delete' }, t.me), leave: t => t.call('POST', '/api/me/leave', { confirm: 'Ann Lee' }, t.me), pause: t => t.call('POST', '/api/me/pause', {}, t.me),
  rewind: async t => { const o = await t.owner(); expect((await t.call('POST', '/admin/api/rewind', { tick: t.server.tick(), confirm: 'rewind' }, o)).status).toBe(200); await t.call('POST', '/admin/api/resume', {}, o); },
};
test.each(Object.keys(ways))('control ends at once during %s, with an action already on its way and the connection up or down', async how => {
  for (const state of ['up', 'down', 'still']) {
    dir = mkdtempSync(join(tmpdir(), 'metaville-drive-')); const t = await town(), a = await t.line(); a.send({ t: 'take' }); await until(() => t.who()?.driver === 'human'); const { lease } = a.last()!, bread = t.who()!.items.find(k => k.item === 'bread')!.qty;
    if (state === 'still') await t.call('POST', '/admin/api/pause', {}, await t.owner()); if (state === 'down') { a.ws.terminate(); await new Promise(r => setTimeout(r, 60)); } else a.send({ t: 'act', action: { type: 'eat', item: 'bread' } });
    await ways[how]!(t); if (state !== 'down') await until(() => a.last()?.state === 'ended'); if (state === 'still') await t.call('POST', '/admin/api/resume', {}, await t.owner());
    await until(() => t.who()?.driver !== 'human'); const b = await t.line(); b.send({ t: 'take', resume: lease }); await until(() => b.last()?.state === 'ended'); if (state === 'still') expect(t.who()?.items.find(k => k.item === 'bread')?.qty ?? bread).toBe(bread);
    // What the ended line still says is worth nothing.
    if (state !== 'down') { const at = { ...t.who()?.pos }; a.send({ t: 'walk', dir: 'right' }); a.send({ t: 'walk', dir: 'down' }); await new Promise(r => setTimeout(r, 250)); if (how === 'suspension') expect(t.who()!.pos).toEqual(at); expect(t.who()?.driver).not.toBe('human'); } await t.end();
  }
}, 60_000);
test('a socket opened from another website, or by nobody, has no account, and nobody can name whom they drive', async () => {
  const t = await town(); for (const [cookie, origin] of [[t.me, 'https://evil.example'], [t.me, 'null'], ['', undefined], ['me=made-up', undefined]] as const) { const x = await t.line(cookie, origin ?? `http://127.0.0.1:${t.server.port}`); x.send({ t: 'take' }); await until(() => x.last()?.state === 'ended'); }
  const a = await t.line(), before = JSON.stringify(t.server.inside.state.characters.c11); a.send({ t: 'take', id: 'c11' }); a.send({ t: 'take', characterId: 'c11' }); await new Promise(r => setTimeout(r, 300)); expect(a.last()).toBeUndefined(); a.send({ t: 'take' }); await until(() => a.last()?.state === 'yours'); expect(a.last()!.id).toBe('j1'); a.send({ t: 'act', characterId: 'c11', action: { type: 'wait', ticks: 9 } }); await new Promise(r => setTimeout(r, 300)); expect(JSON.parse(before).plan).toEqual(t.server.inside.state.characters.c11!.plan); expect(Object.values(t.server.inside.state.characters).filter(c => c.joined && c.driver === 'human')).toHaveLength(1);
});
test('after a restart nobody is left driven by a person, and a paused owner is told why', async () => {
  const t = await town(), a = await t.line(); a.send({ t: 'take' }); await until(() => t.who()!.driver === 'human'); await t.again(); await until(() => t.who()!.driver !== 'human'); await t.call('POST', '/api/me/pause', {}, t.me); const b = await t.line(); b.send({ t: 'take' }); await until(() => b.last()?.state === 'ended'); expect(b.last()!.message).toMatch(/paused/i);
});
test('going back in time brings back neither a hidden line nor someone who was shut out', async () => {
  const t = await town(); await until(() => t.who()!.thought !== ''); const tick = t.server.tick() + 1; await until(() => t.server.tick() > tick + 3); const o = await t.owner(); await t.call('POST', '/api/report', { characterId: 'j1', tick, text: 'My own quiet thought.' }); const [r] = ((await (await t.call('GET', '/admin/api/status', undefined, o)).json()) as { reports: { event: number }[] }).reports; expect((await t.call('POST', '/admin/api/suspend', { event: r!.event, reason: 'Rude' }, o)).status).toBe(200); expect((await t.call('POST', '/admin/api/hide', { event: r!.event }, o)).status).toBe(200); await until(() => t.who()!.lodged && t.who()!.thought === '');
  const v = await t.line(''); await until(() => v.got.length > 0); const n = v.got.length; expect((await t.call('POST', '/admin/api/rewind', { tick, confirm: 'rewind' }, o)).status).toBe(200); expect(t.who()!.thought).toBe(''); await until(() => v.got.slice(n).some(m => m.t === 'world')); expect(JSON.stringify(v.got.slice(n))).not.toContain('quiet thought');
  // Also if the program stops before the town goes on.
  await t.again(); expect(t.who()!.thought).toBe(''); const o2 = await t.owner(); await t.call('POST', '/admin/api/rewind', { tick, confirm: 'rewind' }, o2); await t.call('POST', '/admin/api/resume', {}, o2); await until(() => t.who()!.lodged); expect(t.who()!.thought).toBe('');
}, 30_000);
