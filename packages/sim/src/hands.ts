import { own, type Character, type Pos, type WorldState } from '@metaville/shared';
import { HIRED_YIELD, listedBy, workplace } from './market';
import { aim } from './may';
import { countItem } from './inventory';
import { holderOf } from './kinds';
import { fee } from './sites';
import { shareOf, shopOf } from './shops';
import { JOBS, askingPrice } from './stock';

// Whoever has plenty can have some of their work done by somebody who has next to nothing. Both gain by it, or neither says yes.

/** Whether what they need somebody for is to sell in their shop while they are out. */
export const needsSeller = (s: WorldState, boss: Character, at: Pos): boolean => { const w = workplace(s, boss.id, at); return !!w && 'building' in w && w.recipe === null; };
/** Two batches at least, or it is not worth going there; and that is what they are paid for, since some of it may be done before they come. */
const WORTH_IT = 2;
/**
 * What a helper would fairly get for the work there is at this person's place now: half of what it brings, beyond what went into it.
 * Null if there is none, or no more use for what comes of it, or it would not bring what the town pays for the same time.
 */
export function wageFor(s: WorldState, boss: Character, at: Pos): number | null {
  const w = workplace(s, boss.id, at); if (!w || !('building' in w)) return null;
  // To sell what lies in that shop: the same part of it as at the market.
  if (w.recipe === null) { const wage = shareOf(Object.values(s.offers).reduce((n, o) => (o.by === boss.id && o.side === 'sell' && shopOf(s, o, boss) === w.building ? n + o.qty * o.unitPrice : n), 0)); return wage >= 2 ? wage : null; }
  if (!(own(JOBS, boss.job)?.craft ?? []).includes(w.recipe)) return null;
  const r = s.rules.recipes[w.recipe]!, has = (i: string): number => countItem(s, holderOf(boss), i), room = Math.ceil((aim(s, boss, r.out) - has(r.out) - listedBy(s, boss.id, r.out)) / r.qty);
  // What they are at themselves is as good as done.
  const now = boss.current?.action, busy = now?.type === 'craft' && now.recipe === w.recipe ? 1 : 0, n = Math.min(HIRED_YIELD, Math.min(room, ...Object.entries(r.in).map(([i, q]) => Math.floor(has(i) / q))) - busy); if (n < WORTH_IT) return null;
  const gain = askingPrice(boss, r.out) * r.qty - Object.entries(r.in).reduce((sum, [i, q]) => sum + askingPrice(boss, i) * q, 0), wage = Math.floor((gain * WORTH_IT) / 2); return wage >= Math.max(1, fee(s)) ? wage : null;
}
