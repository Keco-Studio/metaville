import { own, type Action, type AreaUse, type Building, type Character, type WorldState } from '@metaville/shared';
import { townSite } from './offices';
import { usable } from './kinds';
import { everMay } from './costs';
import { mayUse } from './expr';

// Nobody builds out of nowhere. What went badly for people is counted as it happens, and only that is a reason to build.

export const feel = (ch: Character, trouble: string, n = 1): void => { const t = (ch.troubles ??= {}); t[trouble] = (own(t, trouble) ?? 0) + n; };
const had = (ch: Character, trouble: string): number => own(ch.troubles ?? {}, trouble) ?? 0;
const together = (s: WorldState, trouble: string): number => { let n = 0; for (const id in s.characters) n += had(s.characters[id]!, trouble); return n; };
const people = (s: WorldState, trouble: string): number => { let n = 0; for (const id in s.characters) if (had(s.characters[id]!, trouble) > 0) n++; return n; };

/** Whether a town began with nothing: only there are things made by hand, and huts slept in. */
export const isNewLand = (s: WorldState): boolean => own(s.rules.buildings, 'hut') !== undefined;
export const has = (s: WorldState, kind: string): boolean => Object.values(s.buildings).some(b => b.kind === kind && usable(s, b));
const begun = (s: WorldState, kind: string): boolean => Object.values(s.buildings).some(b => b.kind === kind);

/** Bad nights before someone wants a house: the most patient bear it for a few more. A night in the rain counts double. People with goods on their hands before someone wants a market. */
const NIGHTS = 3, PATIENCE = 5, STUCK = 3;
const patience = (ch: Character): number => NIGHTS + (Number(ch.id.slice(1)) * 7) % PATIENCE;
/** For each trade: what it would build, the trouble that calls for it, and how much of it. */
type Ground = [kind: string, trouble: string, times: number, why: (n: number) => string];
const TRADES: Record<string, Ground> = {
  carpenter: ['workshop', 'plank_by_hand', 10, n => `${n} planks were split by hand, each taking far too long`],
  miller: ['mill', 'bread_by_hand', 4, n => `grain was ground between stones ${n} times`],
  baker: ['bakery', 'bread_by_hand', 6, n => `bread was baked over open fires ${n} times`],
  cook: ['inn', 'cold_meal', 25, n => `${n} meals were eaten raw and cold`],
  healer: ['healer', 'untreated', 2, n => `${n} times somebody lay ill or hurt and there was nothing to give them`],
};
/** Where there is bread for everybody nobody eats raw things, but nobody has anything else either. */
const DULL: Ground = ['inn', 'same_meal', 100, n => `${n} times somebody had the same to eat as the time before`];
const GROUNDS: Ground[] = [...Object.values(TRADES), DULL];
/** The recipes that are worked on in a building of this kind. */
const madeIn = (s: WorldState, kind: string): string[] => Object.keys(s.rules.recipes).filter(r => s.rules.recipes[r]!.building === kind);
/** Whether the laws let anybody at all make what is made there. Such a place would stand idle without it. */
const idle = (s: WorldState, kind: string): boolean => { const made = madeIn(s, kind); return s.rules.actions.craft.requires !== true || !s.rules.actions.craft.enabled ? made.length > 0 && !Object.values(s.characters).some(c => made.some(recipe => everMay(s, c, { type: 'craft', recipe, targetId: null }))) : false; };
/** Whether there is a place of this kind in which the laws let them work: anybody's, their own, or everyone's where nothing is held to be anybody's. One that is falling down only counts if it need not be used today. */
export const mayWorkIn = (s: WorldState, ch: Character, kind: string, today = true): boolean => Object.values(s.buildings).some(b => b.kind === kind && !b.site && (!today || usable(s, b)) && mayUse(s, ch.id, b.id) && madeIn(s, kind).some(recipe => everMay(s, ch, { type: 'craft', recipe, targetId: b.id })));
/** Whether the laws let them build one, make things in it and sell what they make. */
export const mayOpen = (s: WorldState, ch: Character, kind: string): boolean => everMay(s, ch, { type: 'build', kind, at: { x: 0, y: 0 } } as Action) && madeIn(s, kind).some(recipe => everMay(s, ch, { type: 'craft', recipe, targetId: null }) && maySell(s, ch, s.rules.recipes[recipe]!.out));
export const maySell = (s: WorldState, ch: Character, item: string): boolean => everMay(s, ch, { type: 'post_offer', side: 'sell', item, qty: 1, unitPrice: 1 });
/** The first thing that went badly often enough to call for a building of this kind. */
function called(s: WorldState, kind: string): string | null {
  if (begun(s, kind) || idle(s, kind)) return null;
  for (const [k, trouble, times, why] of GROUNDS) if (k === kind) { const n = together(s, trouble); if (n >= times) return why(n); }
  return null;
}

/** Whoever takes up a trade that has its place needs one: another's is not theirs to work in. */
function apart(s: WorldState, ch: Character, kind: string): string | null {
  if (!ch.late) return null; const there = Object.values(s.buildings).filter(b => b.kind === kind); if (there.length === 0 || there.some(b => b.ownerId === null || b.ownerId === ch.id || b.forTown) || mayWorkIn(s, ch, kind, false) || !mayOpen(s, ch, kind)) return null;
  // What they came for, at the least that anybody else asks for it.
  const item = ch.late.for, ask = Object.values(s.rules.recipes).some(r => r.building === kind && r.out === item) ? Object.values(s.offers).reduce((n, o) => (o.side === 'sell' && o.item === item && o.by !== ch.id ? Math.min(n, o.unitPrice) : n), Infinity) : Infinity;
  const who = own(s.characters, there[0]!.ownerId)?.name ?? 'somebody else', name = (own(s.rules.buildings, kind)?.name ?? kind).toLowerCase(), place = kind === 'healer' ? "a healer's house" : /^[aeiou]/.test(name) ? `an ${name}` : `a ${name}`;
  return `${there.length === 1 ? `${who} is the only one with ${place}` : `the others have ${place} each`}${ask < Infinity ? `, and ${(own(s.rules.items, item)?.name ?? item).toLowerCase()} costs ${ask}` : ''}`;
}

