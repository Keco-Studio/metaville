import { createHmac, randomBytes } from 'node:crypto';
import { Budget, Crowd, Line, deepseek, quoted, readChoice, selectPrompt, type Message, type Mind, type MindStore, type SelectPlan, type Trouble } from '@metaville/minds';
import type { Id, Input, WorldState } from '@metaville/shared';
import type { BillingStore } from '../billing';
import { Refusal } from '../http';
import type { Store } from '../store';
import type { Admissions } from './admissions';
import type { Mailer } from './mail';
import type { Account } from './sessions';
import type { Vault } from './vault';

export type PlayerTrouble = 'key' | 'balance' | 'limit';
export type Player = {
  accountId: string; characterId: Id | null; state: 'waiting' | 'living' | 'paused' | 'lodged' | 'left'; hasKey: boolean; keyAdded: number | null;
  /** Only ever for the person who wrote them. */
  instructions: string;
  limit: number; spentToday: number; trouble: PlayerTrouble | null; troubleSince: number | null;
};
export type Estimate = { perDay: number; from: 'own' | 'usual' };

export const LEAST_LIMIT = 0.1, MOST_LIMIT = 20, FIRST_LIMIT = 1, MOST_INSTRUCTIONS = 1000;
const MODEL = 'deepseek-flash', HOUR = 3_600_000, DAY = 24 * HOUR, LODGE_AFTER = 7 * DAY;
const CHECKS_AN_HOUR = 10, AT_ONCE_EACH = 10, CHOICE_TOKENS = 20, CHECK_TOKENS = 1;
/** Dollars a day, measured with ten residents for an hour; about double with three plans to choose from. */
const USUAL = 0.17, USUAL_CHOOSING = 0.35, ENOUGH_CALLS = 10;
const CHECK: Message[] = [{ role: 'system', content: 'Reply with this json and nothing else: {"ok":true}' }];
const TROUBLES: Partial<Record<Trouble, PlayerTrouble>> = { key: 'key', balance: 'balance', cap: 'limit' };
const MAIL: Record<PlayerTrouble, string> = {
  key: 'DeepSeek does not accept your key, or it can no longer be read here. Please add one that works.',
  balance: 'Your DeepSeek account has no money left. Add some there, then choose "Try again" on your page.',
  limit: "Today's limit is used up. A new day begins at 00:00 UTC, or you can raise the limit on your page.",
};

type Row = { account: string; instructions: string; cap: number; paused: number | null; trouble: PlayerTrouble | null; since: number | null; told: string };
type Entry = { line: Line; budget: Budget };

/** The minds of those sent in: whose key, whose money, and what to do when either runs out. */
export class Players {
  private readonly sql;
  private readonly entries = new Map<string, Entry>();
  private readonly crowds = new Map<string, Crowd>();
  private readonly salt = randomBytes(16);
  private readonly checks = new Map<string, number[]>();
  private readonly checking = new Set<string>();

  constructor(private readonly o: {
    store: Store; state: WorldState; billing: BillingStore; minds: MindStore; vault: Vault; door: Admissions; mailer: Mailer; account(id: string): Account | null;
    /** How many of these calls may go on at once, over everyone's keys. */
    crowd: Crowd;
    generation(id: Id): number; drop(id: Id): void; submit(i: Input): void;
    /** For the owner of the town. */
    say(line: string): void;
    publicUrl: string; url?: string; now(): number;
  }) {
    const { db } = o.store;
    this.sql = {
      get: db.prepare('SELECT * FROM players WHERE account = ?'), all: db.prepare('SELECT * FROM players'), drop: db.prepare('DELETE FROM players WHERE account = ?'),
      put: db.prepare('INSERT OR REPLACE INTO players VALUES (@account, @instructions, @cap, @paused, @trouble, @since, @told)'),
    };
  }

  private row(account: string): Row { return (this.sql.get.get(account) as Row | undefined) ?? { account, instructions: '', cap: FIRST_LIMIT, paused: null, trouble: null, since: null, told: '' }; }
  private put(account: string, change: Partial<Row>): void { this.sql.put.run({ ...this.row(account), ...change }); }
  private spentToday(account: string): number { return this.o.billing.spent(`account ${account}`, new Date(this.o.now()).toISOString().slice(0, 10)); }

  forAccount(account: string): Player | null {
    if (!this.o.account(account)) return null;
    const r = this.row(account), at = this.o.door.status(account), id = at.state === 'none' ? null : at.characterId;
    const state = at.state === 'none' ? 'left' : at.state === 'waiting' ? 'waiting' : this.o.state.characters[at.characterId]?.lodged ? 'lodged' : r.paused !== null ? 'paused' : 'living';
    return { accountId: account, characterId: id, state, hasKey: this.o.vault.has(account), keyAdded: this.o.vault.addedAt(account), instructions: r.instructions, limit: r.cap, spentToday: this.spentToday(account), trouble: r.trouble, troubleSince: r.since };
  }
  /** Check the live binding without loading private instructions, keys or spending. */
  controlledCharacter(account: string): Id | null {
    return this.row(account).paused === null ? this.o.door.characterOf(account) : null;
  }
  forCharacter(id: Id): Player | null { const a = this.o.door.accountOf(id); return a ? this.forAccount(a) : null; }

