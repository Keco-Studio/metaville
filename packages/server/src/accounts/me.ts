import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoalsSchema, InstructionsSchema, JobSchema, LookSchema, NameSchema, PersonalitySchema, own, type Id, type WorldEvent } from '@metaville/shared';
import { foldName } from '@metaville/sim';
import { FormRefusal, Refusal, answer, readJson } from '../http';
import type { WorldLoop } from '../loop';
import { MemoryBook } from '../mindStore';
import { check, checkName, type Judged } from '../moderation';
import type { Store } from '../store';
import type { Admissions, Form } from './admissions';
import type { Mailer } from './mail';
import { LEAST_LIMIT, MOST_LIMIT, type Players } from './players';
import type { Account, Sessions } from './sessions';

type Work = (who: Account, body: Record<string, unknown>, req: IncomingMessage) => Promise<object | void> | object | void;
const EVENTS = 50, WRITES_A_MINUTE = 60, MINUTE = 60_000;
/** Whoever waited longer than this has probably gone away, and gets a mail. */
const WAITED = MINUTE;
const WHY: Record<Exclude<Judged, { ok: true }>['why'], string> = {
  words: 'There is a word in it that has no place in this town.', contact: 'It holds a web address, an email address or a telephone number. Please leave that out.',
  secret: 'It looks as if it holds a key or a password. Please leave that out.', name: 'Someone or something here already has that name, or one too much like it. Please choose another.',
};
const why = (v: Judged): string | null => (v.ok ? null : WHY[v.why]);

/** Everything a signed-in person can do with what is theirs. Nobody names an account or a character here: it is always their own. */
export class Mine {
  private readonly book: MemoryBook;
  private readonly writes = new Map<string, number[]>();

  constructor(private readonly o: { store: Store; loop: WorldLoop; sessions: Sessions; door: Admissions; players: Players; mailer: Mailer; publicUrl: string; now(): number; addressOf(req: IncomingMessage): string }) {
    this.book = new MemoryBook(o.store);
    o.door.onAdmitted((account, id) => this.arrived(account, id));
  }

  /** Null if there is no such thing. */
  route(method: string, what: string): ((req: IncomingMessage, res: ServerResponse) => Promise<void>) | 'method' | null {
    const by = own(this.works, what);
    if (!by) return null;
    const work = own(by, method);
    if (!work) return 'method';
    return async (req, res) => {
      const known = (): Account => { const who = this.o.sessions.accountFor(req.headers.cookie); if (!who) throw new Refusal(401, 'You are not signed in.'); return who; };
      const who = known();
      if (method === 'GET') return answer(res, 200, await work(who, {}, req) ?? {});
      const now = this.o.now(), lately = (this.writes.get(who.id) ?? []).filter(t => t > now - MINUTE);
      if (lately.length >= WRITES_A_MINUTE) throw new Refusal(429, 'That was a lot at once. Please wait a minute.');
      this.writes.set(who.id, [...lately, now]);
      const body = await readJson(req);
      // They may have been signed out while the rest of it was on its way.
      const done = await work(known(), body, req) ?? {};
      answer(res, 200, done, method === 'DELETE' && what === 'account' ? { 'set-cookie': this.o.sessions.goodbye() } : {});
    };
  }

  private readonly works: Record<string, Record<string, Work>> = {
    '': { GET: (who, _, req) => this.all(who, req) },
    /** Whether a character could be sent like this. Changes nothing. */
    check: { POST: (who, { form, instructions }) => { this.form(who.id, form); this.wishes(instructions ?? ''); } },
    character: {
      POST: (who, { request, form, instructions, agreed }, req) => {
        const good = this.form(who.id, form), wishes = this.wishes(instructions ?? '');
        if (typeof request !== 'string' || request.length < 4 || request.length > 80) throw new Refusal(400, 'Please open the page again and start over.');
        if (agreed !== true) throw new Refusal(400, 'Please confirm that you have read what others can see.');
        if (!this.o.players.forAccount(who.id)?.hasKey) throw new Refusal(409, 'Please add your DeepSeek key first.');
        this.o.door.ask({ account: who.id, email: who.email, from: this.o.addressOf(req), request, form: good });
        this.o.players.setInstructions(who.id, wishes);
      },
    },
    key: {
      POST: async (who, { key, agreed }) => {
        if (typeof key !== 'string') throw new Refusal(400, 'Give a key.');
        if (agreed !== true) throw new Refusal(400, 'Please confirm that the key may be tried and used.');
        await this.o.players.saveKey(who.id, key);
      },
      DELETE: who => this.o.players.removeKey(who.id),
    },
    retry: { POST: who => this.o.players.retry(who.id) },
    limit: { POST: (who, { dollars }) => { if (typeof dollars !== 'number') throw new Refusal(400, 'Give a number of dollars.'); this.o.players.setLimit(who.id, dollars); } },
    instructions: { POST: (who, { instructions }) => this.o.players.setInstructions(who.id, this.wishes(instructions)) },
    goals: {
      POST: (who, body) => {
        const id = this.living(who.id), { personality, goals } = this.fields({ personality: body.personality, goals: body.goals });
        this.o.loop.submit({ kind: 'edit_character', characterId: id, personality, goals });
        this.o.players.changed(who.id);
      },
    },
    pause: { POST: who => this.o.players.pause(who.id, true) },
    resume: { POST: who => this.o.players.pause(who.id, false) },
    leave: {
      POST: (who, { confirm }) => {
        const at = this.o.door.status(who.id);
        if (at.state === 'none') throw new Refusal(409, 'You have no character in town.');
        const name = own(this.o.loop.state.characters, at.characterId)?.name;
        if (at.state === 'living' && name !== undefined && (typeof confirm !== 'string' || foldName(confirm) !== foldName(name))) throw new Refusal(400, `Type the name ${name} to confirm.`);
        this.goes(who, at.characterId);
      },
    },
    account: {
      DELETE: (who, { confirm }) => {
        if (confirm !== 'delete') throw new Refusal(400, 'Type the word delete to confirm.');
        const at = this.o.door.status(who.id);
        this.o.store.transaction(() => {
          if (at.state !== 'none') this.goes(who, at.characterId);
          this.o.players.forget(who.id); this.o.door.forget(who.id, who.email); this.o.sessions.remove(who.id);
        });
        this.o.store.tidy();
      },
    },
  };

