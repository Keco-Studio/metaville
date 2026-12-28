import type { Action, Effect, Id, WorldState } from '@metaville/shared';
import { cloneState } from './snapshot';
import { applyTick } from './step';

/** No walk to the market and back takes longer. */
const LONG = 1500;
const takesCoins = (list: Effect[], from: (who: string) => boolean = () => true): boolean => list.some(f => (f.do === 'transfer_coins' || f.do === 'burn_coins') && from(f.from));
/** Whether a law may ask for coins beyond the price that is known beforehand: as an effect of the thing itself or of walking there, or when something happens. The tax on a sale is the seller's. */
const moreToPay = (s: WorldState, a: Action): boolean => takesCoins(s.rules.actions[a.type].effects) || takesCoins(s.rules.actions.move.effects) || s.rules.triggers.some(t => takesCoins(t.effects, who => t.on !== 'item_sold' || who !== 'actor'));
/** What is in their purse once they have really done this, tried in a copy of the town in which everybody else stands still. Null if it fails, undefined if no law makes it worth trying. */
export function coinsAfter(from: WorldState, id: Id, a: Action): number | null | undefined {
  if (!moreToPay(from, a)) return undefined;
  const s = cloneState(from), me = s.characters[id]!;
  for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; if (c === me || c.status !== 'asleep') c.current = null; }
  for (const k in s.creatures) s.creatures[k]!.calmUntil = Number.MAX_SAFE_INTEGER;
  me.lastError = null;
  for (let i = 0; i < LONG; i++) { applyTick(s, i ? [] : [{ kind: 'plan', characterId: id, actions: [a] }]); if (me.lastError) return null; if (!me.current && me.plan.length === 0) return me.coins; }
  return null;
}
