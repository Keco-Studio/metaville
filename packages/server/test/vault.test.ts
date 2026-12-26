import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { Store, Vault, masterKey } from '../src/index';

const KEY = 'sk-0123456789abcdef-very-secret', MASTER = Buffer.alloc(32, 9);
let dir: string, path: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'metaville-vault-')); path = join(dir, 'world.db'); });
const onDisk = (): string => ['', '-wal', '-shm'].filter(x => existsSync(path + x)).map(x => readFileSync(path + x).toString('latin1')).join('');

test('what goes in comes out, and the file on disk does not contain it', () => {
  const s = new Store(path), v = new Vault(s.db, MASTER); expect(v.get('a')).toBeNull(); expect(v.has('a')).toBe(false); v.put('a', KEY); expect(v.get('a')).toBe(KEY); expect(v.has('a')).toBe(true); expect(v.addedAt('a')).toBeGreaterThan(Date.now() - 5000);
  expect(onDisk()).not.toContain(KEY); expect(onDisk()).not.toContain(KEY.slice(3, 20)); s.close(); const again = new Store(path); expect(new Vault(again.db, MASTER).get('a')).toBe(KEY); again.close();
  // Two people with one key, or the same key twice, cannot be told from the rows.
  const t = new Store(path), w = new Vault(t.db, MASTER), rows = () => (t.db.prepare('SELECT body FROM vault').pluck().all() as Buffer[]).map(b => b.toString('hex')); w.put('b', KEY); expect(new Set(rows()).size).toBe(2); const was = rows(); w.put('b', KEY); expect(rows()).not.toEqual(was); t.close();
});
test("one person's stored key cannot be moved to another's row", () => {
  const s = new Store(path), v = new Vault(s.db, MASTER); v.put('a', KEY); v.put('b', 'sk-other'); s.db.prepare("UPDATE vault SET (nonce, body, tag) = (SELECT nonce, body, tag FROM vault WHERE account = 'a') WHERE account = 'b'").run(); expect(v.get('b')).toBeNull(); expect(v.get('a')).toBe(KEY); s.close();
});
test('a wrong master key gives null, not a crash and not rubbish', () => {
  const s = new Store(path); new Vault(s.db, MASTER).put('a', KEY); const v = new Vault(s.db, Buffer.alloc(32, 8)); expect(v.get('a')).toBeNull(); expect(v.has('a')).toBe(true); expect(v.unreadable()).toEqual(['a']); s.db.prepare("UPDATE vault SET tag = x'00', nonce = x''").run(); expect(new Vault(s.db, MASTER).get('a')).toBeNull(); s.close();
});
test('a deleted key is gone from the database file and its log', () => {
  const s = new Store(path), v = new Vault(s.db, MASTER); v.put('a', KEY); v.put('b', KEY); const bytes = (s.db.prepare("SELECT body FROM vault WHERE account = 'a'").pluck().get() as Buffer).toString('latin1'); expect(onDisk()).toContain(bytes); v.drop('a'); expect(v.has('a')).toBe(false); expect(onDisk()).not.toContain(bytes);
  const old = (s.db.prepare("SELECT body FROM vault WHERE account = 'b'").pluck().get() as Buffer).toString('latin1'); v.put('b', 'sk-new'); expect(onDisk()).not.toContain(old); expect(v.get('b')).toBe('sk-new'); v.drop('nobody'); s.close();
});
test('a master key of the wrong length is refused at the start, in plain words', () => {
  const file = join(dir, 'master.key'), bad = randomBytes(16).toString('base64'); for (const k of [bad, 'hunter2', randomBytes(33).toString('base64'), `${'A'.repeat(43)}!`]) { let said = ''; try { masterKey({ METAVILLE_MASTER_KEY: k }, file); } catch (e) { said = (e as Error).message; } expect(said).toMatch(/METAVILLE_MASTER_KEY.*32/); expect(said).not.toContain(k); }
  expect(() => new Vault(new Store(path).db, Buffer.alloc(31))).toThrow(/32/); expect(existsSync(file)).toBe(false); expect(masterKey({ METAVILLE_MASTER_KEY: MASTER.toString('base64') }, file).equals(MASTER)).toBe(true); expect(existsSync(file)).toBe(false);
});
test('without one, a town of your own makes a file that only you can read, once', () => {
  const file = join(dir, 'deep', 'master.key'), said: string[] = [], a = masterKey({}, file, l => said.push(l)); expect(a).toHaveLength(32); expect(statSync(file).mode & 0o777).toBe(0o600); expect(said.join()).toMatch(/apart from/); expect(said.join()).not.toContain(a.toString('base64')); expect(masterKey({}, file, l => said.push(l)).equals(a)).toBe(true); expect(said).toHaveLength(1);
  writeFileSync(file, 'spoiled'); expect(() => masterKey({}, file)).toThrow(/master\.key/); expect(readFileSync(file, 'utf8')).toBe('spoiled'); expect(() => masterKey({ METAVILLE_MODE: 'public' }, join(dir, 'other.key'))).toThrow(/METAVILLE_MASTER_KEY/); expect(existsSync(join(dir, 'other.key'))).toBe(false);
});
