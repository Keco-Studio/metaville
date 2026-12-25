import { startServer } from './main';

const env = process.env;
const port = Number(env.METAVILLE_PORT ?? 8797);
const server = await startServer({
  port,
  dbPath: env.METAVILLE_DB ?? 'data/world.db',
  seed: Number(env.METAVILLE_SEED ?? 1),
  residents: env.METAVILLE_RESIDENTS === '25' ? 25 : 10,
  onFail: e => { console.error('The world stopped:', e); process.exit(1); },
}).catch((e: NodeJS.ErrnoException) => {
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
