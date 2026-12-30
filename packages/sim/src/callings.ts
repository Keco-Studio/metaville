import { hourOf, own, TICKS_PER_DAY, TICKS_PER_HOUR, type Action, type Character, type Pos, type WorldEvent, type WorldState } from '@metaville/shared';
import { actionError } from './actions';
import { note } from './effects';
import { mayUse, RULE_WORK } from './expr';
import { maySell, placeFor } from './may';
import { has, isNewLand } from './needs';
import { distance, pathTo, tile } from './path';
import { newWishes } from './residents';
import { FIRST_PRICE, JOBS, SLOW } from './routine';
import { BROKE } from './stock';
import { drawnTo, OUTDOORS, waysOf } from './ways';
import { isBuilder, LESSONS } from './sites';
import { HANDY, keepWhatTheyKnow } from './trades';

// Five farmers in a town that eats the bread of two: their grain lay unsold at a coin apiece, while the only healer asked
// what she liked. Whoever finds that out for long enough gives up the one and takes up the other.

/** When they think it over, and how many have to live by a trade before one of them can be spared. With three, one person sold all the bread in town for a month while two woodcutters stood by wood that nobody bought. */
export const OVER_BREAKFAST = 7;
const ENOUGH = 2;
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
/** What has become dear, and the trade that makes it: the dearest first, against what it once cost. */
const short = (s: WorldState): { job: string; item: string }[] => Object.keys(JOBS).flatMap(job => {
  const dear = (JOBS[job]!.craft ?? []).flatMap(r => { const item = own(s.rules.recipes, r)?.out, p = item ? cheapest(s, item) : Infinity; return item && p < Infinity ? [{ job, item, times: p / (own(FIRST_PRICE, item) ?? 5) }] : []; });
  return dear.filter(d => d.times >= SHORT);
}).sort((a, b) => b.times - a.times);

/** Once a day, one of those who live by habit may take up another trade. */
export function runCallings(s: WorldState, events: WorldEvent[]): void {
  if (s.tick % TICKS_PER_HOUR !== 0 || hourOf(s.tick) !== OVER_BREAKFAST || !isNewLand(s)) return;
  if (runNeed(s, events) || !s.selves) return; runWish(s, events);
}
/** Because nobody wants what they make. Whether somebody changed. */
function runNeed(s: WorldState, events: WorldEvent[]): boolean {
  if (!has(s, 'market')) return false;
  const all = Object.values(s.characters).filter(c => !c.visit), living = (job: string): Character[] => all.filter(c => c.job === job && !c.lodged);
  const tired = all.filter(c => {
    // Nobody decides that in their sleep, or lying on the ground. There is another morning.
    if (c.status !== 'awake' || c.driver !== 'routine' || c.lodged || (c.late !== undefined && s.tick - c.late.at < FAIR_TRY) || c.coins >= LITTLE || (c.illUntil ?? c.hurtUntil) !== undefined || living(c.job).length < ENOUGH) return false;
    const mine = goods(s, c.job); return Object.values(s.offers).reduce((n, o) => n + (o.by === c.id && o.side === 'sell' && mine.includes(o.item) && unwanted(o) ? o.qty * (own(SLOW, o.item) ? UNSOLD / Math.ceil(SLOW[o.item]! / 2) : 1) : 0), 0) >= UNSOLD;
  }).sort((a, b) => a.coins - b.coins);
  // Whoever began last has to find out first whether it feeds them. And nobody goes where the laws would never let them work.
  for (const { job, item } of tired.length > 0 ? short(s) : []) {
    if (living(job).some(c => c.late && !settled(s, c))) continue;
    const ch = tired.find(c => c.job !== job && maySell(s, c, item, job) && (JOBS[job]!.craft ?? []).some(x => own(s.rules.recipes, x)?.out === item && placeFor(s, c, x, job))); if (ch) { takeUp(s, events, ch, job, item); return true; }
  }
  return false;
}
/** Whether the laws leave them that trade, and there is something to live on: at least one beast or place that they may go for, and somebody to buy. What tool it takes they can still get. */
function mayLiveBy(s: WorldState, c: Character, job: string): boolean {
  const j = own(JOBS, job), may = (a: Action): boolean => { const e = actionError(s, c.id, a); return e === null || e === 'no_tool'; }; if (!j || !s.rules.actions.move.enabled) return false;
  const items = j.hunt ? Object.values(s.rules.species).filter(x => x.fierce).map(x => x.drops) : (j.gather ?? []).flatMap(k => own(s.rules.nodes, k)?.item ?? []); if (!items.some(i => maySell(s, c, i, job))) return false;
  return j.hunt ? Object.values(s.creatures).some(x => x.ownerId === null && may({ type: 'hunt', targetId: x.id })) : Object.values(s.nodes).some(n => (j.gather ?? []).includes(n.kind) && n.amount > 0 && may({ type: 'gather', targetId: n.id }));
}
/** The same, and that they could begin on it: with the tool it takes, bought if they have none, with what is then left in the purse, and by a way that is there and that they may go. */
function couldBegin(s: WorldState, c: Character, job: string): boolean {
  if (!mayLiveBy(s, c, job)) return false;
  const j = own(JOBS, job)!, seen = new Map<string, WorldState | null>(), fitted = (tool: string | null): WorldState | null => {
    const key = tool ?? ''; if (!seen.has(key)) {
      if (!tool || c.items.some(i => i.item === tool && i.qty > 0)) seen.set(key, s);
      else { const left = c.coins - Math.min(cheapest(s, tool), own(FIRST_PRICE, tool) ?? 5); seen.set(key, left < 0 ? null : { ...s, characters: { ...s.characters, [c.id]: { ...c, coins: left, items: [...c.items, { item: tool, qty: 1, bornDay: 0, wear: 0 }] } } }); }
    }
    return seen.get(key)!;
  };
  const all: { a: Action; pos: Pos; tool: string | null }[] = j.hunt ? Object.values(s.creatures).filter(x => x.ownerId === null).map(x => ({ a: { type: 'hunt', targetId: x.id }, pos: x.pos, tool: HANDY }))
    : Object.values(s.nodes).filter(n => (j.gather ?? []).includes(n.kind) && n.amount > 0).map(n => ({ a: { type: 'gather', targetId: n.id }, pos: n.pos, tool: null }));
  // The nearest few will do. To ask for the way to everything there is would take too long.
  return all.sort((p, q) => distance(c.pos, tile(p.pos)) - distance(c.pos, tile(q.pos))).filter(({ a, tool }) => { const v = fitted(tool); return !!v && actionError(v, c.id, a) === null; }).slice(0, 5)
    .some(({ pos, tool }) => { const to = tile(pos), way = pathTo(s, c.pos, to, 2); return way !== null && (way.length === 0 || actionError(fitted(tool)!, c.id, { type: 'move', to: way.at(-1)! }) === null); });
}
/** So much more they have to like the other trade. */
const RATHER = 20;
/** Because they would rather do something else. Only from one trade out of doors to another, for which nobody needs a building; a farmer or a maker may go only where another of them stays.
    Where each trade has but one, two of them change places, so that the town goes short of nothing. */
