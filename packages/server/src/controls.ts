import { randomBytes } from 'node:crypto';
import { oneLine } from '@metaville/minds';
import { TICKS_PER_SECOND, willowId, type Action, type ActionError, type Character, type ClientMessage, type Direction, type Id, type Pos, type ServerMessage, type WorldEvent } from '@metaville/shared';
import { actionError, explain, explainTo, isWalkable, optionsFor } from '@metaville/sim';
import type { WorldLoop } from './loop';
import { clean } from './moderation';
import { doing } from './view';

const IDLE = 300_000, GRACE = 15_000, HOLD = 2000;
const steps = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] } as const;
type Send = (m: ServerMessage) => void;
type Client = { session: string; send: Send };
type Command = Exclude<ClientMessage, { t: 'follow' }>;
type Lease = {
  id: Id; client: Client; /** Known to the page that holds it, so that it can come back before its old line is known to be dead. */ token: string; idleAt: number; lostAt?: number;
  pending?: Action; last?: Action; dir?: Direction; /** Where they stood when the key went down. */ from?: Pos; heldUntil: number; stop?: boolean;
  nextUpdate: number; lastPanel?: string;
};

/** Why nobody can drive them just now. Null if they can. */
const cannot = (c: Character | undefined): string | null => !c?.joined ? 'They are not in town any more.' : c.lodged ? 'They are resting at the inn. Your page says why.' : c.status === 'collapsed' ? 'They have collapsed and will be back on their feet at dawn.' : null;

/** One live connection per body. Only the tick can turn a pending intention into a logged plan. */
export class Controls {
  private leases = new Map<Id, Lease>();
  private handedBack = false;

  // Keep a local traveller still between pages, on a dropped connection
  // and after a restart. Only an explicit release or idle timeout hands
  // their bag to the routine. Hosted players keep the usual grace period.
  get waitingForTraveller(): boolean {
    const s = this.loop.state, guest = s.willow?.visitor;
    if (guest == null || this.handedBack) return false;
    const id = willowId(guest), c = s.characters[id], lease = this.leases.get(id);
    return c?.driver === 'human' && !cannot(c) && (!lease || lease.lostAt !== undefined);
  }

  constructor(private loop: WorldLoop, private character: (session: string) => Id | null,
    private hasMind: (id: Id) => boolean, private now = Date.now, /** Why a session has nobody to drive. */ private why: (session: string) => string = () => 'Sign in to play.') {
    loop.control(this);
    loop.onTick((_, events) => this.report(events));
    loop.onLoad(() => { for (const l of this.leases.values()) this.end(l, 'The town went back in time.'); });
  }

  connect(session: string, send: Send) {
    const client = { session, send };
    let closed = false, start = this.now(), count = 0;
    return {
      receive: (m: Command) => {
        if (closed) return;
        const now = this.now();
        if (now - start >= 1000) { count = 0; start = now; }
        if (++count > 20 && m.t !== 'release' && !(m.t === 'walk' && !m.dir)) return;
        this.receive(client, m, now);
      },
      drop: () => {
        closed = true;
        for (const l of this.leases.values()) if (l.client === client && !l.lostAt) {
          l.lostAt = this.now() + GRACE; l.dir = undefined; l.pending = undefined; l.stop = true;
        }
      },
    };
  }

  revoke(session: string): void {
    for (const l of this.leases.values()) if (l.client.session === session) this.end(l, 'Signed out.');
  }

  /** Also called while the world is paused. */
  expire(): void {
    const now = this.now();
    for (const l of this.leases.values()) {
      const c = this.loop.state.characters[l.id];
      const no = this.character(l.client.session) !== l.id ? this.why(l.client.session) : cannot(c);
      if (no) this.end(l, no);
      else if (now >= l.idleAt) this.end(l, 'Control ended after five minutes without input.');
      else if (l.lostAt && now >= l.lostAt) this.end(l, 'Disconnected.');
      else if (l.dir && now >= l.heldUntil) { l.dir = undefined; l.stop = true; }
    }
  }

