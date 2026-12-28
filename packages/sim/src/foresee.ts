import { own, type Action, type Id, type Proposal, type WorldState } from '@metaville/shared';
import { feeFor } from './actions';
import { takesCoins } from './effects';
import { cloneState } from './snapshot';
import { applyTick } from './step';
import { holdStill } from './shops';

/** No walk to the market and back takes longer. */
const LONG = 1500;
/** Whether a law may ask for coins beyond the price that is known beforehand: as an effect of the thing itself or of walking there, or when something happens. The tax on a sale is the seller's. */
const moreToPay = (s: WorldState, a: Action): boolean => takesCoins(s.rules.actions[a.type].effects) || takesCoins(s.rules.actions.move.effects) || s.rules.triggers.some(t => takesCoins(t.effects, who => t.on !== 'item_sold' || who !== 'actor'));
/** What is in their purse once they have really done this, tried in a copy of the town in which everybody else stands still. Null if it fails, undefined if no law makes it worth trying. */
export function coinsAfter(from: WorldState, id: Id, a: Action): number | null | undefined {
  if (!moreToPay(from, a)) return undefined;
  const s = cloneState(from), me = s.characters[id]!;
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
