import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Input, ServerMessage } from '@metaville/shared';
import { audit, countItem, createWorld, hashState } from '@metaville/sim';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { Admissions, Store, WorldLoop, startServer, unpack, type Form } from '../src/index';

const HOUR = 3_600_000, DAY = 24 * HOUR;
let path: string, now: number, opened: Store[];
beforeEach(() => { path = join(mkdtempSync(join(tmpdir(), 'metaville-door-')), 'world.db'); now = Date.parse('2026-12-28T10:00:00Z'); opened = []; });
afterEach(() => { for (const s of opened) try { s.close(); } catch { /* closed by the test */ } });
const letters = (n: number): string => String(n).replace(/\d/g, d => 'abcdefghij'[Number(d)]!);
const form = (name: string, o: Partial<Form> = {}): Form => ({ name, look: { hair: '#112233', shirt: '#445566' }, personality: 'Curious about everything in town', goals: ['Learn a trade'], job: 'farmer', ...o });
/** Opens the world as a start of the program does. */
function town(treasury = 100_000) {
  const store = new Store(path); opened.push(store); const saved = store.restore(), s = saved ?? createWorld(1, 10); if (!saved) { s.treasury += treasury; s.ledger.coins += treasury; }
  const loop = new WorldLoop(s, store), door = new Admissions({ store, state: loop.state, secret: Buffer.alloc(32, 7), now: () => now }); loop.welcome(door); loop.onLoad(() => door.reconcile());
  const steps = (n = 6) => { for (let i = 0; i < n; i++) loop.step(); }, ask = (who: string, name = `Guest ${who}`, from = who, request = `${who} ${name}`) => door.ask({ account: who, email: `${who}@example.com`, from, request, form: form(name) }), at = (who: string) => door.status(who);
  const rewind = (tick: number) => { const w = store.rewind(tick, `${path}.${Math.random()}.backup`); loop.load(w); }, crash = () => { store.close(); return town(); }, joined = () => Object.values(loop.state.characters).filter(c => c.joined), bread = (id: string) => countItem(loop.state, { kind: 'character', id }, 'bread');
  return { store, loop, door, s: loop.state, steps, ask, at, rewind, crash, joined, bread };
}
const living = (x: { state: string; characterId?: string | undefined }): string => { expect(x.state).toBe('living'); return x.characterId!; };

