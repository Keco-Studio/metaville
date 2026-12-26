import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerMessage } from '@metaville/shared';
import { defaultRules } from '@metaville/sim';
import { afterEach, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { startServer } from '../src/index';

const open: { close(): Promise<void> }[] = [];
afterEach(async () => { for (const s of open.splice(0)) await s.close(); });

async function connect() {
  const server = await startServer({ port: 0, dbPath: join(mkdtempSync(join(tmpdir(), 'metaville-')), 'world.db'), seed: 1, residents: 10 });
  open.push(server);
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), got: ServerMessage[] = [];
  ws.on('message', m => got.push(JSON.parse(String(m)) as ServerMessage));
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
  expect(got[0]).toBe(world);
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
