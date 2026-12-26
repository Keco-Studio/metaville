import { createHmac } from 'node:crypto';
import type { Id, Input, WorldEvent, WorldState } from '@metaville/shared';
import { MOST_COINS, MOST_JOINED, foldName, starterCoins } from '@metaville/sim';
import { Refusal } from '../http';
import type { Door } from '../loop';
import type { Store } from '../store';

/** Who someone sends in. */
export type Form = { name: string; look: { hair: string; shirt: string }; personality: string; goals: string[]; job: string };
/** soon: on the next ticks. trouble: something went wrong; asking again with another request tries again. */
export type Wait = 'soon' | 'name' | 'cooldown' | 'full' | 'kits' | 'address' | 'trouble';
export type Admission = { state: 'none' } | { state: 'waiting'; characterId: Id; reason: Wait; until: number | null; place: number } | { state: 'living'; characterId: Id; kit: boolean; coins: number };
export type Preview = { kit: boolean; coins: number; wait: { reason: Wait; until: number | null } | null };

const HOUR = 3_600_000, DAY = 24 * HOUR, WEEK = 7 * DAY, MONTH = 30 * DAY;
const KITS_A_WEEK = MOST_JOINED, KITS_FROM_ONE_ADDRESS = 2, SHARE_OF_TREASURY = 10;
/** Ticks between looks at who is waiting. */
const LOOK = 5;

type Waiting = { account: string; who: string; address: string; character: Id; form: string; broken: number };
type Grant = { who: string; at: number; coins: number; left: number | null; erased: number };
type Person = { account: string; who: string; address: string };

/**
 * Decides who comes in, when, and with what. Everything it decides is saved in the same transaction as the tick
 * in which it happens. Its tables are not part of the world, so taking the world back does not touch them;
 * `reconcile` then makes them agree again.
 */
export class Admissions implements Door {
  private readonly sql;
  private readonly s: WorldState;
  /** Which living character belongs to whom. */
  private owners = new Map<Id, string>();
  private coming: { row: Waiting; grant: Grant | null; kit: boolean } | null = null;
  private admitted: [account: string, id: Id][] = [];
  private readonly listeners = new Set<(account: string, id: Id) => void>();
  private hasty = true;

  constructor(private readonly o: { store: Store; state: WorldState; /** Makes digests of addresses. */ secret: Buffer; now(): number }) {
    const { db } = o.store;
    this.s = o.state;
    this.sql = {
      bindings: db.prepare('SELECT account, character FROM bindings'), binding: db.prepare('SELECT character, kit, coins FROM bindings WHERE account = ?'), bind: db.prepare('INSERT INTO bindings VALUES (?, ?, ?, ?)'), unbind: db.prepare('DELETE FROM bindings WHERE account = ?'),
      waiting: db.prepare('SELECT * FROM arrivals ORDER BY seq'), arrival: db.prepare('SELECT * FROM arrivals WHERE account = ?'), ahead: db.prepare('SELECT COUNT(*) FROM arrivals WHERE seq <= (SELECT seq FROM arrivals WHERE account = ?)').pluck(),
      ask: db.prepare('INSERT INTO arrivals (account, who, address, character, form, broken) VALUES (?, ?, ?, ?, ?, 0)'), change: db.prepare('UPDATE arrivals SET form = ?, address = ?, broken = 0 WHERE account = ?'), spoil: db.prepare('UPDATE arrivals SET broken = 1 WHERE account = ?'), drop: db.prepare('DELETE FROM arrivals WHERE account = ?'),
      request: db.prepare('SELECT account FROM requests WHERE id = ?').pluck(), requested: db.prepare('INSERT INTO requests VALUES (?, ?, ?)'), askedAt: db.prepare('SELECT MAX(at) FROM requests WHERE account = ?').pluck(), oldRequests: db.prepare('DELETE FROM requests WHERE at <= ?'),
      grant: db.prepare('SELECT * FROM grants WHERE account = ? OR who = ? ORDER BY account IS NULL LIMIT 1'), give: db.prepare('INSERT INTO grants VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, NULL)'), giveAgain: db.prepare('UPDATE grants SET tick = ?, world = ?, erased = 0, account = ?, forget = NULL WHERE who = ?'),
      own: db.prepare('UPDATE grants SET account = ?, forget = NULL WHERE who = ?'), left: db.prepare('UPDATE grants SET left = ? WHERE account = ?'), disown: db.prepare('UPDATE grants SET account = NULL, forget = ? WHERE account = ? OR who = ?'),
      forget: db.prepare('DELETE FROM grants WHERE forget <= ?'), noAddress: db.prepare('UPDATE grants SET address = NULL WHERE address IS NOT NULL AND at <= ?'),
      kits: db.prepare('SELECT at FROM grants WHERE at > ? ORDER BY at DESC LIMIT 1 OFFSET ?').pluck(), fromHere: db.prepare('SELECT at FROM grants WHERE at > ? AND address = ? ORDER BY at DESC LIMIT 1 OFFSET ?').pluck(), coins: db.prepare('SELECT COALESCE(SUM(coins), 0) FROM grants WHERE at >= ?').pluck(),
      meta: db.prepare('SELECT value FROM meta WHERE key = ?').pluck(), setMeta: db.prepare('INSERT OR REPLACE INTO meta VALUES (?, ?)'),
    };
    this.reconcile();
  }

