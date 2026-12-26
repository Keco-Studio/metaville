import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Input } from '@metaville/shared';
import { createWorld } from '@metaville/sim';
import { History } from './history';
import { LawKeeper, resume } from './lawKeeper';
import { WorldLoop } from './loop';
import type { MindSettings } from './settings';
import { serveViewers } from './sockets';
import { Store, lockWorld } from './store';
import { startThinking } from './thinking';
import { runTrial, stopTrials } from './trial';

export type ServerOptions = {
  port: number; dbPath: string; seed: number; residents: 10 | 25; host?: string; onFail?: (e: unknown) => void;
  /** Without it, everyone lives by habit. */
  minds?: MindSettings;
  /** Where to tell the owner things. */
  say?: (line: string) => void;
};
export type RunningServer = { port: number; tick(): number; submit(input: Input): void; close(): Promise<void> };

/** Brings back the saved world, or makes a new one, and starts running it. */
export async function startServer(o: ServerOptions): Promise<RunningServer> {
  const lock = lockWorld(o.dbPath);
  const store = new Store(o.dbPath), history = new History(store);
  let thinking: ReturnType<typeof startThinking> | undefined;
  const loop = new WorldLoop(resume(store, history) ?? createWorld(o.seed, o.residents), store);
  const keeper = new LawKeeper({ history, trial: runTrial, submit: i => loop.submit(i) });
  loop.keep(keeper);
  if (o.onFail) loop.onFail(o.onFail);
  const http = createServer(serveFiles);
  const viewers = serveViewers(http, loop, store);
  try {
    await new Promise<void>((ok, no) => { http.once('error', no); http.listen(o.port, o.host ?? '127.0.0.1', ok); });
    // Last, so that nothing is spent by a server that could not start.
    thinking = startThinking(loop, store, history, o.minds, o.say ?? (() => {}));
  } catch (e) { viewers.close(); http.close(); store.close(); lock.release(); throw e; }
  loop.start();
  return {
    port: (http.address() as AddressInfo).port,
    tick: () => loop.state.tick,
    submit: input => loop.submit(input),
    close: async () => {
      loop.stop(); viewers.close(); keeper.stop(); stopTrials();
      await thinking?.close();
      await new Promise<void>(ok => { http.close(() => ok()); http.closeAllConnections(); });
      store.close(); lock.release();
    },
  };
}

const SITE = fileURLToPath(new URL('../../web/dist', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
};

function serveFiles(req: IncomingMessage, res: ServerResponse): void {
  const missing = (): void => { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); };
  let path: string;
  try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname); } catch { return missing(); }
  const file = normalize(join(SITE, path === '/' ? 'index.html' : path));
  if (!file.startsWith(SITE + sep) || !existsSync(file) || !statSync(file).isFile()) return missing();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff' });
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
