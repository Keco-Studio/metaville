import { own, type Action, type ActionName, type Character, type Cond, type Expr, type WorldState } from '@metaville/shared';
import { takesCoins } from './effects';
import { RULE_WORK, WorkLimit, evalCond, evalExpr, type RuleContext } from './expr';
import { STEP_TICKS } from './principles';
import { trained, UNTRAINED } from './trades';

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

/** In towns that begin with nothing, making takes this many times as long as the rules say. */
const MAKING = 2;
/** The time a piece of work takes before any law changes it: what the laws call `base_ticks`. */
export const makingTicks = (s: WorldState, ch: Character, recipe: string): number => (own(s.rules.recipes, recipe)?.ticks ?? 1) * (own(s.rules.buildings, 'hut') ? MAKING : 1) * (trained(s, ch, recipe) ? 1 : UNTRAINED);
export const MARK_TICKS = 200, INVITE_TICKS = 20;

/** What a condition asks about them that can still change: their coins, how they feel and what they carry. And every number it is held against. */
function asked(c: RuleContext, x: Cond): { about: Set<string>; marks: number[] } {
  const about = new Set<string>(), marks: number[] = [];
  const expr = (e: Expr): boolean => {
    let fixed = true;
    if (typeof e === 'object') {
      if ('op' in e) { const a = expr(e.a), b = expr(e.b); fixed = a && b; }
      else if ('of' in e && e.of === 'actor') { about.add('stat' in e ? `stat ${e.stat}` : `item ${e.count}`); fixed = false; }
    }
    if (fixed) marks.push(number(c, e)); return fixed;
  };
  const cond = (k: Cond): void => { if (typeof k !== 'object') return; if ('cmp' in k) { expr(k.a); expr(k.b); } else if ('all' in k) k.all.forEach(cond); else if ('any' in k) k.any.forEach(cond); else if ('not' in k) cond(k.not); };
  cond(x); return { about, marks: [...new Set(marks)] };
}
/** More of one thing than anybody carries about, and so many ways to be are thought of before it is given up. */
const LOTS = 100, TRIES = 500;
/**
 * Whether the laws would ever let them do this: as they are, or as they might yet be, with no more coins than there are in the world,
 * and always with what the thing itself takes. What is refused in every case is forbidden, by a switch, a condition or a price.
 */
export function everMay(s: WorldState, ch: Character, a: Action): boolean {
  const rule = s.rules.actions[a.type]; if (!rule.enabled) return false; if (rule.requires === false) return false;
  const base = a.type === 'craft' ? makingTicks(s, ch, a.recipe) : a.type === 'build' ? ('siteId' in a ? (a.inviteId ? INVITE_TICKS : STEP_TICKS) : MARK_TICKS) : 1;
  const args: Record<string, string | number> = { base_ticks: base }; for (const [k, v] of Object.entries(a)) if (typeof v === 'string' || typeof v === 'number') args[k] = v;
  const takes: Record<string, number> = a.type === 'craft' ? own(s.rules.recipes, a.recipe)?.in ?? {} : a.type === 'post_offer' && a.side === 'sell' ? { [a.item]: a.qty } : {};
  const context = (c: Character): RuleContext => ({ state: { ...s, characters: { ...s.characters, [ch.id]: c } }, events: [], actorId: ch.id, targetId: 'targetId' in a ? a.targetId ?? undefined : undefined, args, work: { left: RULE_WORK }, depth: 0 });
  const may = (c: Character): boolean => { const x = context(c); return allowed(x, rule.requires) && c.coins >= price(x, a); };
  const carries = (item: string): number => ch.items.reduce((n, i) => (i.item === item ? n + i.qty : n), 0), bag: Record<string, number> = {}; for (const i of ch.items) bag[i.item] = carries(i.item); for (const [i, n] of Object.entries(takes)) bag[i] = Math.max(n, own(bag, i) ?? 0);
  const as = (coins: number, needs: Character['needs'], items: Record<string, number>): Character => ({ ...ch, coins, needs, items: Object.entries(items).filter(([, qty]) => qty > 0).map(([item, qty]) => ({ item, qty, bornDay: 0, wear: 0 })) });
  if (may(as(ch.coins, ch.needs, bag))) return true;
  const { about, marks } = asked(context(ch), rule.requires); about.add('stat coins');
  const between = (now: number, least: number, most: number): number[] => [...new Set([now, most, least, ...marks.flatMap(m => [Math.ceil(m), Math.floor(m), Math.floor(m) + 1, Math.ceil(m) - 1])])].filter(n => n >= least && n <= most);
  const ways = [...about].map(k => { const [sort, name] = k.split(' ') as [string, string]; return { sort, name, to: sort === 'item' ? between(own(bag, name) ?? 0, own(takes, name) ?? 0, Math.max(LOTS, own(bag, name) ?? 0)) : name === 'coins' ? between(ch.coins, 0, s.ledger.coins) : between(ch.needs[name as 'fed'], 1, 100) }; });
  const all = ways.reduce((n, w) => n * w.to.length, 1);
  for (let k = 0; k < Math.min(all, TRIES); k++) {
    let left = k, coins = ch.coins; const needs = { ...ch.needs }, items = { ...bag };
    for (const w of ways) { const v = w.to[left % w.to.length]!; left = Math.floor(left / w.to.length); if (w.sort === 'item') items[w.name] = v; else if (w.name === 'coins') coins = v; else needs[w.name as 'fed'] = v; }
    if (may(as(coins, needs, items))) return true;
  }
  return false;
}
