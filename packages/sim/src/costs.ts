import { own, type Action, type ActionName, type Character, type Cond, type Expr, type Id, type WorldState } from '@metaville/shared';
import { takesCoins } from './effects';
import { RULE_WORK, WorkLimit, evalCond, evalExpr, whoCharacter, type RuleContext } from './expr';
import { STEP_TICKS } from './principles';
import { knack, trained, UNTRAINED } from './trades';

/** A requirement or price that runs out of work counts as refused or zero. */
function guarded<T>(fallback: T, fn: () => T): T {
  try { return fn(); } catch (e) { if (e instanceof WorkLimit) return fallback; throw e; }
}
export const number = (c: RuleContext, e: Expr): number => guarded(0, () => evalExpr({ ...c, work: { left: RULE_WORK } }, e));
export const allowed = (c: RuleContext, x: Cond): boolean => guarded(false, () => evalCond({ ...c, work: { left: RULE_WORK } }, x));
/** Whether this is fetching what the town has paid for on their behalf. That is for those with nothing, so neither the way there nor the deed costs them anything. */
export function isGift(s: WorldState, id: Id | undefined, a: { type: ActionName }): boolean {
  const o = a.type === 'take_offer' ? own(s.offers, (a as Extract<Action, { type: 'take_offer' }>).offerId) : undefined; return o?.side === 'kept' && o.gift === true && o.by === id;
}
/** What a deed costs under the laws in force: whole coins, and never less than none. */
export const price = (c: RuleContext, a: { type: ActionName }): number => isGift(c.state, c.actorId, a) ? 0 : Math.max(0, Math.floor(number(c, c.state.rules.actions[a.type].coins)));

/** The same, but for no more than there is left on offer. */
export function inFact(s: WorldState, a: Action): Action { const o = s.trueLots && a.type === 'take_offer' ? own(s.offers, a.offerId) : undefined; return o && a.type === 'take_offer' && o.qty < a.qty ? { ...a, qty: o.qty } : a; }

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
export const makingTicks = (s: WorldState, ch: Character, recipe: string): number => (own(s.rules.recipes, recipe)?.ticks ?? 1) * (own(s.rules.buildings, 'hut') ? MAKING * knack(ch, recipe) : 1) * (trained(s, ch, recipe) ? 1 : UNTRAINED);
export const MARK_TICKS = 200, INVITE_TICKS = 20;

/** Something a law asks about that can still change: the coins, the state or the goods of one person, or the coins of the town. */
type Asked = { id: Id | 'treasury'; sort: 'coins' | 'need' | 'item'; name: string };
/** All of that in a condition and a price, and every number it is held against. */
function asked(c: RuleContext, x: Cond, fee: Expr): { about: Asked[]; marks: number[] } {
  const about = new Map<string, Asked>(), marks = new Set<number>();
  const expr = (e: Expr): boolean => {
    let fixed = true;
    if (typeof e === 'object') {
      if ('op' in e) { const a = expr(e.a), b = expr(e.b); fixed = a && b; }
      else if ('of' in e) {
        // The owner of the place may well be the one who works there.
        const id = e.of === 'treasury' ? 'treasury' : whoCharacter(c, e.of)?.id, one: Asked | undefined = !id ? undefined : 'count' in e ? (id === 'treasury' ? undefined : { id, sort: 'item', name: e.count }) : e.stat === 'coins' ? { id, sort: 'coins', name: 'coins' } : id === 'treasury' ? undefined : { id, sort: 'need', name: e.stat };
        if (one) { about.set(`${one.id} ${one.sort} ${one.name}`, one); fixed = false; }
      }
    }
    if (fixed) marks.add(number(c, e)); return fixed;
  };
  const cond = (k: Cond): void => { if (typeof k !== 'object') return; if ('cmp' in k) { expr(k.a); expr(k.b); } else if ('all' in k) k.all.forEach(cond); else if ('any' in k) k.any.forEach(cond); else if ('not' in k) cond(k.not); };
  cond(x); expr(fee); return { about: [...about.values()], marks: [...marks] };
}
/** More of one thing than anybody carries about; what is tried of each where a law asks about several things together; and how many ways to be are thought of before it is given up. */
const LOTS = 100, A_FEW = 12, TRIES = 1500;
type Way = { coins: Map<Id | 'treasury', number>; people: Map<Id, Character> };
const bagOf = (ch: Character): Record<string, number> => { const bag: Record<string, number> = {}; for (const i of ch.items) bag[i.item] = (own(bag, i.item) ?? 0) + i.qty; return bag; };
const stacks = (bag: Record<string, number>): Character['items'] => Object.entries(bag).filter(([, qty]) => qty > 0).map(([item, qty]) => ({ item, qty, bornDay: 0, wear: 0 }));