const badNights = (nights: number, wet: number): string => `${nights} bad nights in a hut${wet ? `, ${wet} of them with the rain coming in` : ''}`;
const noMarket = (stuck: number): string => `${stuck} people have goods and nowhere to sell them`;

/** What people do without, as it really happened, whether or not it is enough yet for somebody to act. */
export function lacks(s: WorldState): string[] {
  if (!isNewLand(s)) return [];
  const stuck = people(s, 'unsold'), nights = together(s, 'rough_night');
  return [...(stuck > 0 && !begun(s, 'market') ? [noMarket(stuck)] : []), ...(nights > 0 ? [badNights(nights, together(s, 'wet_night'))] : []),
    ...GROUNDS.flatMap(([kind, trouble, , why]) => { const n = together(s, trouble); return n > 0 && !begun(s, kind) ? [why(n)] : []; })];
}

const HOMELESS = 'they have no home of their own';
export type Reason = { kind: string; why: string };
/** What someone has a reason to begin now, and the reason. */
export function reasonToBuild(s: WorldState, ch: Character): Reason | null {
  if (!isNewLand(s)) return null;
  // Whoever can help the hurt does not begin a market for everybody first: they can see to one building at a time.
  if (ch.job === 'healer' && !idle(s, 'healer') && !begun(s, 'healer') && together(s, 'untreated') >= TRADES.healer![2]) return { kind: 'healer', why: TRADES.healer![3](together(s, 'untreated')) };
  const stuck = people(s, 'unsold');
  if (had(ch, 'unsold') > 0 && stuck >= STUCK && !begun(s, 'market')) return { kind: 'market', why: noMarket(stuck) };
  const nights = had(ch, 'rough_night'), wet = had(ch, 'wet_night');
  if (nights + wet >= patience(ch) && own(s.buildings, ch.homeId)?.kind === 'hut') return { kind: 'house', why: badNights(nights, wet) };
  if (own(s.buildings, ch.homeId)?.ownerId !== ch.id) return { kind: 'house', why: HOMELESS };
  const t = own(TRADES, ch.job);
  const why = t ? called(s, t[0]) ?? apart(s, ch, t[0]) : null;
  return t && why ? { kind: t[0], why } : null;
}
/**
 * Why a building of this kind is called for, as it really happened, whoever wants to begin it. Null if nothing calls for it.
 * Undefined for a kind that nobody has kept count for, such as one a law brought: then their own words have to do.
 */
export function causeFor(s: WorldState, ch: Character, kind: string): string | null | undefined {
  const home = own(s.buildings, ch.homeId);
  if (kind === 'house' || kind === 'hut') {
    if (Object.values(s.buildings).some(b => b.site && b.ownerId === ch.id && b.kind === kind)) return null;
    if (home?.ownerId !== ch.id) return HOMELESS;
    const nights = had(ch, 'rough_night'), wet = had(ch, 'wet_night');
    return kind === 'house' && home.kind === 'hut' && nights + wet >= NIGHTS ? badNights(nights, wet) : null;
  }
  if (kind === 'market') { const stuck = people(s, 'unsold'); return stuck >= STUCK && !begun(s, kind) ? noMarket(stuck) : null; }
  return GROUNDS.some(x => x[0] === kind) ? called(s, kind) ?? (own(TRADES, ch.job)?.[0] === kind ? apart(s, ch, kind) : null) : undefined;
}
/** What someone is in the middle of building, or is needed for: their own site, or a market when they have goods to sell. */
export function siteOf(s: WorldState, ch: Character): Building | undefined {
  let mine: Building | undefined;
  for (const id in s.buildings) { const b = s.buildings[id]!; if (!b.site) continue; if (b.kind === 'market' && had(ch, 'unsold') > 0) return b; if (b.ownerId === ch.id) mine ??= b; }
  // What is being built for everyone is everyone's work, after their own.
  return mine ?? townSite(s);
}

/** Why ground should be set aside for this, as things really are. Null if nothing calls for it. */
export function whyPlan(s: WorldState, use: AreaUse): string | null {
  if (use === 'farms') { const n = new Set(Object.values(s.nodes).flatMap(x => (x.kind === 'field' && x.ownerId ? [x.ownerId] : []))).size; return n >= 2 ? `${n} people have fields, and anybody may build right beside them` : null; }
  if (use === 'homes') { const n = Object.values(s.characters).filter(c => !c.lodged && (own(s.buildings, c.homeId)?.ownerId !== c.id || s.buildings[c.homeId!]!.kind === 'hut')).length; return n >= STUCK ? `${n} people live in huts or have no home of their own` : null; }
  if (use === 'square') { const stuck = people(s, 'unsold'); return Object.values(s.buildings).some(b => b.kind === 'market' && !b.site) ? 'everyone comes to the market, and anything may be built against it' : begun(s, 'market') ? 'a market is being built, and it needs free ground around it' : stuck >= STUCK ? noMarket(stuck) : null; }
  for (const kind of WORKS) { const why = called(s, kind); if (why) return why; }
  return null;
}
const WORKS = ['workshop', 'mill', 'bakery'];
