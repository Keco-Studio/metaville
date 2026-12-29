import { own, type Action, type Building, type Character, type Id, type WorldState } from '@metaville/shared';
import { everMay, mayNow, unrestricted, wayTo } from './costs';
import { mayUse } from './expr';
import { usable } from './kinds';
import { isBuilder } from './sites';
import { BROKE, askingPrice, enough, loads, lots, reserve } from './stock';

// Whether a trade is open to somebody at all under the laws in force: asked before they take it up, and again before they build for it.

/** The recipes that are worked on in a building of this kind, or those of them that make this. */
export const madeIn = (s: WorldState, kind: string, item?: string): string[] => Object.keys(s.rules.recipes).filter(r => s.rules.recipes[r]!.building === kind && (item === undefined || s.rules.recipes[r]!.out === item));
/** The town as it would be with such a place of their own in it. */
const NEW = 'b_new';
function withTheirs(s: WorldState, ch: Character, kind: string, site = false): WorldState {
  const b: Building = { id: NEW, kind, pos: { x: 0, y: 0 }, ownerId: ch.id, condition: 100, ...(site ? { site: { step: 0, has: {} } } : {}) }; return { ...s, buildings: { ...s.buildings, [NEW]: b } };
}
const mayMake = (s: WorldState, ch: Character, recipe: string): boolean => { const kind = own(s.rules.recipes, recipe)?.building; return kind ? everMay(withTheirs(s, ch, kind), ch, { type: 'craft', recipe, targetId: NEW }) : everMay(s, ch, { type: 'craft', recipe, targetId: null }); };
/** Whether the laws keep everybody from making what is made there. Such a place would stand idle. */
export const idle = (s: WorldState, kind: string): boolean => { const made = madeIn(s, kind); return made.length > 0 && !Object.values(s.characters).some(c => made.some(recipe => mayMake(s, c, recipe))); };
/** Whether there is a place for this work in which the laws let them do it: anybody's, their own, or everyone's where nothing is held to be anybody's. One that is falling down only counts if it need not be used today. */
export const mayWorkIn = (s: WorldState, ch: Character, recipe: string, today = true): boolean => { const kind = own(s.rules.recipes, recipe)?.building; return Object.values(s.buildings).some(b => b.kind === kind && !b.site && (!today || usable(s, b)) && mayUse(s, ch.id, b.id) && everMay(s, ch, { type: 'craft', recipe, targetId: b.id })); };
/** Whether the laws let them put one up: mark the ground, bring what it takes, and raise it, or have it raised by somebody who can. */
function mayRaise(s: WorldState, ch: Character, kind: string): boolean {
  if (!everMay(s, ch, { type: 'build', kind, at: { x: 0, y: 0 } })) return false;
  const v = withTheirs(s, ch, kind, true), step = (c: Character): boolean => everMay(v, c, { type: 'build', siteId: NEW }); if (!step(ch)) return false;
  const able = Object.values(s.characters).filter(c => c !== ch && isBuilder(c)); return isBuilder(ch) || able.length === 0 || able.some(c => step(c) && everMay(v, ch, { type: 'build', siteId: NEW, inviteId: c.id }));
}
/** Whether the laws let them build a place for this work, do it there and sell what comes of it. */
export const mayOpen = (s: WorldState, ch: Character, recipe: string, job = ch.job): boolean => { const r = own(s.rules.recipes, recipe); return !!r?.building && mayRaise(s, ch, r.building) && mayMake(s, ch, recipe) && maySell(s, ch, r.out, job); };
/** A lot smaller than a full load is only brought to market by somebody with next to nothing. */
const few = (s: WorldState, item: string, qty: number): ((coins: number) => boolean) | undefined => (s.soundPlans && qty < loads(s, item)[0] ? coins => coins < BROKE : undefined);
/** Whether the laws let them sell it in any of the loads that habit brings to market, at what they ask. The trade may be one they only think of taking up. */
export function maySell(s: WorldState, ch: Character, item: string, job = ch.job): boolean {
  const [least, most] = lots(s, ch, item, job), unitPrice = askingPrice(ch, item); for (let qty = least; qty <= most; qty++) if (everMay(s, ch, { type: 'post_offer', side: 'sell', item, qty, unitPrice }, few(s, item, qty))) return true; return false;
}
/** The same thing put up in the largest lot that the laws allow today, no smaller than this, or null if they allow none. */
export function lotOf(s: WorldState, ch: Character, a: Extract<Action, { type: 'post_offer' }>, least = 1): Extract<Action, { type: 'post_offer' }> | null { for (let qty = a.qty; qty >= least; qty--) if (mayNow(s, ch, { ...a, qty })) return { ...a, qty }; return null; }
/** As much of what they can spare as the laws let them put up for sale at once today, or 0 if that is nothing worth the walk. */
export const loadOf = (s: WorldState, ch: Character, item: string, spare: number): number => lotOf(s, ch, { type: 'post_offer', side: 'sell', item, qty: spare, unitPrice: askingPrice(ch, item) }, loads(s, item)[0])?.qty ?? 0;
/** How much of it they make before they stop: enough, or more where the laws let nobody sell so little. Asked as it will be then, with what they keep still in the bag. */
export function aim(s: WorldState, ch: Character, item: string): number {
  const n = enough(s, item), kept = reserve(s, ch.job, item), [least, most] = loads(s, item);
  // The first load can be sold as it stands. No need to copy the entire town to try it.
  if (n - kept >= least && unrestricted(s, 'post_offer')) return n;
  const lets = (qty: number, held: number): boolean => { const c: Character = { ...ch, items: [...ch.items.filter(i => i.item !== item), { item, qty: held, bornDay: 0, wear: 0 }] }; return mayNow({ ...s, characters: { ...s.characters, [ch.id]: c } }, c, { type: 'post_offer', side: 'sell', item, qty, unitPrice: askingPrice(ch, item) }); };
  for (let qty = n - kept; qty >= least; qty--) if (lets(qty, n)) return n; for (let qty = Math.max(least, n - kept + 1); qty <= most; qty++) if (lets(qty, qty + kept)) return qty + kept;
  // A smaller lot, with more left in the bag.
  for (let held = n + 1; held <= most + kept; held++) for (let qty = held - kept; qty >= least; qty--) if (lets(qty, held)) return held; return n;
}
/**
 * What nobody lets them do of making this and selling it, or null. For each there has to be a town as it could be, in which every coin
 * and every thing adds up, and in which `tried`, which is what the real rules say, lets them do it.
 */
