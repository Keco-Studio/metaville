import { Budget, Line, Minds, checkModel, deepseek, utcDay } from '@metaville/minds';
import { BillingStore, billingPath } from './billing';
import type { WorldLoop } from './loop';
import { mindStore } from './mindStore';
import type { MindSettings } from './settings';
import type { Store } from './store';

const LAST_ANSWERS_MS = 2000;
const usd = (n: number): string => `$${n.toFixed(n > 0 && n < 0.01 ? 4 : 2)}`;

/** Connects the residents to DeepSeek, or puts them all on habit if there is no key. */
export function startThinking(loop: WorldLoop, store: Store, o: MindSettings | undefined, say: (line: string) => void): { close(): Promise<void> } {
  if (!o) {
    for (const c of Object.values(loop.state.characters)) if (c.driver === 'ai') loop.submit({ kind: 'set_driver', characterId: c.id, driver: 'routine' });
    say('Minds are off: the residents live by habit. To switch them on, put a DeepSeek API key in the file .deepseek-key and start again.');
    return { close: async () => {} };
  }
  const { key, url, model = 'deepseek-flash', cap = 10, run } = o, now = Date.now;
  checkModel(model);
  const billing = new BillingStore(o.billing ?? billingPath());
  try {
    if (run) billing.startRun(run.id, run.limit);
    const minds = mindStore(store, billing), budget = new Budget(minds, cap, now, 'town', run?.id);
    const line = new Line({ ask: deepseek({ key, model, ...(url ? { url } : {}) }), budget, store: minds, model, now, say });
    const town = new Minds({ line, store: minds, now, generation: id => loop.generation(id), submit: (id, g, inputs) => loop.submitBatch(id, g, inputs) });
    loop.onTick((s, events) => town.onTick(s, events));
    loop.onFail(() => town.stop());
    say(`Minds are on (${model}): ${usd(billing.spent('town', utcDay(now())))} of $${cap} spent today.${run ? ` This run: ${usd(billing.runSpent(run.id))} of $${run.limit}.` : ''}`);
    return {
      close: async () => {
        town.stop();
        // What a call under way costs is known only once it ends. After a moment, its full reservation stands.
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([town.idle(), new Promise(r => { timer = setTimeout(r, LAST_ANSWERS_MS); })]);
        clearTimeout(timer);
        billing.close();
      },
    };
  } catch (e) { billing.close(); throw e; }
}
