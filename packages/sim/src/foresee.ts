import { own, type Action, type Effect, type Id, type Proposal, type WorldState } from '@metaville/shared';
import { feeFor } from './actions';
import { defaultRules } from './defaultRules';
import { takesCoins } from './effects';
import { num } from './expr';
import { countItem, createItem } from './inventory';
import { cloneState } from './snapshot';
import { applyTick } from './step';
import { holdStill } from './shops';

/** No walk to the market and back takes longer. */
const LONG = 1500;
/** Whether a law may ask for coins beyond the price that is known beforehand: as an effect of the thing itself or of walking there, or when something happens. The tax on a sale is the seller's. */
const moreByLaw = (s: WorldState, a: Action): boolean => takesCoins(s.rules.actions[a.type].effects) || takesCoins(s.rules.actions.move.effects) || s.rules.triggers.some(t => takesCoins(t.effects, who => t.on !== 'item_sold' || who !== 'actor'));
/** What falls due by the clock is taken whether they do anything or not. */
const BY_THE_CLOCK = new Set(['day_start', 'hour_start', 'character_day']);
const USUAL = defaultRules().triggers.find(t => t.on === 'item_sold')!;
/** The tax that everybody knows, as every town begins with it. */
const isTax = (t: WorldState['rules']['triggers'][number]): boolean => t.on === 'item_sold' && t.when === true && JSON.stringify(t.effects) === JSON.stringify(USUAL.effects);
/** What the seller pays of this much by that tax. */
export const saleTax = (s: WorldState, total: number): number => s.rules.triggers.filter(isTax).length * Math.floor((total * num(s.rules, 'tax.sale_percent')) / 100);
/** Whether coins change hands by this for anybody of whom `who` is said. */
const moves = (list: Effect[], who: (w: string) => boolean): boolean => list.some(f => (f.do === 'transfer_coins' && (who(f.from) || who(f.to))) || (f.do === 'burn_coins' && who(f.from)) || (f.do === 'mint_coins' && who(f.to)));
/** Whether a law may take or give coins beyond the price that is known beforehand. Whoever sells is the `actor` of a sale, whoever buys its `target`. */
export function moreToPay(s: WorldState, a: Action, id: Id): boolean {
  if (!s.trueLots) return moreByLaw(s, a);
  const mine = (w: string): boolean => w !== 'treasury', walks = moves(s.rules.actions.move.effects, mine), done = moves(s.rules.actions[a.type].effects, mine); if (walks || done) return true;
  if (a.type !== 'take_offer') return s.rules.triggers.some(t => !BY_THE_CLOCK.has(t.on) && takesCoins(t.effects, who => t.on !== 'item_sold' || who !== 'actor'));
  const o = own(s.offers, a.offerId), me = o?.side === 'sell' ? 'target' : 'actor'; return !!o && o.by !== id && s.rules.triggers.some(t => t.on === 'item_sold' && !isTax(t) && moves(t.effects, w => w === me || w === 'target_owner'));
}
/** What was found out while one person makes up their mind. Nothing in the town changes meanwhile. */
let found: Map<WorldState, Map<string, number | null>> | undefined;
export function whileDeciding<T>(fn: () => T): T { if (found) return fn(); found = new Map(); try { return fn(); } finally { found = undefined; } }
/** What is in their purse once they have really done this, tried in a copy of the town in which everybody else stands still. Null if it fails, undefined if no law makes it worth trying. */
export function coinsAfter(from: WorldState, id: Id, a: Action): number | null | undefined {
  if (!moreToPay(from, a, id)) return undefined;
  const known = found && (found.get(from) ?? found.set(from, new Map()).get(from)!), key = `${id} ${from.characters[id]!.coins} ${JSON.stringify(a)}`, had = known?.get(key); if (had !== undefined) return had;
  const left = tryOut(from, id, a); known?.set(key, left); return left;
}
/** What it costs them in all to take so many while so many are on offer: the price, the fee, and whatever a law takes when it is done. For whoever sells, only what the laws take. Null if they cannot. */
export function allOf(s: WorldState, id: Id, a: Extract<Action, { type: 'take_offer' }>, there: number): number | null {
  const o = own(s.offers, a.offerId), left = o ? tryOut(s, id, a, there) : null; return left === null ? null : s.characters[id]!.coins - left + (o!.side === 'buy' && o!.by !== id ? a.qty * o!.unitPrice : 0);
}
function tryOut(from: WorldState, id: Id, a: Action, there?: number): number | null {
  const s = cloneState(from), me = s.characters[id]!;
  // As it was before somebody else came: with as many still on offer.
  const was = a.type === 'take_offer' && there !== undefined ? own(s.offers, a.offerId) : undefined; if (was && there! > was.qty) { const more = there! - was.qty; was.qty = there!; if (was.side === 'buy') was.coins += more * was.unitPrice; else createItem(s, { kind: 'offer', id: was.id }, was.item, more); }
  // What they have yet to fetch for an order they are thought to have by then.
  const o = s.trueLots && a.type === 'take_offer' ? own(s.offers, a.offerId) : undefined, lacks = o?.side === 'buy' && o.by !== id && a.type === 'take_offer' ? Math.min(a.qty, there ?? o.qty) - countItem(s, { kind: 'character', id }, o.item) : 0; if (lacks > 0) createItem(s, { kind: 'character', id }, o!.item, lacks);
  for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; if (c === me) c.current = null; else if (c.status !== 'asleep') holdStill(s, c); }
  for (const k in s.creatures) s.creatures[k]!.calmUntil = Number.MAX_SAFE_INTEGER;
  me.lastError = null;
  for (let i = 0; i < LONG; i++) { applyTick(s, i ? [] : [{ kind: 'plan', characterId: id, actions: [a] }]); if (me.lastError) return null; if (!me.current && me.plan.length === 0) return me.coins; }
  return null;
}
/** How many coins more, or fewer, somebody has for saying yes to an offer for their place, whatever the laws take for it and however they take it. Null if they could not go through with it. */
export function gainFrom(s: WorldState, p: Proposal): number | null {
  const owner = own(s.characters, p.to), yes: Action = { type: 'trade', accept: p.id }; if (!owner) return null;
  const after = coinsAfter(s, owner.id, yes); if (after !== undefined) return after === null ? null : after - owner.coins;
  const fee = feeFor(s, owner.id, yes); return fee > owner.coins ? null : p.give.coins - fee;
}
/** The same, before anybody has offered so much. */
export function gainAt(s: WorldState, buyer: Id, owner: Id, place: Id, coins: number): number | null {
  const id = 'p_new', none = { item: null, qty: 0, coins: 0 }, p: Proposal = { id, kind: 'trade', from: buyer, to: owner, give: { ...none, coins }, want: none, items: [], coins, expiresTick: s.tick + LONG * 2, place }, who = s.characters[buyer]!;
  return gainFrom({ ...s, proposals: { ...s.proposals, [id]: p }, characters: { ...s.characters, [buyer]: { ...who, coins: who.coins - coins } } }, p);
}
