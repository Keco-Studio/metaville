import { Budget, Crowd, Line, Minds, WorldMind, checkModel, deepseek, utcDay, type Mind } from '@metaville/minds';
import type { Admissions } from './accounts/admissions';
import type { Mailer } from './accounts/mail';
import { Players } from './accounts/players';
import type { Sessions } from './accounts/sessions';
import type { Vault } from './accounts/vault';
import { BillingStore, billingPath } from './billing';
import type { History } from './history';
import type { WorldLoop } from './loop';
import { mindStore } from './mindStore';
import { proper } from './moderation';
import type { MindSettings } from './settings';
import type { Store } from './store';
import { runTrial } from './trial';

const LAST_ANSWERS_MS = 2000;
export const WORLD_MODEL = 'deepseek-v4-pro', WORLD_TIMEOUT_MS = 180_000;
const usd = (n: number): string => `$${n.toFixed(n > 0 && n < 0.01 ? 4 : 2)}`;

export type Spending = { cap: number; today: number; residents: number; world: number; run: { id: string; limit: number; spent: number } | null };
export type Thinking = {
  /** Null if nobody can be sent in. */
  players: Players | null;
  close(): Promise<void>;
  /** Forgets everything thought about a world that has been replaced. */
  reset(): void;
  /** Null if minds are off. */
  spending(): Spending | null;
  setCap(dollars: number): void;
};

/** What the minds of those who were sent in need. */
export type Joined = { door: Admissions; sessions: Sessions; vault: Vault; mailer: Mailer; publicUrl: string; billing?: string; url?: string; now?(): number };

const ALL_AT_ONCE = 100, HOUR_MS = 3_600_000;
/** The residents' ten and the world mind's one are kept free, so that a full town cannot keep them waiting. */
const TOWN_AT_ONCE = 11;

/** Keep the residents on their usual routines, including after a rewind. */
export function startRoutines(loop: WorldLoop): Thinking {
  const habit = (): void => {
    for (const c of Object.values(loop.state.characters)) {
      if (c.driver === 'ai') loop.submit({ kind: 'set_driver', characterId: c.id, driver: 'routine' });
    }
  };
  habit();
  loop.onLoad(habit);
  return { players: null, close: async () => {}, reset: () => {}, spending: () => null, setCap: () => {} };
}

/** Connects the residents to DeepSeek, or puts them on habit if there is no key. Those sent in think with keys of their own. */
export function startThinking(loop: WorldLoop, store: Store, history: History, o: MindSettings | undefined, say: (line: string) => void, joined?: Joined): Thinking {
  if (!o) {
    const routines = startRoutines(loop);
    say('Minds are off: the residents live by habit. To switch them on, put a DeepSeek API key in the file .deepseek-key and start again.');
    if (!joined) return routines;
  }
  // A run was agreed to at a price, so the owner's page can lower its cap but not raise it.
  const { model = 'deepseek-flash', cap = 10, run } = o ?? {}, now = joined?.now ?? Date.now;
  checkModel(model);
  const billing = new BillingStore(o?.billing ?? joined?.billing ?? billingPath());
  // A cap set for a run is that run's own.
  const scope = run ? `run ${run.id}` : 'town';
  let hourly: NodeJS.Timeout | undefined;
  try {
    if (run) billing.startRun(run.id, run.limit);
    const minds = mindStore(store, billing), budget = new Budget(minds, Math.min(run ? cap : Infinity, billing.cap(scope, cap)), now, 'town', run?.id);
    const line = o ? new Line({ ask: deepseek({ key: o.key, model, ...(o.url ? { url: o.url } : {}) }), budget, store: minds, model, now, say }) : null;
    const players = joined ? new Players({
      store, state: loop.state, billing, minds, vault: joined.vault, door: joined.door, mailer: joined.mailer, account: id => joined.sessions.byId(id), crowd: new Crowd(ALL_AT_ONCE - (o ? TOWN_AT_ONCE : 0)),
      generation: id => loop.generation(id), drop: id => loop.drop(id), submit: i => loop.submit(i), say, publicUrl: joined.publicUrl, now, ...(joined.url ? { url: joined.url } : {}),
    }) : null;
    const own: Mind | null = line && { line, account: null };
    // In a town that runs faster people think as much faster, so that they get as much done in a day of theirs.
    const begun = now(), quick = (): number => begun + (now() - begun) * loop.speed;
    const town = new Minds({ mindOf: id => (loop.state.characters[id]?.joined ? players?.mindOf(id) ?? null : own), say, store: minds, now: quick, generation: id => loop.generation(id), submit: (id, g, inputs) => loop.submitBatch(id, g, inputs), proper });
    loop.onTick((s, events) => town.onTick(s, events));
    loop.onFail(() => town.stop());
    // Suspensions and pauses outlast a world that is taken back.
    if (players) { loop.onLoad(() => players.everyHour()); players.everyHour(); hourly = setInterval(() => players.everyHour(), HOUR_MS); hourly.unref(); }
    // It spends from the same budget. The residents' line already tells the owner when DeepSeek is in trouble.
    const worldLine = o ? new Line({ ask: deepseek({ key: o.key, model: WORLD_MODEL, timeoutMs: WORLD_TIMEOUT_MS, ...(o.url ? { url: o.url } : {}) }), budget, store: minds, model: WORLD_MODEL, now, say, quiet: true }) : null;
    const world = !worldLine || o?.world === false ? null : new WorldMind({
      line: worldLine,
      history, trial: runTrial, unusable: id => minds.unusable(id), submit: i => loop.submit(i), say, proper,
    });
    if (world) { loop.onTick((s, events) => world.onTick(s, events)); loop.onFail(() => world.stop()); }
    if (o) say(`Minds are on (${model}): ${usd(billing.spent('town', utcDay(now())))} of $${budget.cap} spent today.${run ? ` This run: ${usd(billing.runSpent(run.id))} of $${run.limit}.` : ''}`);
    return {
      players,
      reset: () => { town.reset(); world?.reset(); },
      spending: () => {
        if (!o) return null;
        const on = billing.spentOn(Date.parse(`${utcDay(now())}T00:00:00Z`)), mind = (on.review ?? 0) + (on.decision ?? 0);
        return { cap: budget.cap, today: billing.spent('town', utcDay(now())), residents: Object.values(on).reduce((a, b) => a + b, 0) - mind, world: mind, run: run ? { ...run, spent: billing.runSpent(run.id) } : null };
      },
      setCap: asked => { if (!o) return; const dollars = run ? Math.min(asked, cap) : asked; budget.cap = dollars; billing.setCap(scope, cap, dollars); line?.moreMoney(); worldLine?.moreMoney(); },
      close: async () => {
        clearInterval(hourly); town.stop(); world?.stop();
        // What a call under way costs is known only once it ends. After a moment, its full reservation stands.
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([Promise.all([town.idle(), world?.idle()]), new Promise(r => { timer = setTimeout(r, LAST_ANSWERS_MS); })]);
        clearTimeout(timer);
        billing.close();
      },
    };
  } catch (e) { clearInterval(hourly); billing.close(); throw e; }
}
