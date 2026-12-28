import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AdminSettings } from './admin';
import { billingPath } from './billing';
import { masterKey } from './accounts/vault';
import { startServer } from './main';
import { FASTEST, REFUSED, accountsFrom, adminFrom, landFrom, mindsFrom, settings, type AccountSettings, type Land, type Manifest, type MindSettings } from './settings';
import { WrongWorld } from './store';

const say = (line: string): void => console.log(line);
let env = settings(process.env, process.cwd(), say), run: Manifest | undefined;
// Part of a run: all that matters comes from its manifest, and no other setting can change it.
if (env.METAVILLE_MANIFEST) {
  run = JSON.parse(readFileSync(env.METAVILLE_MANIFEST, 'utf8')) as Manifest;
  env = { ...env, METAVILLE_DB: join(dirname(env.METAVILLE_MANIFEST), 'world.db'), METAVILLE_SEED: String(run.seed), METAVILLE_RESIDENTS: String(run.residents), METAVILLE_DAILY_CAP: String(run.dailyCap), METAVILLE_RUN: run.run, METAVILLE_RUN_LIMIT: String(run.limit), METAVILLE_WORLD_MIND: 'on', METAVILLE_LAND: run.land ?? 'settled' };
}
let land: Land = 'wild', minds: MindSettings | undefined, admin: AdminSettings = {}, accounts: AccountSettings | undefined;
try { land = landFrom(env); minds = mindsFrom(env); admin = adminFrom(env); accounts = accountsFrom(env); const file = join(dirname(env.METAVILLE_DB ?? 'data/world.db'), 'master.key'); if (accounts.open || accounts.mode === 'public' || env.METAVILLE_MASTER_KEY || existsSync(file)) { const url = env.METAVILLE_DEEPSEEK_URL?.trim(); accounts = { ...accounts, master: masterKey(env, file, say), billing: billingPath(env), ...(url ? { url } : {}) }; } } catch (e) { console.error((e as Error).message); process.exit(1); }
if (accounts?.mode === 'public' && !accounts.trustProxy) say('METAVILLE_TRUST_PROXY is not set. Behind a proxy all visitors then look like one, and only 20 can watch.');
const port = Number(env.METAVILLE_PORT ?? 8797);
const dbPath = env.METAVILLE_DB ?? 'data/world.db';
// Part of a run whose supervisor is gone already.
const alone = (): boolean => run !== undefined && process.send !== undefined && !process.connected;
if (alone()) process.exit(1);
const server = await startServer({
  port,
  dbPath,
  seed: env.METAVILLE_SEED ? Number(env.METAVILLE_SEED) : randomInt(1, 0x80000000),
  land,
  residents: env.METAVILLE_RESIDENTS === '25' ? 25 : 11,
  ...(minds ? { minds } : {}),
  ...(run ? { expect: run } : {}),
  speed: Math.min(FASTEST, Math.max(1, run?.speed ?? (Number(env.METAVILLE_SPEED) || 1))),
  admin,
  ...(accounts ? { accounts, trustProxy: accounts.trustProxy ?? false } : {}),
  ...(env.METAVILLE_HOST ? { host: env.METAVILLE_HOST } : {}),
  say,
  onFail: e => {
    console.error('The world stopped:', e);
    console.error('If it stops again at the same point after a restart, `npm run recover` goes back to before the last rule change or, if there was none, to the last sound moment. It keeps a copy.');
    process.exit(1);
  },
}).catch(async (e: NodeJS.ErrnoException) => {
  if (e instanceof WrongWorld) { console.error(e.message); await new Promise<void>(ok => { if (process.send) process.send({ refused: e.message }, () => ok()); else ok(); }); process.exit(REFUSED); }
  if (e.message.includes('already running')) { console.error(`${e.message}.`); process.exit(1); }
  if (e.code !== 'EADDRINUSE') throw e;
  console.error(`Port ${port} is already in use. Stop what is using it, or choose another: METAVILLE_PORT=${port + 1} npm run dev`);
  process.exit(1);
});
console.log(`Metaville is running at tick ${server.tick()} on http://127.0.0.1:${server.port}`);

let closing = false;
const close = (): void => {
  if (closing) return;
  closing = true;
  void server.close().then(() => { console.log(`Saved at tick ${server.tick()}`); process.exit(0); });
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, close);
if (run && process.send) {
  setInterval(() => { if (!closing && process.connected) process.send!(server.beat()); }, Number(env.METAVILLE_BEAT_MS ?? 5000));
  // Nobody keeps the time any more, so nothing more is to be spent.
  process.on('disconnect', close);
  if (alone()) close();
}
