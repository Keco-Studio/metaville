import { hourOf, own, TICKS_PER_DAY, TICKS_PER_HOUR, type Character, type WorldEvent, type WorldState } from '@metaville/shared';
import { note } from './effects';
import { RULE_WORK } from './expr';
import { has, isNewLand, mayMake } from './needs';
import { FIRST_PRICE, JOBS, SLOW } from './routine';
import { isBuilder, LESSONS } from './sites';
import { keepWhatTheyKnow } from './trades';

// Five farmers in a town that eats the bread of two: their grain lay unsold at a coin apiece, while the only healer asked
// what she liked. Whoever finds that out for long enough gives up the one and takes up the other.

/** When they think it over, and how many have to live by a trade before one of them can be spared. */
export const OVER_BREAKFAST = 7;
const ENOUGH = 3;
/** With more coins than this a trade still feeds them. What is short costs this many times what it once did. */
const LITTLE = 40, SHORT = 1.5;
/** So much of it for sale by them, or half as many as they ever make of what sells slowly, for a coin or a fifth of what it once cost, is what nobody wants. */
const UNSOLD = 8, NEXT_TO_NOTHING = 0.2;
/** Whoever has just begun gives it this long. */
const FAIR_TRY = 10 * TICKS_PER_DAY;
const unwanted = (o: { item: string; unitPrice: number }): boolean => o.unitPrice <= Math.max(1, (own(FIRST_PRICE, o.item) ?? 5) * NEXT_TO_NOTHING);

const cheapest = (s: WorldState, item: string): number => Object.values(s.offers).reduce((p, o) => (o.side === 'sell' && o.item === item ? Math.min(p, o.unitPrice) : p), Infinity);
/** What somebody of this trade brings to market, made or gathered. */
const goods = (s: WorldState, job: string): string[] => [...(own(JOBS, job)?.craft ?? []).flatMap(r => own(s.rules.recipes, r)?.out ?? []), ...(own(JOBS, job)?.gather ?? []).flatMap(k => own(s.rules.nodes, k)?.item ?? [])];
/** Trades in which something is made that has become dear, and what: the dearest first, against what it once cost. */
const short = (s: WorldState): { job: string; item: string }[] => Object.keys(JOBS).flatMap(job => {
  const dear = (JOBS[job]!.craft ?? []).flatMap(r => { const item = own(s.rules.recipes, r)?.out, p = item ? cheapest(s, item) : Infinity; return item && p < Infinity ? [{ job, item, times: p / (own(FIRST_PRICE, item) ?? 5) }] : []; }).sort((a, b) => b.times - a.times)[0];
  return dear && dear.times >= SHORT ? [dear] : [];
}).sort((a, b) => b.times - a.times);

/** Once a day, one of those who live by habit may take up another trade. */
export function runCallings(s: WorldState, events: WorldEvent[]): void {
  if (s.tick % TICKS_PER_HOUR !== 0 || hourOf(s.tick) !== OVER_BREAKFAST || !isNewLand(s) || !has(s, 'market') || !mayMake(s) || !s.rules.actions.post_offer.enabled) return;
  const all = Object.values(s.characters), living = (job: string): Character[] => all.filter(c => c.job === job && !c.lodged);
  // Whoever began last has to find out first whether it feeds them.
  const next = short(s).find(({ job }) => (s.rules.actions.build.enabled || roomFor(s, job)) && !living(job).some(c => c.late && !settled(s, c))); if (!next) return; const to = next.job;
  const tired = all.filter(c => {
    // Nobody decides that in their sleep, or lying on the ground. There is another morning.
    if (c.status !== 'awake' || c.driver !== 'routine' || c.lodged || (c.late !== undefined && s.tick - c.late.at < FAIR_TRY) || c.job === to || c.coins >= LITTLE || (c.illUntil ?? c.hurtUntil) !== undefined || living(c.job).length < ENOUGH) return false;
    const mine = goods(s, c.job); return Object.values(s.offers).reduce((n, o) => n + (o.by === c.id && o.side === 'sell' && mine.includes(o.item) && unwanted(o) ? o.qty * (own(SLOW, o.item) ? UNSOLD / Math.ceil(SLOW[o.item]! / 2) : 1) : 0), 0) >= UNSOLD;
  }).sort((a, b) => a.coins - b.coins)[0];
  if (!tired) return;
  const from = tired.job; keepWhatTheyKnow(tired); if (isBuilder(tired)) tired.skills.building = Math.max(own(tired.skills, 'building') ?? 0, LESSONS);
  tired.job = to; tired.late = { at: s.tick, for: next.item };
  note({ state: s, events, actorId: tired.id, args: {}, work: { left: RULE_WORK }, depth: 0 }, 'new_trade', { from, to });
}
/** Whether they have a place to work by now, where the trade takes one. */
const settled = (s: WorldState, c: Character): boolean => roomFor(s, c.job, c.id);
/** Whether there is a place for this trade that is anybody's, or theirs. */
const roomFor = (s: WorldState, job: string, id?: string): boolean => (JOBS[job]?.craft ?? []).some(r => { const kind = own(s.rules.recipes, r)?.building; return !kind || Object.values(s.buildings).some(b => b.kind === kind && !b.site && (b.ownerId === null || b.ownerId === id)); });
