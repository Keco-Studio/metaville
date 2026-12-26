import { Budget, Line, Minds, WorldMind, checkModel, deepseek, utcDay } from '@metaville/minds';
import { BillingStore, billingPath } from './billing';
import type { History } from './history';
import type { WorldLoop } from './loop';
import { mindStore } from './mindStore';
import type { MindSettings } from './settings';
import type { Store } from './store';
import { runTrial } from './trial';

const LAST_ANSWERS_MS = 2000;
export const WORLD_MODEL = 'deepseek-v4-pro', WORLD_TIMEOUT_MS = 180_000;
const usd = (n: number): string => `$${n.toFixed(n > 0 && n < 0.01 ? 4 : 2)}`;

export type Spending = { cap: number; today: number; residents: number; world: number; run: { id: string; limit: number; spent: number } | null };
export type Thinking = {
  close(): Promise<void>;
  /** Forgets everything thought about a world that has been replaced. */
  reset(): void;
  /** Null if minds are off. */
  spending(): Spending | null;
  setCap(dollars: number): void;
};

/** Connects the residents to DeepSeek, or puts them all on habit if there is no key. */
export function startThinking(loop: WorldLoop, store: Store, history: History, o: MindSettings | undefined, say: (line: string) => void): Thinking {
  if (!o) {
    const habit = (): void => { for (const c of Object.values(loop.state.characters)) if (c.driver === 'ai') loop.submit({ kind: 'set_driver', characterId: c.id, driver: 'routine' }); };
    habit(); loop.onLoad(habit);
    say('Minds are off: the residents live by habit. To switch them on, put a DeepSeek API key in the file .deepseek-key and start again.');
    return { close: async () => {}, reset: () => {}, spending: () => null, setCap: () => {} };
  }
  // A run was agreed to at a price, so the owner's page can lower its cap but not raise it.
  const { key, url, model = 'deepseek-flash', cap = 10, run } = o, now = Date.now;
  checkModel(model);
  const billing = new BillingStore(o.billing ?? billingPath());
  // A cap set for a run is that run's own.
  const scope = run ? `run ${run.id}` : 'town';
  try {
    if (run) billing.startRun(run.id, run.limit);
    const minds = mindStore(store, billing), budget = new Budget(minds, Math.min(run ? cap : Infinity, billing.cap(scope, cap)), now, 'town', run?.id);
    const line = new Line({ ask: deepseek({ key, model, ...(url ? { url } : {}) }), budget, store: minds, model, now, say });
    const town = new Minds({ line, store: minds, now, generation: id => loop.generation(id), submit: (id, g, inputs) => loop.submitBatch(id, g, inputs) });
    loop.onTick((s, events) => town.onTick(s, events));
    loop.onFail(() => town.stop());
    // It spends from the same budget. The residents' line already tells the owner when DeepSeek is in trouble.
    const worldLine = new Line({ ask: deepseek({ key, model: WORLD_MODEL, timeoutMs: WORLD_TIMEOUT_MS, ...(url ? { url } : {}) }), budget, store: minds, model: WORLD_MODEL, now, say, quiet: true });
    const world = o.world === false ? null : new WorldMind({
      line: worldLine,
      history, trial: runTrial, unusable: id => minds.unusable(id), submit: i => loop.submit(i), say,
    });
    if (world) { loop.onTick((s, events) => world.onTick(s, events)); loop.onFail(() => world.stop()); }
    say(`Minds are on (${model}): ${usd(billing.spent('town', utcDay(now())))} of $${budget.cap} spent today.${run ? ` This run: ${usd(billing.runSpent(run.id))} of $${run.limit}.` : ''}`);
    return {
      reset: () => { town.reset(); world?.reset(); },
      spending: () => {
        const on = billing.spentOn(Date.parse(`${utcDay(now())}T00:00:00Z`)), mind = (on.review ?? 0) + (on.decision ?? 0);
        return { cap: budget.cap, today: billing.spent('town', utcDay(now())), residents: Object.values(on).reduce((a, b) => a + b, 0) - mind, world: mind, run: run ? { ...run, spent: billing.runSpent(run.id) } : null };
      },
      setCap: asked => { const dollars = run ? Math.min(asked, cap) : asked; budget.cap = dollars; billing.setCap(scope, cap, dollars); line.moreMoney(); worldLine.moreMoney(); },
      close: async () => {
        town.stop(); world?.stop();
        // What a call under way costs is known only once it ends. After a moment, its full reservation stands.
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([Promise.all([town.idle(), world?.idle()]), new Promise(r => { timer = setTimeout(r, LAST_ANSWERS_MS); })]);
        clearTimeout(timer);
        billing.close();
      },
    };
  } catch (e) { billing.close(); throw e; }
}
