import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { own } from '@metaville/shared';
import type { PastLaw } from '@metaville/minds';
import { entryNow, entryOf, lawful } from '@metaville/sim';
import type { History } from './history';
import { Refusal, answer, cookie, fromOurPage, readJson } from './http';
import type { LawKeeper } from './lawKeeper';
import type { WorldLoop } from './loop';
import type { Moderation } from './moderation';
import type { Store } from './store';
import type { Thinking } from './thinking';
import { stopTrials } from './trial';

const TRIES = 5, WINDOW_MS = 60_000, SESSION_MS = 12 * 3_600_000, MOST_CAP = 1000;
const MESSAGES = 10;
const digest = (s: string): Buffer => createHash('sha256').update(s).digest();

export type AdminSettings = { password?: string; origin?: string };
const whole = (x: unknown): number => { if (typeof x !== 'number' || !Number.isSafeInteger(x)) throw new Refusal(400, 'Say which line.'); return x; };
type Parts = { moderation(): Moderation | undefined; loop: WorldLoop; store: Store; history: History; keeper: LawKeeper; thinking(): Thinking | undefined; path: string; /** Where a request comes from. */ whence(req: IncomingMessage): string };

/** What the owner can see and do. Everything but logging in needs the session that logging in gives. */
export class Admin {
  private readonly password: Buffer;
  private readonly sessions = new Map<string, number>();
  private readonly wrong = new Map<string, number[]>();
  private readonly messages: { at: number; text: string }[] = [];

  constructor(password: string, private readonly origin: string | undefined, private readonly o: Parts) { this.password = digest(password); }

  /** Something the owner should be able to read later. */
  heard(text: string): void { this.messages.push({ at: Date.now(), text }); if (this.messages.length > MESSAGES) this.messages.shift(); }

  /** Answers if the request is for the owner's page. */
  handle(req: IncomingMessage, res: ServerResponse): boolean {
    const path = (req.url ?? '').split('?')[0]!;
    if (!path.startsWith('/admin/api/')) return false;
    this.route(req, res, path.slice('/admin/api/'.length)).catch(e => {
      if (res.headersSent) return void res.destroy();
      if (e instanceof Refusal) answer(res, e.status, { error: e.message }, e.status === 413 ? { connection: 'close' } : {});
      else { this.heard(`The owner's page failed: ${e instanceof Error ? e.message : String(e)}`); answer(res, 500, { error: 'That did not work. The reason is under Health.' }); }
    });
    return true;
  }

  private async route(req: IncomingMessage, res: ServerResponse, what: string): Promise<void> {
    if (what === 'status') {
      if (req.method !== 'GET') throw new Refusal(405, 'Not like that.');
      this.known(req);
      return answer(res, 200, this.status());
    }
    const action = own(this.actions, what);
    if (what !== 'login' && !action) throw new Refusal(404, 'There is no such thing.');
    if (req.method !== 'POST') throw new Refusal(405, 'Not like that.');
    if (!fromOurPage(req, this.origin)) throw new Refusal(403, 'That did not come from the owner\'s page.');
    if (what === 'login') return this.login(req, res);
    this.known(req);
    const done = action!(await readJson(req)) ?? {};
    if (what !== 'logout') this.o.store.ownerDid(what);
    answer(res, 200, done);
  }

  private async login(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { password } = await readJson(req), now = Date.now(), from = this.o.whence(req);
    if (typeof password !== 'string') throw new Refusal(400, 'Give a password.');
    for (const [k, at] of this.wrong) if (at.every(t => now - t >= WINDOW_MS)) this.wrong.delete(k);
    const tries = (this.wrong.get(from) ?? []).filter(t => now - t < WINDOW_MS);
    if (tries.length >= TRIES) throw new Refusal(429, 'Too many wrong passwords. Try again in a minute.');
    if (!timingSafeEqual(digest(password), this.password)) { this.wrong.set(from, [...tries, now]); throw new Refusal(401, 'That is not the password.'); }
    for (const [k, until] of this.sessions) if (until < now) this.sessions.delete(k);
    const session = randomBytes(32).toString('hex');
    this.sessions.set(session, now + SESSION_MS);
    answer(res, 200, {}, { 'set-cookie': `owner=${session}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${this.origin?.startsWith('https:') ? '; Secure' : ''}` });
  }
  private known(req: IncomingMessage): void {
    if ((this.sessions.get(cookie(req, 'owner') ?? '') ?? 0) < Date.now()) throw new Refusal(401, 'Log in first.');
  }

