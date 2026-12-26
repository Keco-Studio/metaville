import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld } from '@metaville/sim';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { fakeDeepSeek, type Fake } from '../../minds/test/fake';
import { BillingStore, Store, WorldLoop, mindsFrom, settings, startServer, type RunningServer, unpack } from '../src/index';

const KEY = 'sk-very-secret-key';
const folder = (): string => mkdtempSync(join(tmpdir(), 'metaville-'));
const answer = JSON.stringify({ thought: 'Bread first.', actions: [{ type: 'wait', ticks: 3000 }] });
let fake: Fake, open: RunningServer[], went: string[];
beforeEach(async () => {
  fake = await fakeDeepSeek(); open = []; went = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((to, init) => { went.push(String(to)); return real(to, init); });
});
afterEach(async () => {
  for (const s of open) await s.close();
  await fake.close(); vi.restoreAllMocks();
  expect(went.filter(u => !u.startsWith(fake.url))).toEqual([]);
});
async function start(dir: string, minds = true, said: string[] = []) {
  const s = await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, say: l => said.push(l), ...(minds ? { minds: { key: KEY, url: fake.url, cap: 1, billing: join(dir, 'billing.db') } } : {}) });
  open.push(s); return s;
}
async function watch(s: RunningServer) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`), got: string[] = []; ws.on('message', (m, b) => got.push(JSON.stringify(unpack(m, b))));
  await new Promise(r => ws.once('open', r)); return { ws, got };
}
const until = (ok: () => boolean) => vi.waitFor(() => { if (!ok()) throw new Error('not yet'); }, { timeout: 10_000, interval: 50 });

test('with a key, residents are driven by their minds and viewers see their thoughts', async () => {
  fake.reply({ text: answer }); const said: string[] = [], { got } = await watch(await start(folder(), true, said));
  await until(() => got.some(m => m.includes('"thought":"Bread first."') && m.includes('"driver":"ai"')));
  expect(fake.auth[0]).toBe(`Bearer ${KEY}`); expect(said.join()).toMatch(/Minds are on.*\$0\.00 of \$1/);
});
test('without a key the town runs as before, and those left on ai go back to habit', async () => {
  fake.reply({ text: answer }); const dir = folder(), a = await start(dir), { got } = await watch(a);
  await until(() => got.some(m => m.includes('"driver":"ai"'))); await a.close(); open = [];
  const asked = fake.bodies.length, said: string[] = [], b = await start(dir, false, said), t = b.tick(), seen = await watch(b);
  await until(() => b.tick() > t + 10); await until(() => seen.got.some(m => m.includes('"frame"')));
  expect(fake.bodies).toHaveLength(asked); expect(said.join()).toContain('.deepseek-key');
  await b.close(); open = [];
  expect(Object.values(new Store(join(dir, 'world.db')).restore()!.characters).map(c => c.driver)).toEqual(Array(10).fill('routine'));
});
test('a generation change after submission drops both queued inputs and replay matches the live state', () => {
  const path = join(folder(), 'world.db'), s = createWorld(1, 10), store = new Store(path), loop = new WorldLoop(s, store), [a, b] = Object.keys(s.characters) as [string, string];
  const batch = (id: string) => loop.submitBatch(id, loop.generation(id), [{ kind: 'set_driver', characterId: id, driver: 'ai' }, { kind: 'plan', characterId: id, actions: [{ type: 'wait', ticks: 50 }], thought: 'Hm' }]);
  loop.step(); batch(a); batch(b); loop.submit({ kind: 'set_driver', characterId: a, driver: 'human' });
  for (let i = 0; i < 7; i++) loop.step();
  expect([s.characters[a]!.driver, s.characters[b]!.driver]).toEqual(['human', 'ai']); expect(s.characters[a]!.thought).toBe('');
  const logged = store.db.prepare('SELECT * FROM inputs').all(); expect(JSON.stringify(logged).match(/set_driver/g)).toHaveLength(2);
  while (s.tick % 5) loop.step();
  expect(new Store(path).restore()).toEqual(s);
});
test('a dead DeepSeek never slows the world', async () => {
  fake.reply({ hang: true }); const s = await start(folder()); await until(() => fake.bodies.length === 10);
  const t = s.tick(); await new Promise(r => setTimeout(r, 5000)); expect(s.tick() - t).toBeGreaterThanOrEqual(23);
});
test('the key reaches no viewer, no table and no line on the console', async () => {
  fake.reply({ text: answer }); fake.reply({ text: `{"thought":"x"}` }); fake.reply({ status: 500 }); fake.reply({ status: 401 });
  const dir = folder(), said: string[] = [], s = await start(dir, true, said), { ws, got } = await watch(s);
  await until(() => got.length > 0); ws.send(JSON.stringify({ t: 'follow', id: JSON.parse(got[0]!).characters[0].id }));
  await until(() => said.length > 1 && got.some(m => m.includes('"detail"'))); await s.close(); open = [];
  const dump = [join(dir, 'world.db'), join(dir, 'billing.db')].map(p => {
    const db = new Database(p, { readonly: true });
    return (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[]).map(t => JSON.stringify(db.prepare(`SELECT * FROM "${t}"`).all())).join();
  });
  for (const text of [...got, ...dump, ...said]) expect(text).not.toContain(KEY);
});
test('spending is kept, and goes on from there after a restart', async () => {
  fake.reply({ text: answer }); const dir = folder(), s = await start(dir); await until(() => fake.bodies.length === 10); await s.close(); open = [];
  const said: string[] = []; await start(dir, true, said); expect(said.join()).toMatch(/\$0\.0[1-9]|\$0\.00[1-9]/);
  expect(new BillingStore(join(dir, 'billing.db')).calls(0).length).toBeGreaterThanOrEqual(10);
});
test('the key is found in the environment first, then .env, then .deepseek-key, and a blank file counts as none', () => {
  const dir = folder(), said: string[] = [], key = (env: NodeJS.ProcessEnv) => mindsFrom(settings(env, dir, l => said.push(l)))?.key;
  expect(key({})).toBeUndefined();
  writeFileSync(join(dir, '.deepseek-key'), ' \n', { mode: 0o600 }); expect(key({})).toBeUndefined();
  writeFileSync(join(dir, '.deepseek-key'), `  ${KEY}\n`); expect(key({})).toBe(KEY); expect(said).toEqual([]);
  writeFileSync(join(dir, '.env'), 'DEEPSEEK_API_KEY=\nMETAVILLE_DAILY_CAP=3\n'); expect(key({})).toBe(KEY);
  writeFileSync(join(dir, '.env'), 'DEEPSEEK_API_KEY=from-env-file\nMETAVILLE_DAILY_CAP=3\n'); expect(key({})).toBe('from-env-file');
  expect(mindsFrom(settings({}, dir, () => {}))).toMatchObject({ cap: 3 });
  expect(key({ DEEPSEEK_API_KEY: 'mine' })).toBe('mine'); expect(key({ DEEPSEEK_API_KEY: ' ' })).toBe('from-env-file');
  expect(key({ METAVILLE_KEY_FILES: 'off' })).toBeUndefined();
});
test('the billing file named in .env is the one the town uses', async () => {
  fake.reply({ text: answer }); const dir = folder(), path = join(dir, 'mine.db'); writeFileSync(join(dir, '.env'), `DEEPSEEK_API_KEY=${KEY}\nMETAVILLE_DEEPSEEK_URL=${fake.url}\nMETAVILLE_BILLING_DB=${path}\n`);
  const minds = mindsFrom(settings({}, dir, () => {}))!; expect(minds.billing).toBe(path);
  open.push(await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, minds })); await until(() => fake.bodies.length === 10);
  expect(new BillingStore(path).spent('town', new Date().toISOString().slice(0, 10))).toBeGreaterThan(0);
});
test('a key others can read is warned about, without showing it', () => {
  const dir = folder(), said: string[] = []; writeFileSync(join(dir, '.deepseek-key'), KEY); chmodSync(join(dir, '.deepseek-key'), 0o644);
  settings({}, dir, l => said.push(l)); expect(said).toHaveLength(1); expect(said[0]).toContain('chmod 600'); expect(said[0]).not.toContain(KEY);
});
test('a cap that is not a positive number is refused at the start, in plain words', () => {
  for (const cap of ['abc', '0', '-1', 'Infinity']) expect(() => mindsFrom({ DEEPSEEK_API_KEY: 'k', METAVILLE_DAILY_CAP: cap })).toThrow(`METAVILLE_DAILY_CAP must be a number of dollars above 0, not "${cap}"`);
  expect(() => mindsFrom({ DEEPSEEK_API_KEY: 'k', METAVILLE_MODEL: 'gpt' })).toThrow('gpt');
  expect(mindsFrom({ DEEPSEEK_API_KEY: 'k' })).toMatchObject({ cap: 10, model: 'deepseek-flash' });
  expect(() => mindsFrom({ DEEPSEEK_API_KEY: 'k', METAVILLE_RUN: 'hour' })).toThrow('METAVILLE_RUN_LIMIT');
});
test('at the hour the world mind reviews the town with the larger model, and can be switched off', async () => {
  fake.reply({ text: JSON.stringify({ thought: 'x', actions: [{ type: 'wait', ticks: 3000 }], do: 'nature', reason: 'Dry.', input: { kind: 'set_weather', weather: 'rain', hours: 3 } }) });
  const run = async (world: boolean) => {
    const dir = folder(), s = createWorld(1, 10); s.tick = 35_990; const st = new Store(join(dir, 'world.db')); st.saveSnapshot(s); st.close(); fake.bodies.length = 0;
    const b = await startServer({ port: 0, dbPath: join(dir, 'world.db'), seed: 1, residents: 10, minds: { key: KEY, url: fake.url, cap: 1, billing: join(dir, 'billing.db'), world } }); open.push(b);
    await until(() => b.tick() > 36_006); await b.close(); open = []; const back = new Store(join(dir, 'world.db')).restore()!; return { asked: fake.bodies.filter(x => x.model === 'deepseek-v4-pro').length, weather: back.weather.kind };
  };
  expect(await run(true)).toEqual({ asked: 1, weather: 'rain' }); expect(await run(false)).toEqual({ asked: 0, weather: 'clear' });
}, 30_000);