/** How things could stand for the laws to let them do this, or null if nothing that was thought of will do. */
function search(s: WorldState, ch: Character, a: Action, now = false, fits: (coins: number) => boolean = () => true): Way | null {
  const rule = s.rules.actions[a.type]; if (!rule.enabled || rule.requires === false) return null;
  const base = a.type === 'craft' ? makingTicks(s, ch, a.recipe) : a.type === 'build' ? ('siteId' in a ? (a.inviteId ? INVITE_TICKS : STEP_TICKS) : MARK_TICKS) : 1;
  const args: Record<string, string | number> = { base_ticks: base }; for (const [k, v] of Object.entries(inFact(s, a))) if (typeof v === 'string' || typeof v === 'number') args[k] = v;
  const takes: Record<string, number> = a.type === 'craft' ? own(s.rules.recipes, a.recipe)?.in ?? {} : a.type === 'post_offer' && a.side === 'sell' ? { [a.item]: a.qty } : {};
  // One person at a time is changed in here, and never the town itself.
  const people = new Map<Id, Character>(), bags = new Map<Id, Record<string, number>>(), v: WorldState = { ...s, characters: { ...s.characters } };
  const vary = (id: Id): Character => { let c = people.get(id); if (!c) { const was = s.characters[id]!; c = { ...was, needs: { ...was.needs } }; people.set(id, c); bags.set(id, bagOf(was)); v.characters[id] = c; } return c; };
  const me = vary(ch.id), bag = bags.get(ch.id)!; me.coins = ch.coins; for (const [i, n] of Object.entries(takes)) bag[i] = Math.max(n, own(bag, i) ?? 0); me.items = stacks(bag);
  const c: RuleContext = { state: v, events: [], actorId: ch.id, targetId: 'targetId' in a ? a.targetId ?? undefined : undefined, args, work: { left: RULE_WORK }, depth: 0 };
  const may = (): boolean => fits(me.coins) && allowed(c, rule.requires) && me.coins >= price(c, a), purse = (id: Id | 'treasury'): number => (id === 'treasury' ? v.treasury : v.characters[id]!.coins);
  if (may()) return { coins: new Map(), people }; if (now) return null;
  const { about, marks } = asked(c, rule.requires, rule.coins), purses = [...new Set<Id | 'treasury'>([ch.id, ...about.filter(x => x.sort === 'coins').map(x => x.id)])];
  const way = (): Way => ({ coins: new Map(purses.map(id => [id, purse(id)])), people });
  // What is held for offers and proposals stays where it is. The rest is all there is, however it is shared out.
  const held = [...Object.values(s.offers), ...Object.values(s.proposals)].reduce((n, h) => n + h.coins, 0), all = s.ledger.coins - held, others = !purses.includes('treasury') || Object.keys(s.characters).some(id => !purses.includes(id));
  const REST = -1, near = marks.flatMap(m => [Math.ceil(m), Math.floor(m), Math.floor(m) + 1, Math.ceil(m) - 1]), alone = about.length === 1;
  const range = (now: number, least: number, most: number): number[] => { const upTo = alone ? most : Math.min(most, least + A_FEW), some = [now, most, least, ...near]; for (let n = least; n <= upTo && some.length < TRIES; n++) some.push(n); return [...new Set(some)].filter(n => n >= least && n <= most); };
  const ways = [...about.filter(x => x.sort !== 'coins'), ...purses.map((id): Asked => ({ id, sort: 'coins', name: 'coins' }))].map((x, k, list) => {
    if (x.id !== 'treasury') vary(x.id); const b = x.id === 'treasury' ? {} : bags.get(x.id)!, now = own(b, x.name) ?? 0;
    // Coins that no law asks about matter only for the price.
    const coins = (): number[] => [...(about.some(y => y.sort === 'coins' && y.id === x.id) ? range(purse(x.id), 0, all) : [purse(x.id), all]), ...(k === list.length - 1 && purses.length > 1 ? [REST] : [])];
    return { ...x, to: x.sort === 'coins' ? coins() : x.sort === 'item' ? range(now, x.id === ch.id ? own(takes, x.name) ?? 0 : 0, Math.max(LOTS, now)) : range(v.characters[x.id]!.needs[x.name as 'fed'], 1, 100) };
  });
  const count = Math.min(ways.reduce((n, w) => n * w.to.length, 1), TRIES);
  for (let k = 0; k < count; k++) {
    let left = k, spent = 0; const changed = new Set<Id>();
    for (const w of ways) {
      let n = w.to[left % w.to.length]!; left = Math.floor(left / w.to.length);
      if (w.sort === 'coins') { if (n === REST) n = Math.max(0, all - spent); spent += n; if (w.id === 'treasury') v.treasury = n; else v.characters[w.id]!.coins = n; }
      else if (w.sort === 'item') { bags.get(w.id)![w.name] = n; changed.add(w.id as Id); } else v.characters[w.id]!.needs[w.name as 'fed'] = n;
    }
    if (others ? spent > all : spent !== all) continue;
    for (const id of changed) v.characters[id]!.items = stacks(bags.get(id)!);
    if (may()) return way();
  }
  return null;
}
/**
 * Whether the laws would ever let them do this: as things are, or as they might yet be, with every coin in one purse only
 * and always with what the thing itself takes. `fits` says with how many coins in their purse it would come up at all. What is refused in every case is forbidden, by a switch, a condition or a price.
 */
