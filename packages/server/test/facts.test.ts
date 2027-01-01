import { mkdtempSync } from 'node:fs';
import { Agent, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { json as readJson } from 'node:stream/consumers';
import type { WorldEvent } from '@metaville/shared';
import { createWorld, measure } from '@metaville/sim';
import { afterEach, expect, test, vi } from 'vitest';
import { History, Store, startServer, type RunningServer } from '../src/index';

const open: RunningServer[] = []; afterEach(async () => { vi.restoreAllMocks(); for (const s of open.splice(0)) await s.close(); });
const ev = (tick: number, type: string, data: WorldEvent['data'] = {}, actorId = 'c11'): WorldEvent => ({ tick, type, actorId, targetId: 'c12', data });
async function town(events: WorldEvent[] = [], fill: (h: History, s: ReturnType<typeof createWorld>) => void = () => {}, tick = 300_000) {
  const path = join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), st = new Store(path), s = createWorld(1, 10); s.tick = tick; st.saveSnapshot(s); st.logEvents(events); fill(new History(st), s); st.close();
  const server = await startServer({ port: 0, dbPath: path, seed: 1, residents: 10 }); open.push(server);
  const get = async (what: string, headers = {}) => { const r = await fetch(`http://127.0.0.1:${server.port}/api/${what}`, { headers }); return { status: r.status, headers: r.headers, json: await r.json().catch(() => null) as any }; }; const world = new Store(path).worldId(); return { get, server, world };
}
const sold = (tick: number, item: string, qty: number, total: number) => ev(tick, 'item_sold', { item, qty, total, unitPrice: total / qty });

/** Keep a separate HTTP connection open for each client. */
function client(port: number) {
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  const ask = (what: string) => new Promise<{ status: number; json: any; reused: boolean }>((ok, no) => {
    const req = request({ agent, host: '127.0.0.1', port, path: `/api/${what}` }, res => {
      readJson(res).then(json => ok({ status: res.statusCode!, json, reused: req.reusedSocket }), no);
    });
    req.on('error', no).end();
  });
  return { ask, close: () => agent.destroy() };
}

test('200 requests at once read the database once', async () => {
  const { get, server } = await town([sold(299_000, 'grain', 2, 8)]), read = vi.spyOn(Store.prototype, 'sales'), clients = Array.from({ length: 200 }, () => client(server.port));
  try {
    // On macOS, 200 pending connections can overflow the accept queue.
    // Open sockets in groups without filling the price cache, then send all 200 requests together.
    for (let n = 0; n < clients.length; n += 50) await Promise.all(clients.slice(n, n + 50).map(c => c.ask('nothing')));
    expect(read).not.toHaveBeenCalled();
    const all = await Promise.all(clients.map(c => c.ask('prices?days=1')));
    expect(all).toHaveLength(200);
    expect(all.every(r => r.reused)).toBe(true);
    expect(all.every(r => r.status === 200 && r.json.items.length === 1 && r.json.items[0].item === 'grain')).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
  } finally { for (const c of clients) c.close(); }
  expect((await get('prices?days=1', { 'accept-encoding': 'gzip' })).headers.get('content-encoding')).toBe('gzip'); expect((await get('prices?days=1', { 'accept-encoding': 'identity' })).headers.get('content-encoding')).toBeNull();
});
test('bad and huge parameters get a plain 400', async () => {
  const { get } = await town(); for (const q of ['prices', 'prices?days=2', 'prices?days=1e9', 'prices?days=1&days=7', 'history?before=x', 'history?before=-1', 'history?before=1.5', `history?before=${'9'.repeat(400)}`]) { const r = await get(q); expect(r.status, q).toBe(400); expect(typeof r.json.error).toBe('string'); }
  expect((await get('nothing')).status).toBe(404); expect((await get('constructor')).status).toBe(404);
});
test('prices with no sales leave a gap, not a zero', async () => {
  const { get } = await town([sold(240_500, 'grain', 1, 4), sold(240_700, 'grain', 3, 24), sold(290_000, 'grain', 2, 6), sold(100_000, 'grain', 1, 99)]), { items, from, to } = (await get('prices?days=1')).json, [grain] = items;
  expect(items).toHaveLength(1); expect(grain).toMatchObject({ item: 'grain', name: expect.any(String), last: 3 }); const seen = grain.points.filter((p: any) => p[1] !== null); expect(seen.map((p: any) => p[1])).toEqual([7, 3]); expect(grain.points.length).toBeGreaterThan(20); expect(grain.points.some((p: any) => p[1] === 0)).toBe(false); expect(to - from).toBe(72_000);
  for (const days of [1, 7, 30]) for (const i of (await get(`prices?days=${days}`)).json.items) expect(i.points.length).toBeLessThanOrEqual(200);
});
test('a past law shows its reason, prediction and what really happened', async () => {
  const law = (id: string, title: string) => ({ id, title, reason: 'Trade is slow.', prediction: 'More sales.', changes: [], announced: [], major: false, announcedTick: 1, effectTick: 2, petitions: [{ by: 'c11', stance: 'for' as const, text: 'Yes', tick: 1 }], delayed: false });
  const { get } = await town([], (h, s) => { const m = measure(s); h.record({ law: law('r1', 'Only tried'), outcome: 'refused', tick: 5, undo: [], before: null, after: { day1: null, day3: null } }); h.record({ law: law('l1', 'Fee'), outcome: 'enacted', tick: 9, undo: [], before: { ...m, sales: 3 }, after: { day1: { ...m, sales: 8 }, day3: null } }); });
  const { past } = (await get('laws')).json; expect(past).toEqual([{ id: 'l1', title: 'Fee', reason: 'Trade is slow.', prediction: 'More sales.', outcome: 'enacted', tick: 9, for: 1, against: 0, before: expect.objectContaining({ sales: 3 }), day1: expect.objectContaining({ sales: 8 }), day3: null }]);
});
test('history leaves out the routine and keeps what matters, a page at a time', async () => {
  const { get } = await town([ev(1, 'item_crafted', { item: 'bread', qty: 1 }), ev(2, 'item_crafted', { item: 'bread', qty: 1 }), ev(3, 'item_gathered', { item: 'grain' }), ev(4, 'talked', { text: 'x' }), ...Array.from({ length: 70 }, (_, i) => ev(10 + i, 'character_collapsed')), ev(100, 'law_enacted', { title: 'Fee' }), ev(101, 'building_built', { kind: 'house' }), ev(102, 'disaster_struck', { disaster: 'flood' })]);
  const a = (await get('history')).json; expect(a.events).toHaveLength(50); expect(a.events.slice(0, 3).map((e: any) => e.type)).toEqual(['disaster_struck', 'building_built', 'law_enacted']); const b = (await get(`history?before=${a.more}`)).json; expect(b.events).toHaveLength(24); expect(b.more).toBeNull(); expect(b.events.at(-1)).toMatchObject({ type: 'first_made', tick: 1, data: { item: 'bread' } });
  expect([...a.events, ...b.events].filter((e: any) => ['talked', 'item_gathered', 'item_crafted'].includes(e.type))).toEqual([]);
});

