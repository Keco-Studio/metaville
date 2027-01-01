import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import type { Input, WorldState } from '@metaville/shared';
import { bringUpToDate, createWorld, foundWillowbrook, residentCount } from '@metaville/sim';
import { Admissions } from './accounts/admissions';
import { consoleMailer } from './accounts/mail';
import { Mine } from './accounts/me';
import type { Players } from './accounts/players';
import { Routes } from './accounts/routes';
import { Sessions } from './accounts/sessions';
import { Vault } from './accounts/vault';
import { Admin, type AdminSettings } from './admin';
import { Facts } from './facts';
import { Controls } from './controls';
import { answer, guard, fromHere, fromOurPage } from './http';
import { History } from './history';
import { LawKeeper, resume } from './lawKeeper';
import { WorldLoop } from './loop';
import type { AccountSettings, MindSettings } from './settings';
import { Moderation, useWords } from './moderation';
import { addressOf, behindProxy, serveViewers } from './sockets';
import { Store, WrongWorld, lockWorld } from './store';
import { startRoutines, startThinking, type Thinking } from './thinking';
import { Auditor } from './auditor';
import { Solo, openMarket } from './solo';
import { runProbe, runTrial, stopTrials } from './trial';

export type ServerOptions = {
  port: number; dbPath: string; seed: number; residents: 10 | 11 | 25; /** `wild`: open land where people build everything themselves. */ land?: 'settled' | 'wild'; host?: string; onFail?: (e: unknown) => void;
  /** Without it, everyone lives by habit. */
  minds?: MindSettings;
  /** For the owner's page. Without a password, one is made up and told at each start. */
  admin?: AdminSettings;
  /** What must be true of the saved world, or it is not started. A new world is marked with it. */
  expect?: { run: string; phase: string; residents: number };
  /** Times faster than usual. */
  speed?: number;
  /** For tests of many viewers, which all come from one computer. The real program never sets it. */
  addressOf?: (req: IncomingMessage) => string;
  /** For people who send in characters. Without it nobody new can come in. */
  accounts?: AccountSettings;
  /** Only the separate, local single-player launcher enables this. */
  solo?: true;
  /** The local village square and the road to Riverside. */
  willow?: true;
  /** Where the built page is, if not in its usual place. */
  site?: string;
  /** The town is behind a proxy of its own, which says where visitors come from. */
  trustProxy?: boolean;
  /** Where to tell the owner things. */
  say?: (line: string) => void;
};
/** The parts of a running server, for tests that need to look closer. */
export type Inside = { loop: WorldLoop; state: WorldState; sessions: Sessions; door: Admissions; players: Players | null };
export type RunningServer = { inside: Inside; port: number; tick(): number; submit(input: Input): void; /** How it is doing, for whoever keeps it running. */ beat(): Beat; close(): Promise<void> };
export type Beat = { tick: number; people: number; behindMs: number; memoryMb: number; /** Dollars, by this run or else today. */ spent: number; refused?: string };