  private end(l: Lease, message: string): void {
    if (this.loop.state.willow && l.lostAt === undefined) this.handedBack = true;
    this.leases.delete(l.id); this.loop.drop(l.id);
    if (!l.lostAt) l.client.send({ t: 'control', state: 'ended', message });
  }

  private receive(client: Client, m: Command, now: number): void {
    this.expire();
    const id = this.character(client.session), c = id && this.loop.state.characters[id];
    const no = id ? cannot(c || undefined) : this.why(client.session);
    if (no || !id || !c) return client.send({ t: 'control', state: 'ended', message: no ?? '' });
    let l = this.leases.get(id);
    if (m.t === 'take') {
      const back = l !== undefined && l.client.session === client.session && (l.lostAt !== undefined || m.resume === l.token);
      if (l && l.client !== client && !back) {
        client.send({ t: 'control', state: 'elsewhere', message: 'Already playing in another window.' }); return;
      }
      if (!l && m.resume) {
        client.send({ t: 'control', state: 'ended', message: 'The previous control session ended.' }); return;
      }
      if (!l) {
        this.loop.drop(id);
        l = { id, client, token: randomBytes(18).toString('base64url'), idleAt: now + IDLE, heldUntil: 0, nextUpdate: 0 };
        this.leases.set(id, l);
      }
      if (l.client !== client) {
        // The old line may still be open somewhere. Nothing it asked for goes on.
        if (!l.lostAt) l.client.send({ t: 'control', state: 'elsewhere', message: 'You are playing in another window now.' });
        l.dir = undefined; l.pending = undefined; l.stop = true;
      }
      l.client = client; l.lostAt = undefined; l.lastPanel = undefined; l.nextUpdate = 0;
      client.send({ t: 'control', state: 'yours', id, lease: l.token, idleIn: l.idleAt - now });
      // No next tick while paused. A reconnected player still needs the
      // current bag, needs, and action list before the clock starts again.
      if (this.loop.paused) this.report([], l);
      return;
    }
    if (!l || l.client !== client) return;
    if (m.t === 'release') return this.end(l, 'Control returned.');
    if (this.loop.paused && !(m.t === 'walk' && !m.dir)) { client.send({ t: 'feedback', message: 'The town is paused.' }); return; }
    if (m.t === 'walk') {
      if (!m.dir) {
        if (l.dir) {
          // However short the tap, it is one step.
          if (l.from && l.from.x === c.pos.x && l.from.y === c.pos.y) l.pending = this.destination(c, l.dir, 1);
          l.dir = undefined; l.stop = !l.pending;
        }
        return;
      }
      l.pending = undefined;
      if (l.dir !== m.dir) l.from = { ...c.pos };
      l.dir = m.dir; l.heldUntil = now + HOLD; l.stop = false;
    } else {
      let { action } = m;
      if ('text' in action) {
        const text = oneLine(action.text, 200);
        if (!text) { client.send({ t: 'feedback', message: 'Write something first.' }); return; }
        action = { ...action, text };
      }
      if (clean({ kind: 'plan', characterId: id, actions: [action] }).removed.length) {
        client.send({ t: 'feedback', message: 'Please reword that before sharing it.' }); return;
      }
      l.dir = undefined; l.stop = false; l.pending = action;
    }
    l.idleAt = now + IDLE;
  }

  /** Where a held key leads next: three tiles on, or as many as they can pay for. */
  private ahead(c: Character, dir: Direction): Action {
    let to = this.destination(c, dir, 3);
    for (let n = 2; n > 0 && actionError(this.loop.state, c.id, to) === 'no_coins'; n--) to = this.destination(c, dir, n);
    return to;
  }

