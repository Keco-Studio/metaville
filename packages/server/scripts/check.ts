// Asks DeepSeek for three thoughts and shows what came back. Costs under one cent. Touches no saved world.
import { Budget, deepseek, paid, readReply, recall, thoughtPrompt, type Model } from '@metaville/minds';
import { applyTick, createWorld } from '@metaville/sim';
import { BillingStore, billingPath } from '../src/billing';
import { mindStore } from '../src/mindStore';
import { mindsFrom, settings } from '../src/settings';
import { Store } from '../src/store';

const LIMIT = 0.01, CALLS = 3;
const stop = (line: string): never => { console.error(line); process.exit(1); };
const env = settings(process.env, process.cwd(), console.log);
let o: ReturnType<typeof mindsFrom>;
try { o = mindsFrom(env); } catch (e) { stop((e as Error).message); }
if (!o) stop('There is no key. Put a DeepSeek API key in the file .deepseek-key and try again.');
const { key, url, cap = 10 } = o!, model = o!.model as Model;

const billing = new BillingStore(billingPath(env)), run = `check ${new Date().toISOString()}`, s = createWorld(1, 10);
billing.startRun(run, LIMIT);
for (let i = 0; i < 20_000; i++) applyTick(s, []);
const store = mindStore(new Store(':memory:'), billing), budget = new Budget(store, cap, Date.now, 'town', run);
const ask = paid({ ask: deepseek({ key, model, ...(url ? { url } : {}) }), budget, store, model, now: Date.now, say: console.log });
let done = 0, usable = 0;
for (const c of Object.values(s.characters).slice(0, CALLS)) {
  const messages = thoughtPrompt(s, c.id, recall(store, s, c.id), 'You are free to decide.'), from = Date.now();
  const a = await ask(messages, 500, { characterId: c.id, tick: s.tick, kind: 'thought' });
  console.log(`\n${c.name}: ${messages.reduce((n, m) => n + m.content.length, 0)} characters sent, ${((Date.now() - from) / 1000).toFixed(1)} s`);
  if (!a.ok && (a.failure === 'budget' || a.failure === 'run' || a.failure === 'off')) { console.log('Not asked: it did not fit under the limit.'); break; }
  if (a.usage) console.log(`Tokens: ${a.usage.hit} cached + ${a.usage.miss} new in, ${a.usage.out} out`);
  if (!a.ok) { console.log(`No answer: ${a.failure}`); if (['key', 'balance', 'request'].includes(a.failure)) break; continue; }
  done++;
  const r = readReply(s, c.id, a.text);
  if (r.ok) usable++; else store.unusable(a.reservationId);
  console.log(a.text); console.log(r.ok ? 'Usable.' : `Not usable: ${r.why}`);
}
console.log(`\n${done === CALLS ? 'Complete' : 'INCOMPLETE'}: ${done} of ${CALLS} answered, ${usable} usable, $${billing.runSpent(run).toFixed(5)} of $${LIMIT} spent.`);
billing.close();
process.exit(done === CALLS ? 0 : 1);