  private digest(what: string): string { return createHmac('sha256', this.o.secret).update(what).digest('base64url'); }
  private person(account: string, email: string, from: string): Person { return { account, who: this.digest(`mail ${email}`), address: this.digest(`from ${from}`) }; }
  private transaction<T>(fn: () => T): T { let out!: T; this.o.store.transaction(() => { out = fn(); }); return out; }

  /** Puts someone on the list. The same request again changes nothing and tells how it stands. */
  ask({ account, email, from, request, form }: { account: string; email: string; from: string; request: string; form: Form }): Admission {
    return this.transaction(() => {
      const known = this.sql.request.get(request) as string | undefined;
      if (known !== undefined && known !== account) throw new Refusal(409, 'Please open the page again and start over.');
      if (known !== undefined) return this.status(account);
      if (this.sql.binding.get(account)) throw new Refusal(409, 'You already have a character in town.');
      const fold = foldName(form.name), rivals = (this.sql.waiting.all() as Waiting[]).filter(w => w.account !== account).map(w => (JSON.parse(w.form) as Form).name);
      if (fold === '' || this.taken(form.name) || rivals.some(n => foldName(n) === fold)) throw new Refusal(409, 'Someone in town already has that name. Please choose another.');
      const p = this.person(account, email, from), old = this.sql.arrival.get(account);
      // Whoever changes their mind while waiting keeps their place.
      if (old) this.sql.change.run(JSON.stringify(form), p.address, account); else this.sql.ask.run(account, p.who, p.address, this.nextId(), JSON.stringify(form));
      this.sql.requested.run(request, account, this.o.now());
      this.hasty = true;
      return this.status(account);
    });
  }
  /** Counts up for good, whatever happens to the world. */
  private nextId(): Id {
    const highest = Math.max(0, ...Object.values(this.s.characters).filter(c => c.joined).map(c => Number(c.id.slice(1)))), n = Math.max(Number((this.sql.meta.get('joined_next') as string | undefined) ?? 1), highest + 1);
    this.sql.setMeta.run('joined_next', String(n + 1));
    return `j${n}`;
  }
  private taken(name: string): boolean { const fold = foldName(name); return Object.values(this.s.characters).some(c => foldName(c.name) === fold); }

  status(account: string): Admission {
    const b = this.sql.binding.get(account) as { character: Id; kit: number; coins: number } | undefined;
    if (b) return { state: 'living', characterId: b.character, kit: b.kit === 1, coins: b.coins };
    const w = this.sql.arrival.get(account) as Waiting | undefined;
    if (!w) return { state: 'none' };
    const no = w.broken ? { reason: 'trouble' as const, until: null } : this.taken((JSON.parse(w.form) as Form).name) ? { reason: 'name' as const, until: null } : this.why(w);
    return { state: 'waiting', characterId: w.character, reason: no?.reason ?? 'soon', until: no?.until ?? null, place: this.sql.ahead.get(account) as number };
  }
  /** What someone would be given if they came in now, and what they would have to wait for. */
  preview(account: string, email: string, from: string): Preview {
    const p = this.person(account, email, from), { kit, limit } = this.due(p);
    return { kit, coins: kit ? starterCoins(this.s, limit) : 0, wait: this.why(p) };
  }
  /** When they last asked to come in. */
  askedAt(account: string): number | null { return this.sql.askedAt.get(account) as number | null; }
  accountOf(id: Id): string | null { return this.owners.get(id) ?? null; }
  characterOf(account: string): Id | null { return (this.sql.binding.get(account) as { character: Id } | undefined)?.character ?? null; }

  /** The character is let go of at once and walks out on the next tick. Does nothing if it is not, or no longer, theirs. */
  leave(account: string, id: Id): void {
    this.transaction(() => {
      if ((this.sql.arrival.get(account) as Waiting | undefined)?.character === id) this.sql.drop.run(account);
      if (this.characterOf(account) !== id) return;
      this.sql.unbind.run(account); this.sql.left.run(this.o.now(), account);
    });
    this.owners = this.read();
  }
  /** For an account that is being deleted. Only a digest of the address stays, for thirty days, so that nobody collects gifts by coming anew. */
  forget(account: string, email: string): void {
    this.transaction(() => {
      const id = this.characterOf(account), arrival = this.sql.arrival.get(account) as Waiting | undefined;
      if (id) this.leave(account, id);
      if (arrival) this.sql.drop.run(account);
      this.sql.disown.run(this.o.now() + MONTH, account, this.digest(`mail ${email}`));
    });
    this.owners = this.read();
  }

  /** Told once someone is in, after it has been saved. */
  onAdmitted(fn: (account: string, id: Id) => void): void { this.listeners.add(fn); }