  /** What they said and did stays in the history of the town; what they remembered goes with them. */
  private goes(who: Account, id: Id): void { this.o.players.changed(who.id); this.o.door.leave(who.id, id); this.o.store.forgetMemories(id); }
  private living(account: string): Id { const id = this.o.door.characterOf(account); if (!id || !own(this.o.loop.state.characters, id)) throw new Refusal(409, 'You have no character in town.'); return id; }

  private all(who: Account, req: IncomingMessage): object {
    const { door, players, loop } = this.o, p = players.forAccount(who.id)!, at = door.status(who.id), c = at.state === 'living' ? own(loop.state.characters, at.characterId) : undefined;
    const events: WorldEvent[] = c ? this.book.eventsAbout(c.id, 0, EVENTS) : [], ids = new Set(events.flatMap(e => [e.actorId, e.targetId]));
    // Changed while the town stands still: theirs already, though the town takes it in later.
    const edited = loop.waiting.find(x => x.kind === 'edit_character' && x.characterId === c?.id), about = edited?.kind === 'edit_character' ? edited : c;
    return {
      email: who.email, tick: loop.state.tick, state: p.state, characterId: p.characterId, hasKey: p.hasKey, keyAdded: p.keyAdded, limit: p.limit, least: LEAST_LIMIT, most: MOST_LIMIT, spentToday: p.spentToday, estimate: players.estimate(who.id),
      trouble: p.trouble, troubleSince: p.troubleSince, instructions: p.instructions, thinking: c?.driver === 'ai',
      character: c ? { name: c.name, job: c.job, look: c.look, personality: about!.personality, goals: about!.goals, coins: c.coins, status: c.status } : null,
      gift: at.state === 'living' ? { kit: at.kit, coins: at.coins } : null, wait: at.state === 'waiting' ? { reason: at.reason, until: at.until, place: at.place } : null,
      preview: at.state === 'none' ? door.preview(who.id, who.email, this.o.addressOf(req)) : null,
      events, names: Object.fromEntries([...ids].flatMap(id => { const x = own(loop.state.characters, id); return x ? [[x.id, x.name]] : []; })),
    };
  }

  /** Checks what is there and says what is wrong for each field. */
  private fields(x: Record<string, unknown>, account?: string): any {
    const wrong: Record<string, string> = {}, out: Record<string, unknown> = {};
    const read = (name: string, schema: { safeParse(v: unknown): { success: boolean; data?: unknown } }, rule: string, judge: (v: any) => string | null): void => {
      if (!Object.hasOwn(x, name)) return;
      const r = schema.safeParse(x[name]), no = r.success ? judge(r.data) : rule;
      if (no) wrong[name] = no; else out[name] = r.data;
    };
    const mine = account ? this.o.door.characterOf(account) : null, taken = Object.values(this.o.loop.state.characters).filter(c => c.id !== mine).map(c => c.name);
    read('name', NameSchema, 'A name has 2 to 20 letters. Between them there can be single spaces, \' and -.', v => why(checkName(v, taken)));
    read('look', LookSchema, 'Please choose a colour for hair and clothes.', () => null); read('job', JobSchema, 'Please choose one of the jobs.', () => null);
    read('personality', PersonalitySchema, 'Describe them in 20 to 200 letters.', v => why(check(v)));
    read('goals', GoalsSchema, 'Give one to three goals of at most 100 letters each.', (v: string[]) => v.map(g => why(check(g))).find(w => w) ?? null);
    if (Object.keys(wrong).length > 0) throw new FormRefusal(wrong);
    return out;
  }
  private form(account: string, x: unknown): Form {
    if (typeof x !== 'object' || x === null || Array.isArray(x)) throw new Refusal(400, 'Please fill in the form.');
    const { name, look, job, personality, goals } = x as Record<string, unknown>;
    return this.fields({ name, look, job, personality, goals }, account) as Form;
  }
  private wishes(x: unknown): string {
    const r = InstructionsSchema.safeParse(x);
    if (!r.success) throw new FormRefusal({ instructions: 'Private wishes can be at most 1000 letters long.' });
    // Any word will do, as only they and DeepSeek ever read it. A key would be read by DeepSeek too.
    const v = check(r.data);
    if (!v.ok && v.why === 'secret') throw new FormRefusal({ instructions: WHY.secret });
    return r.data;
  }

  private arrived(account: string, id: Id): void {
    const who = this.o.sessions.byId(account), asked = this.o.door.askedAt(account), name = own(this.o.loop.state.characters, id)?.name;
    if (!who || !name || (asked !== null && this.o.now() - asked < WAITED)) return;
    this.o.mailer.send(who.email, `${name} is in town`, `There was room, and ${name} has moved in.\n\nWatch them: ${this.o.publicUrl}/?watch=${id}\nYour page: ${this.o.publicUrl}/me.html`).catch((e: { code?: string }) => { console.error(`Mail could not be sent (${e.code ?? 'unknown reason'}).`); });
  }
}
