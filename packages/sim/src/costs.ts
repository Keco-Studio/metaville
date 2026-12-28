import type { Action, ActionName, Character, Cond, Expr, WorldState } from '@metaville/shared';
import { takesCoins } from './effects';
import { RULE_WORK, WorkLimit, evalCond, evalExpr, type RuleContext } from './expr';

/** A requirement or price that runs out of work counts as refused or zero. */
function guarded<T>(fallback: T, fn: () => T): T {
  try { return fn(); } catch (e) { if (e instanceof WorkLimit) return fallback; throw e; }
}
export const number = (c: RuleContext, e: Expr): number => guarded(0, () => evalExpr({ ...c, work: { left: RULE_WORK } }, e));
export const allowed = (c: RuleContext, x: Cond): boolean => guarded(false, () => evalCond({ ...c, work: { left: RULE_WORK } }, x));
/** What a deed costs under the laws in force: whole coins, and never less than none. */
export const price = (c: RuleContext, a: { type: ActionName }): number => Math.max(0, Math.floor(number(c, c.state.rules.actions[a.type].coins)));

/** `small` marks what habit says to pass the time. Nobody can ask for it: what comes in from outside has no such field, so whatever a person or an AI says, they mean, in whatever words. */
export type Talk = Extract<Action, { type: 'talk' }> & { small?: true };
export const isSmall = (a: Action): a is Talk => a.type === 'talk' && (a as Talk).small === true;
/** Whether they may say this, and for nothing: by the price of talking, or by any law that takes its coin when somebody talks. Nobody pays to pass the time of day. */
export function mayChat(s: WorldState, ch: Character, a: Talk): boolean {
  const rule = s.rules.actions.talk, c: RuleContext = { state: s, events: [], actorId: ch.id, targetId: a.targetId, args: { base_ticks: 1, type: a.type, targetId: a.targetId, text: a.text }, work: { left: RULE_WORK }, depth: 0 };
  return rule.enabled && allowed(c, rule.requires) && price(c, a) === 0 && !takesCoins(rule.effects) && !s.rules.triggers.some(t => t.on === 'talked' && takesCoins(t.effects));
}

const NOTHING = 0, PLENTY = 1_000_000;
/**
 * Whether the laws would ever let them do this: now, or once they have coins and goods, or have none, which can all change.
 * What is refused in every case is forbidden, by a switch or by a condition that nobody can meet.
 */
export function everMay(s: WorldState, ch: Character, a: Action): boolean {
  const rule = s.rules.actions[a.type]; if (!rule.enabled) return false; if (rule.requires === true) return true;
  const args: Record<string, string | number> = { base_ticks: 1 }; for (const [k, v] of Object.entries(a)) if (typeof v === 'string' || typeof v === 'number') args[k] = v;
  const targetId = 'targetId' in a ? a.targetId ?? undefined : undefined, asks = (c: Character): boolean => allowed({ state: { ...s, characters: { ...s.characters, [ch.id]: c } }, events: [], actorId: ch.id, targetId, args, work: { left: RULE_WORK }, depth: 0 }, rule.requires);
  if (asks(ch)) return true;
  const all = Object.keys(s.rules.items).map(item => ({ item, qty: PLENTY, bornDay: 0, wear: 0 })), needs = { fed: 100, energy: 100, health: 100 };
  return [NOTHING, PLENTY].some(coins => [[], all].some(items => asks({ ...ch, coins, items, needs })));
}
