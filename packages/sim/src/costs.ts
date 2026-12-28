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
