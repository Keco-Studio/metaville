// Lets the world mind look six times at a copy of the saved town, a day apart, and shows what it did. The saved town is not touched.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Budget, Line, WorldMind, deepseek, type Trial } from '@metaville/minds';
import { TICKS_PER_DAY, TICKS_PER_HOUR, type RuleChange, type WorldState } from '@metaville/shared';
import { createWorld } from '@metaville/sim';
import Database from 'better-sqlite3';
import { BillingStore, billingPath } from '../src/billing';
import { History } from '../src/history';
import { LawKeeper, resume } from '../src/lawKeeper';
import { WorldLoop } from '../src/loop';
import { mindStore } from '../src/mindStore';
import { mindsFrom, settings } from '../src/settings';
import { Store } from '../src/store';
import { WORLD_MODEL, WORLD_TIMEOUT_MS } from '../src/thinking';
import { runTrial, stopTrials } from '../src/trial';

const LIMIT = 0.5, REVIEWS = 6, REVIEW_EVERY = 6 * TICKS_PER_HOUR;
export type WorldCheck = { asked: number; complete: boolean; usable: number; announced: number; repeated: number; spent: number; laws: { title: string; outcome: string; measured: boolean }[] };
type Options = { key: string; url?: string; cap?: number; billing: string; limit?: number; reviews?: number; say(line: string): void };

export async function worldCheck(world: string | null, o: Options): Promise<WorldCheck> {
  const { say, reviews = REVIEWS, limit = LIMIT } = o, dir = mkdtempSync(join(tmpdir(), 'metaville-check-')), copy = join(dir, 'world.db');
  // Read only, so the town may be running.
  if (world) { const db = new Database(world, { readonly: true, fileMustExist: true }); try { db.prepare('VACUUM INTO ?').run(copy); } finally { db.close(); } }
  const store = new Store(copy), billing = new BillingStore(o.billing), run = `world check ${new Date().toISOString()}`;
  try {
    billing.startRun(run, limit);
    const history = new History(store), s: WorldState = resume(store, history) ?? createWorld(1, 10), old = new Set(history.laws(1e6).map(p => p.law.id));
    const loop = new WorldLoop(s, store), broken: unknown[] = [], proposals: string[] = [], trials = new Set<Promise<unknown>>();
    loop.onFail(e => broken.push(e)); loop.resume();
    const trial: Trial = (at, changes, more) => { const p = runTrial(at, changes, more); trials.add(p); void p.finally(() => trials.delete(p)); return p; };
    const minds = mindStore(store, billing), ask = deepseek({ key: o.key, model: WORLD_MODEL, timeoutMs: WORLD_TIMEOUT_MS, ...(o.url ? { url: o.url } : {}) });
    const line = new Line({ budget: new Budget(minds, billing.cap('town', o.cap ?? 10), Date.now, 'town', run), store: minds, model: WORLD_MODEL, now: Date.now, say, ask: async (...a) => {
      const from = Date.now(), r = await ask(...a);
      say(`\n[${((Date.now() - from) / 1000).toFixed(0)} s] ${r.ok ? r.text : `No answer: ${r.failure}`}`);
      return r;
    } });
    const mind = new WorldMind({ line, history, submit: i => loop.submit(i), unusable: id => minds.unusable(id), say, trial: async (at, changes: RuleChange[], more) => {
      proposals.push(JSON.stringify(changes));
      const r = await trial(at, changes, more);
      say(r.ok ? 'Trial: passed.' : `Trial: refused, ${r.reason}`);
      return r;
    } });
    loop.keep(new LawKeeper({ history, trial, submit: i => loop.submit(i) }));
    for (const c of Object.values(s.characters)) if (c.driver !== 'routine') loop.submit({ kind: 'set_driver', characterId: c.id, driver: 'routine' });

    // It looks once a day here, not every six hours, but still decides about each law in its last hour.
    let due = Math.ceil((s.tick + 1) / REVIEW_EVERY) * REVIEW_EVERY, asked = 0, usable = 0, announced = 0;
    loop.onTick((_, events) => {
      for (const e of events) if (e.type === 'law_announced') announced++;
      if (s.tick % REVIEW_EVERY !== 0 || s.tick === due) mind.onTick(s, events);
    });
    const live = async (until: number): Promise<void> => {
      while (s.tick < until && broken.length === 0) {
        loop.step();
        await mind.idle();
        while (trials.size > 0) await Promise.all(trials);
      }
      if (broken.length > 0) throw broken[0];
    };
    for (let i = 0; i < reviews; i++) {
      const before = billing.runSpent(run), noted = history.reviews(1e6).length;
      say(`\n=== Review ${i + 1} of ${reviews}, tick ${due} ===`);
      await live(due);
      const note = history.reviews(1e6).slice(noted).find(r => r.tick === due)?.text ?? 'Nothing was written down.';
      say(`\n${note}\nCost: $${(billing.runSpent(run) - before).toFixed(4)}`);
      if (note.startsWith('Skipped')) break;
      asked++;
      if (!note.startsWith('Changed nothing')) usable++;
      due += TICKS_PER_DAY;
    }
    // One more day shows what the last laws did, and lets an announcement be taken in.
    if (asked === reviews) await live(due - 1);
    const laws = history.laws(1e6).filter(p => !old.has(p.law.id)).map(p => ({ title: p.law.title, outcome: p.outcome, measured: p.after.day1 !== null }));
    return { asked, complete: asked === reviews, usable, announced, repeated: proposals.length - new Set(proposals).size, spent: billing.runSpent(run), laws };
  } finally {
    stopTrials(); store.close(); billing.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stop = (line: string): never => { console.error(line); process.exit(1); }, env = settings(process.env, process.cwd(), console.log), world = env.METAVILLE_DB ?? 'data/world.db';
  let o: ReturnType<typeof mindsFrom>;
  try { o = mindsFrom(env); } catch (e) { stop((e as Error).message); }
  if (!o) stop('There is no key. Put a DeepSeek API key in the file .deepseek-key and try again.');
  const { key, url, cap } = o!, r = await worldCheck(existsSync(world) ? world : null, { key, billing: billingPath(env), say: console.log, ...(url ? { url } : {}), ...(cap === undefined ? {} : { cap }) });
  console.log(`\n${r.complete ? 'Complete' : 'INCOMPLETE'}: ${r.asked} of ${REVIEWS} reviews, ${r.usable} usable, ${r.announced} laws announced, ${r.repeated} proposals repeated, $${r.spent.toFixed(4)} of $${LIMIT} spent.`);
  for (const l of r.laws) console.log(`- ${l.title}: ${l.outcome}${l.measured ? ', and measured a day later' : ''}`);
  process.exit(r.complete ? 0 : 1);
}
