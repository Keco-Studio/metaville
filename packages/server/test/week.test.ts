import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld } from '@metaville/sim';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { fakeDeepSeek, type Fake } from '../../minds/test/fake';
import { BillingStore, Store, landFrom, startServer } from '../src/index';
import { PHASES, newRun, shortOfMoney, silence, supervise, type Manifest } from '../scripts/week';
import { alike, readRun, weekText, type Day, type Entry } from '../scripts/weekReport';

const HOUR = 3_600_000, T0 = Date.parse('2026-12-28T20:00:00Z');
let fake: Fake, root: string;
beforeEach(async () => { fake = await fakeDeepSeek(); root = mkdtempSync(join(tmpdir(), 'metaville-week-')); });
afterEach(async () => { await fake.close(); });
const make = (more: Partial<Manifest> = {}): { dir: string; m: Manifest } => { const r = newRun('rehearsal', root); Object.assign(r.m, more); writeFileSync(join(r.dir, 'manifest.json'), JSON.stringify(r.m)); return r; };
const env = (): NodeJS.ProcessEnv => ({ ...process.env, METAVILLE_KEY_FILES: 'off', DEEPSEEK_API_KEY: 'sk-fake', METAVILLE_DEEPSEEK_URL: fake.url, METAVILLE_BILLING_DB: join(root, 'billing.db'), METAVILLE_PORT: '0' });
const lines = (dir: string): Entry[] => (existsSync(join(dir, 'week.log')) ? readFileSync(join(dir, 'week.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l) as Entry) : []);
const quick = { beatMs: 300, waits: [100, 200], lineMs: 2500, say: () => {} };

test('each phase has its own people, hours and limits, and every start of one is a new town', () => {
  expect(PHASES).toEqual({ rehearsal: { residents: 11, hours: 24, dailyCap: 5, limit: 5, land: 'wild' }, full: { residents: 25, hours: 168, dailyCap: 10, limit: 70, land: 'wild' }, quick: { residents: 11, hours: 8, dailyCap: 2, limit: 1, speed: 10, land: 'wild' } });
  const a = newRun('full', root), b = newRun('full', root); expect(a.dir).not.toBe(b.dir); expect(a.m.run).not.toBe(b.m.run); expect(JSON.parse(readFileSync(join(a.dir, 'manifest.json'), 'utf8'))).toEqual(a.m); expect(a.m).toMatchObject({ phase: 'full', residents: 25 }); expect(existsSync(join(a.dir, 'world.db'))).toBe(false);
});
test('a killed town is started again and the run still gets all its time', async () => {
  const { dir, m } = make({ hours: 9000 / HOUR }); let killed = 0;
  const end = await supervise(dir, { ...quick, waits: [1500], env: env(), onBeat: (b, pid) => { if (!killed && b.tick > 18_012) { killed = b.tick; process.kill(pid, 'SIGKILL'); } } });
  expect(end).toBe('finished'); expect(killed).toBeGreaterThan(0); const log = lines(dir); expect(log.filter(l => l.kind === 'stopped')).toHaveLength(1); expect(log.filter(l => l.kind === 'gap').length).toBeGreaterThanOrEqual(1); expect(log.at(-1)).toMatchObject({ kind: 'finished', run: m.run, population: 11 });
  const hours = log.filter(l => l.kind === 'hour'); expect(hours.length).toBeGreaterThanOrEqual(2); for (const h of hours) expect(h).toMatchObject({ run: m.run, phase: 'rehearsal', population: 11 });
  const { active } = JSON.parse(readFileSync(join(dir, 'heartbeat.json'), 'utf8')) as { active: number }; expect(active).toBeGreaterThanOrEqual(9000); expect(active).toBeLessThan(10_500);
  // Awake for that long and no longer: the time it lay dead is not in it.
  const s = new Store(join(dir, 'world.db')); expect((s.restore()!.tick - 18_000) / 5).toBeGreaterThan(8); s.close(); expect(fake.bodies.length).toBeGreaterThan(0); const asked = fake.bodies.length; await new Promise(r => setTimeout(r, 1500)); expect(fake.bodies).toHaveLength(asked);
}, 60_000);
test('it gives up on a town that cannot start, and says so', async () => {
  const { dir } = make(); writeFileSync(join(dir, 'world.db'), 'this is not a town'); const said: string[] = [];
  expect(await supervise(dir, { ...quick, env: env(), say: l => said.push(l) })).toBe('gave up'); expect(lines(dir).filter(l => l.kind === 'stopped')).toHaveLength(5); expect(lines(dir).at(-1)!.kind).toBe('gave up'); expect(said.join()).toMatch(/gave up/i);
}, 60_000);
test('a town with the wrong number of people, or of another run, is refused before anything is asked or lived', async () => {
  const { dir } = make({ residents: 25, phase: 'full' }), db = join(dir, 'world.db'); const a = new Store(db); a.saveSnapshot(createWorld(1, 10)); a.close();
  expect(await supervise(dir, { ...quick, env: env() })).toBe('refused'); expect(lines(dir).at(-1)).toMatchObject({ kind: 'refused', why: expect.stringContaining('10') });
  const b = new Store(db); expect(b.restore()!.tick).toBe(createWorld(1, 10).tick); b.close(); expect(fake.bodies).toHaveLength(0);
  const other = { port: 0, dbPath: join(root, 'x.db'), seed: 1, residents: 10 as const }; await (await startServer({ ...other, expect: { run: 'a', phase: 'rehearsal', residents: 10 } })).close();
  await expect(startServer({ ...other, expect: { run: 'b', phase: 'rehearsal', residents: 10 } })).rejects.toThrow(/another run/); await expect(startServer({ ...other, expect: { run: 'a', phase: 'full', residents: 10 } })).rejects.toThrow(/another run/);
}, 30_000);
test('a new town begins with huts and plots, and one of the old kind if asked for', async () => {
  expect(landFrom({})).toBe('wild'); expect(landFrom({ METAVILLE_LAND: 'settled' })).toBe('settled'); expect(() => landFrom({ METAVILLE_LAND: 'moon' })).toThrow(/wild or settled/);
  const kinds = (dir: string) => { const s = new Store(join(dir, 'world.db')), all = new Set(Object.values(s.restore()!.buildings).map(b => b.kind)); s.close(); return [...all]; };
  // What the manifest says counts, whatever the settings are. One from before there was a choice says nothing.
  const [a, b] = [make({ hours: 2000 / HOUR }), make({ hours: 2000 / HOUR, land: undefined })]; await Promise.all([a, b].map(r => supervise(r.dir, { ...quick, env: { ...env(), METAVILLE_LAND: 'settled' } })));
  expect(kinds(a.dir)).toEqual(['hut']); expect(kinds(b.dir)).toContain('market');
}, 30_000);
test('the same run cannot be going twice', async () => {
  const { dir } = make({ hours: 4000 / HOUR }), first = supervise(dir, { ...quick, env: env() }); await expect(supervise(dir, { ...quick, env: env() })).rejects.toThrow(/already/); expect(await first).toBe('finished'); expect(await supervise(dir, { ...quick, env: env() })).toBe('finished');
}, 30_000);
test('a quick test does not begin on a day whose money is nearly gone, and says what is left', () => {
  const quick = PHASES.quick; expect(shortOfMoney(quick, 0)).toBeNull(); expect(shortOfMoney(quick, 1)).toBeNull();
  // What really happened: $1.86 of the $2 were gone, so the people thought on the first day and lived by habit on the second.
  expect(shortOfMoney(quick, 1.86)).toMatch(/\$1\.86 of the \$2.*\$0\.14.*\$1.*00:00 UTC/); expect(shortOfMoney(quick, 5)).toContain('$0.00');
  // The longer ones go on into the next day, where there is money again.
  expect(shortOfMoney(PHASES.rehearsal, 4.9)).toBeNull(); expect(shortOfMoney(PHASES.full, 9.9)).toBeNull();
});
test('a run keeps to both limits over eight dates, whatever else is paid for on them', () => {
  const b = new BillingStore(join(root, 'b.db')); b.startRun('w', 70); let spent = 0, stopped = '';
  for (let d = 0; d < 8; d++) { const day = new Date(T0 + d * 24 * HOUR).toISOString().slice(0, 10); if (d === 2) (b.tryReserve('town', day, 10, 4) as { settle(n: number): void }).settle(4); for (;;) { const r = b.tryReserve('town', day, 10, 0.5, 'w'); if (typeof r === 'string') { stopped = r; break; } r.settle(0.5); spent += 0.5; } expect(b.spent('town', day)).toBeLessThanOrEqual(10); }
  expect(spent).toBe(70); expect(stopped).toBe('run'); expect(b.runDays('w')).toMatchObject({ '2026-12-28': 10, '2026-12-30': 6, '2026-12-31': 10 }); expect(Object.values(b.runDays('w')).reduce((x, y) => x + y)).toBe(70); b.close();
});
test('a cap the owner once raised does not raise that of a run', async () => {
  const p = join(root, 'billing.db'), b = new BillingStore(p); b.setCap('town', 5, 500); b.close(); const said: string[] = [], o = { port: 0, seed: 1, residents: 10 as const, say: (l: string) => said.push(l) }, minds = { key: 'sk-fake', url: fake.url, cap: 5, billing: p };
  await (await startServer({ ...o, dbPath: join(root, 'a.db'), minds: { ...minds, run: { id: 'r', limit: 5 } } })).close(); expect(said.join()).toContain('of $5 spent'); await (await startServer({ ...o, dbPath: join(root, 'b.db'), minds })).close(); expect(said.join()).toContain('of $500 spent');
});

test('lowering the cap of a run leaves that of the usual town alone', async () => {
  const p = join(root, 'billing.db'), b = new BillingStore(p); b.setCap('town', 10, 2); b.close(); const o = { seed: 1, residents: 10 as const, port: 0, admin: { password: 'a good password' } }, minds = { key: 'sk-fake', url: fake.url, billing: p };
  const s = await startServer({ ...o, dbPath: join(root, 'a.db'), minds: { ...minds, cap: 5, run: { id: 'r', limit: 5 } } }), at = `http://127.0.0.1:${s.port}`, post = (what: string, body: object, cookie = '') => fetch(`${at}/admin/api/${what}`, { method: 'POST', headers: { origin: at, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const cookie = (await post('login', { password: 'a good password' })).headers.get('set-cookie')!.split(';')[0]!; expect((await post('cap', { dollars: 3 }, cookie)).status).toBe(200); await s.close(); const said: string[] = [];
  await (await startServer({ ...o, dbPath: join(root, 'b.db'), say: l => said.push(l), minds: { ...minds, cap: 10 } })).close(); expect(said.join()).toContain('of $2 spent'); await (await startServer({ ...o, dbPath: join(root, 'a.db'), say: l => said.push(l), minds: { ...minds, cap: 5, run: { id: 'r', limit: 5 } } })).close(); expect(said.join()).toContain('of $3 spent');
});

/** A run as its log tells it, of so many hours, without a town. */
function told(hours: number, change: (l: Entry[]) => Entry[] = x => x): string {
  const { dir, m } = make({ hours, residents: 25, phase: 'full', start: new Date(T0).toISOString() }), at = (h: number) => new Date(T0 + h * HOUR).toISOString(), base = { run: m.run, phase: 'full' as const, population: 25 };
  const log: Entry[] = [{ ...base, kind: 'started', at: at(0) }, ...Array.from({ length: hours }, (_, i): Entry => ({ ...base, kind: 'hour', at: at(i + 1), tick: 18_000 * (i + 2), active: i + 1, behindMs: 2, memoryMb: 100, spent: 0.3 * (i + 1), sales: 3, collapsed: 0, laws: i === 5 ? 1 : 0, errors: 0, actions: { talk: 2, gather: 8 } })), { ...base, kind: 'finished', at: at(hours), active: hours }];
  writeFileSync(join(dir, 'week.log'), change(log).map(l => JSON.stringify(l)).join('\n') + '\n'); const s = new Store(join(dir, 'world.db')), w = createWorld(1, 25); s.saveSnapshot(w); s.db.prepare("INSERT INTO meta VALUES ('run', ?)").run(JSON.stringify({ run: m.run, phase: 'full' })); s.close(); return dir;
}
const read = (dir: string) => readRun(dir, join(root, 'billing.db'));
test('hours that nobody can account for are told as a gap and are not counted', () => {
  const whole = weekText(read(told(30))); expect(whole).toContain('30.0 of 30 hours'); expect(whole).toContain('No gaps'); expect(whole).toMatch(/ok +All 30 hours/);
  const dir = told(30, l => [...l.slice(0, 11), { ...l[0]!, kind: 'gap', at: new Date(T0 + 13 * HOUR).toISOString(), from: new Date(T0 + 10 * HOUR).toISOString() } as Entry, ...l.slice(14).map(x => ({ ...x, ...(x.active ? { active: x.active - 3 } : {}) }) as Entry)]), text = weekText(read(dir));
  expect(text).toContain('27.0 of 30 hours'); expect(text).toMatch(/2026-12-29 06:00 to 2026-12-29 09:00/); expect(text).toMatch(/NO +All 30 hours/);
  // Even if the program that keeps the log was itself gone, and could not say so.
  expect(weekText(read(told(30, l => l.filter((_, i) => i < 11 || i > 13))))).toMatch(/2026-12-29 06:00 to 2026-12-29 10:00/);
});
test('a day without a sale, a talkative town and an overspent day are all told', () => {
  expect(weekText(read(told(30)))).toMatch(/ok +Something was sold in every 24 hours/); expect(weekText(read(told(60, l => l.map((x, i) => (i > 20 && i < 46 ? { ...x, sales: 0 } : x) as Entry))))).toMatch(/NO +Something was sold in every 24 hours/);
  expect(weekText(read(told(30, l => l.map(x => ({ ...x, actions: { talk: 5, gather: 5 } }) as Entry))))).toMatch(/NO +Talking is under 30%.*50%/);
  const b = new BillingStore(join(root, 'billing.db')), dir = told(30), { run } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest; b.startRun(run, 70); (b.tryReserve('town', '2026-12-29', 99, 12, run) as { settle(n: number): void }).settle(12); b.close(); expect(weekText(read(dir))).toMatch(/NO +Never over the limits/);
});
test('a run the owner had to rescue does not say that they did nothing', () => {
  const rescued = weekText(read(told(30, l => [...l.slice(0, 9), { ...l[0]!, kind: 'gave up', at: l[8]!.at }, { ...l[0]!, at: l[8]!.at }, ...l.slice(9)] as Entry[]))); expect(rescued).toMatch(/NO +The owner had to do nothing.*started it again 1/); expect(rescued).toMatch(/Gave up +1/); expect(rescued).toContain('Finished.');
  expect(weekText(read(told(30)))).toMatch(/ok +The owner had to do nothing\n/); expect(weekText(read(told(30)))).toMatch(/Gave up +0/);
});
test('hours in which no AI planned anything are told, and most of a week like that is not a success', () => {
  const quiet = (from: number) => weekText(read(told(60, l => l.map((x, i) => (i > from && x.kind === 'hour' ? { ...x, actions: {} } : x) as Entry)))); expect(quiet(10)).toMatch(/Hours on habit +50 of 60/); expect(quiet(10)).toMatch(/NO +People thought for themselves in most hours \(10 of 60\)/); expect(quiet(50)).toMatch(/Hours on habit +10 of 60/); expect(quiet(50)).toMatch(/ok +People thought for themselves in most hours/);
});
test('a town whose supervisor goes away while it is starting stops too', async () => {
  for (const after of [0, 60, 150]) { const { dir } = make(), t = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), join(import.meta.dirname, '../src/run.ts')], { env: { ...env(), METAVILLE_MANIFEST: join(dir, 'manifest.json') }, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }); setTimeout(() => t.disconnect(), after); const code = await Promise.race([new Promise(r => t.once('exit', c => r(c))), new Promise(r => setTimeout(r, 8000, 'still running'))]); t.kill('SIGKILL'); expect(code, `${after} ms`).not.toBe('still running'); }
}, 40_000);
test('a computer that slept is not a town that hangs', () => {
  let now = 0; const s = silence(5000, () => now), pass = (ms: number, step = 5000): boolean => { let hung = false; for (const end = now + ms; now < end;) { now += step; hung ||= s.hung(); } return hung; };
  expect(pass(55_000)).toBe(false); expect(pass(10_000)).toBe(true); s.heard(); now += 3_600_000; expect(s.hung()).toBe(false); expect(pass(55_000)).toBe(false); expect(pass(10_000)).toBe(true);
});
test('a report of mixed runs or people is refused', () => {
  expect(() => read(told(30, l => l.map((x, i) => (i === 9 ? { ...x, run: 'other' } : x))))).toThrow(/another run/); expect(() => read(told(30, l => l.map((x, i) => (i === 9 ? { ...x, population: 10 } : x))))).toThrow(/10 people/);
  const dir = told(30), db = new Database(join(dir, 'world.db')); db.prepare("UPDATE meta SET value = '{\"run\":\"other\",\"phase\":\"full\"}' WHERE key = 'run'").run(); db.close(); expect(() => read(dir)).toThrow(/another run/);
});
test('three days alike in a row are warned of, and different days are not', () => {
  const day = (n: number, twist = 0): Day => ({ day: n, actions: { item_gathered: 50, talked: 10 + twist * 40, item_crafted: 20 }, prices: { grain: 4 + twist * 4, bread: 9 }, best: twist ? 'c12' : 'c11', pairs: twist ? { 'c13 c14': 4 } : { 'c11 c12': 5 } });
  const same = alike([day(1), day(2), day(3)]); expect(same.apart.map(d => d.apart)).toEqual([0, 0]); expect(same.warnings).toEqual(['Days 1, 2 and 3 were nearly the same']); expect(alike([day(1), day(2), day(3, 1), day(4)]).warnings).toEqual([]); expect(alike([day(1), day(3), day(4)]).warnings).toEqual([]); expect(alike([day(1), day(2, 1)]).apart[0]!.apart).toBeGreaterThan(0.4);
});