export const everMay = (s: WorldState, ch: Character, a: Action, fits?: (coins: number) => boolean): boolean => search(s, ch, a, false, fits) !== null;
/** The action has no requirements or fee to check against the person or quantity. */
export const unrestricted = (s: WorldState, action: ActionName): boolean => {
  const r = s.rules.actions[action];
  return r.enabled && r.requires === true && r.coins === 0;
};
/** Whether the laws let them do this as things are, given what the thing itself takes. */
export const mayNow = (s: WorldState, ch: Character, a: Action): boolean => unrestricted(s, a.type) || search(s, ch, a, true) !== null;
/** The town as it could be, with nothing in it that does not add up, for them to be let do this. Null if they never would be. */
export function wayTo(s: WorldState, ch: Character, a: Action, fits?: (coins: number) => boolean): WorldState | null {
  const way = search(s, ch, a, false, fits); if (!way) return null;
  const v: WorldState = { ...s, characters: { ...s.characters }, ledger: { ...s.ledger, items: { ...s.ledger.items } } }; let owed = 0;
  for (const [id, c] of way.people) {
    v.characters[id] = { ...c, coins: s.characters[id]!.coins }; const was = bagOf(s.characters[id]!), is = bagOf(c);
    // Goods can still be gathered and made. Coins cannot.
    for (const i of new Set([...Object.keys(was), ...Object.keys(is)])) v.ledger.items[i] = (own(v.ledger.items, i) ?? 0) + (own(is, i) ?? 0) - (own(was, i) ?? 0);
  }
  const put = (id: Id | 'treasury', n: number): void => { if (id === 'treasury') { owed += n - v.treasury; v.treasury = n; } else { const c = v.characters[id]!; owed += n - c.coins; v.characters[id] = { ...c, coins: n }; } };
  for (const [id, n] of way.coins) put(id, n);
  for (const id of ['treasury', ...Object.keys(s.characters)]) { if (owed === 0) break; if (way.coins.has(id)) continue; const has = id === 'treasury' ? v.treasury : v.characters[id]!.coins; put(id, Math.max(0, has - owed)); }
  return owed === 0 ? v : null;
}
