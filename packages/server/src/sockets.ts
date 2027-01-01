import type { IncomingMessage, Server } from 'node:http';
import { isIP, isIPv6 } from 'node:net';
import { gunzipSync, gzipSync } from 'node:zlib';
import { areasOf, opposed, tally } from '@metaville/sim';
import { speedOf } from './night';
import { ClientMessageSchema, TICKS_PER_DAY, TICKS_PER_SECOND, own, type Disaster, type Id, type Look, type ServerMessage, type WorldEvent, type WorldState, type RoadView } from '@metaville/shared';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type { Controls } from './controls';
import { Director } from './director';
import type { WorldLoop } from './loop';
import type { Store } from './store';
import { MemoryBook } from './mindStore';
import { characterView, detailOf, placesOf } from './view';

// Willowbrook residents only appear in Riverside while visiting it.
const peopleHere = (s: WorldState) => Object.values(s.characters).filter(c => !s.willow || !c.joined || !c.lodged);

const MAX_MESSAGE = 1024;
const MAX_BEHIND = 1024 * 1024;
const NEWS_ON_ARRIVAL = 50;
/** Lines at once, from one address and in all. */
const PER_ADDRESS = 20, IN_ALL = 1000;
/** Everyone is asked this often whether they are still there. Whoever has not answered by the second time is let go. */
const ASK_MS = 5000;

/**
 * Where a line comes from. A home has a whole block of the newer, longer addresses, so those count by their first half.
 * Nothing the visitor says about themselves is believed.
 */