export function inVain(s: WorldState, ch: Character, item: string, tried: (way: WorldState, a: Action) => boolean, job = ch.job): 'make' | 'sell' | null {
  const works = (v: WorldState, a: Action, fits?: (coins: number) => boolean): boolean => { const way = wayTo(v, ch, a, fits); return way !== null && tried(way, a); }, recipes = Object.entries(s.rules.recipes).filter(([, r]) => r.out === item && r.building);
  const rooms = (kind: string): Id[] => Object.values(s.buildings).filter(b => b.kind === kind && usable(s, b) && mayUse(s, ch.id, b.id)).map(b => b.id);
  if (!recipes.some(([recipe, r]) => works(withTheirs(s, ch, r.building!), { type: 'craft', recipe, targetId: NEW }) || rooms(r.building!).some(targetId => works(s, { type: 'craft', recipe, targetId })))) return 'make';
  const [least, most] = lots(s, ch, item, job), unitPrice = askingPrice(ch, item); for (let qty = least; qty <= most; qty++) if (works(s, { type: 'post_offer', side: 'sell', item, qty, unitPrice }, few(s, item, qty))) return null; return 'sell';
}
/** Whether they could make this the way the trade does: in a place that is there, or in one they may build. */
export const placeFor = (s: WorldState, ch: Character, recipe: string, job = ch.job): boolean => (own(s.rules.recipes, recipe)?.building === null ? mayMake(s, ch, recipe) : mayWorkIn(s, ch, recipe) || mayOpen(s, ch, recipe, job));