/** What a visitor of this world is told, having last been here at a tick. */
const since = async (t: Awaited<ReturnType<typeof town>>, tick: number | string, world?: string) => (await t.get(`since?world=${world ?? t.world}&tick=${tick}`));
test('someone who comes back is told what mattered, best first, in at most 8 lines', async () => {
  const t = await town([
    ev(101_000, 'law_enacted', { title: 'The rot law' }), ev(102_000, 'disaster_struck', { disaster: 'flood' }), ...['c11', 'c12', 'c13', 'c13'].map((c, i) => ev(103_000 + i, 'character_collapsed', {}, c)), ev(104_000, 'building_built', { kind: 'house' }), ev(104_001, 'building_built', { kind: 'house' }), ev(104_002, 'placed', { what: 'glow_bug', count: 3 }),
    sold(105_000, 'grain', 1, 4), sold(280_000, 'grain', 2, 18), sold(105_000, 'bread', 1, 9), sold(280_000, 'bread', 1, 5), ev(99_000, 'law_enacted', { title: 'Too old' }),
  ], (h, s) => { const st = (h as unknown as { store: Store }).store; const old = structuredClone(s); old.tick = 99_000; old.characters.c11!.coins += 60; old.characters.c14!.coins -= 50; old.ledger.coins += 10; st.saveSnapshot(old); st.saveSnapshot(s); });
  const { json } = await since(t, 100_000); expect(json).toMatchObject({ world: t.world, days: 3 }); expect(json.lines.length).toBeLessThanOrEqual(8); expect(json.lines[0]).toBe('The law "The rot law" took effect'); expect(json.lines[1]).toBe('A flood struck the town'); expect(json.lines[2]).toBe('3 people collapsed');
  const all = json.lines.join('\n'); for (const x of ['2 buildings were built', 'biggest sale', '18 coins', 'Grain went from 4 to 9 coins', 'Bread fell from 9 to 5 coins']) expect(all).toContain(x); expect(all).not.toMatch(/Too old|undefined|_/);
});
test('someone who comes back hears who got richer and poorer', async () => {
  const t = await town([], (h, s) => { const st = (h as unknown as { store: Store }).store, old = structuredClone(s); old.tick = 99_000; old.characters.c11!.coins += 60; old.characters.c14!.coins -= 50; old.ledger.coins += 10; st.saveSnapshot(old); st.saveSnapshot(s); });
  expect((await since(t, 100_000)).json.lines).toEqual([expect.stringMatching(/^\w+ is 50 coins richer, and Mira 60 poorer$/)]);
});
test('nothing is told on a visit after a short time, of another world or from the future', async () => {
  const t = await town([ev(299_000, 'law_enacted', { title: 'Fee' })]); expect((await since(t, 295_000)).json.lines).toEqual([]); expect((await since(t, 100_000, 'other')).json.lines).toEqual([]); expect((await since(t, 9_000_000)).json.lines).toEqual([]); expect((await since(t, 100_000)).json.lines).toHaveLength(1);
  for (const q of ['since', 'since?tick=5', `since?world=${t.world}`, `since?world=${t.world}&tick=-1`, `since?world=${'x'.repeat(200)}&tick=5`]) expect((await t.get(q)).status, q).toBe(400);
});
