import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerMessage } from '@metaville/shared';
import { defaultRules } from '@metaville/sim';
import { applyTick, createWorld } from '@metaville/sim';
import { afterEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { MemoryBook, Store, startServer, unpack } from '../src/index';
import * as view from '../src/view';

const open: { close(): Promise<void> }[] = [];
afterEach(async () => { for (const s of open.splice(0)) await s.close(); });

async function connect() {
  const server = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 10 });
  open.push(server);
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), got: ServerMessage[] = [];
  ws.on('message', (m, b) => got.push(unpack(m, b)));
  await new Promise(r => ws.once('open', r));
  const until = async <T extends ServerMessage['t']>(t: T, ok: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true) => {
    for (let i = 0; i < 100; i++) {
      const m = got.find((x): x is Extract<ServerMessage, { t: T }> => x.t === t && ok(x as never));
      if (m) return m;
      await new Promise(r => setTimeout(r, 50));
    }
    throw new Error(`no "${t}" message; got ${got.map(x => x.t).join()}`);
  };
  return { ws, got, until, server };
}

test('a new viewer gets the world, then frames', async () => {
  const { got, until } = await connect();
  const world = await until('world');
  expect(got[0]).toBe(world); expect(world.world).toMatch(/^[0-9a-f-]{36}$/);
  expect(world.characters).toHaveLength(10);
  expect(world.terrain).toHaveLength(96 * 96);
  expect(JSON.stringify(world.characters)).not.toContain('personality');
  const frame = await until('frame', m => m.characters.length > 0);
  expect(frame.tick).toBeGreaterThan(world.tick);
});
test("following sends that character's detail, and junk is ignored", async () => {
  const { ws, until } = await connect(), id = (await until('world')).characters[0]!.id;
  ws.send('{bad'); ws.send('x'.repeat(2048)); ws.send(JSON.stringify({ kind: 'set_driver', characterId: id, driver: 'human' }));
  ws.send(JSON.stringify({ t: 'follow', id: 'constructor' }));
  ws.send(JSON.stringify({ t: 'follow', id }));
  const { character } = await until('detail');
  expect(character).toMatchObject({ id, driver: 'routine' });
  expect(ws.readyState).toBe(WebSocket.OPEN);
});
test('a restarted server carries on from where it stopped', async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), o = { port: 0, dbPath, seed: 1, residents: 10 as const };
  const a = await startServer(o); await new Promise(r => setTimeout(r, 700)); const stopped = a.tick(); await a.close();
  const b = await startServer(o); open.push(b);
  expect(b.tick()).toBeGreaterThanOrEqual(stopped);
  expect(b.tick()).toBeLessThan(stopped + 20);
});
test('a port already in use is reported, not a crash', async () => {
  const { server } = await connect();
  await expect(startServer({ port: server.port, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 10 })).rejects.toThrow('EADDRINUSE');
});

test('the same world cannot be run twice', async () => {
  const o = { port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 10 as const };
  const a = await startServer(o);
  await expect(startServer(o)).rejects.toThrow('already running');
  await a.close();
  open.push(await startServer(o));
});
test('viewers are sent the whole world again when the rules or the land change', async () => {
  const { got, server } = await connect();
  await new Promise(r => setTimeout(r, 300));
  const worlds = () => got.filter(m => m.t === 'world');
  expect(worlds()).toHaveLength(1);
  const rules = defaultRules(); rules.buildings.well!.w = 2;
  server.submit({ kind: 'set_rules', rules });
  for (let i = 0; i < 40 && worlds().length < 2; i++) await new Promise(r => setTimeout(r, 50));
  expect(worlds()).toHaveLength(2);
  expect(worlds()[1]).toMatchObject({ sizes: { well: { w: 2 } } });
});

test('everyone is told whom to watch, at once and as it changes', async () => {
  const { until } = await connect(), { scene } = await until('scene'), world = await until('world'); expect(world.characters.map(c => c.id)).toContain(scene.id); expect(scene.caption.length).toBeGreaterThan(8);
});