  private status(): object {
    const { loop, store, history } = this.o, s = loop.state, all = Object.values(s.characters);
    // Laws in force can always be repealed, however long ago they came.
    const laws = history.laws(Infinity), others = new Set(laws.filter(p => p.outcome !== 'enacted').slice(-20)), past = laws.filter(p => p.outcome === 'enacted' || others.has(p));
    return {
      tick: s.tick, oldest: store.oldest(), paused: loop.paused, behindMs: Math.round(loop.behindMs), messages: this.messages,
      people: all.length, thinking: all.filter(c => c.driver === 'ai').length, collapsed: all.filter(c => c.status === 'collapsed').length,
      reports: this.o.moderation()?.open() ?? [], suspended: this.o.moderation()?.suspended() ?? [],
      spending: this.o.thinking()?.spending() ?? null, reviews: history.reviews(10), ideas: history.ideas().slice(-20), audits: history.audits(10),
      pending: Object.values(s.laws).map(l => ({ id: l.id, title: l.title, reason: l.reason, prediction: l.prediction, major: l.major, effectTick: l.effectTick, petitions: l.petitions, changes: l.changes.map(c => ({ ...c, was: entryNow(s.rules, c) ?? null })) })),
      waiting: loop.waiting.flatMap(x => ('lawId' in x ? [x.lawId] : [])),
      past: past.reverse().map(({ law, outcome, tick, before, after }) => ({ id: law.id, title: law.title, reason: law.reason, prediction: law.prediction, outcome, tick, before, after })),
    };
  }

  private readonly actions: Record<string, (b: Record<string, unknown>) => object | void> = {
    pause: () => this.o.loop.pause(),
    resume: () => this.o.loop.resume(),
    cap: ({ dollars }) => {
      if (typeof dollars !== 'number' || !(dollars > 0) || dollars > MOST_CAP) throw new Refusal(400, `Give a number of dollars from 0 to ${MOST_CAP}.`);
      const t = this.o.thinking();
      if (!t?.spending()) throw new Refusal(409, 'Minds are off, so nothing is being spent.');
      t.setCap(dollars);
    },
    withdraw: ({ lawId }) => {
      if (!own(this.o.loop.state.laws, String(lawId))) throw new Refusal(404, 'No such law is waiting.');
      this.once(String(lawId));
      this.o.loop.command({ kind: 'withdraw_law', lawId: String(lawId), reason: 'The owner of the world withdrew it.' });
    },
    repeal: ({ lawId }) => this.repeal(String(lawId)),
    hide: ({ event }) => this.o.moderation()!.hide(whole(event)),
    dismiss: ({ event }) => this.o.moderation()!.dismiss(whole(event)),
    suspend: ({ event, reason }) => this.o.moderation()!.suspendFor(whole(event), typeof reason === 'string' ? reason : ''),
    lift: ({ account }) => this.o.moderation()!.lift(String(account)),
    rewind: ({ tick, confirm }) => this.rewind(tick, confirm),
  };

  private once(lawId: string): void { if (this.o.loop.waiting.some(x => 'lawId' in x && x.lawId === lawId)) throw new Refusal(409, 'You have asked for that already. It happens when the world goes on.'); }
  private repeal(id: string): void {
    const { history, loop } = this.o, laws = history.laws(Infinity), at = laws.findIndex(p => p.law.id === id), p = laws[at];
    if (!p) throw new Refusal(404, 'There is no such law.');
    if (p.outcome !== 'enacted') throw new Refusal(409, `That law is not in force: it was ${p.outcome}.`);
    const mine = new Set(p.law.changes.map(entryOf)), later = (x: PastLaw): boolean => x.outcome === 'enacted' && x.tick > p.tick && x.law.changes.some(c => mine.has(entryOf(c)));
    const over = laws.find(later);
    if (over) throw new Refusal(409, `"${over.law.title}" came later and changed the same thing. Repeal that one first.`);
    const back = lawful(loop.state, p.undo);
    if (!back.ok) throw new Refusal(409, `The world cannot do without it: ${back.reason}`);
    this.once(id);
    loop.command({ kind: 'repeal_law', lawId: id, title: p.law.title, changes: p.undo });
  }

  /** Nothing in here waits, so no tick, answer or viewer can come in between. */
  private rewind(tick: unknown, confirm: unknown): object {
    const { loop, store, keeper } = this.o;
    if (confirm !== 'rewind') throw new Refusal(400, 'Type the word rewind to confirm.');
    if (typeof tick !== 'number' || !Number.isInteger(tick) || tick < store.oldest() || tick > loop.state.tick) throw new Refusal(400, `Choose a moment from tick ${store.oldest()} to ${loop.state.tick}.`);
    const backup = `${this.o.path}.${Date.now()}.backup`;
    loop.pause();
    const s = store.rewind(tick, backup);
    this.o.thinking()?.reset(); keeper.reset(); stopTrials();
    loop.load(s);
    this.heard(`The world was taken back to tick ${tick}. As it was before, it is kept in ${backup}`);
    return { backup };
  }
}
