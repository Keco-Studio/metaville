import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Moderation } from '../moderation';
import { FormRefusal, Refusal, answer, fromHere, fromOurPage, readJson, sameSite } from '../http';
import { addressOf } from '../sockets';
import type { Mine } from './me';
import type { Sessions } from './sessions';

export type RouteOptions = { sessions: Sessions; moderation: Moderation; /** Without it nobody can send anyone in. */ mine: Mine | null; open: boolean; characterOf(account: string): string | null; mode: 'local' | 'public'; publicUrl: string; addressOf?: (req: IncomingMessage) => string };
type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void> | void;

/** The way in for people with an account: signing in and out. */
export class Routes {
  constructor(private readonly o: RouteOptions) {}

  /** True if the request was for here. */
  handle(req: IncomingMessage, res: ServerResponse): boolean {
    const path = (req.url ?? '').split('?')[0]!, found = Object.hasOwn(this.routes, path) ? this.routes[path]! : this.o.mine && (path === '/api/me' || path.startsWith('/api/me/')) ? path.slice('/api/me/'.length) : null;
    if (found === null) return false;
    void this.route(req, res, found).catch((e: unknown) => {
      if (e instanceof Refusal) return answer(res, e.status, { error: e.message, ...(e instanceof FormRefusal ? { fields: e.fields } : {}) }, e.status === 413 ? { connection: 'close' } : {});
      console.error('A request about an account failed:', e instanceof Error ? e.message : 'unknown reason');
      if (!res.headersSent) answer(res, 500, { error: 'Something went wrong here. Please try again.' });
    });
    return true;
  }

  private async route(req: IncomingMessage, res: ServerResponse, by: Record<string, Handler> | string): Promise<void> {
    // Whoever can watch can also object.
    if (by === this.routes['/api/report'] && req.method === 'POST') { if (!sameSite(req)) throw new Refusal(403, 'That did not come from our own page.'); return void await by.POST!(req, res); }
    if (by === this.routes['/api/joining'] && req.method === 'GET') return void await by.GET!(req, res);
    // On your own computer there is no lock on this door but that nobody else can reach it.
    if (this.o.mode === 'local' && !fromHere(req)) throw new Refusal(403, 'This only works on the computer the town runs on.');
    const mine = typeof by === 'string' ? this.o.mine!.route(req.method ?? '', by) : 'method';
    if (mine === null) throw new Refusal(404, 'There is no such thing.');
    const work = typeof by === 'string' ? (mine === 'method' ? undefined : mine) : Object.hasOwn(by, req.method ?? '') ? by[req.method!] : undefined;
    if (!work) throw new Refusal(405, 'Not like that.');
    if (req.method !== 'GET' && !fromOurPage(req, this.o.mode === 'public' ? this.o.publicUrl : undefined)) throw new Refusal(403, 'That did not come from our own page.');
    await work(req, res);
  }

  private readonly routes: Record<string, Record<string, Handler>> = {
    /** For the front page: whether to show a way in, or the way to one's own. */
    '/api/joining': {
      GET: (req, res) => {
        const near = this.o.mode === 'public' || fromHere(req), who = near ? this.o.sessions.accountFor(req.headers.cookie) : null;
        answer(res, 200, { open: near && this.o.open && this.o.mine !== null, signedIn: who !== null, characterId: who && this.o.characterOf(who.id) });
      },
    },
    '/api/report': {
      POST: async (req, res) => {
        const { characterId, tick, text } = await readJson(req);
        if (typeof characterId !== 'string' || typeof tick !== 'number' || !Number.isSafeInteger(tick) || typeof text !== 'string' || text.length > 300) throw new Refusal(400, 'Say which line.');
        this.o.moderation.report(this.o.sessions.accountFor(req.headers.cookie)?.id ?? (this.o.addressOf ?? addressOf)(req), { characterId, tick, text });
        answer(res, 200, {});
      },
    },
    '/api/session/link': {
      POST: async (req, res) => {
        const { email } = await readJson(req);
        if (typeof email !== 'string') throw new Refusal(400, 'Give an email address.');
        await this.o.sessions.requestLink(email, (this.o.addressOf ?? addressOf)(req));
        answer(res, 200, {});
      },
    },
    '/api/session': {
      GET: (req, res) => {
        const who = this.o.sessions.accountFor(req.headers.cookie);
        if (!who) throw new Refusal(401, 'You are not signed in.');
        answer(res, 200, { email: who.email });
      },
      POST: async (req, res) => {
        const { token } = await readJson(req), done = typeof token === 'string' ? this.o.sessions.useLink(token) : null;
        if (!done) throw new Refusal(400, 'This link has been used or is too old. Ask for a new one.');
        answer(res, 200, {}, { 'set-cookie': done.cookie });
      },
      DELETE: (req, res) => { this.o.sessions.signOut(req.headers.cookie); answer(res, 200, {}, { 'set-cookie': this.o.sessions.goodbye() }); },
    },
  };
}
