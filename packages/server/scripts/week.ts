import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { TICKS_PER_SECOND, type Input } from '@metaville/shared';
import Database from 'better-sqlite3';
import { utcDay } from '@metaville/minds';
import { BillingStore, REFUSED, billingPath, lockWorld, mindsFrom, settings, type Beat, type Manifest } from '../src/index';
import type { Entry } from './weekReport';

// Keeps a town running by itself for a day or a week, starts it again if it stops, and writes down how it goes.

export type { Manifest };
export const PHASES = { rehearsal: { residents: 11, hours: 24, dailyCap: 5, limit: 5, land: 'wild' }, full: { residents: 25, hours: 168, dailyCap: 10, limit: 70, land: 'wild' },
  // Two days in town, ten times as fast: about three quarters of an hour.
  quick: { residents: 11, hours: 8, dailyCap: 2, limit: 1, speed: 10, land: 'wild' } } as const;
const ROOT = 'data/week', TOWN = fileURLToPath(new URL('../src/run.ts', import.meta.url));
/** Five stops within ten minutes, and it is not worth trying again. */
const STOPS = 5, WITHIN_MS = 600_000;
/** After this many beats without one, the time since the last is not counted. */
const MISSED = 3;

/** Why a run that is over the same day would run out of money long before its end, or null. Longer ones go on into days with money of their own. */
export function shortOfMoney({ hours, dailyCap, limit, speed = 1 }: { hours: number; dailyCap: number; limit: number; speed?: number }, spentToday: number): string | null {
  const left = Math.max(0, dailyCap - spentToday);
  if (hours / speed >= 24 || left >= limit) return null;
  return `$${spentToday.toFixed(2)} of the $${dailyCap} for today are already spent. That leaves $${left.toFixed(2)}, and this test needs up to $${limit}: most of it would be lived by habit, without thinking. There is money again from 00:00 UTC.`;
}

