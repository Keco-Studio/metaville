import { once } from 'node:events';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerMessage } from '@metaville/shared';
import { afterEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { crowd } from '../scripts/viewers';
import { Store, addressOf, startServer, unpack, type RunningServer } from '../src/index';

const open: { close(): Promise<void> }[] = [], sockets: WebSocket[] = [];
afterEach(async () => { for (const w of sockets.splice(0)) w.terminate(); for (const s of open.splice(0)) await s.close(); });
/** Only a test can say where its visitors come from. */
const pretend = (req: IncomingMessage): string => String(req.headers['x-test-address'] ?? 'nobody');
async function town(more: { site?: string } = {}): Promise<RunningServer> { const s = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 25, addressOf: pretend, ...more }); open.push(s); return s; }
/** Opens a line from an address. Gives the status it was refused with, or 101. */
const visit = (s: RunningServer, from: string): Promise<number> => new Promise(ok => { const w = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { 'x-test-address': from } }); sockets.push(w); w.on('error', () => {}); w.once('open', () => ok(101)); w.once('unexpected-response', (_, r) => { r.resume(); ok(r.statusCode!); }); });

test('a viewer disconnected before the handshake counts as dropped and never holds up the crowd', async () => {
  const server = createServer(socket => socket.destroy());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address() as AddressInfo;
    const report = await crowd({ url: `ws://127.0.0.1:${port}/ws`, count: 1, seconds: 0, addresses: 1 });
    expect(report.refused).toBe(0);
    expect(report.dropped).toBe(1);
    expect(report.ticksPerSecond).toBe(0);
    expect(report.late99).toBe(Infinity);
  } finally {
    server.close();
  }
}, 5_000);
test('two hundred people watch for 20 seconds, and the world does not notice', async () => {
  const s = await town(), r = await crowd({ url: `ws://127.0.0.1:${s.port}/ws`, count: 200, seconds: 20, addresses: 20, deaf: 1, late: 100 });
  expect(r.refused).toBe(0); expect(r.ticksPerSecond).toBeGreaterThanOrEqual(4.9); expect(r.late99).toBeLessThan(250); expect(r.gaps).toBe(0); expect(r.details).toBeGreaterThanOrEqual(50 * 15);
  expect(r.deafDropped).toBe(1); expect(r.dropped).toBe(0); expect(r.lateIn).toBe(100);
}, 60_000);
test('one address gets 20 lines and no more, until one of them closes', async () => {
  const s = await town(); expect(await Promise.all(Array.from({ length: 20 }, () => visit(s, 'a')))).toEqual(Array.from({ length: 20 }, () => 101)); expect(await visit(s, 'a')).toBe(429); expect(await visit(s, 'b')).toBe(101);
  sockets[0]!.close(); await vi.waitFor(async () => expect(await visit(s, 'a')).toBe(101));
});
test('there is room for 1,000 and not for one more', async () => {
  const s = await town(); for (let n = 0; n < 1000; n += 100) expect(new Set(await Promise.all(Array.from({ length: 100 }, (_, i) => visit(s, `h${(n + i) % 50}`))))).toEqual(new Set([101]));
  expect(await visit(s, 'fresh')).toBe(503);
});
test('an address is where the line really comes from, whatever the visitor claims', () => {
  const from = (remoteAddress: string | undefined) => addressOf({ socket: { remoteAddress }, headers: { 'x-forwarded-for': '9.9.9.9', 'x-test-address': 'me' }, url: '/ws?address=me' } as unknown as IncomingMessage);
  expect(from('10.0.0.7')).toBe('10.0.0.7'); expect(from('::ffff:10.0.0.7')).toBe('10.0.0.7'); expect(from('::1')).toBe(from('0:0:0:0:0:0:0:1')); expect(from(undefined)).toBe('unknown');
  // One home has a whole block of the newer addresses to itself.
  expect(from('2001:db8:1:2:3:4:5:6')).toBe(from('2001:db8:1:2:ffff::1')); expect(from('2001:db8:1:2::1')).not.toBe(from('2001:db8:1:3::1'));
});
test('someone who arrives just after a step sees where it led, from the shared picture and what came since', async () => {
  const s = await town(), saved = vi.spyOn(Store.prototype, 'recentEvents'), join_ = (from: string) => { const w = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { 'x-test-address': from } }), got: ServerMessage[] = []; sockets.push(w); w.on('message', (m, b) => got.push(unpack(m, b))); return got; };
  const where = (got: ServerMessage[]) => { const at = new Map<string, string>(); for (const m of got) if (m.t === 'world' || m.t === 'frame') for (const c of [...m.characters, ...m.creatures]) at.set(c.id, JSON.stringify(c.pos)); return Object.fromEntries([...at].sort()); };
  const first = join_('a'); await vi.waitFor(() => expect(first.length).toBeGreaterThan(2)); const all = [first];
  for (let i = 0; i < 12; i++) { await new Promise(r => setTimeout(r, 130)); all.push(join_(`x${i}`)); }
  const built = saved.mock.calls.length; await new Promise(r => setTimeout(r, 700)); expect(built).toBeLessThanOrEqual(3);
  for (const got of all) { expect(got[0]!.t).toBe('world'); const ticks = got.flatMap(m => (m.t === 'frame' || m.t === 'world' ? [m.tick] : [])); expect(ticks).toEqual([...ticks].sort((a, b) => a - b)); expect(new Set(ticks).size).toBe(ticks.length); expect(where(got)).toEqual(where(first)); }
  saved.mockRestore();
});
test('files are small on the way and are kept by the browser', async () => {
  const site = mkdtempSync(join(tmpdir(), 'metaville-site-')); mkdirSync(join(site, 'assets')); writeFileSync(join(site, 'index.html'), '<script src="/assets/index-Ab1.js"></script>'); writeFileSync(join(site, 'assets/index-Ab1.js'), 'console.log("hello");\n'.repeat(500));
  const s = await town({ site }), at = `http://127.0.0.1:${s.port}`, page = await fetch(at), html = await page.text(), script = /assets\/[\w-]+\.js/.exec(html)![0];
  expect(page.headers.get('cache-control')).toBe('no-cache'); const again = await fetch(at, { headers: { 'if-none-match': page.headers.get('etag')! } }); expect(again.status).toBe(304);
  const js = await fetch(`${at}/${script}`); expect(js.headers.get('content-encoding')).toBe('gzip'); expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable'); expect(js.headers.get('vary')).toBe('accept-encoding'); const size = (await js.arrayBuffer()).byteLength; expect(Number(js.headers.get('content-length'))).toBeLessThan(size / 2);
  const plain = await fetch(`${at}/${script}`, { headers: { 'accept-encoding': 'identity' } }); expect(plain.headers.get('content-encoding')).toBeNull(); expect((await plain.arrayBuffer()).byteLength).toBe(size);
});