  /** What a day may cost, choosing between plans and writing the diary included. */
  estimate(account: string): Estimate {
    const now = this.o.now(), r = this.o.billing.recent(`account ${account}`, now - DAY);
    return r.calls >= ENOUGH_CALLS && r.from !== null ? { perDay: r.cost * DAY / Math.max(HOUR, now - r.from), from: 'own' } : { perDay: this.row(account).instructions ? USUAL_CHOOSING : USUAL, from: 'usual' };
  }

  /** Whoever thinks for a character that was sent in. Never with the town's key: null means they live by habit. */
  mindOf(id: Id): Mind | null {
    const account = this.o.door.accountOf(id);
    if (!account || (this.o.account(account)?.suspended ?? true)) return null;
    const r = this.row(account);
    if (r.paused !== null) return null;
    const line = this.entry(account)?.line;
    return line ? { line, account, ...(r.instructions ? { select: this.selector(account, id, line) } : {}) } : null;
  }

  private entry(account: string): Entry | null {
    const known = this.entries.get(account);
    if (known) return known;
    if (!this.o.vault.has(account)) return null;
    const key = this.o.vault.get(account);
    if (key === null) { this.heard(account, 'key'); return null; }
    const made = this.connect(account, key, () => this.o.vault.get(account));
    this.entries.set(account, made);
    return made;
  }
  /** The key itself is looked up anew for each call, so one that was taken away is never used again. */
  private connect(account: string, key: string, current: () => string | null): Entry {
    const { minds, now, url } = this.o, budget = new Budget(minds, this.row(account).cap, now, `account ${account}`), which = createHmac('sha256', this.salt).update(key).digest('hex');
    let crowd = this.crowds.get(which);
    if (!crowd) this.crowds.set(which, crowd = new Crowd(AT_ONCE_EACH, this.o.crowd));
    const line: Line = new Line({
      budget, store: minds, model: MODEL, now, crowd, quiet: true, say: this.o.say,
      ask: async (messages, most) => { const k = current(); return k === null ? { ok: false, failure: 'key', usage: null } : deepseek({ key: k, model: MODEL, ...(url ? { url } : {}) })(messages, most); },
      // A line that has been replaced has nothing more to say.
      heard: t => { if (this.entries.get(account)?.line === line) this.heard(account, t); },
    });
    return { line, budget };
  }

  /** Asks in private which plan suits the owner's wishes. Nothing but the number ever leaves here. */
  private selector(account: string, id: Id, line: Line): SelectPlan {
    return async (choices, generation) => {
      const { instructions } = this.row(account);
      if (!instructions || this.o.generation(id) !== generation || this.entries.get(account)?.line !== line || line.state() !== 'open') return null;
      const a = await line.call(selectPrompt(instructions, choices), CHOICE_TOKENS, { characterId: id, tick: this.o.state.tick, kind: 'selection' });
      if (!a.ok) return null;
      const n = readChoice(a.text, choices.length);
      if (n === null) this.o.minds.unusable(a.reservationId);
      return n;
    };
  }

  /** Tries the key with a tiny question first. Throws a Refusal, in plain words, if it is no good. */
  async saveKey(account: string, given: string): Promise<void> {
    const key = given.trim();
    if (!/^[\x21-\x7e]{8,200}$/.test(key)) throw new Refusal(400, 'That does not look like a DeepSeek key.');
    const made = this.connect(account, key, () => key);
    await this.check(account, made.line);
    this.o.vault.put(account, key);
    this.entries.delete(account);
    this.entry(account);
    this.right(account);
  }
  /** Tries the key that is kept once more, after its owner has put something right. */
  async retry(account: string): Promise<void> {
    const key = this.o.vault.get(account);
    if (key === null) throw new Refusal(409, 'There is no key here that can be tried. Please add one.');
    await this.check(account, this.connect(account, key, () => this.o.vault.get(account)).line);
    if (!this.o.vault.has(account)) throw new Refusal(409, 'The key was removed in the meantime.');
    this.entries.delete(account);
    this.right(account);
  }
  private async check(account: string, line: Line): Promise<void> {
    const now = this.o.now(), tried = (this.checks.get(account) ?? []).filter(t => t > now - HOUR);
    if (tried.length >= CHECKS_AN_HOUR) throw new Refusal(429, 'That is enough tries for now. Please try again in an hour.');
    if (this.checking.has(account)) throw new Refusal(409, 'A key is being tried already.');
    this.checks.set(account, [...tried, now]);
    this.checking.add(account);
    try {
      const state = line.state();
      if (state === 'shut') throw new Refusal(409, "Today's limit is used up, so the key cannot be tried. Raise the limit first.");
      if (state === 'full') throw new Refusal(503, 'The town is very busy. Please try again in a minute.');
      const a = await line.call(CHECK, CHECK_TOKENS, { characterId: null, tick: this.o.state.tick, kind: 'verification' });
      if (!a.ok) switch (a.failure) {
        case 'blank': case 'cut': break;
        case 'key': throw new Refusal(400, 'DeepSeek did not accept this key.');
        case 'balance': throw new Refusal(400, 'DeepSeek knows this key, but there is no money in the account it belongs to.');
        case 'budget': throw new Refusal(409, "Today's limit is used up, so the key cannot be tried. Raise the limit first.");
        case 'request': throw new Refusal(502, 'DeepSeek did not accept the question the key was tried with. That is not your fault. Please try again later.');
        default: throw new Refusal(503, 'DeepSeek is not answering just now, so the key could not be tried. Please try again in a few minutes.');
      }
      // They may have been shut out, or have left for good, while DeepSeek was thinking.
      if (this.o.account(account)?.suspended ?? true) throw new Refusal(403, 'This account cannot be used.');
    } finally { this.checking.delete(account); }
  }