/** Brings back the saved world, or makes a new one, and starts running it. */
export async function startServer(o: ServerOptions): Promise<RunningServer> {
  if (o.willow && (!o.solo || o.land==='wild' || o.residents!==11)) throw new Error('Willowbrook needs the local settled map.');
  if (o.solo && (o.accounts || o.minds || o.expect || o.trustProxy || (o.host !== undefined && o.host !== '127.0.0.1'))) {
    throw new Error('Single player requires its own local town without accounts, a proxy or AI.');
  }
  const lock = lockWorld(o.dbPath);
  const store = new Store(o.dbPath), history = new History(store);
  let thinking: Thinking | undefined;
  let world: WorldState;
  try {
    // Asked first, because even waking a world up can change it.
    if (o.expect) store.belongsTo(o.expect);
    if (o.solo) store.belongsTo({ run: 'three-single-player', phase: o.willow ? 'willowbrook' : o.land ?? 'settled' });
    const saved = resume(store, history);
    if (!saved) o.say?.(`New ${o.land ?? 'settled'} village with seed ${o.seed}`);
    world = saved ?? createWorld(o.seed, o.residents, o.land, o.solo ? 'riverside' : undefined);
    // Upgrade after replay. WorldLoop snapshots this state before it advances.
    bringUpToDate(world, store.sizedByLaw(world));
    if (!saved && o.solo && o.land !== 'wild') {
      openMarket(world, o.willow ? 9 + 1/6 : 9.5);
      if (o.willow) foundWillowbrook(world);
    }
    const people = residentCount(world);
    if (o.expect && people !== o.expect.residents) throw new WrongWorld(`This world has ${people} people instead of ${o.expect.residents}`);
  } catch (e) { store.close(); lock.release(); throw e; }
  const loop = new WorldLoop(world, store, o.speed);
  const keeper = new LawKeeper({ history, trial: runTrial, submit: i => loop.submit(i) });
  loop.keep(keeper);
  const auditor = new Auditor({ history, probe: runProbe });
  loop.onTick((s, events) => auditor.onTick(s, events)); loop.onLoad(() => auditor.reset());
  const whence = o.addressOf ?? (o.trustProxy ? behindProxy : addressOf);
  if (o.accounts?.master) store.keepPrivate();
  const master = o.accounts?.master ?? randomBytes(32);
  const door = new Admissions({ store, state: loop.state, secret: createHmac('sha256', master).update('digests').digest(), now: Date.now });
  const solo = o.solo ? new Solo(door, loop) : undefined;
  // The five local players are part of this map. Admission has no accounts for them.
  if (!o.willow) { loop.welcome(door); loop.onLoad(() => door.reconcile()); }
  if (o.onFail) loop.onFail(o.onFail);
  const password = o.admin?.password ?? randomBytes(9).toString('base64url'), admin = new Admin(password, o.admin?.origin, { loop, store, history, keeper, moderation: () => moderation, thinking: () => thinking, path: o.dbPath, whence });
  const say = (line: string): void => { admin.heard(line); o.say?.(line); };
  const facts = new Facts(loop, store, history), http = createServer((req, res) => { guard(res, o.accounts?.mode === 'public'); if (!healthy(loop, req, res) && !admin.handle(req, res) && !solo?.handle(req, res) && !routes?.handle(req, res) && !facts.handle(req, res)) serveFiles(req, res, o.site ?? SITE, world.willow?.visitor === null); });
  useWords(join(dirname(o.dbPath), 'filter.txt'));
  let moderation: Moderation | undefined, routes: Routes | undefined, sessions: Sessions | undefined;
  let controls: Controls | undefined;
  const viewers = serveViewers(http, loop, store, whence, (req, send) => {
    if (solo && controls && fromHere(req) && fromOurPage(req)) return controls.connect(solo.session, send);
    if (!o.accounts || !controls || !sessions) return;
    if (o.accounts.mode === 'local' ? !fromHere(req) || !fromOurPage(req) : !o.accounts.publicUrl || !fromOurPage(req, o.accounts.publicUrl)) return;
    const session = sessions.sessionFor(req.headers.cookie);
    return session ? controls.connect(session.sessionId, send) : undefined;
  });
  try {
    await new Promise<void>((ok, no) => { http.once('error', no); http.listen(o.port, o.host ?? '127.0.0.1', ok); });
    // Its own address may only be known now.
    const { mode, open, mailer, publicUrl = `http://127.0.0.1:${(http.address() as AddressInfo).port}` } = o.accounts ?? { mode: 'local' as const, open: false, mailer: consoleMailer };
    sessions = new Sessions(store.db, { mailer, publicUrl, open, now: Date.now });
    moderation = new Moderation({ store, loop, sessions, door, players: () => thinking?.players ?? null, mailer, now: Date.now, hidden: m => { facts.refresh(); viewers.hide(m); } });
    // Last, so that nothing is spent by a server that could not start.
    thinking = solo ? startRoutines(loop) : startThinking(loop, store, history, o.minds, say, o.accounts?.master && { door, sessions, vault: new Vault(store.db, o.accounts.master), mailer, publicUrl, ...(o.accounts.billing ? { billing: o.accounts.billing } : {}), ...(o.accounts.url ? { url: o.accounts.url } : {}) });
    const { players } = thinking, mine = players && new Mine({ store, loop, sessions, door, players, mailer, publicUrl, now: Date.now, addressOf: whence });
    const auth = sessions;
    controls = new Controls(loop, session => {
      if (solo && session === solo.session) return solo.character();
      const who = auth.activeAccount(session);
      return who && players ? players.controlledCharacter(who.id) : null;
    }, id => !!players?.mindOf(id), Date.now, session => {
      const who = auth.activeAccount(session), p = who && players?.forAccount(who.id);
      return !p ? 'Sign in to play.' : !p.characterId || p.state === 'waiting' ? 'You have nobody in town.' : 'You have paused them. Press "Go on" on your page first.';
    });
    auth.onRevoked(session => controls?.revoke(session));
    routes = new Routes({ sessions, moderation, mine, open, characterOf: a => door.characterOf(a), mode, publicUrl, addressOf: whence });
    const page = `http://127.0.0.1:${(http.address() as AddressInfo).port}/admin.html`;
    o.say?.(o.admin?.password ? `The owner's page: ${page}` : `The owner's page: ${page}, password for this run: ${password}`);
  } catch (e) { sessions?.close(); viewers.close(); http.close(); store.close(); lock.release(); throw e; }
  loop.catchUpSquare();
  loop.start();
  return {
    inside: { loop, state: loop.state, sessions, door, players: thinking.players },
    port: (http.address() as AddressInfo).port,
    tick: () => loop.state.tick,
    submit: input => loop.submit(input),
    beat: () => { const m = thinking?.spending(); return { tick: loop.state.tick, people: residentCount(loop.state), behindMs: Math.round(loop.behindMs), memoryMb: Math.round(process.memoryUsage().rss / 1e6), spent: m?.run?.spent ?? m?.today ?? 0 }; },
    close: async () => {
      loop.stop(); viewers.close(); keeper.stop(); auditor.reset(); stopTrials();
      await thinking?.close();
      await new Promise<void>(ok => { http.close(() => ok()); http.closeAllConnections(); });
      sessions?.close(); store.close(); lock.release();
    },
  };
}

