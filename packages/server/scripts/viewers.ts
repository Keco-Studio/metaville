import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { fork } from 'node:child_process';
import { TICKS_PER_SECOND, type ServerMessage } from '@metaville/shared';
import { WebSocket } from 'ws';
import { startServer, unpack } from '../src/index';

// Shows how the town holds up under many viewers. It runs a town of its own that thinks by habit, on this computer only.

export type Crowd = { url: string; count: number; seconds: number; addresses: number; /** How many never read what they are sent. */ deaf?: number; /** How many more come halfway through. */ late?: number };
export type Held = { ticksPerSecond: number; /** Milliseconds within which 99 of 100 frames came. Infinity if none did. */ late99: number; refused: number; dropped: number; deafDropped: number; lateIn: number; /** Ticks a viewer never heard of. */ gaps: number; details: number; megabytes: number };

/** Sends a crowd to look at a town that believes the address they give, and says how it went. */
export async function crowd(o: Crowd): Promise<Held> {
  const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms)), all: WebSocket[] = [], seen: { at: number; tick: number }[] = [], r: Held = { ticksPerSecond: 0, late99: 0, refused: 0, dropped: 0, deafDropped: 0, lateIn: 0, gaps: 0, details: 0, megabytes: 0 };
  let ending = false;
  const visit = (i: number, kind: 'usual' | 'deaf' | 'late'): Promise<void> => new Promise(done => {
    const w = new WebSocket(o.url, { headers: { 'x-test-address': kind === 'usual' ? `v${i % o.addresses}` : `${kind}${i % o.addresses}` } }); let last = 0, inside = false;
    all.push(w);
    w.on('error', () => {}); w.once('unexpected-response', (_, res) => { res.resume(); r.refused++; done(); });
    w.once('open', () => { inside = true; if (kind === 'late') r.lateIn++; if (kind === 'deaf') w.pause(); done(); });
    // A reset before the handshake emits close without open or an HTTP response.
    w.on('close', () => { if (!ending && (kind !== 'deaf' || !inside)) r.dropped++; done(); });
    w.on('message', (raw, binary) => {
      r.megabytes += (raw as Buffer).length / 1e6;
      const m = unpack(raw, binary) as ServerMessage;
      if (m.t === 'world') { last = m.tick; if (i % 4 === 0) w.send(JSON.stringify({ t: 'follow', id: m.characters[i % m.characters.length]!.id })); }
      else if (m.t === 'detail') r.details++;
      // What came before the picture was opened is part of the arrival, not of the watching.
      else if (m.t === 'frame') { if (m.tick > last + TICKS_PER_SECOND) r.gaps++; last = m.tick; seen.push({ at: performance.now(), tick: m.tick }); }
    });
  });
  // The test clients and server share an event loop. Let the server accept
  // each group before the next one fills the pending connection queue.
  const enter = async (count: number, kind: 'usual' | 'deaf' | 'late'): Promise<void> => {
    for (let n = 0; n < count; n += 50) {
      const group = Array.from({ length: Math.min(50, count - n) }, (_, i) => visit(n + i, kind));
      await Promise.all(group);
    }
  };
  await enter(o.count, 'usual');
  const deaf = all.length; await enter(o.deaf ?? 0, 'deaf');
  await wait(1000); seen.length = 0; const from = performance.now();
  await wait(o.seconds * 500); await enter(o.late ?? 0, 'late'); await wait(o.seconds * 500);
  const took = performance.now() - from, step = 1000 / TICKS_PER_SECOND;
  // A socket that reads nothing does not learn that it was closed until it reads again.
  for (const w of all.slice(deaf, deaf + (o.deaf ?? 0))) { const gone = new Promise<void>(ok => w.once('close', () => { r.deafDropped++; ok(); })); w.resume(); await Promise.race([gone, wait(1000)]); }
  ending = true;
  // Those who came late were first told what they had missed, and that is not lateness.
  const start = seen.reduce((least, x) => Math.min(least, x.at - x.tick * step), Infinity), first = new Map<number, number>(); for (const x of seen) if (!first.has(x.tick)) first.set(x.tick, x.at);
  const late = seen.map(x => x.at - x.tick * step - start).sort((a, b) => a - b);
  r.late99 = Math.round(late[Math.floor(late.length * 0.99)] ?? Infinity); r.ticksPerSecond = first.size ? Math.round(((Math.max(...first.keys()) - Math.min(...first.keys())) / took) * 1e5) / 100 : 0;
  for (const w of all) w.terminate();
  return r;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { count: { type: 'string', default: '200' }, seconds: { type: 'string', default: '20' }, town: { type: 'boolean', default: false } } });
  if (values.town) { // The town in a process of its own, so that what it uses can be told from what the crowd uses.
    const dir = mkdtempSync(join(tmpdir(), 'metaville-crowd-')), s = await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 25, addressOf: req => String(req.headers['x-test-address']) }), before = process.cpuUsage(), at = performance.now();
    process.send!({ port: s.port });
    process.on('message', () => { const { user, system } = process.cpuUsage(before); process.send!({ cpu: Math.round((user + system) / (performance.now() - at) / 10), memory: Math.round(process.memoryUsage().rss / 1e6) }); void s.close().then(() => { rmSync(dir, { recursive: true }); process.exit(0); }); });
    return;
  }
  const town = fork(process.argv[1]!, ['--town'], { execArgv: ['--import', 'tsx'] }), hear = <T>(): Promise<T> => new Promise(ok => town.once('message', m => ok(m as T))), { port } = await hear<{ port: number }>(), count = Number(values.count);
  try {
    const r = await crowd({ url: `ws://127.0.0.1:${port}/ws`, count, seconds: Number(values.seconds), addresses: Math.max(20, Math.ceil(count / 15)) }), used = hear<{ cpu: number; memory: number }>(); town.send('stop'); const { cpu, memory } = await used;
    console.log(`${count} viewers, ${r.refused} refused, ${r.dropped} dropped\n${r.ticksPerSecond} ticks a second, ${Number.isFinite(r.late99) ? `99 of 100 frames within ${r.late99} ms` : 'no frames came'}\nThe town used ${cpu}% of one processor and ${memory} MB; ${(r.megabytes / Number(values.seconds) / count * 1000).toFixed(1)} kB a second for each viewer`);
  } finally { town.kill(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