  removeKey(account: string): void {
    this.o.vault.drop(account); this.entries.delete(account);
    // They know, so nobody writes to them. Without a key the week until the inn begins now.
    const r = this.row(account);
    this.put(account, { trouble: 'key', since: r.since ?? this.o.now(), told: told(r.told, 'key') });
    this.changed(account);
  }
  setInstructions(account: string, text: string): void {
    const instructions = text.normalize('NFC').replace(/\p{Cs}/gu, '').trim();
    if (instructions.length > MOST_INSTRUCTIONS) throw new Refusal(400, `Private wishes can be at most ${MOST_INSTRUCTIONS} letters long.`);
    this.put(account, { instructions });
    this.changed(account);
  }
  setLimit(account: string, dollars: number): void {
    if (!(dollars >= LEAST_LIMIT && dollars <= MOST_LIMIT)) throw new Refusal(400, `The daily limit must be between $${LEAST_LIMIT.toFixed(2)} and $${MOST_LIMIT}.`);
    const r = this.row(account), e = this.entries.get(account), over = r.trouble === 'limit' && this.spentToday(account) < dollars;
    this.put(account, { cap: dollars, told: r.told.replace('limit', ''), ...(over ? { trouble: null, since: null } : {}) });
    if (e) { e.budget.cap = dollars; e.line.moreMoney(); }
    this.settle(this.row(account));
  }
  pause(account: string, yes: boolean): void {
    const r = this.row(account);
    if ((r.paused !== null) === yes) return;
    this.put(account, { paused: yes ? this.o.now() : null });
    this.changed(account);
  }
  /** Whatever was on its way for their character is worthless now. */
  changed(account: string): void {
    const id = this.o.door.characterOf(account);
    if (id) this.o.drop(id);
    this.settle(this.row(account));
  }
  /** Everything about an account that is being deleted. */
  forget(account: string): void { this.changed(account); this.o.vault.drop(account); this.entries.delete(account); this.checks.delete(account); this.sql.drop.run(account); }
  /** Looks everything up anew. */
  reload(): void { this.entries.clear(); }

  /** A key that works has been put in place. */
  private right(account: string): void {
    this.put(account, { trouble: null, since: null, told: '' });
    this.changed(account);
  }
  private heard(account: string, t: Trouble | null): void {
    const r = this.row(account);
    if (t === null) { if (r.trouble) { this.put(account, { trouble: null, since: null }); this.settle(this.row(account)); } return; }
    const trouble = TROUBLES[t];
    if (!trouble || r.trouble === trouble) return;
    // One kind may follow another; the week goes on.
    const news = !r.told.includes(trouble), who = this.o.account(account);
    this.put(account, { trouble, since: r.since ?? this.o.now(), told: told(r.told, trouble) });
    if (!news || !who) return;
    const id = this.o.door.characterOf(account), name = id ? quoted(this.o.state.characters[id]?.name ?? '', 30) : '';
    const text = `${MAIL[trouble]}\n\nUntil then ${name || 'your character'} lives by habit, without costing anything. After seven days like this they rest at the inn, where nothing can happen to them.\n\n${this.o.publicUrl}/me.html\n\nThis is the only mail about it.`;
    this.o.mailer.send(who.email, `${name || 'Your character'} in Metaville cannot think for themselves`, text).catch((e: { code?: string }) => { console.error(`Mail could not be sent (${e.code ?? 'unknown reason'}).`); });
  }

  /** Brings those to the inn who have been without a mind for a week, or whose owner was shut out. */
  everyHour(): void { for (const r of this.sql.all.all() as Row[]) this.settle(r); }
  private settle(r: Row): void {
    const id = this.o.door.characterOf(r.account), c = id ? this.o.state.characters[id] : undefined, since = Math.min(r.paused ?? Infinity, r.since ?? Infinity), on = this.o.now() - since >= LODGE_AFTER || (this.o.account(r.account)?.suspended ?? false);
    if (c && c.lodged !== on) this.o.submit({ kind: 'lodge', characterId: c.id, on });
  }
}
const told = (before: string, t: PlayerTrouble): string => (before.includes(t) ? before : `${before} ${t}`.trim());