function runWish(s: WorldState, events: WorldEvent[]): void {
  const all = Object.values(s.characters).filter(c => !c.visit && !c.lodged), day = Math.floor(s.tick / TICKS_PER_DAY), outdoors = (job: string): boolean => (OUTDOORS as readonly string[]).includes(job);
  const free = all.filter(c => c.status === 'awake' && c.driver === 'routine' && !c.joined && (c.illUntil ?? c.hurtUntil) === undefined && c.coins >= BROKE && day - Math.floor((c.late?.at ?? 0) / TICKS_PER_DAY) >= waysOf(c, s).stays);
  const gain = (c: Character, to: string): number => (to === 'hunter' && !waysOf(c, s).bold ? -1 : s.sharper && !(s.surer ? couldBegin : mayLiveBy)(s, c, to) ? -1 : drawnTo(s, c, to) - drawnTo(s, c, c.job));
  let best: { n: number; a: Character; to: string; b?: Character } | undefined; const more = (x: NonNullable<typeof best>): void => { if (!best || x.n > best.n) best = x; };
  for (const a of free) {
    if (all.filter(c => c.job === a.job).length > ENOUGH && (outdoors(a.job) || a.job === 'farmer')) for (const to of OUTDOORS) if (to !== a.job && gain(a, to) >= RATHER && all.filter(c => c.job === to).length < ENOUGH) more({ n: gain(a, to), a, to });
    if (outdoors(a.job)) for (const b of free) if (a.id < b.id && a.job !== b.job && outdoors(b.job) && gain(a, b.job) >= 0 && gain(b, a.job) >= 0 && gain(a, b.job) + gain(b, a.job) >= RATHER) more({ n: gain(a, b.job) + gain(b, a.job), a, to: b.job, b });
  }
  if (!best) return; const { a, to, b } = best, from = a.job; takeUp(s, events, a, to, ''); if (b) takeUp(s, events, b, from, '');
}
function takeUp(s: WorldState, events: WorldEvent[], ch: Character, to: string, item: string): void {
  const from = ch.job; keepWhatTheyKnow(ch); if (isBuilder(ch)) ch.skills.building = Math.max(own(ch.skills, 'building') ?? 0, LESSONS);
  ch.job = to; ch.late = { at: s.tick, for: item }; newWishes(ch, from, to, settled(s, ch), s.sharper);
  note({ state: s, events, actorId: ch.id, args: {}, work: { left: RULE_WORK }, depth: 0 }, 'new_trade', { from, to });
}
/** Whether they have a place to work by now, where the trade takes one. */
const settled = (s: WorldState, c: Character): boolean => (JOBS[c.job]?.craft ?? []).some(r => { const kind = own(s.rules.recipes, r)?.building; return !kind || Object.values(s.buildings).some(b => b.kind === kind && !b.site && mayUse(s, c.id, b.id)); });
