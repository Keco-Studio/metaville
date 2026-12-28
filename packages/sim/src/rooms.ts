import { TICKS_PER_DAY, own, type Building, type Character, type WorldState } from '@metaville/shared';
import { usable } from './kinds';
import { atWork } from './market';
import { SITE_STEPS, canBeSold, fee } from './sites';
import { JOBS } from './stock';

// Whoever gives up a trade keeps the place they worked in. Somebody who needs one can ask to buy it, and it is theirs to say yes or no.

/** So long without anybody at work in it, a place is no longer used. */
const IDLE_FOR = 3 * TICKS_PER_DAY;
/** The part of what it is worth for which habit lets it go: a few coins are more than an empty room brings in. */
const LEAST = 0.25;
const usesIt = (s: WorldState, ch: Character, kind: string): boolean => (own(JOBS, ch.job)?.craft ?? []).some(r => own(s.rules.recipes, r)?.building === kind);
/** What a builder would take to raise another like it, less for what has crumbled. */
export const worthOf = (s: WorldState, b: Building): number => Math.max(1, Math.round((fee(s) * SITE_STEPS * b.condition) / 100));
export const leastFor = (s: WorldState, b: Building): number => Math.ceil(worthOf(s, b) * LEAST);
/** Whether its owner has no more use for it, by their trade and by what was done there of late. */
export function isIdle(s: WorldState, b: Building): boolean {
  const owner = own(s.characters, b.ownerId); return !!owner && !owner.lodged && s.tick - (b.used ?? 0) >= IDLE_FOR && !usesIt(s, owner, b.kind) && canBeSold(s, b) && !atWork(s, b);
}
/** Places of this kind that somebody else no longer uses, the soundest first. */
export const idleRooms = (s: WorldState, ch: Character, kind: string): Building[] => Object.values(s.buildings).filter(b => b.kind === kind && b.ownerId !== ch.id && usable(s, b) && isIdle(s, b)).sort((a, b) => b.condition - a.condition);