export function addressOf(req: IncomingMessage): string { return home(req.socket.remoteAddress); }
/** The same for a town behind a proxy of its own, which writes at the end of the list whom it is speaking for. All before that is the visitor's word. */
export function behindProxy(req: IncomingMessage): string {
  const told = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim();
  return isIP(told) ? home(told) : addressOf(req);
}
function home(from: string | undefined): string {
  const a = from?.replace(/^::ffff:(?=\d+\.)/, '').replace(/%.*$/, '');
  if (!a) return 'unknown';
  if (!isIPv6(a)) return a;
  const [head = '', tail] = a.split('::'), left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  return [...left, ...(tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0')), ...right].slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':');
}
/** The whole world travels compressed, as bytes. All else is text. */
export const unpack = (raw: RawData, binary: boolean): ServerMessage => JSON.parse(binary ? gunzipSync(raw as Buffer).toString() : String(raw)) as ServerMessage;

/** Public viewing stays available even without an authenticated control connection. */
export function serveViewers(http: Server, loop: WorldLoop, store: Store, whence = addressOf, attach?: (req: IncomingMessage, send: (m: ServerMessage) => void) => ReturnType<Controls['connect']> | undefined): { close(): void; hide(m: Extract<ServerMessage, { t: 'hidden' }>): void } {
  const lines = new Map<string, number>();
  const wss = new WebSocketServer({
    server: http, path: '/ws', maxPayload: 64 * 1024,
    verifyClient: ({ req }, ok) => (wss.clients.size >= IN_ALL ? ok(false, 503, 'Full') : (lines.get(whence(req)) ?? 0) >= PER_ADDRESS ? ok(false, 429, 'Too many from here') : ok(true)),
  });
  // The web server's own errors are passed on here too; whoever started it deals with them.
  wss.on('error', () => {});
  const following = new Map<WebSocket, Id | null>();
  const s = loop.state;
  // What everyone has already been sent, to send only what changed.
  const sent = new Map<Id, string>();
  let things = '', laws = lawsOf(s), land = landOf(s), director = new Director();
  director.onTick(s, []);
  const sceneNow = (): string => (director.current ? JSON.stringify({ t: 'scene', scene: director.current } satisfies ServerMessage) : '');

  const send = (ws: WebSocket, text: string | Buffer, binary = false): void => {
    if (text.length === 0 || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_BEHIND) ws.terminate(); else ws.send(text, { binary });
  };
  // Newcomers share a picture of the world that is up to a second old, and get all that was sent since on top of it.
  let picture: { tick: number; bytes: Buffer; since: Buffer[] } | null = null;
  const wholeNow = (): { bytes: Buffer; since: Buffer[] } => {
    if (!picture || s.tick - picture.tick >= TICKS_PER_SECOND) picture = { tick: s.tick, bytes: gzipSync(JSON.stringify(wholeWorld(s, store))), since: [] };
    return picture;
  };
  const allText = (text: string): void => { const bytes = Buffer.from(text); picture?.since.push(bytes); for (const ws of following.keys()) send(ws, bytes); };
  const all = (m: ServerMessage): void => allText(JSON.stringify(m));
  /** For when everything has changed. */
  const anew = (): void => { picture = null; const { bytes } = wholeNow(); for (const ws of following.keys()) send(ws, bytes, true); };
  const changed = <T extends { id: Id }>(xs: T[]): T[] => xs.filter(x => {
    const text = JSON.stringify(x);
    if (sent.get(x.id) === text) return false;
    sent.set(x.id, text);
    return true;
  });
  // However many follow someone, their life is put into words once a second.
  const book = new MemoryBook(store), lives = new Map<Id, { tick: number; text: string }>();
  const detail = (ws: WebSocket, id: Id | null): void => {
    const character = own(s.characters, id);
    if (!character) return;
    let life = lives.get(character.id);
    // In a town that stands still nothing newer would follow, so an older one will not do.
    if (!life || (loop.paused && life.tick !== s.tick)) lives.set(character.id, life = { tick: s.tick, text: JSON.stringify({ t: 'detail', ...detailOf(s, character, book) } satisfies ServerMessage) });
    send(ws, life.text);
  };

  const tellThings = (): void => {
    const now = JSON.stringify({ t: 'things', nodes: Object.values(s.nodes), buildings: placesOf(s), piles: Object.values(s.piles), ...roadOf(s) } satisfies ServerMessage);
    if (now !== things) { things = now; allText(now); }
  };

  /** All that is told once a second of the town itself. */
  const tellTown = (): void => {
    tellThings();
    // The map and building sizes only travel with the whole world, so a change to either sends it all again. Last, because it holds this tick's news.
    const ground = landOf(s);
    if (ground !== land) { land = ground; anew(); }
    // Too old to be given to anyone, so there is nothing more to add to it.
    if (picture && s.tick - picture.tick >= TICKS_PER_SECOND) picture = null;
    const coming = lawsOf(s);
    if (coming !== laws) { laws = coming; for (const ws of following.keys()) send(ws, coming); }
  };

  const silent = new Set<WebSocket>();
  const ask = setInterval(() => { for (const ws of following.keys()) if (silent.has(ws)) ws.terminate(); else { silent.add(ws); ws.ping(); } }, ASK_MS);
  wss.on('connection', (ws, req) => {
    const client = attach?.(req, m => send(ws, JSON.stringify(m)));
    const from = whence(req); lines.set(from, (lines.get(from) ?? 0) + 1);
    following.set(ws, null);
    const { bytes, since } = wholeNow();
    send(ws, bytes, true); for (const b of since) send(ws, b);
    ws.on('pong', () => silent.delete(ws));
    send(ws, lawsOf(s));
    send(ws, sceneNow());
    if (loop.paused) send(ws, STILL);
    ws.on('close', () => { client?.drop(); following.delete(ws); silent.delete(ws); const n = lines.get(from)! - 1; if (n > 0) lines.set(from, n); else lines.delete(from); });
    ws.on('error', () => ws.terminate());
    ws.on('message', raw => {
      const text = String(raw);
      if (text.length > MAX_MESSAGE) return;
      let json: unknown;
      try { json = JSON.parse(text); } catch { return; }
      const m = ClientMessageSchema.safeParse(json);
      if (!m.success) return;
      if (m.data.t !== 'follow') {
        if (client) client.receive(m.data);
        else if (m.data.t === 'take') send(ws, JSON.stringify({ t: 'control', state: 'ended', message: 'Sign in to play.' }));
        return;
      }
      following.set(ws, m.data.id);
      detail(ws, m.data.id);
    });
  });

  // Ticks stop with the world, but viewers must still hear from us, or they would think the line is dead.
  let paused = loop.paused, /** Up to when everything has been told. A town may go on for a moment between two looks. */ stood = loop.paused ? s.tick : -1;
  const beat = setInterval(() => {
    // What would have been told a moment later, had it gone on.
    if (loop.paused && stood !== s.tick) { stood = s.tick; tellTown(); lives.clear(); for (const [ws, id] of following) detail(ws, id); }
    // Not kept for newcomers, who are told when they come.
    if (loop.paused || paused) { const m = JSON.stringify({ t: 'paused', paused: loop.paused } satisfies ServerMessage); for (const ws of following.keys()) send(ws, m); }
    paused = loop.paused; if (!paused) stood = -1;
  }, 1000);
  loop.onLoad(() => {
    sent.clear(); alive.clear(); for (const id in s.creatures) alive.add(id); lives.clear(); things = ''; land = landOf(s); laws = lawsOf(s); director = new Director(); director.onTick(s, []);
    anew();
    for (const [ws, id] of following) { send(ws, laws); send(ws, sceneNow()); send(ws, STILL); detail(ws, id); }
    stood = s.tick;
  });

  const alive = new Set<Id>(Object.keys(s.creatures));
  const off = loop.onTick((_, events) => {
    if (s.willow?.visitor === null) {
      // A new journey begins with a fresh picture. Avoid encoding a frame
      // for every tick of a time jump while nobody is in Riverside.
      picture = null;
      if (following.size) for (const ws of following.keys()) ws.close(1000, 'Back in Willowbrook');
      return;
    }
    const characters = changed(peopleHere(s).map(c => characterView(s, c)));
    const creatures = changed(Object.values(s.creatures));
    // Whoever has just added a floor may go in at once, and has to find it there.
    if (events.some(e => e.type === 'built_on')) tellThings();
    if (characters.length > 0 || creatures.length > 0 || s.tick % TICKS_PER_SECOND === 0) all({ t: 'frame', tick: s.tick, characters, creatures });
    const news = events.filter(newsworthy);
    if (news.length > 0) all({ t: 'events', events: news });
    // Hunted, or dead: whoever has been watching all along would see it stand there for ever. After the news, for it may have struck once more.
    for (const id of alive) if (!own(s.creatures, id)) { alive.delete(id); sent.delete(id); all({ t: 'gone', id }); }
    for (const id in s.creatures) alive.add(id);
    for (const e of events) if (e.type === 'left' && e.actorId) {
      const id = e.actorId;
      sent.delete(id); lives.delete(id); all({ t: 'gone', id });
      for (const [ws, who] of following) if (who === id) following.set(ws, null);
    }
    const scene = director.onTick(s, events);
    if (scene) all({ t: 'scene', scene });
    if (s.tick % TICKS_PER_SECOND !== 0) return;
    tellTown();
    // About once a second, however fast the night goes by.
    if (s.tick % (TICKS_PER_SECOND * speedOf(s, loop.speed)) !== 0) return;
    lives.clear();
    for (const [ws, id] of following) detail(ws, id);
  });

  // Newcomers get a picture without the line, not the old one and a word to take it back.
  const hide = (m: Extract<ServerMessage, { t: 'hidden' }>): void => { picture = null; const text = JSON.stringify(m); for (const ws of following.keys()) send(ws, text); lives.clear(); for (const [ws, id] of following) detail(ws, id); };
  return { hide, close: () => { off(); clearInterval(beat); clearInterval(ask); for (const ws of wss.clients) ws.terminate(); wss.close(); } };
}

const STILL = JSON.stringify({ t: 'paused', paused: true } satisfies ServerMessage);
/** What is laid of the roads, and what is still to come. */
const roadOf = (s: WorldState): { road?: RoadView } => (s.roads ? { road: { laid: s.roads.laid, coming: (s.roads.going?.tiles ?? []).map(p => p.y * s.width + p.x), ...(s.roads.worn ? { worn: s.roads.worn } : {}) } } : {});
const landOf = (s: WorldState): string => `${s.ruleVersion} ${s.terrain.join()}`;
/** Thoughts travel with the character instead. */
const newsworthy = (e: WorldEvent): boolean => e.type !== 'action_failed' && e.type !== 'thought' && e.type !== 'arrival_refused';

const looksOf = (kinds: Record<string, { look?: Look | undefined }>): Record<string, Look> => Object.fromEntries(Object.entries(kinds).flatMap(([k, x]) => (x.look ? [[k, x.look]] : [])));
const lawsOf = (s: WorldState): string => JSON.stringify({ t: 'laws', laws: Object.values(s.laws), weather: s.weather, season: s.season, disasters: Object.values(s.disasters),
  offices: Object.entries(s.offices ?? {}).flatMap(([k, o]) => { const r = own(s.rules.offices, k); return r ? [{ name: r.name, holders: o.holders, until: o.until, votes: tally(s, o).slice(0, 4) }] : []; }),
  areas: areasOf(s).map(([use, a]) => ({ use, x: a.x, y: a.y, w: a.w, h: a.h, why: a.why, against: opposed(s, a).length })) } satisfies ServerMessage);

function wholeWorld(s: WorldState, store: Store): ServerMessage {
  const sizes = Object.fromEntries(Object.entries(s.rules.buildings).map(([k, b]) => [k, { name: b.name, w: b.w, h: b.h, ...(b.look ? { look: b.look } : {}) }]));
  return {
    t: 'world', world: store.worldId(), tick: s.tick, width: s.width, height: s.height, terrain: s.terrain, sizes, looks: { nodes: looksOf(s.rules.nodes), species: looksOf(s.rules.species) },
    season: s.season, scars: store.since(s.tick - TICKS_PER_DAY, ['disaster_struck']).map(e => ({ kind: e.data.disaster as Disaster['kind'], tick: e.tick })),
    buildings: placesOf(s), nodes: Object.values(s.nodes), piles: Object.values(s.piles), ...roadOf(s),
    characters: peopleHere(s).map(c => characterView(s, c)), creatures: Object.values(s.creatures),
    events: store.recentEvents(NEWS_ON_ARRIVAL),
  };
}