const STILL_MS = 10_000;
/** For whoever keeps the program running. A world that the owner stopped is well, since starting the program again would not help. */
export const health = (loop: WorldLoop, now: number): { ok: boolean; tick: number; paused: boolean } => ({ ok: loop.paused || loop.state.willow?.visitor === null || loop.waitingForTraveller || now - loop.movedAt < STILL_MS, tick: loop.state.tick, paused: loop.paused });
function healthy(loop: WorldLoop, req: IncomingMessage, res: ServerResponse): boolean {
  if (req.url?.split('?')[0] !== '/health') return false;
  const h = health(loop, performance.now());
  if (req.method === 'GET') answer(res, h.ok ? 200 : 503, h); else answer(res, 405, { error: 'Not like that.' });
  return true;
}

const SITE = fileURLToPath(new URL('../../web/dist', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json',
};

function serveFiles(req: IncomingMessage, res: ServerResponse, folder: string, square: boolean): void {
  const missing = (): void => { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); };
  let path: string;
  try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname); } catch { return missing(); }
  if (path === '/' || path === '/index.html' || path === '/willow.html') path = square ? 'willow.html' : 'index.html';
  const file = normalize(join(folder, path)), found = file.startsWith(folder + sep) ? siteFile(file) : null;
  if (!found) return missing();
  // Names under assets change with what is in them, so those can be kept for good. All else is asked about each time.
  const headers = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', etag: found.tag, vary: 'accept-encoding', 'cache-control': file.startsWith(join(folder, 'assets') + sep) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (req.headers['if-none-match'] === found.tag) { res.writeHead(304, headers).end(); return; }
  const small = found.small && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')), body = small ? found.small! : found.body;
  res.writeHead(200, { ...headers, 'content-length': body.length, ...(small ? { 'content-encoding': 'gzip' } : {}) }).end(body);
}
type SiteFile = { tag: string; body: Buffer; small: Buffer | null };
const site = new Map<string, SiteFile>();
/** A file of the site, read and compressed once for as long as it stays the same. */
function siteFile(file: string): SiteFile | null {
  try {
    const at = statSync(file), tag = `"${at.size.toString(36)}-${Math.round(at.mtimeMs).toString(36)}"`, old = site.get(file);
    if (!at.isFile()) return null;
    if (old?.tag === tag) return old;
    const body = readFileSync(file), made = { tag, body, small: /\.(html|js|css|svg|json)$/.test(file) ? gzipSync(body) : null };
    site.set(file, made);
    return made;
  } catch { return null; }
}