  private grantOf(p: Person): Grant | null { return (this.sql.grant.get(p.account, p.who) as Grant | undefined) ?? null; }
  /** Gifts are for the first time only, or again if the world was taken back to before they were given. */
  private due(p: Person): { kit: boolean; limit: number } {
    const g = this.grantOf(p);
    return g ? { kit: g.erased === 1, limit: g.erased ? g.coins : 0 } : { kit: true, limit: Math.min(MOST_COINS, this.allowance()) };
  }
  private why(p: Person): Preview['wait'] {
    const now = this.o.now(), g = this.grantOf(p);
    if (g && !g.erased && g.left !== null && now < g.left + DAY) return { reason: 'cooldown', until: g.left + DAY };
    if (Object.values(this.s.characters).filter(c => c.joined).length >= MOST_JOINED) return { reason: 'full', until: null };
    if (g) return null;
    const kits = this.sql.kits.get(now - WEEK, KITS_A_WEEK - 1) as number | undefined, here = this.sql.fromHere.get(now - DAY, p.address, KITS_FROM_ONE_ADDRESS - 1) as number | undefined;
    return kits !== undefined ? { reason: 'kits', until: kits + WEEK } : here !== undefined ? { reason: 'address', until: here + DAY } : null;
  }
  /** What is left today of the tenth of the treasury that newcomers may be given. */
  private allowance(): number {
    const day = new Date(this.o.now()).toISOString().slice(0, 10), known = this.sql.meta.get('starter_day') as string | undefined;
    let today = known ? JSON.parse(known) as { day: string; treasury: number } : null;
    if (today?.day !== day) { today = { day, treasury: this.s.treasury }; this.sql.setMeta.run('starter_day', JSON.stringify(today)); }
    return Math.max(0, Math.floor(today.treasury / SHARE_OF_TREASURY) - (this.sql.coins.get(Date.parse(`${day}T00:00:00Z`)) as number));
  }

  /** What is to happen at the door in this tick. Whoever belongs to nobody leaves; one of those waiting may come in. */
  beforeTick(s: WorldState, tick: number): Input[] {
    this.coming = null;
    const out: Input[] = Object.values(s.characters).filter(c => c.joined && !this.owners.has(c.id)).map(c => ({ kind: 'leave', characterId: c.id }));
    if (!this.hasty && tick % LOOK !== 0) return out;
    this.hasty = false;
    const now = this.o.now();
    this.allowance(); this.sql.forget.run(now); this.sql.noAddress.run(now - DAY); this.sql.oldRequests.run(now - MONTH);
    for (const row of this.sql.waiting.all() as Waiting[]) {
      const form = JSON.parse(row.form) as Form;
      if (row.broken || this.taken(form.name) || this.why(row)) continue;
      const { kit, limit } = this.due(row);
      this.coming = { row, grant: this.grantOf(row), kit }; this.hasty = true;
      // One at a time, so that each is measured against what the one before was given.
      return [...out, { kind: 'arrive', characterId: row.character, grant: { kit, coinLimit: limit }, ...form }];
    }
    return out;
  }
  /** Within the transaction of the tick. */
  record(s: WorldState, events: WorldEvent[]): void {
    const c = this.coming;
    if (!c) return;
    const e = events.find(x => x.actorId === c.row.character && (x.type === 'arrived' || x.type === 'arrival_refused')), { account, who, address, character } = c.row;
    if (e?.type !== 'arrived') { if (e) this.sql.spoil.run(account); return; }
    const coins = Number(e.data.coins), world = this.o.store.worldId();
    this.sql.drop.run(account); this.sql.bind.run(account, character, c.kit ? 1 : 0, coins);
    if (!c.grant) this.sql.give.run(who, account, this.o.now(), s.tick, world, coins, address);
    else if (c.kit) this.sql.giveAgain.run(s.tick, world, account, c.grant.who); else this.sql.own.run(account, c.grant.who);
    this.owners.set(character, account); this.admitted.push([account, character]);
  }
  /** After it has been saved. */
  settled(): void { this.coming = null; for (const [a, id] of this.admitted.splice(0)) for (const fn of this.listeners) fn(a, id); }
  /** The tick went wrong and nothing of it was kept. Whoever was coming in must not break the next start as well. */
  broke(): void { if (this.coming) this.sql.spoil.run(this.coming.row.account); this.coming = null; }

  /** Makes the list of owners agree with the world as it is now. A character that is gone frees its owner to send another. */
  reconcile(): void {
    this.transaction(() => {
      for (const { account, character } of this.sql.bindings.all() as { account: string; character: Id }[]) if (!Object.hasOwn(this.s.characters, character)) { this.sql.unbind.run(account); this.sql.left.run(null, account); }
    });
    this.owners = this.read(); this.coming = null; this.hasty = true;
  }
  private read(): Map<Id, string> { return new Map((this.sql.bindings.all() as { account: string; character: Id }[]).map(b => [b.character, b.account])); }
}