/** A saved town in which c11 has a life worth reading about. */
async function lived() {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), store = new Store(dbPath), s = createWorld(1, 10), book = new MemoryBook(store), me = s.characters.c11!;
  Object.assign(me, { secret: 'never shown', relationships: { c12: 40, c13: -40, c14: 1, gone: 90 } }); me.current = { action: { type: 'wait', ticks: 3000 }, path: [], phase: 'doing', ticksLeft: 3000, repaths: 0 }; me.plan = [{ type: 'eat', item: 'bread' }, { type: 'talk', targetId: 'c12', text: 'hello' }];
  for (const [i, text] of ['I sold all my grain.', 'Day 2. You made 1 flour.', 'I am tired of Tobin.'].entries()) book.remember({ characterId: 'c11', tick: 100 + i, kind: 'day', about: null, text });
  store.saveSnapshot(s); store.logEvents([{ tick: 200, type: 'item_gathered', actorId: 'c11', data: { item: 'grain', qty: 1 } }, ...Array.from({ length: 14 }, (_, i) => ({ tick: 201 + i, type: 'item_sold', actorId: 'c11', targetId: 'c12', data: { item: 'grain', qty: 1, total: i, unitPrice: i } }))]); store.close();
  let n = 0; const server = await startServer({ port: 0, dbPath, seed: 1, residents: 10, addressOf: () => `v${n++ >> 1}` }); open.push(server); return server;
}
test('the detail holds what everyone may know, in words, also after a restart, and nothing else', async () => {
  const server = await lived(), ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), got: ServerMessage[] = []; ws.on('message', (m, b) => got.push(unpack(m, b))); await new Promise(r => ws.once('open', r)); ws.send(JSON.stringify({ t: 'follow', id: 'c11' }));
  const d = await vi.waitFor(() => { const x = got.find(m => m.t === 'detail'); if (!x) throw new Error('not yet'); return x as Extract<ServerMessage, { t: 'detail' }>; }, 5000);
  expect(JSON.stringify(d)).not.toContain('never shown'); expect(Object.keys(d.character).sort()).toEqual(['coins', 'driver', 'goals', 'id', 'items', 'job', 'name', 'needs', 'personality', 'skills', 'status', 'thought']);
  expect(d.plan).toEqual(['eat bread', 'talk to Tobin']); expect(d.feelings).toEqual([{ name: 'Tobin', how: 'a friend' }, { name: expect.any(String), how: 'an enemy' }]); expect(d.diary).toEqual(['I sold all my grain.', 'I am tired of Tobin.']); expect(d.past).toHaveLength(10); expect(d.past.at(-1)).toMatchObject({ type: 'item_sold', data: { total: 13 } });
});
test('many followers of one person cost one build of the message a second', async () => {
  const server = await lived(), built = vi.spyOn(view, 'detailOf'), all = Array.from({ length: 40 }, () => new WebSocket(`ws://127.0.0.1:${server.port}/ws`)); await Promise.all(all.map(w => new Promise(r => w.once('open', r)))); for (const w of all) w.send(JSON.stringify({ t: 'follow', id: 'c11' }));
  await new Promise(r => setTimeout(r, 2500)); expect(built.mock.calls.length).toBeLessThanOrEqual(5); expect(built.mock.calls.length).toBeGreaterThan(1); built.mockRestore();
});
test('a change of the rules is told once, to those watching and to those who arrive just after', async () => {
  const { got, server } = await connect(), late: ServerMessage[][] = [], news = (ms: ServerMessage[]): string[] => { let out: string[] = []; for (const m of ms) if (m.t === 'world') out = m.events.map(e => `${e.type} ${e.data.version}`); else if (m.t === 'events') out.push(...m.events.map(e => `${e.type} ${e.data.version}`)); return out.filter(x => x.startsWith('rules_changed')); };
  for (let i = 0; i < 12; i++) { const r = defaultRules(); r.values['nature.growth'] = 1 + i / 10; server.submit({ kind: 'set_rules', rules: r }); const ms: ServerMessage[] = [], ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`); ws.on('message', (m, b) => ms.push(unpack(m, b))); open.push({ close: async () => ws.terminate() }); late.push(ms); await new Promise(r => setTimeout(r, 200)); }
  await new Promise(r => setTimeout(r, 400)); for (const ms of [got, ...late]) { const n = news(ms); expect(n.length).toBeGreaterThan(9); expect(n.length).toBe(new Set(n).size); }
});
test('a long pause does not make the first message longer for those who come', async () => {
  const s = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 10, admin: { password: 'a good password' } }); open.push(s); const at = `http://127.0.0.1:${s.port}`, post = (w: string, cookie = '') => fetch(`${at}/admin/api/${w}`, { method: 'POST', headers: { origin: at, cookie }, body: JSON.stringify({ password: 'a good password' }) });
  const cookie = (await post('login')).headers.get('set-cookie')!.split(';')[0]!, look = async (ms: number): Promise<ServerMessage[]> => { const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`), all: ServerMessage[] = []; ws.on('message', (m, b) => all.push(unpack(m, b))); await new Promise(r => setTimeout(r, ms)); ws.terminate(); return all; };
  await look(300); await post('pause', cookie); await look(200); await new Promise(r => setTimeout(r, 3500)); expect((await look(300)).filter(m => m.t === 'paused').length).toBeLessThan(3);
}, 15_000);
test('when the town stops, whoever watches has everything as it stands, and so has whoever comes then', async () => {
  const { ws, got, server } = await connect(), loop = server.inside.loop, id = Object.keys(loop.state.characters)[0]!, node = Object.keys(loop.state.nodes)[0]!; ws.send(JSON.stringify({ t: 'follow', id }));
  await vi.waitFor(() => { if (!got.some(m => m.t === 'detail')) throw new Error('not yet'); }, 5000);
  // Something happens between two of the messages, and the town is stopped at that very moment.
  await new Promise<void>(done => { const off = loop.onTick(s => { if (s.tick % 5 !== 2) return; off(); s.characters[id]!.coins = 777; s.nodes[node]!.amount = 77; loop.pause(); done(); }); });
  const right = (all: ServerMessage[]): void => {
    const d = all.findLast(m => m.t === 'detail') as Extract<ServerMessage, { t: 'detail' }> | undefined, n = all.flatMap(m => (m.t === 'things' || m.t === 'world' ? [m.nodes.find(x => x.id === node)] : [])).at(-1);
    expect(d?.character.coins).toBe(777); expect(n?.amount).toBe(77);
  };
  const late = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), seen: ServerMessage[] = []; late.on('message', (m, b) => seen.push(unpack(m, b))); await new Promise(r => late.once('open', r)); late.send(JSON.stringify({ t: 'follow', id }));
  await vi.waitFor(() => right(seen), 4000); await vi.waitFor(() => right(got), 4000);
  // It is said once, not every second.
  const told = got.filter(m => m.t === 'detail').length; await new Promise(r => setTimeout(r, 2200)); expect(got.filter(m => m.t === 'detail')).toHaveLength(told); late.close();
});
test('a town that moves by one tick between two pauses is shown as it stands after that', async () => {
  const { ws, got, server } = await connect(), loop = server.inside.loop, id = Object.keys(loop.state.characters)[0]!, node = Object.keys(loop.state.nodes)[0]!; ws.send(JSON.stringify({ t: 'follow', id }));
  const halt = (change: () => void): Promise<void> => new Promise(done => { const off = loop.onTick(s => { if (s.tick % 5 !== 2) return; off(); change(); loop.pause(); done(); }); });
  await halt(() => {}); await vi.waitFor(() => { if (got.filter(m => m.t === 'paused').length < 2) throw new Error('not yet'); }, 5000);
  // On and off again before the next time anybody looks.
  loop.pause(); const s = loop.state, beats = got.filter(m => m.t === 'paused').length; await vi.waitFor(() => { if (got.filter(m => m.t === 'paused').length <= beats) throw new Error('not yet'); }, 3000);
  loop.resume(); loop.step(); loop.pause(); s.characters[id]!.coins = 555; s.nodes[node]!.amount = 55;
  const right = (all: ServerMessage[]): void => { const d = all.findLast(m => m.t === 'detail') as Extract<ServerMessage, { t: 'detail' }> | undefined, n = all.flatMap(m => (m.t === 'things' || m.t === 'world' ? [m.nodes.find(x => x.id === node)] : [])).at(-1); expect(d?.character.coins).toBe(555); expect(n?.amount).toBe(55); };
  await vi.waitFor(() => right(got), 4000);
  const late = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), seen: ServerMessage[] = []; late.on('message', (m, b) => seen.push(unpack(m, b))); await new Promise(r => late.once('open', r)); late.send(JSON.stringify({ t: 'follow', id })); await vi.waitFor(() => right(seen), 3000); late.close();
});

test('a law withdrawn just before a pause is not shown as coming while the town stands still', async () => {
  const { got, server } = await connect(), loop = server.inside.loop, s = loop.state; s.laws.l900 = { id: 'l900', title: 'A higher fee', reason: 'R', prediction: 'P', major: false, changes: [], announcedTick: s.tick, effectTick: s.tick + 90000, petitions: [] } as never;
  const coming = (all: ServerMessage[]): number | undefined => (all.findLast(m => m.t === 'laws') as Extract<ServerMessage, { t: 'laws' }> | undefined)?.laws.length;
  await vi.waitFor(() => expect(coming(got)).toBe(1), 4000);
  await new Promise<void>(done => { const off = loop.onTick(x => { if (x.tick % 5 !== 2) return; off(); delete x.laws.l900; loop.pause(); done(); }); });
  await vi.waitFor(() => expect(coming(got)).toBe(0), 3000); expect(loop.paused).toBe(true);
});
test('whoever has been watching is told when a beast is gone, once', async () => {
  const server = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 11, land: 'wild' }); open.push(server); const { loop } = server.inside; loop.pause();
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), got: ServerMessage[] = []; ws.on('message', (m, b) => got.push(unpack(m, b))); await new Promise(r => ws.once('open', r)); await vi.waitFor(() => { if (!got.some(m => m.t === 'world')) throw new Error('not yet'); }, 5000);
  const id = Object.keys(loop.state.creatures)[0]!; delete loop.state.creatures[id]; loop.resume(); loop.step(); loop.step(); loop.pause(); await vi.waitFor(() => { if (!got.some(m => m.t === 'gone')) throw new Error('not yet'); }, 5000);
  expect(got.filter(m => m.t === 'gone')).toEqual([{ t: 'gone', id }]); ws.close();
});
test('a beast that dies in the first moment after a town is loaded is gone too, and only after the news of its last blow', async () => {
  const server = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 11, land: 'wild' }); open.push(server); const { loop } = server.inside; loop.pause();
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), got: ServerMessage[] = []; ws.on('message', (m, b) => got.push(unpack(m, b))); await new Promise(r => ws.once('open', r)); await vi.waitFor(() => { if (!got.some(m => m.t === 'world')) throw new Error('not yet'); }, 5000);
  const s = structuredClone(loop.state), c = Object.values(s.characters).find(x => x.job === 'hunter')!, a = Object.values(s.creatures).find(x => x.species === 'cragcat')!; s.creatures = { [a.id]: a };
  c.driver = 'human'; c.status = 'awake'; c.pos = { x: a.pos.x + 2, y: a.pos.y }; c.plan = []; c.needs = { fed: 90, energy: 90, health: 100 }; c.skills.hunting = 20; c.current = { action: { type: 'hunt', targetId: a.id }, path: [], phase: 'doing', ticksLeft: 1, repaths: 0 };
  // A roll with which it is hit and strikes once more.
  let text = ''; for (let n = 1; n < 400 && !text; n++) { const t = structuredClone(s); t.rng = structuredClone(s.rng); (t as { rng: unknown }).rng = typeof s.rng === 'number' ? n * 7919 : { ...(s.rng as object), ...Object.fromEntries(Object.keys(s.rng as object).map(k => [k, n * 7919])) }; const at = structuredClone(t), e = applyTick(at, []); if (e.some(x => x.type === 'hunted') && e.some(x => x.type === 'wounded')) text = JSON.stringify(t); }
  expect(text).not.toBe(''); loop.load(JSON.parse(text)); got.length = 0; loop.resume(); loop.step(); loop.pause(); await vi.waitFor(() => { if (!got.some(m => m.t === 'gone')) throw new Error('not yet'); }, 5000);
  const told = got.findIndex(m => m.t === 'events' && m.events.some(e => e.type === 'wounded' && e.data.beast === a.id)); expect(told).toBeGreaterThanOrEqual(0); expect(told).toBeLessThan(got.findIndex(m => m.t === 'gone' && m.id === a.id)); ws.close();
});
