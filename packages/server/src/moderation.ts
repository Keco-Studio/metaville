import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { own, type Id, type Input, type ServerMessage } from '@metaville/shared';
import type { Admissions } from './accounts/admissions';
import type { Mailer } from './accounts/mail';
import type { Players } from './accounts/players';
import type { Sessions } from './accounts/sessions';
import { Refusal } from './http';
import type { WorldLoop } from './loop';
import type { Store } from './store';
import { WORDS } from './words';

export type Judged = { ok: true } | { ok: false; why: 'words' | 'contact' | 'secret' | 'name' };
const OK: Judged = { ok: true };

/** Letters of other alphabets that look like ours. */
const ALIKE: Record<string, string> = Object.fromEntries([...'аaбbвbсcеeёeгrһhіiїiјjкkмmнhоoрpѕsтtуyхxԁdɡgԛqԝwпnиuαaβbεeηnιiκkνvοoρpτtυuχxωwγyսuոnօoհhեeցgքpıiłløođdŧt'].flatMap((c, i, all) => (i % 2 === 0 ? [[c, all[i + 1]!]] : [])));
const SIGNS: Record<string, string> = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', $: 's', '@': 'a', '!': 'i' };

/** Text as it would be read, whatever it is written with. A 1 can stand for two letters. */
function fold(text: string, one: 'i' | 'l'): string {
  const plain = [...text.normalize('NFKD').toLowerCase()].filter(c => !/[\p{M}\p{Cf}]/u.test(c)).map(c => (Object.hasOwn(ALIKE, c) ? ALIKE[c]! : c)).join('');
  // Digits and signs count as letters only where they stand among letters.
  return plain.replace(/[a-z0-9$@!]*[a-z][a-z0-9$@!]*/g, w => w.replace(/!+$/, '').replace(/[0-9$@!]/g, c => (c === '1' ? one : SIGNS[c] ?? c)));
}
/** A word as it may be drawn out, but not shortened: "as" is not a short form of anything longer. */
const drawnOut = (word: string): string => [...word].reduce<{ c: string; n: number }[]>((runs, c) => { const last = runs.at(-1); if (last?.c === c) last.n++; else runs.push({ c, n: 1 }); return runs; }, []).map(({ c, n }) => `${c}{${n},}`).join('');
const matcher = (words: string[]): RegExp | null => (words.length > 0 ? new RegExp(`(?<!\\p{L})(?:${words.map(drawnOut).join('|')})(?:e?s|e?d|ers?|ing?|y)?(?!\\p{L})`, 'u') : null);
const SHIPPED = matcher(WORDS)!;

const LOOK_MS = 1000;
let own_: { path: string; tag: string; words: RegExp | null; looked: number } | null = null;
/** A file with more words, one on each line. It is read again whenever it changes. */
export function useWords(path: string | null): void { own_ = path === null ? null : { path, tag: '', words: null, looked: 0 }; }
function ownWords(): RegExp | null {
  if (!own_ || Date.now() - own_.looked < LOOK_MS) return own_?.words ?? null;
  own_.looked = Date.now();
  try {
    const at = statSync(own_.path), tag = `${at.mtimeMs} ${at.size}`;
    if (tag !== own_.tag) { own_.words = matcher(readFileSync(own_.path, 'utf8').split('\n').filter(l => !l.trim().startsWith('#')).map(l => fold(l, 'i').replace(/[^\p{L}]/gu, '')).filter(w => w.length > 1)); own_.tag = tag; }
  } catch { own_.words = null; own_.tag = ''; }
  return own_.words;
}