test('someone who asks to come in is let in on the next ticks, with what was promised', () => {
  const t = town(); expect(t.at('ann')).toEqual({ state: 'none' }); expect(t.door.preview('ann', 'ann@example.com', 'x')).toEqual({ kit: true, coins: 50, wait: null }); expect(t.ask('ann')).toMatchObject({ state: 'waiting', reason: 'soon' });
  t.steps(); const id = living(t.at('ann')); expect(id).toMatch(/^j\d+$/); expect(t.s.characters[id]).toMatchObject({ name: 'Guest ann', coins: 50, joined: true }); expect(t.bread(id)).toBe(5); expect(t.at('ann')).toMatchObject({ kit: true, coins: 50 }); expect(t.door.accountOf(id)).toBe('ann'); expect(audit(t.s)).toEqual([]); expect(JSON.stringify(t.s)).not.toContain('example.com');
  // The same click twice, or a retry after a lost answer.
  expect(living(t.ask('ann'))).toBe(id); expect(() => t.ask('ann', 'Someone else')).toThrow(/already have/); expect(() => t.ask('bob', 'GUEST  Ann')).toThrow(/name/); t.steps(); expect(t.joined()).toHaveLength(1);
});
test('rewind before A joins, admit B, then rejoin A with a fresh ID and no cross-account access', () => {
  const t = town(); t.steps(); const before = t.s.tick; t.ask('a'); t.steps(); const old = living(t.at('a')); t.rewind(before); expect(t.at('a')).toEqual({ state: 'none' }); expect(t.door.accountOf(old)).toBeNull();
  t.ask('b'); t.steps(); const b = living(t.at('b')); t.ask('a', 'Guest a', 'a', 'again'); t.steps(); const a = living(t.at('a')); expect(new Set([old, a, b]).size).toBe(3); expect(t.door.accountOf(b)).toBe('b'); expect(t.door.accountOf(a)).toBe('a'); expect(t.joined()).toHaveLength(2);
});
test('rewind across leave, deletion and a replacement character never revives an old binding', () => {
  const t = town(); t.ask('a'); t.ask('gone'); t.steps(12); const first = living(t.at('a')), gone = living(t.at('gone')), then = t.s.tick; t.door.leave('a', first); t.door.forget('gone', 'gone@example.com'); t.steps(); expect(t.joined()).toEqual([]);
  now += DAY + 1; t.ask('a', 'Guest a', 'a', 'second'); t.ask('c'); t.steps(12); const second = living(t.at('a')); t.rewind(then); expect(Object.keys(t.s.characters)).toEqual(expect.arrayContaining([first, gone])); for (const id of [first, gone, second]) expect(t.door.accountOf(id)).toBeNull();
  // The first thing to happen as the world goes on is that they leave, once, in the log like anything else.
  const told: string[] = []; t.loop.onTick((_, es) => { for (const e of es) if (e.type === 'left') told.push(`${e.tick} ${e.actorId}`); }); t.steps(); expect(told).toEqual([`${then + 1} ${first}`, `${then + 1} ${gone}`]); expect(t.joined()).toEqual([]); expect([t.at('a').state, t.at('gone').state, t.at('c').state]).toEqual(['none', 'none', 'none']); t.door.reconcile(); t.steps(); expect(told).toHaveLength(2);
});
test('crashes before and after arrival commit never duplicate grants, slots or ownership', () => {
  let t = town(); t.steps(); t.ask('a'); const real = t.door.record.bind(t.door); t.door.record = () => { throw new Error('power cut'); }; let failed = 0; t.loop.onFail(() => failed++); t.steps(); expect(failed).toBe(1); t = t.crash(); expect(t.joined()).toEqual([]); void real;
  expect(t.at('a')).toMatchObject({ state: 'waiting' }); t.ask('a', 'Guest a', 'a', 'once more'); t.steps(); const id = living(t.at('a')), { treasury } = t.s; t = t.crash(); expect(living(t.at('a'))).toBe(id); expect(t.joined()).toHaveLength(1); expect(t.s.treasury).toBe(treasury); t.steps(20); expect(t.joined()).toHaveLength(1); expect(audit(t.s)).toEqual([]);
  t.door.leave('a', id); t = t.crash(); t.steps(); expect(t.joined()).toEqual([]); expect(t.at('a')).toEqual({ state: 'none' }); while (t.s.tick % 5 !== 0) t.steps(1); const h = hashState(t.s); t = t.crash(); expect(hashState(t.s)).toBe(h);
});
test('leaving twice, or leaving someone else, does nothing more', () => {
  const t = town(); t.ask('a'); t.ask('b'); t.steps(12); const a = living(t.at('a')), b = living(t.at('b')); t.door.leave('a', b); t.steps(); expect(t.joined()).toHaveLength(2); t.door.leave('a', a); t.steps(); t.door.leave('a', a); now += DAY + 1; t.ask('a', 'New one', 'a', 'r2'); t.steps(); const next = living(t.at('a')); t.door.leave('a', a); t.steps(); expect(living(t.at('a'))).toBe(next);
  // An old request sent again by the browser brings nobody back.
  t.door.leave('a', next); t.steps(); now += 2 * DAY; expect(t.ask('a', 'New one', 'a', 'r2')).toEqual({ state: 'none' }); expect(() => t.ask('b', 'New one', 'b', 'r2')).toThrow();
});
test('transfer, leave, pick up, restart and rejoin give no second kit or coins', () => {
  let t = town(); t.ask('a'); t.steps(); const id = living(t.at('a')); t.door.leave('a', id); t.steps(); const bread = t.s.ledger.items.bread; t = t.crash(); t.ask('a', 'Guest a', 'a', 'r2'); t.steps(); expect(t.at('a')).toMatchObject({ state: 'waiting', reason: 'cooldown', until: now + DAY }); expect(t.door.preview('a', 'a@example.com', 'a')).toMatchObject({ kit: false, coins: 0 });
  now += DAY + 1; t.steps(); const again = living(t.at('a')); expect(again).not.toBe(id); expect(t.s.characters[again]).toMatchObject({ coins: 0, items: [] }); expect(t.s.ledger.items.bread).toBe(bread); expect(t.at('a')).toMatchObject({ kit: false, coins: 0 });
});
test('a rewind to before a grant gives it again exactly once, and a rewind to after it does not', () => {
  const t = town(); t.steps(); const before = t.s.tick; t.ask('a'); t.steps(); const after = t.s.tick; t.rewind(after); t.steps(); let id = living(t.at('a')); t.door.leave('a', id); t.steps();
  t.rewind(before); expect(t.door.preview('a', 'a@example.com', 'a')).toEqual({ kit: true, coins: 50, wait: null }); t.ask('a', 'Guest a', 'a', 'r2'); t.steps(); id = living(t.at('a')); expect(t.s.characters[id]!.coins).toBe(50); expect(t.bread(id)).toBe(5); const s2 = t.s.tick;
  t.door.leave('a', id); t.steps(); now += DAY + 1; t.ask('a', 'Guest a', 'a', 'r3'); t.steps(); expect(t.s.characters[living(t.at('a'))]!.coins).toBe(0); t.rewind(s2); t.steps(); expect(t.at('a')).toEqual({ state: 'none' }); expect(t.door.preview('a', 'a@example.com', 'a')).toMatchObject({ kit: false });
});
test('what a rewind gives back does not count again toward any limit', () => {
  const t = town(300); t.steps(); const before = t.s.tick; t.ask('a', 'Guest a', 'home'); t.ask('b', 'Guest b', 'home'); t.steps(12); const [a, b] = ['a', 'b'].map(w => t.s.characters[living(t.at(w))]!.coins); expect(a! + b!).toBe(50); t.rewind(before);
  t.ask('b', 'Guest b', 'home', 'b2'); t.ask('a', 'Guest a', 'home', 'a2'); t.steps(12); expect(t.s.characters[living(t.at('a'))]!.coins).toBe(a); expect(t.s.characters[living(t.at('b'))]!.coins).toBe(b); t.ask('c', 'Guest c', 'home'); t.steps(); expect(t.at('c')).toMatchObject({ reason: 'address' });
});
test('deletion and re-registration, simultaneous requests and distinct accounts respect all limits', () => {
  const t = town(); t.ask('a', 'Guest a', 'home'); t.ask('b', 'Guest b', 'home'); t.ask('c', 'Guest c', 'home'); t.steps(20); expect([t.at('a').state, t.at('b').state]).toEqual(['living', 'living']); expect(t.at('c')).toMatchObject({ state: 'waiting', reason: 'address', until: now + DAY });
  t.door.forget('a', 'a@example.com'); t.steps(); expect(t.at('a')).toEqual({ state: 'none' }); const again = () => t.door.ask({ account: 'a2', email: 'a@example.com', from: 'elsewhere', request: 'x', form: form('Newer') }); again(); t.steps(); expect(t.at('a2')).toMatchObject({ reason: 'cooldown' }); now += DAY + 1; t.steps(12); expect(t.s.characters[living(t.at('a2'))]!.items).toEqual([]); expect(t.at('c').state).toBe('living');
  // Thirty days after an account is deleted nothing of it is left.
  t.door.forget('a2', 'a@example.com'); t.steps(); now += 30 * DAY + 1; t.steps(); expect(t.door.preview('a3', 'a@example.com', 'z').kit).toBe(true); expect(readFileSync(path).toString('latin1')).not.toContain('a@example.com');
});
test('starter coins together stay under a tenth of what the treasury held as the day began', () => {
  const t = town(1000); for (let i = 0; i < 5; i++) t.ask(`p${i}`, `Guest ${letters(i)}`); t.steps(30); const got = () => t.joined().map(c => c.coins); expect(got().reduce((a, b) => a + b, 0)).toBe(120); expect(got()).toEqual([50, 50, 20, 0, 0]); expect(audit(t.s)).toEqual([]);
  now += DAY; t.ask('next', 'Guest next'); t.steps(); expect(t.s.characters[living(t.at('next'))]!.coins).toBe(50);
});
test('a hundred kits in seven days and a hundred people at once, then a waiting list', () => {
  const t = town(0); for (let i = 0; i < 102; i++) t.ask(`p${i}`, `Guest ${letters(i)}`); t.steps(600); expect(t.joined()).toHaveLength(100); expect(t.at('p100')).toMatchObject({ state: 'waiting', reason: 'full', place: 1 }); expect(t.at('p101')).toMatchObject({ place: 2 });
  t.door.leave('p0', living(t.at('p0'))); t.steps(); expect(t.at('p100')).toMatchObject({ state: 'waiting', reason: 'kits', until: now + 7 * DAY }); now += DAY + 1; t.ask('p0', 'Guest a', 'p0', 'back'); t.steps(); expect(t.at('p0').state).toBe('living'); expect(t.at('p100')).toMatchObject({ reason: 'full' });
  t.door.leave('p1', living(t.at('p1'))); now += 7 * DAY; t.steps(12); expect(t.at('p100').state).toBe('living'); expect(t.at('p101')).toMatchObject({ state: 'waiting', reason: 'full', place: 1 }); expect(t.joined()).toHaveLength(100);
}, 60_000);
test('expiry of the cooldown and rolling limits wakes eligible waiting accounts in order', () => {
  const t = town(); t.ask('a', 'Guest a', 'h'); t.ask('b', 'Guest b', 'h'); t.steps(12); t.ask('c', 'Guest c', 'h'); t.ask('d', 'Guest d', 'h'); t.ask('e', 'Guest e', 'elsewhere'); t.steps(12); expect(['c', 'd', 'e'].map(w => t.at(w).state)).toEqual(['waiting', 'waiting', 'living']);
  const order: string[] = []; t.door.onAdmitted((account, id) => order.push(`${account} ${t.s.characters[id]!.name}`)); now += DAY + 1; t.steps(20); expect(order).toEqual(['c Guest c', 'd Guest d']);
});
test('a paused town lets nobody in, and says so', () => { const t = town(); t.loop.pause(); t.ask('a'); t.steps(); expect(t.at('a')).toMatchObject({ state: 'waiting' }); t.loop.resume(); t.steps(); expect(t.at('a').state).toBe('living'); });
test('a copy of the world holds nothing about accounts', () => {
  const t = town(); t.ask('a'); t.steps(); t.ask('waiting', 'Guest w', 'secret-address'); t.store.db.exec("CREATE TABLE IF NOT EXISTS accounts (id TEXT, email TEXT); INSERT INTO accounts VALUES ('a', 'a@example.com')"); const backup = `${path}.copy`; while (t.s.tick % 5 !== 0) t.steps(1); t.store.rewind(t.s.tick, backup); const bytes = readFileSync(backup).toString('latin1'); expect(bytes).not.toContain('a@example.com');
  const raw = new Database(backup); expect(raw.prepare("SELECT name FROM sqlite_master WHERE name IN ('accounts', 'bindings', 'grants', 'arrivals', 'requests')").all()).toEqual([]); raw.close(); const copy = new Store(backup); opened.push(copy); expect(copy.restore()!.tick).toBe(t.s.tick);
});
test('a departure clears the pinned card and sprite for existing viewers', async () => {
  const s = await startServer({ port: 0, dbPath: path, seed: 1, residents: 10 }), got: ServerMessage[] = [], ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`); ws.on('message', (m, b) => got.push(unpack(m, b))); await new Promise(r => ws.once('open', r));
  try {
    // No account stands behind it, so the town sees it off by itself on the next tick.
    s.submit({ kind: 'arrive', characterId: 'j900', grant: { kit: true, coinLimit: 0 }, ...form('Passer by') } as Input); await vi.waitFor(() => expect(got).toContainEqual({ t: 'gone', id: 'j900' }), { timeout: 5000 });
    const at = got.findIndex(m => m.t === 'gone'); expect(got.slice(at).some(m => (m.t === 'frame' || m.t === 'world') && m.characters.some(c => c.id === 'j900'))).toBe(false); expect(got.some(m => m.t === 'frame' && m.characters.some(c => c.id === 'j900'))).toBe(true); expect(got.flatMap(m => (m.t === 'events' ? m.events : [])).find(e => e.type === 'left')?.data.name).toBe('Passer by');
  } finally { ws.terminate(); await s.close(); }
});
