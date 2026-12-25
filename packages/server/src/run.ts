import { startServer } from './main';

const env = process.env;
const server = await startServer({
  port: Number(env.METAVILLE_PORT ?? 8787),
  dbPath: env.METAVILLE_DB ?? 'data/world.db',
  seed: Number(env.METAVILLE_SEED ?? 1),
  residents: env.METAVILLE_RESIDENTS === '25' ? 25 : 10,
  onFail: e => { console.error('The world stopped:', e); process.exit(1); },
});
console.log(`Metaville is running at tick ${server.tick()} on http://127.0.0.1:${server.port}`);

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => {
  if (closing) return;
  closing = true;
  void server.close().then(() => { console.log(`Saved at tick ${server.tick()}`); process.exit(0); });
});
