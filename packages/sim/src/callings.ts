import { hourOf, own, TICKS_PER_HOUR, type Character, type WorldEvent, type WorldState } from '@metaville/shared';
import { note } from './effects';
import { RULE_WORK } from './expr';
import { has, isNewLand } from './needs';
import { FIRST_PRICE, JOBS } from './routine';
import { keepWhatTheyKnow } from './trades';

// Five farmers in a town that eats the bread of two: their grain lay unsold at a coin apiece, while the only healer asked
// what she liked. Whoever finds that out for long enough gives up the one and takes up the other.

/** When they think it over, and how many have to live by a trade before one of them can be spared. */
const OVER_BREAKFAST = 7, ENOUGH = 3;
/** With more coins than this a trade still feeds them. What is short costs this many times what it once did. */
const LITTLE = 40, SHORT = 1.5;
/** So much of it for sale by them, and at no more than a coin, is what nobody wants. */
const UNSOLD = 8;

const cheapest = (s: WorldState, item: string): number => Object.values(s.offers).reduce((p, o) => (o.side === 'sell' && o.item === item ? Math.min(p, o.unitPrice) : p), Infinity);
/** What somebody of this trade brings to market, made or gathered. */
const goods = (s: WorldState, job: string): string[] => [...(own(JOBS, job)?.craft ?? []).flatMap(r => own(s.rules.recipes, r)?.out ?? []), ...(own(JOBS, job)?.gather ?? []).flatMap(k => own(s.rules.nodes, k)?.item ?? [])];
/** Trades in which something is made, and how much dearer than it once was the dearest thing is that they make. */
const short = (s: WorldState): string[] => Object.keys(JOBS).flatMap(job => {
  const times = Math.max(0, ...(JOBS[job]!.craft ?? []).flatMap(r => { const out = own(s.rules.recipes, r)?.out, p = out ? cheapest(s, out) : Infinity; return out && p < Infinity ? p / (own(FIRST_PRICE, out) ?? 5) : []; }));
  return times >= SHORT ? [{ job, times }] : [];
}).sort((a, b) => b.times - a.times).map(x => x.job);

/** Once a day, one of those who live by habit may take up another trade. */
export function runCallings(s: WorldState, events: WorldEvent[]): void {
  if (s.tick % TICKS_PER_HOUR !== 0 || hourOf(s.tick) !== OVER_BREAKFAST || !isNewLand(s) || !has(s, 'market')) return;
  const all = Object.values(s.characters), living = (job: string): Character[] => all.filter(c => c.job === job && !c.lodged);
  // Whoever began last has to find out first whether it feeds them.
  const to = short(s).find(job => !living(job).some(c => c.late && !settled(s, c))); if (!to) return;
  const tired = all.filter(c => {
    if (c.driver !== 'routine' || c.lodged || c.late || c.job === to || c.coins >= LITTLE || (c.illUntil ?? c.hurtUntil) !== undefined || living(c.job).length < ENOUGH) return false;
    const mine = goods(s, c.job); return Object.values(s.offers).reduce((n, o) => n + (o.by === c.id && o.side === 'sell' && o.unitPrice <= 1 && mine.includes(o.item) ? o.qty : 0), 0) >= UNSOLD;
  }).sort((a, b) => a.coins - b.coins)[0];
  if (!tired) return;
  const from = tired.job; keepWhatTheyKnow(tired); tired.job = to; tired.late = true;
  note({ state: s, events, actorId: tired.id, args: {}, work: { left: RULE_WORK }, depth: 0 }, 'new_trade', { from, to });
}
/** Whether they have a place to work by now, where the trade takes one. */
const settled = (s: WorldState, c: Character): boolean => (JOBS[c.job]?.craft ?? []).some(r => { const kind = own(s.rules.recipes, r)?.building; return !kind || Object.values(s.buildings).some(b => b.kind === kind && !b.site && (b.ownerId === null || b.ownerId === c.id)); });
