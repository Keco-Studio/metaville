import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { audit } from '@metaville/sim';
import Database from 'better-sqlite3';
import { billingPath } from '../src/billing';
import { settings } from '../src/settings';
import { Store, lockWorld } from '../src/store';

const KEEP_MS = 14 * 86_400_000;
const NAME = /^(?:world|billing)-(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ)\.db$/;
const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19).replaceAll(':', '-')}Z`;
const timeOf = (s: string): number => Date.parse(s.replace(/T(\d\d)-(\d\d)-/, 'T$1:$2:'));

/** Copies a database as it is at one moment, whether or not someone is writing to it. */
function copy(from: string, to: string): void {
  if (!existsSync(from)) throw new Error(`There is no ${from}`);
  rmSync(to, { force: true });
  const db = new Database(from, { readonly: true, fileMustExist: true });
  try { db.prepare('VACUUM INTO ?').run(to); } finally { db.close(); }
  chmodSync(to, 0o600);
  const made = new Database(to);
  try { if (made.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error(`The copy of ${from} is damaged`); } finally { made.close(); }
}
/** The moment the world in it has reached. Throws if it cannot be brought back or does not add up. */
function check(path: string): number {
  const store = new Store(path);
  try {
    const s = store.restore();
    if (!s) throw new Error(`There is no world in ${path}`);
    const wrong = audit(s);
    if (wrong.length > 0) throw new Error(`The world in ${path} does not add up: ${wrong.join('; ')}`);
    return s.tick;
  } finally { store.close(); }
}

/** Copies the world, with everyone's accounts, and what was spent. Then lets go of copies older than 14 days. The town may be running. */
export function backup(o: { world: string; billing: string; to: string; now: number }): { world: string; billing: string | null; tick: number } {
  mkdirSync(o.to, { recursive: true, mode: 0o700 });
  const name = (what: string): string => join(o.to, `${what}-${stamp(o.now)}.db`), world = name('world'), billing = existsSync(o.billing) ? name('billing') : null;
  // Under another name until it is known to be good.
  copy(o.world, `${world}.part`);
  const tick = check(`${world}.part`);
  if (billing) copy(o.billing, `${billing}.part`);
  renameSync(`${world}.part`, world); if (billing) renameSync(`${billing}.part`, billing);
  for (const f of readdirSync(o.to)) { const at = NAME.exec(f)?.[1]; if (at && o.now - timeOf(at) > KEEP_MS) rmSync(join(o.to, f)); }
  return { world, billing, tick };
}

/**
 * Puts a copy where there is no world. Never over one: its accounts and gifts are newer than those in any copy.
 * Whoever was signed out since the copy was made must not be signed in again by it, so everyone has to sign in anew.
 */
export function restore(from: string, path: string): number {
  if (!existsSync(from)) throw new Error(`There is no ${from}`);
  for (const p of [path, `${path}-wal`]) if (existsSync(p)) throw new Error(`There is already a world in ${p}. To go back to an earlier moment, use the owner's page. If this world is lost, move its files away first.`);
  const lock = lockWorld(path), part = `${path}.part`;
  try {
    rmSync(part, { force: true }); copyFileSync(from, part); chmodSync(part, 0o600);
    const tick = check(part), db = new Database(part);
    try {
      const there = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all());
      for (const t of ['sessions', 'links', 'link_asks']) if (there.has(t)) db.exec(`DELETE FROM ${t}`);
    } finally { db.close(); }
    renameSync(part, path);
    return tick;
  } finally { lock.release(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = settings(process.env, process.cwd(), () => {}), world = env.METAVILLE_DB ?? 'data/world.db', after = (flag: string): string | undefined => { const i = process.argv.indexOf(flag); return i < 0 ? undefined : process.argv[i + 1] ?? ''; };
  try {
    const from = after('--restore'), to = after('--to');
    if (from === '' || to === '') throw new Error('Say where: --to <folder>, or --restore <file>');
    if (from) console.log(`${basename(from)} is back in ${world}, at tick ${restore(from, world)}. Everyone has to sign in again.`);
    else { const made = backup({ world, billing: billingPath(env), to: to ?? join(dirname(world), 'backups'), now: Date.now() }); console.log(`Saved tick ${made.tick} in ${made.world}${made.billing ? ` and spending in ${made.billing}` : '. Nothing has been spent, so there is no copy of that'}`); }
  } catch (e) { console.error(`No backup was made or put back. ${(e as Error).message}`); process.exit(1); }
}
