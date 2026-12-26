import type { AdminSettings } from './admin';
import { startServer } from './main';
import { adminFrom, mindsFrom, settings, type MindSettings } from './settings';

const say = (line: string): void => console.log(line);
const env = settings(process.env, process.cwd(), say);
let minds: MindSettings | undefined, admin: AdminSettings = {};
try { minds = mindsFrom(env); admin = adminFrom(env); } catch (e) { console.error((e as Error).message); process.exit(1); }
const port = Number(env.METAVILLE_PORT ?? 8797);
const dbPath = env.METAVILLE_DB ?? 'data/world.db';
const server = await startServer({
  port,
  dbPath,
  seed: Number(env.METAVILLE_SEED ?? 1),
  residents: env.METAVILLE_RESIDENTS === '25' ? 25 : 10,
  ...(minds ? { minds } : {}),
  admin,
  ...(env.METAVILLE_HOST ? { host: env.METAVILLE_HOST } : {}),
  say,
  onFail: e => {
    console.error('The world stopped:', e);
    console.error('If it stops again at the same point after a restart, `npm run recover` goes back to before the last rule change. It keeps a copy.');
    process.exit(1);
  },
}).catch((e: NodeJS.ErrnoException) => {
  if (e.message.includes('already running')) { console.error(`${e.message}.`); process.exit(1); }
  if (e.code !== 'EADDRINUSE') throw e;
  console.error(`Port ${port} is already in use. Stop what is using it, or choose another: METAVILLE_PORT=${port + 1} npm run dev`);
  process.exit(1);
});
console.log(`Metaville is running at tick ${server.tick()} on http://127.0.0.1:${server.port}`);

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => {
  if (closing) return;
  closing = true;
  void server.close().then(() => { console.log(`Saved at tick ${server.tick()}`); process.exit(0); });
});