const ENDINGS = 'com|net|org|io|gg|xyz|info|biz|app|dev|link|site|online|shop|store|ru|cn|de|uk|fr|tv|cc|ly|co|us|eu|example';
const CONTACT = [
  /https?:|www\./i, new RegExp(`[a-z0-9-]\\.(?:${ENDINGS})(?![a-z0-9])`, 'i'), /[a-z0-9]\.[a-z]{2,6}\/[a-z0-9]/i, /[^\s@]@[^\s@]+\.[a-z]/i,
  /[a-z0-9]\s*(?:\(dot\)|\[dot\]|\{dot\}|\sdot\s)\s*(?:com|net|org|io|gg|co|de|uk)(?![a-z])/i, /(?:\(at\)|\[at\]|\sat\s+(?:gmail|hotmail|outlook|yahoo|icloud|proton))/i,
  // Telephone numbers: with a sign or a zero in front, in the usual groups, or very long.
  /(?<![\d.])(?:\+|\(?0)(?:[ \-/()]*\d){7,}/, /(?<!\d)\d{3}[-. ]\d{3}[-. ]\d{4}(?!\d)/, /(?<!\d)\d{3}-\d{4}(?!\d)/, /\d{10,}/,
];
const SECRET = [/(?<![a-z0-9])(?:sk|pk|rk)[-_][\w-]{12,}/i, /(?<![a-z0-9])gh[pousr]_\w{16,}/i, /(?<![A-Za-z0-9])AKIA[0-9A-Z]{12,}/, /(?<![\w-])(?=[\w-]*[a-z])(?=[\w-]*\d)[\w-]{24,}/i];

/** Whether a text may be shown to others. */
export function check(text: string): Judged {
  const t = text.normalize('NFKC').replace(/\p{Cf}/gu, '');
  if (SECRET.some(r => r.test(t))) return { ok: false, why: 'secret' };
  if (CONTACT.some(r => r.test(t))) return { ok: false, why: 'contact' };
  const mine = ownWords();
  for (const one of ['i', 'l'] as const) {
    const plain = fold(text, one), spaced = plain.replace(/(?<!\p{L})\p{L}(?:[\s._*-]+\p{L}(?!\p{L})){2,}/gu, m => m.replace(/[^\p{L}]/gu, ''));
    for (const x of [plain, spaced]) if (SHIPPED.test(x) || mine?.test(x)) return { ok: false, why: 'words' };
  }
  return OK;
}
export const proper = (text: string): boolean => check(text).ok;

const RESERVED = ['Mayor', 'World mind', 'World AI', 'Admin', 'Administrator', 'Moderator', 'Owner', 'Metaville', 'Treasury', 'The town', 'System', 'DeepSeek', 'Someone'];
const bare = (name: string): string => fold(name, 'i').replace(/[^\p{L}]/gu, '');
/** Whether someone may be called that. Nobody may look like somebody else. */
export function checkName(name: string, taken: string[]): Judged {
  const v = check(name), as = bare(name);
  return !v.ok ? v : as === '' || [...RESERVED, ...taken].some(n => bare(n) === as) ? { ok: false, why: 'name' } : OK;
}

function wordsIn(x: unknown): string[] { return typeof x === 'string' ? [x] : typeof x === 'object' && x !== null ? Object.values(x).flatMap(wordsIn) : []; }
/** Everything an AI or a person sends into the world passes here first. Null: none of it may go on. */
export function clean(i: Input): { input: Input | null; removed: string[] } {
  if (i.kind === 'plan') {
    const removed: string[] = [], keep = (text: string): boolean => { const ok = proper(text); if (!ok) removed.push(text); return ok; };
    const { thought, ...rest } = i, quiet = thought !== undefined && !keep(thought), actions = i.actions.filter(a => (a.type !== 'talk' && a.type !== 'petition') || keep(a.text));
    return removed.length === 0 ? { input: i, removed } : { input: { ...rest, actions, ...(thought !== undefined && !quiet ? { thought } : {}) }, removed };
  }
  // A set of rules comes only from the owner or from laws that were read when they were announced.
  if (i.kind === 'set_rules' || i.kind === 'hush') return { input: i, removed: [] };
  const removed = wordsIn(i).filter(t => !proper(t));
  return { input: removed.length > 0 ? null : i, removed };
}

export type Report = { event: number; characterId: Id; name: string; tick: number; text: string; times: number; /** Whether an account stands behind them. */ sentIn: boolean };
export type Suspended = { account: string; name: string; reason: string; at: number };
type Row = { event: number; character: Id; tick: number; text: string };

const REPORTS_AN_HOUR = 30, TRIES_AN_HOUR = 60, HOUR = 3_600_000, LONG_AGO = 18_000, MOST_SHOWN = 50, SHORT = 8;

/** What people object to, and what the owner does about it. */
export class Moderation {
  private readonly sql;
  private readonly salt = randomBytes(16);
  private readonly lately = new Map<string, number[]>();
  /** Every search costs time, also one that finds nothing. */
  private readonly tries = new Map<string, number[]>();

  constructor(private readonly o: {
    store: Store; loop: WorldLoop; sessions: Sessions; door: Admissions; players(): Players | null; mailer: Mailer; now(): number;
    /** So that whoever has the line on their screen loses it. */
    hidden(m: Extract<ServerMessage, { t: 'hidden' }>): void;
  }) {
    const { db } = o.store;
    db.exec(`
      CREATE TABLE IF NOT EXISTS reports (event INTEGER PRIMARY KEY, character TEXT NOT NULL, tick INTEGER NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS reported_by (event INTEGER NOT NULL, who TEXT NOT NULL, PRIMARY KEY (event, who));
      CREATE TABLE IF NOT EXISTS suspensions (account TEXT PRIMARY KEY, name TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL);`);
    this.sql = {
      find: db.prepare(`SELECT id AS event, tick, type FROM events WHERE json_extract(body, '$.actorId') = ? AND tick BETWEEN ? AND ? AND type IN ('talked', 'petitioned', 'thought') AND json_extract(body, '$.data.text') = ? ORDER BY id DESC LIMIT 1`),
      event: db.prepare(`SELECT id AS event, tick, type, json_extract(body, '$.actorId') AS character, json_extract(body, '$.data.text') AS text FROM events WHERE id = ? AND type IN ('talked', 'petitioned', 'thought')`),
      add: db.prepare("INSERT INTO reports VALUES (?, ?, ?, ?, 'open') ON CONFLICT DO NOTHING"), by: db.prepare('INSERT INTO reported_by VALUES (?, ?) ON CONFLICT DO NOTHING'),
      same: db.prepare(`SELECT id AS event, tick, type FROM events WHERE json_extract(body, '$.actorId') = ? AND tick > ? AND type IN ('talked', 'petitioned', 'thought') AND json_extract(body, '$.data.text') = ? ORDER BY id DESC LIMIT 100`),
      open: db.prepare("SELECT r.*, (SELECT COUNT(*) FROM reported_by b WHERE b.event = r.event) AS times FROM reports r WHERE state = 'open' ORDER BY times DESC, event DESC LIMIT ?"), one: db.prepare('SELECT * FROM reports WHERE event = ?'), close: db.prepare('UPDATE reports SET state = ? WHERE event = ?'),
      blank: db.prepare(`UPDATE events SET body = json_set(body, '$.data.text', '', '$.data.hidden', json('true')) WHERE id = ?`), forget: db.prepare('DELETE FROM memories WHERE instr(text, ?) > 0'),
      forgetHandover: db.prepare("DELETE FROM memories WHERE kind = 'own' AND character = ? AND tick >= ?"),
      later: db.prepare('DELETE FROM reports WHERE tick > ?'), orphans: db.prepare('DELETE FROM reported_by WHERE event NOT IN (SELECT event FROM reports)'), hidden: db.prepare("SELECT * FROM reports WHERE state = 'hidden' AND tick > ?"),
      suspend: db.prepare('INSERT OR REPLACE INTO suspensions VALUES (?, ?, ?, ?)'), lift: db.prepare('DELETE FROM suspensions WHERE account = ?'), suspended: db.prepare('SELECT * FROM suspensions ORDER BY at DESC'),
    };
    // A world taken back holds again what was hidden after that moment.
    o.loop.onLoad(() => {
      const { tick } = o.loop.state;
      this.sql.later.run(tick); this.sql.orphans.run();
      for (const r of this.sql.hidden.all(tick - LONG_AGO) as Row[]) o.loop.submit({ kind: 'hush', characterId: r.character, text: r.text });
    });
  }

  /** Someone objects to a line that was really said or thought. `by` is whatever tells one person from another. */
  report(by: string, { characterId, tick, text }: { characterId: Id; tick: number; text: string }): void {
    const who = createHmac('sha256', this.salt).update(by).digest('base64url').slice(0, 22), now = this.o.now(), recent = (at: number[] | undefined): number[] => (at ?? []).filter(t => t > now - HOUR), enough = new Refusal(429, 'Thank you. That is enough reports for now.');
    for (const m of [this.lately, this.tries]) for (const [k, at] of m) if (recent(at).length === 0) m.delete(k);
    const tried = recent(this.tries.get(who)), lately = recent(this.lately.get(who));
    if (tried.length >= TRIES_AN_HOUR) throw enough;
    this.tries.set(who, [...tried, now]);
    const e = this.sql.find.get(characterId, tick - LONG_AGO, tick + 5, text) as { event: number; tick: number } | undefined;
    if (!e) throw new Refusal(404, 'That line cannot be found any more.');
    if (lately.length >= REPORTS_AN_HOUR) throw enough;
    this.sql.add.run(e.event, characterId, e.tick, text);
    if (this.sql.by.run(e.event, who).changes > 0) this.lately.set(who, [...lately, now]);
  }
  open(): Report[] {
    return (this.sql.open.all(MOST_SHOWN) as (Row & { times: number })[]).map(r => ({ event: r.event, characterId: r.character, name: own(this.o.loop.state.characters, r.character)?.name ?? 'someone who left', tick: r.tick, text: r.text, times: r.times, sentIn: this.o.door.accountOf(r.character) !== null }));
  }
  /** Takes a line out of everything people and minds can still see, also where the same person said it again. */
  hide(eventId: number): void {
    const e = this.sql.event.get(eventId) as (Row & { type: 'talked' | 'petitioned' | 'thought' }) | undefined;
    if (!e || !e.text) throw new Refusal(404, 'There is no such line.');
    const all = [e, ...(this.sql.same.all(e.character, this.o.loop.state.tick - LONG_AGO, e.text) as typeof e[]).filter(x => x.event !== e.event)];
    this.o.store.transaction(() => {
      this.sql.add.run(e.event, e.character, e.tick, e.text); this.sql.close.run('hidden', e.event); for (const x of all) { this.sql.blank.run(x.event); this.sql.close.run('hidden', x.event); }
      if (e.text.length >= SHORT) this.sql.forget.run(e.text);
      if (e.type !== 'thought') {
        // Handover memories quote a normalized or truncated version of the original.
        this.sql.forgetHandover.run(e.character, Math.min(...all.map(x => x.tick)));
      }
    });
    this.o.loop.command({ kind: 'hush', characterId: e.character, text: e.text });
    for (const x of all) this.o.hidden({ t: 'hidden', id: e.character, tick: x.tick, what: x.type });
  }
  dismiss(eventId: number): void { if (this.sql.close.run('dismissed', eventId).changes === 0) throw new Refusal(404, 'There is no such report.'); }

  /** Shuts out whoever sent in the one who said it. */
  suspendFor(eventId: number, reason: string): void {
    const r = this.sql.one.get(eventId) as Row | undefined, account = r && this.o.door.accountOf(r.character);
    if (!account) throw new Refusal(409, 'Nobody sent this character in, so there is no account to suspend.');
    this.suspend(account, reason);
  }
  /** They are signed out at once, and their character rests at the inn until this is lifted. */
  suspend(accountId: string, reason: string): void {
    const { sessions, door } = this.o, who = sessions.byId(accountId), at = door.status(accountId);
    if (!who) throw new Refusal(404, 'There is no such account.');
    const why = reason.trim().slice(0, 300) || 'The rules of the town were broken.', name = at.state === 'living' ? own(this.o.loop.state.characters, at.characterId)?.name : undefined;
    this.sql.suspend.run(accountId, name ?? 'someone not in town', why, this.o.now());
    sessions.suspend(accountId, true);
    if (at.state === 'waiting') door.leave(accountId, at.characterId);
    this.o.players()?.changed(accountId);
    this.o.mailer.send(who.email, 'Your Metaville account is suspended', `The owner of the town has suspended your account.\n\nThe reason given: ${why}\n\nYour character rests at the inn and keeps what they have. If you think this is a mistake, answer to this mail.`).catch((e: { code?: string }) => { console.error(`Mail could not be sent (${e.code ?? 'unknown reason'}).`); });
  }
  lift(accountId: string): void {
    if (this.sql.lift.run(accountId).changes === 0) throw new Refusal(404, 'This account is not suspended.');
    this.o.sessions.suspend(accountId, false);
    this.o.players()?.changed(accountId);
  }
  suspended(): Suspended[] { return this.sql.suspended.all() as Suspended[]; }
}