/** A folder of its own for a new town, with all that will be true of it. */
export function newRun(phase: keyof typeof PHASES, root = ROOT): { dir: string; m: Manifest } {
  mkdirSync(root, { recursive: true });
  const start = new Date().toISOString();
  for (let n = 1; ; n++) {
    const run = `${phase}-${start.slice(0, 19).replace(/[:T]/g, '-')}${n > 1 ? `-${n}` : ''}`, dir = join(root, run);
    try { mkdirSync(dir); } catch (e) { if ((e as { code?: string }).code === 'EEXIST') continue; throw e; }
    const m: Manifest = { run, phase, seed: 1, start, ...PHASES[phase] };
    writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(m, null, 2)}\n`);
    return { dir, m };
  }
}

type Heart = { active: number; at: number; tick: number; lineAt: number; lineTick: number; restarts: number; finished: boolean };
export type Options = { env?: NodeJS.ProcessEnv; beatMs?: number; waits?: number[]; lineMs?: number; say?: (line: string) => void; onBeat?: (b: Beat, pid: number) => void; signal?: AbortSignal };
export type End = 'finished' | 'gave up' | 'refused' | 'stopped';

/** Runs a phase to its end, from wherever it had got to. */
export async function supervise(dir: string, o: Options = {}): Promise<End> {
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest, { beatMs = 5000, waits = [1000, 5000, 30_000], lineMs = 3_600_000 / (m.speed ?? 1), say = console.log } = o;
  let lock: { release(): void };
  try { lock = lockWorld(join(dir, 'supervisor')); } catch { throw new Error(`The run ${m.run} is already going`); }
  const heartAt = join(dir, 'heartbeat.json'), need = m.hours * 3_600_000, world = join(dir, 'world.db');
  const heart: Heart = existsSync(heartAt) ? JSON.parse(readFileSync(heartAt, 'utf8')) as Heart : { active: 0, at: 0, tick: 0, lineAt: 0, lineTick: 0, restarts: 0, finished: false };
  // Written beside and then moved, so that losing power never leaves half of it.
  const keep = (): void => { writeFileSync(`${heartAt}.new`, JSON.stringify(heart)); renameSync(`${heartAt}.new`, heartAt); };
  const note = (e: Record<string, unknown>): void => appendFileSync(join(dir, 'week.log'), `${JSON.stringify({ at: new Date().toISOString(), run: m.run, phase: m.phase, population: m.residents, ...e })}\n`);
  let last: Beat | null = null, errors = 0;
  /** What happened since the line before. The town forgets what people planned after a day, so it is counted now. */
  const line = (): void => {
    if (!last) return;
    const now = Date.now(), actions: Record<string, number> = {}, count: Record<string, number> = {}, db = new Database(world, { readonly: true });
    try {
      for (const body of db.prepare("SELECT body FROM inputs WHERE tick > ? AND tick <= ? AND json_extract(body, '$.kind') = 'plan'").pluck().iterate(heart.lineTick, last.tick) as Iterable<string>) for (const a of (JSON.parse(body) as Extract<Input, { kind: 'plan' }>).actions) actions[a.type] = (actions[a.type] ?? 0) + 1;
      for (const r of db.prepare("SELECT type, COUNT(*) AS n FROM events WHERE tick > ? AND tick <= ? AND type IN ('item_sold', 'character_collapsed', 'law_enacted') GROUP BY type").all(heart.lineTick, last.tick) as { type: string; n: number }[]) count[r.type] = r.n;
    } finally { db.close(); }
    note({ kind: 'hour', population: last.people, tick: last.tick, active: heart.active / 3_600_000, behindMs: last.behindMs, memoryMb: last.memoryMb, spent: last.spent, sales: count.item_sold ?? 0, collapsed: count.character_collapsed ?? 0, laws: count.law_enacted ?? 0, errors, actions });
    heart.lineAt = now; heart.lineTick = last.tick; errors = 0; keep();
  };

  let town: ChildProcess | undefined, ended: End | null = heart.finished ? 'finished' : null, wake = (): void => {};
  const finish = (how: End): void => { ended ??= how; town?.kill('SIGTERM'); wake(); }, stops: number[] = [];
  o.signal?.addEventListener('abort', () => finish('stopped'));
  const once = (): Promise<{ code: number | null; signal: string | null }> => new Promise(done => {
    const out = createWriteStream(join(dir, 'town.log'), { flags: 'a' });
    const t = town = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), TOWN], { env: { ...(o.env ?? process.env), METAVILLE_MANIFEST: join(dir, 'manifest.json'), METAVILLE_BEAT_MS: String(beatMs) }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    // Whatever it was busy with when it hangs, it is not living.
    const quiet = silence(beatMs);
    let beaten = false;
    const watch = setInterval(() => { if (quiet.hung()) t.kill('SIGKILL'); }, beatMs);
    t.stdout!.pipe(out, { end: false }); t.stderr!.on('data', (d: Buffer) => { errors++; out.write(d); });
    t.on('message', raw => {
      const b = raw as Beat, now = Date.now(), since = now - heart.at;
      quiet.heard();
      if (b.refused) { note({ kind: 'refused', why: b.refused }); say(`Refused: ${b.refused}`); return; }
      if (ended) return;
      if (b.people !== m.residents) { note({ kind: 'refused', population: b.people, why: `${b.people} people instead of ${m.residents}` }); return finish('refused'); }
      if (heart.at > 0 && since > beatMs * MISSED) { note({ kind: 'gap', from: new Date(heart.at).toISOString() }); say(`Nothing is known of the ${Math.round(since / 1000)} seconds before now; they do not count.`); }
      // Time counts only as far as the town has lived it.
      else if (heart.at > 0 && beaten) heart.active += Math.max(0, Math.min(m.speed ? Infinity : since, ((b.tick - heart.tick) * 1000) / TICKS_PER_SECOND));
      if (heart.lineAt === 0) { heart.lineAt = now; heart.lineTick = b.tick; }
      beaten = true; heart.at = now; heart.tick = b.tick; last = b; keep();
      if (now - heart.lineAt >= lineMs) line();
      if (heart.active >= need) return finish('finished');
      o.onBeat?.(b, t.pid!);
    });
    t.on('error', e => { errors++; out.write(`${e.message}\n`); });
    t.on('close', (code, signal) => { clearInterval(watch); out.end(); done({ code, signal }); });
  });

  try {
    if (ended) { say(`The run ${m.run} has already finished.`); return ended; }
    note({ kind: 'started', active: heart.active / 3_600_000 });
    say(`${m.run}: ${m.residents} residents for ${m.hours} hours${m.speed ? `, ${m.speed} times as fast` : ''}, at most $${m.dailyCap} a day and $${m.limit} in all. Everything is kept in ${dir}`);
    while (!ended) {
      const { code, signal } = await once();
      if (ended) break;
      if (code === REFUSED) return 'refused';
      heart.restarts++; keep();
      note({ kind: 'stopped', why: signal ?? `exit ${code}` });
      stops.push(Date.now());
      if (stops.filter(t => Date.now() - t < WITHIN_MS).length >= STOPS) { note({ kind: 'gave up', active: heart.active / 3_600_000 }); say(`Gave up: the town stopped ${STOPS} times within ten minutes. What it said is in ${join(dir, 'town.log')}`); return 'gave up'; }
      const wait = waits[Math.min(stops.length - 1, waits.length - 1)]!;
      say(`The town stopped (${signal ?? `exit ${code}`}). Starting it again in ${wait / 1000} s.`);
      await new Promise<void>(r => { const timer = setTimeout(r, wait); wake = () => { clearTimeout(timer); r(); }; });
    }
    // The town has saved itself by now, so nothing is left out of the last line.
    line();
    if (ended === 'finished') { heart.finished = true; keep(); }
    note({ kind: ended === 'finished' ? 'finished' : ended === 'refused' ? 'refused' : 'paused', active: heart.active / 3_600_000 });
    return ended;
  } finally { lock.release(); }
}

/** Tells a town that hangs from a computer that slept. `hung` is to be asked once every beat. */
export function silence(beatMs: number, clock: () => number = Date.now): { heard(): void; hung(): boolean } {
  let heard = clock(), asked = heard;
  return {
    heard: () => { heard = clock(); },
    hung: () => {
      const now = clock();
      // We were not awake ourselves, so its silence says nothing yet.
      if (now - asked > 3 * beatMs + 1000) heard = now;
      asked = now;
      return now - heard > Math.max(60_000, beatMs * 12);
    },
  };
}

/** The folder of a run, or of the latest. */
export function runDir(run?: string, root = ROOT): string {
  const all = existsSync(root) ? readdirSync(root).filter(d => existsSync(join(root, d, 'manifest.json'))) : [];
  const found = run ? all.find(d => d === run) : all.sort((a, b) => statSync(join(root, a, 'manifest.json')).mtimeMs - statSync(join(root, b, 'manifest.json')).mtimeMs).at(-1);
  if (!found) throw new Error(run ? `There is no run called ${run} in ${root}` : `There are no runs in ${root} yet`);
  return join(root, found);
}

async function main(): Promise<void> {
  const { values: v } = parseArgs({ options: { phase: { type: 'string' }, resume: { type: 'string' } } });
  if ((v.phase === undefined) === (v.resume === undefined) || (v.phase !== undefined && !Object.hasOwn(PHASES, v.phase))) throw new Error('Say which: --phase quick, --phase rehearsal, --phase full, or --resume and the name of a run');
  const env = settings(process.env, process.cwd(), console.log);
  if (!mindsFrom(env)) throw new Error('There is no key. Put a DeepSeek API key in the file .deepseek-key and try again.');
  if (v.phase) {
    const billing = new BillingStore(billingPath(env)), short = shortOfMoney(PHASES[v.phase as keyof typeof PHASES], billing.spent('town', utcDay(Date.now())));
    billing.close();
    if (short) throw new Error(short);
  }
  const dir = v.resume ? runDir(v.resume) : newRun(v.phase as keyof typeof PHASES).dir, stop = new AbortController();
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => stop.abort());
  // Its own door, so that it can run beside the town you are working on.
  const end = await supervise(dir, { signal: stop.signal, env: { ...env, METAVILLE_PORT: env.METAVILLE_PORT ?? '8799', METAVILLE_BILLING_DB: billingPath(env) } });
  console.log(end === 'stopped' ? `Stopped. To go on: npm run week -- --resume ${dir.split(/[\\/]/).at(-1)}` : `The run ${end}. To read about it: npm run week:report`);
  process.exit(end === 'finished' || end === 'stopped' ? 0 : 1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main().catch((e: Error) => { console.error(e.message); process.exit(1); });