  private destination(c: Character, dir: Direction, stepsAhead: number): Action {
    const [dx, dy] = steps[dir], to = { ...c.pos };
    for (let n = 0; n < stepsAhead; n++) {
      if (!isWalkable(this.loop.state, { x: to.x + dx, y: to.y + dy })) break;
      to.x += dx; to.y += dy;
    }
    return { type: 'move', to };
  }

  beforeTick(): void {
    this.expire();
    const s = this.loop.state;
    this.handedBack = false;
    for (const c of Object.values(s.characters)) {
      if (!c.joined) continue;
      const id = c.id, l = this.leases.get(id);
      if (!l) {
        // Also repairs a human driver restored from a snapshot with no live connection.
        if (c.driver === 'human') {
          this.loop.submit({ kind: 'set_driver', characterId: id, driver: this.hasMind(id) ? 'ai' : 'routine' });
          if (c.current?.phase === 'walking') this.loop.submit({ kind: 'plan', characterId: id, actions: [] });
        }
        continue;
      }
      if (c.driver !== 'human') {
        this.loop.submit({ kind: 'set_driver', characterId: id, driver: 'human' });
        if (c.current?.phase === 'walking') l.stop = true;
      }
      const a = l.pending ?? (l.dir && this.ahead(c, l.dir));
      l.pending = undefined;
      if (a) {
        if (c.current?.phase === 'doing' && !['wait', 'sleep'].includes(c.current.action.type) && l.dir) continue;
        if (l.dir && a.type === 'move' && a.to.x === c.pos.x && a.to.y === c.pos.y) {
          if (c.facing !== l.dir || c.current?.phase === 'walking')
            this.loop.submit({ kind: 'plan', characterId: id, actions: [], face: l.dir });
          continue;
        }
        const no = actionError(s, id, a);
        if (no) {
          if (l.dir && c.current?.action.type === 'move') this.loop.submit({ kind: 'plan', characterId: id, actions: [] });
          l.dir = undefined;
          l.client.send({ t: 'feedback', message: explainTo(s, c, no, a) });
        }
        else if (!l.dir || a.type !== 'move' || c.current?.action.type !== 'move' || c.current.action.to.x !== a.to.x || c.current.action.to.y !== a.to.y) {
          l.last = a;
          this.loop.submit({ kind: 'plan', characterId: id, actions: [a] });
        }
      } else if (l.stop && (c.current?.phase === 'walking' || c.plan[0]?.type === 'move')) {
        this.loop.submit({ kind: 'plan', characterId: id, actions: [] });
      }
      l.stop = false;
    }
  }

  private report(events: WorldEvent[], only?: Lease): void {
    const s = this.loop.state;
    for (const l of only ? [only] : this.leases.values()) {
      const c = s.characters[l.id];
      const no = cannot(c);
      if (no || !c) { this.end(l, no ?? ''); continue; }
      if (l.lostAt) continue;
      const failure = events.find(e => e.actorId === l.id && e.type === 'action_failed');
      if (failure) {
        l.dir = undefined;
        l.client.send({ t: 'feedback', message: explain(failure.data.error as ActionError, l.last) });
      }
      if (s.tick < l.nextUpdate) continue;
      l.nextUpdate = s.tick + TICKS_PER_SECOND;
      const bag: Record<string, number> = Object.create(null);
      for (const k of c.items) bag[k.item] = (bag[k.item] ?? 0) + k.qty;
      const panel: ServerMessage = { t: 'options', options: optionsFor(s, l.id), items: Object.keys(s.rules.items), bag,
        needs: c.needs, coins: c.coins, doing: c.current ? doing(s, c) : 'ready', remaining: c.current?.ticksLeft ?? 0, idleIn: l.idleAt - this.now() };
      // Time going by is no news: the page counts down by itself.
      const key = JSON.stringify({ ...panel, idleIn: l.idleAt });
      if (l.lastPanel !== key) { l.lastPanel = key; l.client.send(panel); }
    }
  }
}
