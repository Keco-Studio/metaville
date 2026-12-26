import type { Server } from 'node:http';
import { ClientMessageSchema, TICKS_PER_DAY, TICKS_PER_SECOND, own, type Disaster, type Id, type Look, type ServerMessage, type WorldEvent, type WorldState } from '@metaville/shared';
import { WebSocket, WebSocketServer } from 'ws';
import { Director } from './director';
import type { WorldLoop } from './loop';
import type { Store } from './store';
import { MemoryBook } from './mindStore';
import { characterView, detailOf } from './view';

const MAX_MESSAGE = 1024;
const MAX_BEHIND = 1024 * 1024;
const NEWS_ON_ARRIVAL = 50;

/** Shows the world to browsers. Nothing they send can change it. */
export function serveViewers(http: Server, loop: WorldLoop, store: Store): { close(): void } {
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 64 * 1024 });
  // The web server's own errors are passed on here too; whoever started it deals with them.
  wss.on('error', () => {});
  const following = new Map<WebSocket, Id | null>();
  const s = loop.state;
  // What everyone has already been sent, to send only what changed.
  const sent = new Map<Id, string>();
  let things = '', laws = lawsOf(s), land = landOf(s), director = new Director();
  director.onTick(s, []);
  const sceneNow = (): string => (director.current ? JSON.stringify({ t: 'scene', scene: director.current } satisfies ServerMessage) : '');

  const send = (ws: WebSocket, text: string): void => {
    if (text === '' || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_BEHIND) ws.terminate(); else ws.send(text);
  };
  const all = (m: ServerMessage): void => { const text = JSON.stringify(m); for (const ws of following.keys()) send(ws, text); };
  const changed = <T extends { id: Id }>(xs: T[]): T[] => xs.filter(x => {
    const text = JSON.stringify(x);
    if (sent.get(x.id) === text) return false;
    sent.set(x.id, text);
    return true;
  });
  // However many follow someone, their life is put into words once a second.
  const book = new MemoryBook(store), lives = new Map<Id, string>();
  const detail = (ws: WebSocket, id: Id | null): void => {
    const character = own(s.characters, id);
    if (!character) return;
    if (!lives.has(character.id)) lives.set(character.id, JSON.stringify({ t: 'detail', ...detailOf(s, character, book) } satisfies ServerMessage));
    send(ws, lives.get(character.id)!);
  };

  wss.on('connection', ws => {
    following.set(ws, null);
    send(ws, JSON.stringify(wholeWorld(s, store)));
    send(ws, lawsOf(s));
    send(ws, sceneNow());
    if (loop.paused) send(ws, STILL);
    ws.on('close', () => following.delete(ws));
    ws.on('error', () => ws.terminate());
    ws.on('message', raw => {
      const text = String(raw);
      if (text.length > MAX_MESSAGE) return;
      let json: unknown;
      try { json = JSON.parse(text); } catch { return; }
      const m = ClientMessageSchema.safeParse(json);
      if (!m.success) return;
      following.set(ws, m.data.id);
      detail(ws, m.data.id);
    });
  });

  // Ticks stop with the world, but viewers must still hear from us, or they would think the line is dead.
  let paused = loop.paused;
  const beat = setInterval(() => {
    if (loop.paused || paused) all({ t: 'paused', paused: loop.paused });
    paused = loop.paused;
  }, 1000);
  loop.onLoad(() => {
    sent.clear(); lives.clear(); things = ''; land = landOf(s); laws = lawsOf(s); director = new Director(); director.onTick(s, []);
    all(wholeWorld(s, store));
    for (const [ws, id] of following) { send(ws, laws); send(ws, sceneNow()); send(ws, STILL); detail(ws, id); }
  });

  const off = loop.onTick((_, events) => {
    // The map and building sizes only travel with the whole world, so a change to either sends it all again.
    if (s.tick % TICKS_PER_SECOND === 0) {
      const now = landOf(s);
      if (now !== land) { land = now; all(wholeWorld(s, store)); }
    }
    const characters = changed(Object.values(s.characters).map(c => characterView(s, c)));
    const creatures = changed(Object.values(s.creatures));
    if (characters.length > 0 || creatures.length > 0 || s.tick % TICKS_PER_SECOND === 0) all({ t: 'frame', tick: s.tick, characters, creatures });
    const news = events.filter(newsworthy);
    if (news.length > 0) all({ t: 'events', events: news });
    const scene = director.onTick(s, events);
    if (scene) all({ t: 'scene', scene });
    if (s.tick % TICKS_PER_SECOND !== 0) return;
    const now = JSON.stringify({ t: 'things', nodes: Object.values(s.nodes), buildings: Object.values(s.buildings), piles: Object.values(s.piles) } satisfies ServerMessage);
    if (now !== things) { things = now; for (const ws of following.keys()) send(ws, now); }
    const coming = lawsOf(s);
    if (coming !== laws) { laws = coming; for (const ws of following.keys()) send(ws, coming); }
    lives.clear();
    for (const [ws, id] of following) detail(ws, id);
  });

  return { close: () => { off(); clearInterval(beat); for (const ws of wss.clients) ws.terminate(); wss.close(); } };
}

const STILL = JSON.stringify({ t: 'paused', paused: true } satisfies ServerMessage);
const landOf = (s: WorldState): string => `${s.ruleVersion} ${s.terrain.join()}`;
/** Thoughts travel with the character instead. */
const newsworthy = (e: WorldEvent): boolean => e.type !== 'action_failed' && e.type !== 'thought';

const looksOf = (kinds: Record<string, { look?: Look | undefined }>): Record<string, Look> => Object.fromEntries(Object.entries(kinds).flatMap(([k, x]) => (x.look ? [[k, x.look]] : [])));
const lawsOf = (s: WorldState): string => JSON.stringify({ t: 'laws', laws: Object.values(s.laws), weather: s.weather, season: s.season, disasters: Object.values(s.disasters) } satisfies ServerMessage);

function wholeWorld(s: WorldState, store: Store): ServerMessage {
  const sizes = Object.fromEntries(Object.entries(s.rules.buildings).map(([k, b]) => [k, { name: b.name, w: b.w, h: b.h, ...(b.look ? { look: b.look } : {}) }]));
  return {
    t: 'world', world: store.worldId(), tick: s.tick, width: s.width, height: s.height, terrain: s.terrain, sizes, looks: { nodes: looksOf(s.rules.nodes), species: looksOf(s.rules.species) },
    season: s.season, scars: store.since(s.tick - TICKS_PER_DAY, ['disaster_struck']).map(e => ({ kind: e.data.disaster as Disaster['kind'], tick: e.tick })),
    buildings: Object.values(s.buildings), nodes: Object.values(s.nodes), piles: Object.values(s.piles),
    characters: Object.values(s.characters).map(c => characterView(s, c)), creatures: Object.values(s.creatures),
    events: store.recentEvents(NEWS_ON_ARRIVAL),
  };
}
