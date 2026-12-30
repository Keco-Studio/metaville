import { MAX_PLAN, hourOf, isNight, own, type Action, type Building, type Character, type Id, type Offer, type Pos, type Proposal, type ResourceNode, type WorldState } from '@metaville/shared';
import { VEIN, WALKING, actionError, beyond, earns, feeFor, mayGo, mostLeaving, mostOf, purseAfter, paidFor, pursesThere, withPurse, yields, plain } from './actions';
import { beastBy, fierceness, nearHouses } from './beasts';
import { mayUse, num } from './expr';
import { countItem } from './inventory';
import { holderOf, usable, avoidKey, dryHomes } from './kinds';
import { distance, footprint, isTucked, isWalkable, pathTo, tile, type Rect } from './path';
import { recentPrice, sameWork } from './market';
import { choosing, officeWith, townSite } from './offices';
import { canPay, nextRoad, nextTile, paveRefusal, stonesWanted, tilePay } from './roads';
import { STAKES, homeOn, meantFor, nextArea, useFor } from './plan';
import { causeFor, has, isNewLand, reasonToBuild, siteOf } from './needs';
import { needsSeller, wageFor } from './hands';
import { mayNow, unrestricted } from './costs';
import { takesCoins } from './effects';
import { anyLot, cheapestLot, inTurn, leftFor, mostWith, split } from './terms';
import { aim, loadOf, lotOf } from './may';
import { idleRooms, isIdle, leastFor, worthOf } from './rooms';
import { SITE_STEPS, builderOf, canWorkOn, fee, forAll, isBuilder, isShared, missing, ready } from './sites';
import { int, pick } from './rng';
import { greet, isWet, atInn, evening, shelter, shelterOf } from './shelter';
import { crowded, isTune, listen, tune } from './music';
import { bowl, isGame, playAlong } from './skittles';
import { beside } from './upkeep';
import { isOpen, isTrading, keeperOf, shopFor, shopOf, unkept } from './shops';
import { PLENTY, lacking, materials, nextPiece, wantsPiece } from './furnish';
import { BUILDS_ON, homeWish, stageLacks } from './homes';
import { coinsAfter, gainAt, gainFrom, whileDeciding } from './foresee';
import { FUEL, lacksFuel } from './hearth';
import { gardenRefusal, isPlanted } from './garden';
import { flowerRefusal, flowerWork, flowersWanted, meadowNear } from './flowers';
import { atEmptyDoor, besideThem, findFriend, likes, stepAside } from './company';
import { restless, sightAt, views } from './sights';
import { SNOWMAN, snowmanNear, snowmanRefusal } from './snowman';
import { HANDY, mendsWith, needsRemedy, toWatch } from './trades';
import { BROKE, FEW, A_PILE, ENOUGH_STOCK, FIRST_PRICE, JOBS, OWN_FOOD, SLOW, SPARE_TO_SELL, askingPrice, enough, reserve, type Job } from './stock';
import { breather, dayOut, likesTo, ownHours } from './ways';
export { A_PILE, FIRST_PRICE, JOBS, SLOW, askingPrice } from './stock';

// Plain habits, used when no AI is driving. It looks after a character and does its job,
// reading the rules as they are now rather than assuming the ones the world began with.

const BATCH = 6;
/** The health a hunter wants before facing a beast. */
const FIT = 60;
const MARGIN = 1.3;
/** The most a tool is worth to someone who can do without. */
const HANDY_WORTH = 25, PLANK_WORTH = 10;
/** Coins for each point of food that are still worth paying: 18 for a hot meal, not quite 5 for a fish. */
const FAIR_FOOD = 0.4;
/** What counts as a proper dish. */
const PROPER = 30;
/** And as one of the best, which people with plenty go by turns as well. */
const BEST = 40;
const COMFORTABLE = 60;
/** What can be done without taking a step. */
const ON_THE_SPOT = new Set<Action['type']>(['eat', 'sleep', 'wait']);

export const routinePlan = (s: WorldState, id: Id): Action[] => whileDeciding(() => decide(s, id));
function decide(s: WorldState, id: Id): Action[] {
  const ch = s.characters[id]!; delete ch.errand;
  for (const habit of [heal, feed, stayUp, rest, letGo, takeOn, lieIn, equip, collect, deliver, sell, undercut, tend, choose, lead, raise, cashIn, supply, restock, repair, order, firewood, furnish, keepStall, sitDown, dayAway, work, prepare, layRoad, helpTown, askWork, oddJob, errand, sideline, stay, shelter, listen, playAlong, evening, asTheyLike, watch, music, skittles, visit, shore, improve, garden, blossom, snowman, mind, outing, linger, stroll]) {
    const plan = habit(s, ch);
    if (plan?.every(a => willing(s, ch, a))) return plan;
  }
  return willing(s, ch, { type: 'wait', ticks: 200 }) ? [{ type: 'wait', ticks: 200 }] : [];
}

/** Allowed at all, and not something that just went wrong. */
const willing = (s: WorldState, ch: Character, a: Action): boolean =>
  s.rules.actions[a.type].enabled && (own(ch.avoid, avoidKey(a)) ?? 0) <= s.tick && (ON_THE_SPOT.has(a.type) || ((own(ch.avoid, WALKING) ?? 0) <= s.tick && !beyond(s, ch, a))) && (a.type !== 'post_offer' || !isNewLand(s) || mayNow(s, ch, a));

const holds = (s: WorldState, ch: Character, item: string): number => countItem(s, holderOf(ch), item);
const nearest = <T extends { pos: Pos }>(ch: Character, xs: T[]): T | undefined => {
  let best: T | undefined, d = Infinity;
  for (const x of xs) { const e = distance(ch.pos, tile(x.pos)); if (e < d) { d = e; best = x; } }
  return best;
};

/** What is for sale, by item. Kept until another offer is made, which always takes a new id; those gone since are left out. */
const shelves = new WeakMap<WorldState['offers'], { nextId: number; by: Map<string, Offer[]> }>();
function forSale(s: WorldState, item: string): Offer[] {
  let now = shelves.get(s.offers);
  if (now?.nextId !== s.nextId) {
    shelves.set(s.offers, now = { nextId: s.nextId, by: new Map() });
    for (const id in s.offers) { const o = s.offers[id]!; if (o.side === 'sell') { const same = now.by.get(o.item); if (same) same.push(o); else now.by.set(o.item, [o]); } }
  }
  return now.by.get(item)?.filter(o => s.offers[o.id] === o) ?? [];
}

/** The cheapest they could pay for. Only where somebody is there to sell it now, unless `anyway`: a baker who is out for an hour still sells bread. */
/** As many of these as the laws let them take at once, with the coins they will have there: no more than they want if that can be, or else the fewest above it. 0 if none that they can pay for. */
function lawful(s: WorldState, ch: Character, o: Offer, want: number, purses?: number[], over = true): number {
  if (!s.soundPlans || unrestricted(s, 'take_offer')) return want;
  const some = (qty: number): Action => ({ type: 'take_offer', offerId: o.id, qty }), there = purses ?? pursesThere(s, ch, some(1)), may = (qty: number): boolean => mostOf(s, ch, qty, some, there) === qty && there.some(left => left >= 0 && withPurse(ch, left, () => mayNow(s, ch, some(qty))));
  for (let qty = Math.min(want, o.qty); qty > 0; qty--) if (may(qty)) return qty;
  for (let qty = want + 1; over && qty <= o.qty; qty++) if (may(qty)) return qty;
  return 0;
}
function cheapest(s: WorldState, ch: Character, item: string, value = 1, anyway = false): Offer | undefined {
  let best: Offer | undefined; const there = new Map<string | undefined, number[]>();
  if (!s.rules.actions.take_offer.enabled) return undefined;
  // What they have paid for already costs nothing more.
  const mine = isNewLand(s) ? paidFor(s, ch, item) : undefined; if (mine) return { ...mine, unitPrice: 0 };
  for (const o of forSale(s, item))
    if (o.by !== ch.id && o.unitPrice <= ch.coins && (!best || o.unitPrice / value < best.unitPrice / value) && willing(s, ch, { type: 'take_offer', offerId: o.id, qty: 1 })) {
      if (!anyway && !isOpen(s, o, ch)) continue;
      // The way is the same to all that is in one shop.
      const one: Action = { type: 'take_offer', offerId: o.id, qty: 1 }, at = shopOf(s, o, ch)?.id, purses = there.get(at) ?? pursesThere(s, ch, one); there.set(at, purses); if (s.trueTerms ? anyLot(s, ch, o, purses) : mostOf(s, ch, 1, () => one, purses) > 0 && lawful(s, ch, o, 1, purses) > 0) best = o;
    }
  return best;
}
/** Everything of this that they could buy now, and for how much of their coins to each point of hunger it stills, with the way there and all the laws take. */
function meals(s: WorldState, ch: Character, item: string, feeds: number): { o: Offer; per: number }[] {
  if (!s.rules.actions.take_offer.enabled) return []; const mine = paidFor(s, ch, item); if (mine) return [{ o: { ...mine, unitPrice: 0 }, per: 0 }];
  return forSale(s, item).filter(o => o.by !== ch.id && o.unitPrice <= ch.coins && willing(s, ch, { type: 'take_offer', offerId: o.id, qty: 1 }) && isOpen(s, o, ch)).flatMap(o => {
    if (s.rules.actions.move.coins === 0 && plain(s, ch, { type: 'take_offer', offerId: o.id, qty: 1 })) return [{ o, per: o.unitPrice / feeds }];
    const n = cheapestLot(s, ch, o), left = n > 0 ? leftFor(s, ch, o, n) : null; return left === null ? [] : [{ o, per: (ch.coins - left) / (n * feeds) }];
  });
}
/** Whether they can pay what a law asks for it, and the way there. */
const affords = (s: WorldState, ch: Character, a: Action): boolean => willing(s, ch, a) && mostOf(s, ch, 1, () => a) > 0;
/** Some of what they have up for sale themselves, taken back. In towns of old they never thought of it. */
function takeBack(s: WorldState, ch: Character, item: string, want: number, under = Infinity): Action[] | null {
  if (!isNewLand(s)) return null;
  const o = Object.values(s.offers).find(x => x.by === ch.id && x.side === 'sell' && x.item === item && x.unitPrice <= under), n = !o ? 0 : s.trueTerms ? mostWith(s, ch, o, want) : Math.min(want, o.qty), a: Action | null = o && n > 0 ? { type: 'take_offer', offerId: o.id, qty: n } : null;
  return a && affords(s, ch, a) ? [a] : null;
}
/** As many as they want and can pay for, with the walk there and the fee. Their own come first, unless they ask more for them. */
function buy(s: WorldState, ch: Character, o: Offer, want: number): Action[] {
  const mine = takeBack(s, ch, o.item, want, o.unitPrice); if (mine) return mine;
  const some = (qty: number): Action => ({ type: 'take_offer', offerId: o.id, qty });
  if (s.trueTerms) return [some(mostWith(s, ch, o, want) || cheapestLot(s, ch, o) || 1)];
  const n = Math.max(1, mostOf(s, ch, Math.min(want, o.qty, o.unitPrice > 0 ? Math.floor(ch.coins / o.unitPrice) : want), some)); return [some(lawful(s, ch, o, n) || n)];
}

/** The same for what can wait: only out of what is left over once the builder is paid. */
function spend(s: WorldState, ch: Character, o: Offer, want: number): Action[] | null {
  const keep = owed(s, ch); if (keep === 0) return buy(s, ch, o, want);
  if (s.trueTerms) { const n = mostWith(s, ch, o, want, keep); return n > 0 ? buy(s, ch, o, n) : null; }
  const qty = within(s, ch, Math.min(want, o.qty), n => ({ type: 'take_offer', offerId: o.id, qty: n }), keep), n = qty > 0 ? lawful(s, ch, o, qty, undefined, false) : 0; return n > 0 ? buy(s, ch, o, n) : null;
}
/** The most that leaves this much, whatever the laws take for it and however they take it. One fewer may cost far less, where a levy begins at some price: so each is tried. */
function within(s: WorldState, ch: Character, want: number, some: (qty: number) => Action, keep: number): number {
  let qty = mostLeaving(s, ch, want, some, keep);
  while (qty > 0) { const left = coinsAfter(s, ch.id, some(qty)); if (left === undefined || (left !== null && left >= keep)) break; qty--; }
  return Math.max(0, qty);
}

/** One for now, if the builder can still be paid, and up to this many with those for later: for a third of what they have at most, and never down to their last coins. */
function provide(s: WorldState, ch: Character, o: Offer, most: number): Action[] | null {
  const debt = owed(s, ch), leave = Math.max(BROKE, Math.ceil((ch.coins - debt) * 2 / 3));
  if (s.trueTerms) { const n = mostWith(s, ch, o, most, debt + leave) || cheapestLot(s, ch, o, debt); return n > 0 ? buy(s, ch, o, n) : null; }
  return spend(s, ch, o, Math.max(1, within(s, ch, Math.min(most, o.qty), n => ({ type: 'take_offer', offerId: o.id, qty: n }), debt + leave)));
}
/** Hungry as they are, they eat of it before they think of buying anything else. */
const eats = (s: WorldState, ch: Character, o: Offer, got: Action[] | null): Action[] | null => { const eat: Action = { type: 'eat', item: o.item }; return got && s.soundPlans && willing(s, ch, eat) ? [...got, eat] : got; };
/** Something to eat. */
const dine = (s: WorldState, ch: Character, o: Offer): Action[] | null => eats(s, ch, o, (s.forLater ? provide : spend)(s, ch, o, OWN_FOOD));
const inBag = (s: WorldState, ch: Character): boolean => ch.items.some(i => (own(s.rules.items, i.item)?.feeds ?? 0) > 0);
function heal(s: WorldState, ch: Character): Action[] | null {
  const need = needsRemedy(s, ch); if (need === null) return null;
  const best = Object.entries(s.rules.items).filter(([i, d]) => d.heals >= need && holds(s, ch, i) > 0).sort((a, b) => b[1].heals - a[1].heals)[0];
  if (best) return [{ type: 'eat', item: best[0] }];
  // With an empty stomach and something in the bag there is no going anywhere first.
  if (starving(s, ch) && inBag(s, ch)) return null;
  const o = (own(s.rules.items, 'medicine')?.heals ?? 0) >= need && cheapest(s, ch, 'medicine');
  return o ? buy(s, ch, o, 1) : null;
}

/** Food for the hungry: what leaves the builder paid, wherever it is to be had. If nothing does, a single meal all the same; and more than one at once, where the law wants that, only for whoever starves. */
function inNeed(s: WorldState, ch: Character, offers: Offer[]): Action[] | null {
  for (const o of offers) { const got = dine(s, ch, o); if (got) return got; }
  const lots = offers.flatMap(o => { const one = leftFor(s, ch, o, 1), n = one !== null ? 1 : starving(s, ch) ? cheapestLot(s, ch, o) : 0; return n > 0 ? [{ o, n, left: leftFor(s, ch, o, n) ?? 0 }] : []; }).sort((a, b) => b.left - a.left);
  return lots[0] ? eats(s, ch, lots[0].o, buy(s, ch, lots[0].o, lots[0].n)) : null;
}
function feed(s: WorldState, ch: Character): Action[] | null {
  if (ch.needs.fed >= 50) return null;
  const foods = Object.entries(s.rules.items).filter(([, d]) => d.feeds > 0);
  // A proper dish they did not have last time comes first, then whatever feeds best. Whoever has plenty has only the best dishes, but not the same one twice running.
  const plenty = isNewLand(s) && ch.coins >= PLENTY, change = ([i, d]: typeof foods[number]): boolean => i !== ch.ate && d.feeds >= (plenty ? BEST : PROPER);
  foods.sort((a, b) => Number(change(b)) - Number(change(a)) || b[1].feeds - a[1].feeds);
  const carried = foods.find(([i]) => holds(s, ch, i) > 0);
  if (carried && (starving(s, ch) || (ch.ate && change(carried)))) return [{ type: 'eat', item: carried[0] }];
  // People with money to spare would rather buy a proper meal than live on what they gather.
  const fair = (o: Offer | undefined): boolean => !!o && o.unitPrice <= FAIR_FOOD * (own(s.rules.items, o.item)?.feeds ?? 0);
  const treat = ch.coins - owed(s, ch) >= COMFORTABLE && foods.filter(f => (f[1].feeds > (carried?.[1].feeds ?? 0) || change(f)) && !products(s, ch).includes(f[0]))
    .map(([i, d]) => (s.fullCost ? meals(s, ch, i, d.feeds).filter(x => x.per <= FAIR_FOOD).sort((a, b) => a.per - b.per)[0]?.o : cheapest(s, ch, i))).find(fair);
  const dish = treat && dine(s, ch, treat); if (dish) return dish;
  if (carried) return [{ type: 'eat', item: carried[0] }];
  const offers = s.trueLots ? foods.flatMap(([i, d]) => meals(s, ch, i, d.feeds)) : foods.flatMap(([i, d]) => { const o = cheapest(s, ch, i); return o ? [{ o, per: o.unitPrice / d.feeds }] : []; });
  offers.sort((a, b) => a.per - b.per);
  // One meal at any rate, and some for later if the builder is paid for.
  if (s.trueTerms) { const got = inNeed(s, ch, offers.map(x => x.o).filter(fair)); if (got) return got; }
  else if (offers[0] && fair(offers[0].o)) return dine(s, ch, offers[0].o) ?? eats(s, ch, offers[0].o, buy(s, ch, offers[0].o, 1));
  const wild = open(s, ch, n => (own(s.rules.items, own(s.rules.nodes, n.kind)?.item)?.feeds ?? 0) > 0);
  // Near their end nobody fills a basket first.
  if (wild) return gatherAt(wild, starving(s, ch) ? 1 : 3);
  if (s.trueTerms) return inNeed(s, ch, offers.map(x => x.o));
  return offers[0] ? dine(s, ch, offers[0].o) ?? eats(s, ch, offers[0].o, buy(s, ch, offers[0].o, 1)) : null;
}

/** With this much energy nobody goes to bed yet. */
const RESTED = 80;
function rest(s: WorldState, ch: Character): Action[] | null {
  if (ch.needs.energy >= 20 && !(isNight(s.tick) && ch.needs.energy < RESTED)) return null;
  return [{ type: 'sleep' }];
}

/** Work that can as well be done tomorrow. */
const canWait = (a: Action | undefined): boolean => a?.type === 'gather' || a?.type === 'craft';
/** Whether something to eat comes of it, as the rules are now. */
function isFood(s: WorldState, a: Action): boolean {
  const feeds = (item: string | undefined): boolean => (own(s.rules.items, item)?.feeds ?? 0) > 0;
  if (a.type === 'gather' && own(s.piles, a.targetId)) return s.piles[a.targetId]!.items.some(i => feeds(i.item));
  return feeds(a.type === 'gather' ? own(s.rules.nodes, own(s.nodes, a.targetId)?.kind)?.item : a.type === 'craft' ? own(s.rules.recipes, a.recipe)?.out : undefined);
}
/** At nightfall they finish the piece in hand, and leave the rest, or a way not yet gone, for the day. Otherwise they would work half the night and sleep half the day. Whoever has to find something to eat first does. */
export function stopForTonight(s: WorldState, ch: Character): void {
  if (!s.byDaylight || ch.driver !== 'routine' || ch.status !== 'awake' || !isNight(s.tick) || ch.needs.energy >= RESTED) return;
  const next = ch.current ? (ch.current.phase === 'walking' ? ch.current.action : undefined) : ch.plan[0]; if (!canWait(next) || (ch.needs.fed < 50 && !inBag(s, ch) && isFood(s, next!))) return;
  ch.current = null; ch.plan = [];
}

/** Whoever rests in the open when it begins to rain, or walked into it, goes in. Looked at now and then. */
export function comeIn(s: WorldState, ch: Character): void {
  const a = ch.current?.phase === 'doing' ? ch.current.action : undefined;
  if (!dryHomes(s) || ch.driver !== 'routine' || ch.status !== 'awake' || a?.type !== 'wait' || a.shopId || s.tick % 25 || !isWet(s) || shelterOf(s, ch)) return;
  const waits = Object.values(s.proposals).some(p => p.from === ch.id || p.to === ch.id), dry = waits ? dryInCall(s, ch) : shelter(s, ch);
  if (dry && dry[0]!.type === 'move' && willing(s, ch, dry[0]!)) { ch.current = null; ch.plan = dry; }
}

const jobOf = (ch: Character): Job => own(JOBS, ch.job) ?? {};
/** The tool this job cannot be done without. */
const jobTool = (s: WorldState, ch: Character): string | null => jobOf(ch).hunt ? HANDY : jobOf(ch).gather?.map(k => own(s.rules.nodes, k)?.tool).find(t => t) ?? null;

function equip(s: WorldState, ch: Character): Action[] | null {
  const tool = jobTool(s, ch), handy = !tool && jobOf(ch).gather !== undefined && !jobOf(ch).craft && ch.coins - owed(s, ch) >= COMFORTABLE;
  if ((!tool && !handy) || holds(s, ch, tool ?? HANDY) > 0) return null;
  const o = cheapest(s, ch, tool ?? HANDY);
  return !o ? null : tool ? buy(s, ch, o, 1) : o.unitPrice <= HANDY_WORTH ? spend(s, ch, o, 1) : null;
}

/** What this job makes, in the order it is worth making. */
const products = (s: WorldState, ch: Character): string[] => {
  const j = jobOf(ch);
  return [
    ...(j.gather ?? []).flatMap(k => own(s.rules.nodes, k)?.item ?? []),
    ...new Set((j.craft ?? []).flatMap(r => own(s.rules.recipes, r)?.out ?? [])),
    ...(j.hunt ? new Set(Object.values(s.rules.species).flatMap(k => (k.fierce ? k.drops : []))) : []),
  ];
};
function keep(s: WorldState, ch: Character, item: string): number {
  if (item === jobTool(s, ch)) return 1;
  return item === FUEL && isNewLand(s) ? 1 : reserve(s, ch.job, item);
}
const listed = (s: WorldState, ch: Character, item: string): number =>
  forSale(s, item).reduce((n, o) => (o.by === ch.id ? n + o.qty : n), 0);

function sell(s: WorldState, ch: Character): Action[] | null {
  if (isNewLand(s) && !shopFor(s, ch)) return null;
  const b = isNewLand(s) ? siteOf(s, ch) : undefined, wanted = b?.ownerId === ch.id ? missing(s, b) : [];
  for (const item of products(s, ch)) {
    // Their own building comes first.
    const spare = holds(s, ch, item) - keep(s, ch, item) - (wanted.find(([i]) => i === item)?.[1] ?? 0);
    if (spare <= (own(SLOW, item) ? 0 : SPARE_TO_SELL) || listed(s, ch, item) > 0) continue;
    const qty = loadOf(s, ch, item, spare); if (qty > 0) return [{ type: 'post_offer', side: 'sell', item, qty, unitPrice: askingPrice(ch, item) }];
  }
  return (s.smallLots && ch.coins < BROKE ? sellFew(s, ch, wanted) : null) ?? sellOld(s, ch);
}
/** Whoever has taken up another trade has no more use for what is left of the old one. What the new trade is made of they keep, and what they would only have to buy again. */
function sellOld(s: WorldState, ch: Character): Action[] | null {
  if (!s.clearOut || !ch.late) return null;
  const mine = new Set([...products(s, ch), ...(jobOf(ch).craft ?? []).flatMap(r => Object.keys(own(s.rules.recipes, r)?.in ?? {}))]);
  for (const item of new Set(ch.items.map(i => i.item))) {
    if (mine.has(item) || listed(s, ch, item) > 0) continue;
    const slow = own(SLOW, item) !== undefined, spare = Math.min(spareOf(s, ch, item), holds(s, ch, item) - Math.max(aimFor(s, ch, item), slow ? 1 : 0));
    if (spare <= (slow ? 0 : SPARE_TO_SELL)) continue;
    const qty = loadOf(s, ch, item, spare); if (qty > 0) return [{ type: 'post_offer', side: 'sell', item, qty, unitPrice: askingPrice(ch, item) }];
  }
  return null;
}
/** With next to no coins nobody can buy what a full load is made of: the dearest of what they have made goes to market now. They keep enough to eat, whatever it is. What only has to be gathered takes no coins, so there they go on until it is a load. */
function sellFew(s: WorldState, ch: Character, wanted: [string, number][]): Action[] | null {
  const feeds = (item: string): boolean => (own(s.rules.items, item)?.feeds ?? 0) > 0, food = [...new Set(ch.items.map(i => i.item))].reduce((n, i) => n + (feeds(i) ? holds(s, ch, i) : 0), 0);
  for (const item of [...new Set((jobOf(ch).craft ?? []).flatMap(r => own(s.rules.recipes, r)?.out ?? []))].sort((a, b) => askingPrice(ch, b) - askingPrice(ch, a))) {
    const has = holds(s, ch, item), kept = feeds(item) ? Math.max(0, OWN_FOOD - (food - has)) : keep(s, ch, item), spare = has - kept - (wanted.find(([i]) => i === item)?.[1] ?? 0);
    if (spare < FEW || listed(s, ch, item) > 0) continue;
    const lot = lotOf(s, ch, { type: 'post_offer', side: 'sell', item, qty: spare, unitPrice: askingPrice(ch, item) }, FEW); if (lot) return [lot];
  }
  return null;
}

/** The recipe to work on next: whichever product is shortest in stock. */
function nextRecipe(s: WorldState, ch: Character): string | undefined {
  const stock = (r: string): number => { const out = s.rules.recipes[r]!.out; return (holds(s, ch, out) + listed(s, ch, out)) / aim(s, ch, out); };
  return (jobOf(ch).craft ?? []).filter(r => own(s.rules.recipes, r) && stock(r) < 1).sort((a, b) => stock(a) - stock(b))[0];
}

type Recipe = WorldState['rules']['recipes'][string];
/** What all of it would cost together has to leave something to live on. What they carry was paid for too. */
const pays = (s: WorldState, ch: Character, r: Recipe): boolean => Object.entries(r.in).reduce((sum, [item, n]) => sum + n * (cheapest(s, ch, item, 1, true)?.unitPrice ?? own(FIRST_PRICE, item) ?? 0), 0) * MARGIN <= askingPrice(ch, r.out) * r.qty;
/** Whether the same goods make something better, which they could do right now. Flour bought for pies went into bread that sold for less than the flour. */
const spoils = (s: WorldState, ch: Character, r: Recipe): boolean => isNewLand(s) && !pays(s, ch, r) && (jobOf(ch).craft ?? []).some(k => { const x = own(s.rules.recipes, k); return !!x && x !== r && Object.keys(x.in).some(i => own(r.in, i)) && holds(s, ch, x.out) + listed(s, ch, x.out) < aim(s, ch, x.out) && Object.entries(x.in).every(([i, n]) => toUse(s, ch, i) >= n) && pays(s, ch, x); });

/** With an empty purse nobody buys what goes into their work. What grows, swims or lies about they fetch, for the next few pieces. */
function supply(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s) || ch.coins >= COMFORTABLE || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  for (const name of jobOf(ch).craft ?? []) {
    const r = own(s.rules.recipes, name); if (!r || (r.building && !Object.values(s.buildings).some(b => b.kind === r.building && usable(s, b) && mayUse(s, ch.id, b.id))) || holds(s, ch, r.out) + listed(s, ch, r.out) >= aim(s, ch, r.out)) continue;
    // What can only be bought has to be there first, or the rest is fetched for nothing.
    const grows = (i: string): boolean => Object.values(s.rules.nodes).some(n => n.item === i && (n.tool === null || holds(s, ch, n.tool) > 0)), lacks = Object.entries(r.in).filter(([i, n]) => toUse(s, ch, i) < n);
    if (lacks.length === 0 || lacks.some(([i, n]) => !grows(i) && (cheapest(s, ch, i)?.unitPrice ?? Infinity) * n > ch.coins)) continue;
    for (const [i, n] of lacks) { const at = grows(i) ? open(s, ch, x => own(s.rules.nodes, x.kind)?.item === i && x.amount >= SPARED && !spokenFor(s, ch, x)) : undefined; if (at) return gatherAt(at, Math.min(4, n * 2)); }
  }
  return null;
}

function restock(s: WorldState, ch: Character): Action[] | null {
  for (const name of jobOf(ch).craft ?? []) {
    const r = own(s.rules.recipes, name);
    if (!r || (holds(s, ch, r.out) + listed(s, ch, r.out)) >= aim(s, ch, r.out)) continue;
    if (r.building && isNewLand(s) && !has(s, r.building)) continue;
    if (!pays(s, ch, r)) continue;
    // Half of what a dish needs is no use while nobody sells the other half.
    if (Object.entries(r.in).some(([item, n]) => holds(s, ch, item) < n && !products(s, ch).includes(item) && !cheapest(s, ch, item))) continue;
    for (const [item, n] of Object.entries(r.in)) {
      if (holds(s, ch, item) >= n || products(s, ch).includes(item)) continue;
      const o = cheapest(s, ch, item);
      // For no more than there is still room for.
      const get = s.trueLots ? spend : buy, got = o && get(s, ch, o, isNewLand(s) ? Math.min(BATCH, Math.ceil((aim(s, ch, r.out) - holds(s, ch, r.out) - listed(s, ch, r.out)) / r.qty)) * n - holds(s, ch, item) : BATCH * n);
      // Not with what the builder is owed.
      if (got) return got;
    }
  }
  return null;
}

/** An owner mends what has come down to this. */
const SHABBY = 75;
function repair(s: WorldState, ch: Character): Action[] | null {
  const b = Object.values(s.buildings).find(x => x.ownerId === ch.id && !x.site && x.condition < SHABBY);
  if (!b) return null;
  const fit = mendsWith(s, b);
  if (fit.some(i => holds(s, ch, i) > 0)) return [{ type: 'build', repairId: b.id }];
  const o = fit.flatMap(i => cheapest(s, ch, i) ?? []).sort((x, y) => x.unitPrice - y.unitPrice)[0];
  return o ? buy(s, ch, o, 2) : null;
}

/** Their own plot: dug, sown, and cut when it is ripe. */
const RIPE = 4, LOAVES = 3;
function tend(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s)) return null;
  const seed = holds(s, ch, 'grain'); let ripe: ResourceNode | undefined;
  for (const id in s.nodes) {
    const n = s.nodes[id]!; if (n.ownerId !== ch.id) continue;
    if (n.tilled === 'grass' || (n.tilled === 'dug' && seed > 0)) { const a: Action = { type: 'gather', targetId: id }; if (willing(s, ch, a)) return [a]; }
    if (!n.tilled && n.amount >= RIPE) ripe = n;
  }
  // What lies unsold is as good as what stands in the field.
  const unsold = s.minds && ripe && seed < RIPE && listed(s, ch, 'grain') >= RIPE ? takeBack(s, ch, 'grain', RIPE - seed) : null; if (unsold?.every(a => willing(s, ch, a))) return unsold;
  if (ripe && seed < RIPE && willing(s, ch, { type: 'gather', targetId: ripe.id })) return gatherAt(ripe, RIPE);
  // Bread over one's own fire, while nobody bakes.
  const bake: Action = { type: 'craft', recipe: 'bread_by_hand', targetId: null };
  return seed >= 3 && Object.entries(own(s.rules.recipes, 'bread_by_hand')?.in ?? {}).every(([i, n]) => holds(s, ch, i) >= n) && holds(s, ch, 'bread') < LOAVES && !cheapest(s, ch, 'bread', 1, true) && (!s.homeFires || affords(s, ch, bake)) ? [bake] : null;
}

/** Room around whatever is built, and how far from home people look for a place. */
const ROOM = 2, FAR = 16, /** Where the ground is planned there is room to walk between the houses, and to see each of them. */ ROOMY = 3;
export function placeFor(s: WorldState, ch: Character, kind: string, central = isShared(kind)): Pos | undefined {
  const d = s.rules.buildings[kind]!, homes = Object.values(s.characters).flatMap(c => own(s.buildings, c.homeId) ?? []), home = own(s.buildings, ch.homeId);
  const mean = (f: (b: Building) => number): number => Math.round(homes.reduce((n, b) => n + f(b), 0) / Math.max(1, homes.length));
  // Whether it lies too far off for their coins is quick to tell. Whether it would block a way is not, so that is asked last.
  const fits = (at: Pos): boolean => { const a: Action = { type: 'build', kind, at, why: '-' }; return !beyond(s, ch, a) && actionError(s, ch.id, a) === null; };
  // What everyone uses goes in the middle of them all.
  const from = central || !home ? { x: mean(b => b.pos.x), y: mean(b => b.pos.y) } : home.pos;
  const meant = useFor(kind), area = meant && s.plan?.areas[meant];
  const plots: Rect[] = Object.values(s.nodes).filter(n => n.kind === 'field').map(n => ({ x: n.pos.x - 2, y: n.pos.y, w: 5, h: 2 })), by = (r: Rect, at: Pos): boolean => at.x < r.x + r.w + ROOM && r.x < at.x + d.w + ROOM && at.y < r.y + r.h + ROOM && r.y < at.y + d.h + ROOM;
  // Where ground is set aside for it they build there, as near as may be. If that is full, anywhere else that is free.
  if (area) {
    const spots: Pos[] = [];
    for (let y = area.y; y + d.h <= area.y + area.h; y++) for (let x = area.x; x + d.w <= area.x + area.w; x++) spots.push({ x, y });
    const all = Object.values(s.buildings).map(b => footprint(s.rules, b)), mid = central ? { x: area.x + area.w / 2, y: area.y + area.h / 2 } : from, off = (p: Pos): number => Math.max(Math.abs(p.x - mid.x), Math.abs(p.y - mid.y));
    for (const at of spots.sort((a, b) => off(a) - off(b))) if (!all.some(r => at.x < r.x + r.w + ROOMY && r.x < at.x + d.w + ROOMY && at.y < r.y + r.h + ROOMY + 1 && r.y < at.y + d.h + ROOMY + 1) && !plots.some(r => by(r, at)) && fits(at)) return at;
  }
  const built = Object.values(s.buildings).map(b => footprint(s.rules, b)), taken: Rect[] = [...built, ...plots];
  const near = taken.filter(r => Math.abs(r.x - from.x) < FAR + 12 && Math.abs(r.y - from.y) < FAR + 12);
  // Before a door they leave as much room as where the ground is planned, or no house could be seen for the next. Only if there is no such place do they build closer.
  for (const front of [ROOMY + 1, ROOM]) for (let far = 0; far <= FAR; far++) for (let y = -far; y <= far; y++) for (let x = -far; x <= far; x += Math.abs(y) === far ? 1 : Math.max(1, 2 * far)) {
    const at = { x: from.x + x, y: from.y + y };
    if (near.some(r => by(r, at))) continue;
    if (front > ROOM && built.some(r => at.x < r.x + r.w && r.x < at.x + d.w && at.y < r.y + r.h + front && r.y < at.y + d.h + front)) continue;
    if (meantFor(s, kind, { ...at, w: d.w, h: d.h })) continue;
    if (fits(at)) return at;
  }
  return undefined;
}

/** Whom they would have decide for the town: a friend, or else whoever has shown the most. Without a reason, nobody. */
const TRUSTED = 5;
function choose(s: WorldState, ch: Character): Action[] | null {
  // Whoever lives where homes may no longer be built says so, once.
  const on = homeOn(s, ch);
  if (on && !s.plan!.areas[on]!.against.includes(ch.id) && !officeWith(s, ch.id, 'plan')) return [{ type: 'petition', area: on, stance: 'against', text: 'My home stands there, and I could never build it again.' }];
  for (const k in s.offices) {
    const o = s.offices[k]!, r = own(s.rules.offices, k);
    if (r?.chosenBy !== 'vote' || !choosing(s, o) || own(o.votes, ch.id)) continue;
    const others = Object.values(s.characters).filter(c => c !== ch && !c.lodged), liking = (c: Character): number => own(ch.relationships, c.id) ?? 0, built = (c: Character): number => c.built ?? 0;
    const friend = [...others].sort((a, b) => liking(b) - liking(a))[0], builder = [...others].sort((a, b) => built(b) - built(a))[0];
    const [whom, text] = friend && liking(friend) >= TRUSTED ? [friend, `I trust ${friend.name}.`] : builder && built(builder) > 0 ? [builder, `${builder.name} has built more of this town than anyone.`] : [null, ''];
    if (whom) return [{ type: 'petition', officeId: k, choiceId: whom.id, text }];
  }
  return null;
}
/** What somebody who decides for the town could have begun for everyone now: something many lack and nobody has begun. */
export function townPlan(s: WorldState, ch: Character): Extract<Action, { town?: true }> | null {
  if (!isNewLand(s) || !officeWith(s, ch.id, 'build') || townSite(s)) return null;
  for (const kind in s.rules.buildings) {
    if (kind === 'house' || kind === 'hut') continue;
    const why = causeFor(s, ch, kind), at = why && placeFor(s, ch, kind, true);
    if (why && at) return { type: 'build', kind, at, why, town: true };
  }
  return null;
}
function lead(s: WorldState, ch: Character): Action[] | null {
  const a = townPlan(s, ch); if (a) return [a];
  const m = nextArea(s, ch), road = m ? null : nextRoad(s, ch); if (road) return [{ type: 'build', roadTo: road.to, why: road.why }]; if (!m) return null;
  const short = STAKES - holds(s, ch, 'wood');
  if (short <= 0) return [{ type: 'build', area: m.use, at: { x: m.x, y: m.y }, w: m.w, h: m.h, why: m.why }];
  const n = open(s, ch, x => own(s.rules.nodes, x.kind)?.item === 'wood');
  return n ? gatherAt(n, short) : null;
}

/** What the steps still to come on their own building will cost them, if somebody else has to do them. */
const owed = (s: WorldState, ch: Character): number => {
  if (isBuilder(ch)) return 0;
  const b = Object.values(s.buildings).find(x => x.site && x.ownerId === ch.id && !forAll(x)); return b ? fee(s) * (SITE_STEPS - b.site!.step) : 0;
};
/** Rather than build another beside it: half of what they have, for a place that its owner no longer uses, or the least that would do. */
function askFor(s: WorldState, ch: Character, kind: string): Action | null {
  for (const b of idleRooms(s, ch, kind)) {
    if (s.characters[b.ownerId!]!.status !== 'awake') continue;
    const some = (coins: number): Action => ({ type: 'trade', buildingId: b.id, coins }), least = leastFor(s, b), half = Math.floor(ch.coins / 2), gain = (coins: number): number | null => gainAt(s, ch.id, b.ownerId!, b.id, coins);
    // What the laws take from the owner for it comes on top, or they would be a fool to say yes.
    const first = Math.min(ch.coins, Math.max(least, half)), left = gain(first); if (left === null) continue;
    const coins = within(s, ch, Math.min(worthOf(s, b), Math.max(least + first - left, half)), some, 1); if (coins >= least && (gain(coins) ?? 0) >= least && willing(s, ch, some(coins))) return some(coins);
  }
  return null;
}
/** Somebody offers coins for a place they have no more use for. What the sale itself costs comes off, and has to be paid first. */
function letGo(s: WorldState, ch: Character): Action[] | null {
  const all = Object.values(s.proposals).flatMap(p => { const b = p.to === ch.id ? own(s.buildings, p.place ?? null) : undefined, gain = b && b.ownerId === ch.id && isIdle(s, b) ? gainFrom(s, p) : null; return gain !== null && gain >= leastFor(s, b!) ? [{ p, gain }] : []; }).sort((a, b) => b.gain - a.gain);
  return all[0] ? [{ type: 'trade', accept: all[0].p.id, atLeast: all[0].gain }] : null;
}
/** So little, and with nothing to do, that they ask others for work; and how far they go for that. */
const NEEDY = 30, ASKING = 30;
/** Nobody helps them yet, neither at it nor promised. */
const helped = (s: WorldState, ch: Character): boolean => Object.values(s.proposals).some(p => p.kind === 'work' && p.to === ch.id && p.coins > 0);
/** Somebody with little asks the best payer among those who have plenty, and something for them to do. */
function askWork(s: WorldState, ch: Character): Action[] | null {
  const h = hourOf(s.tick); if (!isNewLand(s) || ch.coins >= MODEST || h < 6 || h >= DUSK || (ch.illUntil ?? ch.hurtUntil) !== undefined || Object.values(s.proposals).some(p => p.kind === 'work' && p.from === ch.id)) return null;
  let best: Action | undefined, most = 0;
  for (const c of Object.values(s.characters)) {
    if (c === ch || c.coins < NEEDY || c.status !== 'awake' || c.lodged || distance(ch.pos, tile(c.pos)) > ASKING || Object.values(s.proposals).some(p => p.kind === 'work' && p.to === c.id)) continue;
    // Behind a counter anybody of modest means will stand, and it is paid for out of what is sold. Other work is for those with next to nothing, from those with plenty.
    if ((ch.coins >= NEEDY || c.coins < MODEST) && (!needsSeller(s, c, ch.pos) || shopFor(s, ch)?.ownerId === ch.id)) continue;
    const wage = wageFor(s, c, ch.pos), a: Action | null = wage === null ? null : { type: 'work_for', employerId: c.id, wage }; if (a && wage! > most && willing(s, ch, a)) { best = a; most = wage!; }
  }
  return best ? [best] : null;
}
/** Somebody asks for work: gladly, if they have plenty, and what is asked is no more than fair. */
function takeOn(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s) || ch.coins < NEEDY) return null; const asked = Object.values(s.proposals).filter(p => p.kind === 'work' && p.to === ch.id && p.coins === 0); if (asked.length === 0 || helped(s, ch)) return null;
  const p = asked.filter(x => { const from = own(s.characters, x.from), wage = from && from.status === 'awake' ? wageFor(s, ch, from.pos) : null; return wage !== null && sameWork(s, x, from!.pos) && x.want.coins <= wage && (ch.coins >= MODEST || needsSeller(s, ch, from!.pos)); }).sort((a, b) => a.want.coins - b.want.coins)[0];
  return p ? [{ type: 'trade', accept: p.id }] : null;
}
/** Building: only ever for a reason, with what they have or can buy, and with a builder where they do not know how. */
function raise(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s)) return null;
  if (isBuilder(ch)) for (const id in s.buildings) { const b = s.buildings[id]!; if (b.site?.builder === ch.id && ready(s, b) && canWorkOn(s, b, ch)) return [{ type: 'build', siteId: id }]; }
  const b = siteOf(s, ch);
  if (!b) {
    if (Object.values(s.proposals).some(p => p.place && p.from === ch.id)) return null;
    const r = reasonToBuild(s, ch), offer = r && askFor(s, ch, r.kind); if (offer) return [offer];
    const at = r && placeFor(s, ch, r.kind);
    return r && at ? [{ type: 'build', kind: r.kind, at, why: r.why }] : null;
  }
  if (canWorkOn(s, b, ch)) return [{ type: 'build', siteId: b.id }];
  const lacks = missing(s, b);
  if (lacks.length === 0) {
    const asked = builderOf(s, b);
    if (!asked) { const who = nearest(ch, Object.values(s.characters).filter(c => c !== ch && isBuilder(c) && c.status === 'awake')); return who ? [{ type: 'build', siteId: b.id, inviteId: who.id }] : null; }
    // Beside the builder, to lend a hand and to learn how it is done.
    const r = footprint(s.rules, b), at = distance(asked.pos, r) <= 4 && asked.status === 'awake' ? beside(s, r) : undefined;
    return !at ? null : distance(ch.pos, r) <= 2 ? [{ type: 'wait', ticks: 200 }] : [{ type: 'move', to: at }, { type: 'wait', ticks: 200 }];
  }
  for (const [item, n] of b.ownerId === ch.id ? lacks : []) { const back = takeBack(s, ch, item, n); if (back) return back; }
  for (const [item, n] of lacks) {
    const o = cheapest(s, ch, item), got = o && o.unitPrice <= PLANK_WORTH && ch.coins > COMFORTABLE / 2 ? spend(s, ch, o, n) : null; if (got) return got;
  }
  return null;
}
/** Their builder waits to be paid and they cannot: what they carry from outside their own trade and do not need goes on sale, if it is only one. */
function cashIn(s: WorldState, ch: Character): Action[] | null {
  const b = isNewLand(s) && has(s, 'market') ? siteOf(s, ch) : undefined, asked = b && builderOf(s, b)?.id;
  if (!b || b.ownerId !== ch.id || forAll(b) || !asked || asked === ch.id || ch.coins >= fee(s) || missing(s, b).length > 0) return null;
  for (const item of new Set(ch.items.map(k => k.item))) {
    if (products(s, ch).includes(item)) continue;
    const spare = holds(s, ch, item) - (item === HANDY ? 1 : keep(s, ch, item));
    const lot = spare > 0 && listed(s, ch, item) === 0 ? lotOf(s, ch, { type: 'post_offer', side: 'sell', item, qty: spare, unitPrice: Math.max(1, Math.round(recentPrice(s, item) ?? askingPrice(ch, item))) }) : null; if (lot) return [lot];
  }
  return null;
}
/** Whatever the building still lacks and nobody sells: fetched, or made by hand. */
function prepare(s: WorldState, ch: Character): Action[] | null {
  const b = isNewLand(s) ? siteOf(s, ch) : undefined;
  return b?.site ? fetch(s, ch, missing(s, b)) : null;
}
/** Others are on their way to take all that is left there. */
const spokenFor = (s: WorldState, ch: Character, n: ResourceNode): boolean => {
  let left = n.amount; const takes = (a: Action | undefined): void => { if (a?.type === 'gather' && a.targetId === n.id) left--; };
  for (const id in s.characters) { const c = s.characters[id]!; if (c !== ch) { takes(c.current?.action); c.plan.forEach(takes); } }
  return left <= 0;
};
/** Where no rock has any stone to spare, it is broken out of a vein of ore. */
function quarry(s: WorldState, ch: Character, item: string, times: number, where: (n: ResourceNode) => boolean = () => true): Action[] | null {
  if (!s.quarries || item !== STONE) return null;
  const n = open(s, ch, x => x.kind === VEIN && x.amount >= SPARED && where(x) && !spokenFor(s, ch, x)); return n ? gatherAt(n, times).map(a => ({ ...a, stone: true }) as Action) : null;
}
/** One step towards having these: a tool first, then the wood or stone, then planks. */
function fetch(s: WorldState, ch: Character, lacks: [string, number][], where: (n: ResourceNode) => boolean = () => true, most = 4): Action[] | null {
  /** Made if they have what it takes by the laws in force, or else the first thing it lacks is fetched. */
  const make = (recipe: string, targetId: Id | null, times: number): Action[] | null => {
    const r = own(s.rules.recipes, recipe); if (!r) return null;
    const short = Object.entries(r.in).find(([i, n]) => toUse(s, ch, i) < n);
    return short ? seek(short[0], times === 1 ? short[1] - toUse(s, ch, short[0]) : times) : [{ type: 'craft', recipe, targetId }];
  };
  const seek = (item: string, times: number): Action[] | null => { const n = open(s, ch, x => own(s.rules.nodes, x.kind)?.item === item && where(x) && !spokenFor(s, ch, x)); return n ? gatherAt(n, times) : quarry(s, ch, item, times, where); };
  // First a tool: one piece of wood, one stone, and patience.
  if (holds(s, ch, HANDY) === 0) {
    const o = holds(s, ch, STONE) === 0 && ch.coins >= BROKE ? cheapest(s, ch, STONE) : undefined, tool = (o && o.unitPrice <= fairPrice(STONE) ? spend(s, ch, o, 1) : null) ?? make('tool_by_hand', null, 1);
    // A beast may lie by the rocks for days. Much can be done without one.
    if (tool) return tool;
  }
  for (const [item] of lacks) {
    const shop = item === 'plank' ? Object.values(s.buildings).find(x => x.kind === 'workshop' && usable(s, x) && mayUse(s, ch.id, x.id)) : undefined;
    const next = item !== 'plank' ? seek(item, most) : shop ? make('plank', shop.id, 4) : make('plank_by_hand', null, 4);
    if (next) return next;
  }
  return null;
}

/** Wood for the fire at home, seen to in good time: bought if it is cheap, or else fetched, though not from among the beasts. */
const NOON = 12, LATE = 17, LOGS = 3, /** What a warm night is worth: this much to anybody, and more to those with a full purse. */ LOG_WORTH = 6, OF_PURSE = 0.1;
/** What of this may go into something else: late in the day the last log is for tonight, as there is no time to get another. */
const toUse = (s: WorldState, ch: Character, item: string): number => {
  const h = hourOf(s.tick), n = holds(s, ch, item);
  return item === FUEL && isNewLand(s) && ch.homeId !== null && (h >= LATE || h < 5) ? Math.max(0, n - 1) : n;
};
function firewood(s: WorldState, ch: Character): Action[] | null {
  const h = hourOf(s.tick); if (h < NOON || h >= 21 || !lacksFuel(s, ch)) return null;
  const o = ch.coins >= BROKE ? cheapest(s, ch, FUEL) : undefined;
  const got = o && o.unitPrice <= Math.max(LOG_WORTH, ch.coins * OF_PURSE) ? (s.logByLog ? provide : spend)(s, ch, o, o.unitPrice <= LOG_WORTH && !products(s, ch).includes(FUEL) ? LOGS : 1) : null; if (got) return got;
  // Who sells wood for a living would only put the rest up again.
  const back = takeBack(s, ch, FUEL, products(s, ch).includes(FUEL) ? 1 : LOGS); if (back) return back;
  const n = (ch.illUntil ?? ch.hurtUntil) === undefined ? open(s, ch, x => own(s.rules.nodes, x.kind)?.item === FUEL && nearHouses(s, x.pos) && !spokenFor(s, ch, x)) : undefined;
  return n ? gatherAt(n, LOGS) : null;
}
/** What they lack for it, of all that they can use. */
const wishLacks = (s: WorldState, ch: Character, w: NonNullable<ReturnType<typeof homeWish>>): [string, number][] => (w.stage ? stageLacks(w.stage, i => toUse(s, ch, i)) : lacking(s, w.b, i => toUse(s, ch, i)));
/** Whoever has plenty makes their home nicer, once their own work has its tools. */
function furnish(s: WorldState, ch: Character): Action[] | null {
  const wish = homeWish(s, ch), home = wish?.b, lacks = wish ? wishLacks(s, ch, wish) : [], plenty = wish?.stage ? BUILDS_ON : PLENTY;
  if (!home || ch.coins < plenty && lacks.length > 0) return null;
  if (lacks.length === 0) return ch.coins >= plenty - 50 ? [wish.action] : null;
  if (ch.coins - owed(s, ch) < plenty) return null;
  for (const [item, n] of lacks) { const o = cheapest(s, ch, item), got = o && o.unitPrice <= (item === 'plank' ? PLANK_WORTH : fairPrice(item)) ? spend(s, ch, o, n) : null; if (got) return got; }
  return null;
}

/** Whoever has the time but not the coins makes their home nicer with their own hands: a bare one is cold, and nobody sleeps well there. Not worth a walk among the beasts, though. */
const DUSK = 18, /** What is left of a tree by the houses is for the fires. */ SPARED = 4;
function improve(s: WorldState, ch: Character): Action[] | null {
  const wish = isNewLand(s) && !siteOf(s, ch) ? homeWish(s, ch) : undefined, h = hourOf(s.tick);
  if (!wish || h >= DUSK || h < 5 || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  const lacks = wishLacks(s, ch, wish);
  return lacks.length === 0 ? [wish.action] : fetch(s, ch, lacks, n => n.amount >= SPARED && nearHouses(s, n.pos));
}

const DETOUR = 60;
/** From so far off a beast is seen by whoever looks for a place to work. Those who had just fled from one used to go to work seven tiles from the next. */
const IN_SIGHT = 16, CLOSER = 11;
/** So little food in them that there is no time left to look further. */
const starving = (s: WorldState, ch: Character): boolean => isNewLand(s) && ch.needs.fed < 10;
function open(s: WorldState, ch: Character, want: string | ((n: ResourceNode) => boolean)): ResourceNode | undefined {
  // Whoever is starving takes the nearest that is safe: among the houses no beast comes after them, and elsewhere none may be right beside it.
  if (starving(s, ch)) return openAt(s, ch, n => (typeof want === 'string' ? n.kind === want : want(n)) && (nearHouses(s, n.pos) || !beastBy(s, n.pos)), 0);
  // Where every place has a beast in sight, one that is a little nearer has to do.
  return isNewLand(s) ? openAt(s, ch, want, IN_SIGHT) ?? openAt(s, ch, want, CLOSER) : openAt(s, ch, want, 0);
}
function openAt(s: WorldState, ch: Character, want: string | ((n: ResourceNode) => boolean), off: number): ResourceNode | undefined {
  let best: ResourceNode | undefined, d = Infinity;
  for (const id in s.nodes) {
    const n = s.nodes[id]!;
    if (typeof want === 'string' && n.kind !== want) continue;
    const e = Math.abs(n.pos.x - ch.pos.x) + Math.abs(n.pos.y - ch.pos.y);
    // Rather a longer walk than work beside a beast.
    if (off > 0 && e < d && n.amount > 0 && beastBy(s, n.pos, off)) continue;
    if (e < d && n.amount > 0 && (typeof want === 'string' || want(n)) && mayUse(s, ch.id, n.id) && willing(s, ch, { type: 'gather', targetId: n.id })) { best = n; d = e; }
  }
  return best;
}
const gatherAt = (n: ResourceNode, times: number): Action[] =>
  Array.from({ length: Math.min(times, n.amount) }, () => ({ type: 'gather', targetId: n.id }));

/** Beasts are hunted one at a time, by someone sound and with a tool, and only while the meat still sells. */
function chase(s: WorldState, ch: Character): Action[] | null {
  if (!jobOf(ch).hunt || ch.hurtUntil !== undefined || ch.needs.health < FIT || holds(s, ch, HANDY) === 0) return null;
  if (products(s, ch).every(i => holds(s, ch, i) + listed(s, ch, i) >= Math.max(ENOUGH_STOCK, aim(s, ch, i)))) return null;
  const a = nearest(ch, Object.values(s.creatures).filter(x => x.ownerId === null && fierceness(s, x) > 0 && willing(s, ch, { type: 'hunt', targetId: x.id })));
  return a ? [{ type: 'hunt', targetId: a.id }] : null;
}

/** Somebody without a shop of their own keeps the common stall for a while: to sell what they left there, or for a share in what others did. */
const SHIFT = 1200;
function keepStall(s: WorldState, ch: Character): Action[] | null {
  const b = !isWet(s) && (ch.illUntil ?? ch.hurtUntil) === undefined ? unkept(s, ch) : undefined;
  if (!b || shopFor(s, ch) !== b || (ch.coins >= MODEST && !Object.values(s.offers).some(o => o.by === ch.id && o.side === 'sell'))) return null;
  return [{ type: 'wait', ticks: SHIFT, shopId: b.id }];
}

/** For whoever is free and does not live by habit: the stall, if they have something for sale there, nobody else is at it, and they are fit for a shift and can pay for the walk. */
export function stallTurn(s: WorldState, ch: Character): Action | null {
  if (ch.status !== 'awake' || ch.needs.fed < 35 || ch.needs.energy < 30 || ch.needs.health < FIT || !Object.values(s.offers).some(o => o.by === ch.id && o.side === 'sell')) return null;
  const a = keepStall(s, ch)?.[0]; return a && !beyond(s, ch, a) && willing(s, ch, a) && actionError(s, ch.id, a) === null && mayGo(s, ch, a) ? a : null;
}

/** Whether somebody can sit down here: in nobody's way, in no garden and no doorway, and not on the places of those who listen. */
const mayRest = (s: WorldState, ch: Character): boolean => stepAside(s, ch) === undefined && !atEmptyDoor(s, ch) && !isPlanted(s, ch.pos) && !atInn(s, ch.pos) && !isTucked(s, ch.pos) && !crowded(s, ch) && !Object.values(s.characters).some(c => c !== ch && c.status === 'awake' && distance(ch.pos, tile(c.pos)) <= 1);
/** Those who like the evening have it at the inn if there is room, or else by their own door. */
function stayUp(s: WorldState, ch: Character): Action[] | null {
  const up = isNight(s.tick) ? ownHours(s, ch) : null; if (!up) return null;
  const inn = isWet(s) ? shelter(s, ch) : evening(s, ch, true); if (inn) return inn;
  const home = own(s.buildings, ch.homeId ?? undefined); if (home && distance(ch.pos, footprint(s.rules, home)) <= 2) return mayRest(s, ch) ? up : null;
  const r = home && footprint(s.rules, home), at = r && [{ x: r.x - 1, y: r.y + r.h }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }].find(p => isWalkable(s, p) && !isPlanted(s, p) && !isTucked(s, p)); return at ? [{ type: 'move', to: at }, ...up] : null;
}
const lieIn = (s: WorldState, ch: Character): Action[] | null => (!isNight(s.tick) && !isWet(s) && ch.coins >= BROKE && mayRest(s, ch) ? ownHours(s, ch) : null);
const sitDown = (s: WorldState, ch: Character): Action[] | null => (!isWet(s) && ch.coins >= BROKE && mayRest(s, ch) ? breather(s, ch) : null);
/** A morning of something else than their trade. Not for whoever has next to nothing, and not where it would only be one more heap of what they have. */
function dayAway(s: WorldState, ch: Character): Action[] | null {
  const job = s.selves && ch.coins >= BROKE && ch.needs.fed >= 50 && (ch.illUntil ?? ch.hurtUntil) === undefined && !helped(s, ch) ? dayOut(s, ch) : null; if (!job) return null;
  for (const kind of own(JOBS, job)?.gather ?? []) {
    const r = own(s.rules.nodes, kind), n = r && (!r.tool || holds(s, ch, r.tool) > 0) && holds(s, ch, r.item) < BATCH ? open(s, ch, x => x.kind === kind && x.amount >= SPARED && !spokenFor(s, ch, x)) : undefined; if (n) return gatherAt(n, 4);
  }
  return null;
}

function work(s: WorldState, ch: Character): Action[] | null {
  const tool = jobTool(s, ch), prey = chase(s, ch);
  if (prey) return prey;
  if (!tool || holds(s, ch, tool) > 0 || isNewLand(s)) for (const kind of jobOf(ch).gather ?? []) {
    const item = own(s.rules.nodes, kind)?.item;
    // Whoever makes something of it takes only what the next few pieces need.
    const uses = (jobOf(ch).craft ?? []).filter(r => own(own(s.rules.recipes, r)?.in ?? {}, item ?? ''));
    if (uses.length > 0 && (!nextRecipe(s, ch) || holds(s, ch, item!) >= s.rules.recipes[uses[0]!]!.in[item!]! * 2)) continue;
    if (!item || holds(s, ch, item) + listed(s, ch, item) >= Math.max(ENOUGH_STOCK, aim(s, ch, item))) continue;
    const n = open(s, ch, kind);
    if (n) return gatherAt(n, 4);
    const dug = quarry(s, ch, item, 4); if (dug) return dug;
  }
  // Whoever was taken on does that now.
  if (isNewLand(s) && helped(s, ch)) return null;
  const recipe = nextRecipe(s, ch), order = [recipe, ...(jobOf(ch).craft ?? [])];
  for (const name of order) {
    const r = own(s.rules.recipes, name);
    if (!name || !r || holds(s, ch, r.out) + listed(s, ch, r.out) >= aim(s, ch, r.out)) continue;
    if (!Object.entries(r.in).every(([i, n]) => toUse(s, ch, i) >= n) || spoils(s, ch, r)) continue;
    const place = r.building === null ? null : nearest(ch, Object.values(s.buildings).filter(b => b.kind === r.building && usable(s, b) && mayUse(s, ch.id, b.id)));
    if (place !== undefined) return [{ type: 'craft', recipe: name, targetId: place?.id ?? null }];
  }
  return null;
}

/** With fewer coins than this and nothing to do in their own trade, people fetch whatever the others are buying. */
function oddJob(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s) || ch.coins >= BROKE || !has(s, 'market')) return null;
  const wanted = [...new Set(Object.values(s.rules.nodes).map(n => n.item))]
    .flatMap(item => { const price = recentPrice(s, item); return price !== null && forSale(s, item).reduce((n, o) => n + o.qty, 0) < BATCH ? [{ item, price: Math.max(1, Math.round(price)) }] : []; })
    .sort((a, b) => b.price - a.price);
  for (const { item, price } of wanted) {
    const spare = holds(s, ch, item) - keep(s, ch, item);
    const lot = spare > SPARE_TO_SELL ? lotOf(s, ch, { type: 'post_offer', side: 'sell', item, qty: spare, unitPrice: price }) : null; if (lot) return [lot];
    const n = open(s, ch, x => own(s.rules.nodes, x.kind)?.item === item);
    if (n) return gatherAt(n, 4);
  }
  return null;
}

/** Something that anyone can gather counts as dear at this many times what it once cost. */
const DEAR = 1.5, MODEST = 100, ENOUGH_HANDS = 2, LOAD_TO_SELL = 6;
/** What others ask for it at least, whether or not one could pay that. Infinity where nobody sells any. */
const asked = (s: WorldState, ch: Character, item: string): number => forSale(s, item).reduce((p, o) => (o.by === ch.id ? p : Math.min(p, o.unitPrice)), Infinity);
/** What the cheapest seller asks for something that has become dear and that they do not live by. Null if it is not. */
function dearPrice(s: WorldState, ch: Character, item: string, times = DEAR): number | null {
  const price = products(s, ch).includes(item) ? Infinity : asked(s, ch, item);
  return price < Infinity && price >= (own(FIRST_PRICE, item) ?? 5) * times ? price : null;
}
/** Bread and the like can be made by hand as well, slowly. That pays if it has become dear by this much and leaves this much over what goes into it. */
const HAND_DEAR = 1.25, HAND_PAY = 3, HAND_LOAD = 3;
const byHand = (s: WorldState): [string, WorldState['rules']['recipes'][string]][] => Object.entries(s.rules.recipes).filter(([, r]) => r.building === null);
/** Makes something dear by hand and, where it takes, gets what goes into it in the same outing: taken back from the market, or bought. Only if the laws allow all of it and it pays, with every fee and step. */
function handwork(s: WorldState, ch: Character): Action[] | null {
  for (const [recipe, r] of byHand(s)) {
    const price = listed(s, ch, r.out) > 0 ? null : dearPrice(s, ch, r.out, HAND_DEAR), make: Action = { type: 'craft', recipe, targetId: null }; if (price === null || !willing(s, ch, make)) continue;
    let hands = 0, coming = 0; for (const id in s.characters) { const c = s.characters[id]!, n = c === ch ? 0 : [c.current?.action, ...c.plan].filter(a => a?.type === 'craft' && a.recipe === recipe).length; if (n) hands++; coming += n * r.qty; }
    if (hands >= ENOUGH_HANDS) continue;
    // A high price is no sign that anybody buys: what lies there unsold, and what others are making, comes first.
    const room = s.roomFirst ? Math.floor((enough(s, r.out) - forSale(s, r.out).reduce((n, o) => n + o.qty, 0) - coming) / r.qty) : HAND_LOAD;
    // With what they carry they go one piece at a time, and look again. What was fetched is worked up at once, or it would go straight back on sale.
    const ready = Object.entries(r.in).every(([i, n]) => toUse(s, ch, i) >= n);
    for (let n = Math.min(room, ready ? 1 : HAND_LOAD); n > 0; n--) {
      const get: Action[] = []; let worth = 0, bought = 0, all = true;
      for (const [i, k] of Object.entries(r.in)) {
        const short = Math.max(0, k * n - toUse(s, ch, i)), o = short ? cheapest(s, ch, i) : undefined, a = short ? takeBack(s, ch, i, short) ?? (o ? buy(s, ch, o, short) : null) : [];
        const from = a?.[0]?.type === 'take_offer' ? s.offers[a[0].offerId]! : undefined; if (!a || (short > 0 && (a[0] as { qty: number }).qty < short)) { all = false; break; }
        const each = Math.min(asked(s, ch, i), ...Object.values(s.offers).filter(x => x.by === ch.id && x.side === 'sell' && x.item === i).map(x => x.unitPrice));
        get.push(...a); worth += k * n * (each < Infinity ? each : own(FIRST_PRICE, i) ?? 5); if (from && from.by !== ch.id) bought += short * from.unitPrice;
      }
      if (!all || get.length + n > MAX_PLAN) continue;
      const post: Action = { type: 'post_offer', side: 'sell', item: r.out, qty: n * r.qty, unitPrice: price - 1 }, makes = Array.from({ length: n }, () => make), left = purseAfter(s, ch, [...get, ...makes, post]); if (left === null) continue;
      if (n * r.qty * (price - 1) >= worth * MARGIN + (ch.coins - left - bought) + HAND_PAY * n) return [...get, ...makes];
    }
  }
  return null;
}
/** Those of modest means who have a load of something dear sell it for a coin less than the others. */
function undercut(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s) || !has(s, 'market') || ch.coins >= MODEST) return null;
  const made = new Set(byHand(s).map(([, r]) => r.out));
  for (const item of new Set([...Object.values(s.rules.nodes).map(n => n.item), ...made])) {
    const price = dearPrice(s, ch, item, made.has(item) ? HAND_DEAR : DEAR), n = spareOf(s, ch, item);
    if (price !== null && n >= (own(SLOW, item) ? 1 : made.has(item) ? HAND_LOAD : LOAD_TO_SELL - 1) && listed(s, ch, item) === 0) { const a = lotOf(s, ch, { type: 'post_offer', side: 'sell', item, qty: n, unitPrice: price - 1 }); if (a && affords(s, ch, a)) return [a]; }
  }
  return null;
}
/** With nothing else to do they gather what has become dear, unless enough others who do not live by it are at that already. */
function sideline(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s) || !has(s, 'market') || ch.coins >= MODEST || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  const dear = [...new Set(Object.values(s.rules.nodes).map(n => n.item))].flatMap(item => { const price = listed(s, ch, item) > 0 ? null : dearPrice(s, ch, item); return price === null ? [] : [{ item, price }]; }).sort((a, b) => b.price - a.price);
  for (const { item } of dear) {
    let hands = 0; for (const id in s.characters) { const c = s.characters[id]!; if (c !== ch && !products(s, c).includes(item) && [c.current?.action, ...c.plan].some(a => a?.type === 'gather' && (s.smallLots ? yields(s, a) : own(s.rules.nodes, own(s.nodes, a.targetId)?.kind)?.item) === item)) hands++; }
    const n = hands < ENOUGH_HANDS ? open(s, ch, x => own(s.rules.nodes, x.kind)?.item === item && x.amount >= SPARED && !spokenFor(s, ch, x)) : undefined;
    const got = n ? gatherAt(n, 4) : hands < ENOUGH_HANDS ? quarry(s, ch, item, 4) : null; if (got) return got;
  }
  return handwork(s, ch) ?? workshop(s, ch);
}

/** With almost nothing, a spare pair of hands can also use a public workshop.
 * Recent sales must cover materials and fees, even after undercutting the cheapest offer. */
const WORTH_IT = 4;
function workshop(s: WorldState, ch: Character): Action[] | null {
  if (ch.coins >= BROKE || !s.rules.actions.post_offer.enabled || !s.sales.length) return null;
  const usual = products(s, ch);
  const pays = Object.entries(s.rules.recipes).flatMap(([recipe, r]) => {
    if (!r.building || usual.includes(r.out)) return [];
    const last = recentPrice(s, r.out); if (!last) return [];
    const offers = forSale(s, r.out);
    if (offers.some(o => o.by === ch.id) || offers.reduce((n, o) => n + o.qty, 0) >= enough(s, r.out) * 2) return [];
    const unitPrice = Math.floor(Math.min(last, ...offers.map(o => o.unitPrice))) - 1;
    const cost = Object.entries(r.in).reduce((n, [i, k]) => n + k * (recentPrice(s, i) ?? own(FIRST_PRICE, i) ?? 5), 0);
    const gain = unitPrice * r.qty - cost;
    return gain >= WORTH_IT ? [{ recipe, r, unitPrice, gain }] : [];
  }).sort((a, b) => b.gain - a.gain);
  for (const { recipe, r, unitPrice, gain } of pays) {
    const batch = own(SLOW, r.out) ? 2 : SPARE_TO_SELL + 1, spare = spareOf(s, ch, r.out);
    const post = { type: 'post_offer', side: 'sell', item: r.out, qty: Math.max(spare, batch), unitPrice } as const;
    if (spare >= batch) {
      const lot = lotOf(s, ch, post);
      if (lot && affords(s, ch, lot)) return [lot];
      continue;
    }
    const place = nearest(ch, Object.values(s.buildings).filter(b => b.kind === r.building && usable(s, b) && mayUse(s, ch.id, b.id)));
    if (!place) continue;
    const make: Action = { type: 'craft', recipe, targetId: place.id };
    if (!willing(s, ch, make)) continue;
    const left = purseAfter(s, ch, [make, post]); if (left === null || gain - (ch.coins - left) < WORTH_IT) continue;
    const lacks = Object.entries(r.in).find(([i, n]) => toUse(s, ch, i) < n);
    if (!lacks) return [make];
    const node = open(s, ch, x => { const rule = own(s.rules.nodes, x.kind); return rule?.item === lacks[0] && (!rule.tool || holds(s, ch, rule.tool) > 0); });
    if (node && affords(s, ch, { type: 'gather', targetId: node.id })) return gatherAt(node, 4);
  }
  return null;
}

/** What is wanted on the board, in towns that begin with nothing: in the others the habits of old are kept. The best paid comes first. */
function wantedBy(s: WorldState, ch: Character): Offer[] {
  if (!isNewLand(s) || !has(s, 'market')) return [];
  const all: Offer[] = []; for (const id in s.offers) { const o = s.offers[id]!; if (o.side === 'buy' && o.by !== ch.id && willing(s, ch, { type: 'take_offer', offerId: id, qty: 1 })) all.push(o); }
  return all.sort((a, b) => b.unitPrice - a.unitPrice);
}
/** How much of something their home calls for: a week's logs, what the next piece of furniture is made of, what a repair takes. */
const WEEK = 6;
function aimFor(s: WorldState, ch: Character, item: string): number {
  if (products(s, ch).includes(item)) return 0;
  const worn = Object.values(s.buildings).find(b => b.ownerId === ch.id && !b.site && b.condition < SHABBY);
  const home = wantsPiece(s, ch), part = home ? materials(s, nextPiece(home)).find(([i]) => i === item)?.[1] ?? 0 : 0;
  return Math.max(item === FUEL && ch.homeId !== null ? WEEK : 0, part, worn && mendsWith(s, worn)[0] === item ? 2 : 0);
}
/** What they can do without: not the log for tonight, nor a tool, nor what their own building still needs. */
function spareOf(s: WorldState, ch: Character, item: string): number {
  // Who has ordered some is short of it. Two who had did sell each other the same logs.
  for (const id in s.offers) { const o = s.offers[id]!; if (o.by === ch.id && o.side !== 'sell' && o.item === item) return 0; }
  const b = siteOf(s, ch), needs = b ? missing(s, b).find(([i]) => i === item)?.[1] ?? 0 : 0;
  // Without a tool, a stone and a piece of wood are for making one.
  const tool = isNewLand(s) && (item === STONE || item === FUEL) && holds(s, ch, HANDY) === 0 ? 1 : 0;
  // What they paid to have brought, they have a use for. Those with few coins would sooner sell it.
  const aim = ch.coins >= (item === FUEL ? MODEST : COMFORTABLE) ? aimFor(s, ch, item) : 0;
  return holds(s, ch, item) - Math.max(keep(s, ch, item), aim, tool, item === HANDY ? 1 : 0) - needs;
}
/** How much of an order nobody is bringing yet. */
function stillWanted(s: WorldState, ch: Character, o: Offer): number {
  let n = o.qty; const brings = (a: Action | undefined): void => { if (a?.type === 'take_offer' && a.offerId === o.id) n -= a.qty; };
  for (const id in s.characters) { const c = s.characters[id]!; if (c !== ch) { brings(c.current?.action); c.plan.forEach(brings); } }
  return n;
}
/** What they had ordered has come: they go and get it. */
function collect(s: WorldState, ch: Character): Action[] | null {
  if (s.trueLots) {
    for (const id in s.offers) {
      const o = s.offers[id]!, one: Action = { type: 'take_offer', offerId: id, qty: 1 }; if (o.side !== 'kept' || o.by !== ch.id || !willing(s, ch, one)) continue;
      const there = pursesThere(s, ch, one), purse = Math.max(...there), qty = s.fullCost ? inTurn(o.qty, purse, n => { const left = leftFor(s, ch, o, n, there); return left === null ? null : Math.max(0, purse - left); }) : split(o.qty, o.qty, n => leftFor(s, ch, o, n, there) !== null), a: Action = { ...one, qty }; if (qty > 0 && affords(s, ch, a)) return [a];
    }
    return null;
  }
  for (const id in s.offers) { const o = s.offers[id]!, a: Action = { type: 'take_offer', offerId: id, qty: s.trueTerms && o.side === 'kept' && o.by === ch.id ? mostWith(s, ch, o, o.qty) || o.qty : o.qty }; if (o.side === 'kept' && o.by === ch.id && affords(s, ch, a)) return [a]; }
  return null;
}
/** Somebody ordered what they have to spare: they bring it, if that leaves them something. What they live by does not go for next to nothing. */
function deliver(s: WorldState, ch: Character): Action[] | null {
  for (const o of wantedBy(s, ch)) {
    const n = Math.min(stillWanted(s, ch, o), spareOf(s, ch, o.item)); if (n <= 0) continue;
    if (s.trueTerms) { const lot = lotFor(s, ch, o, n); if (lot > 0) return [{ type: 'take_offer', offerId: o.id, qty: lot }]; continue; }
    const left = earns(s, ch, o, n); if (left > 0 && (!products(s, ch).includes(o.item) || left * 2 >= askingPrice(ch, o.item) * n)) return [{ type: 'take_offer', offerId: o.id, qty: n }];
  }
  return null;
}
/** The most of what they have to spare that the law lets them bring at once, and that they would part with for this. What they live by does not go for next to nothing. */
function lotFor(s: WorldState, ch: Character, o: Offer, spare: number): number {
  if (!willing(s, ch, { type: 'take_offer', offerId: o.id, qty: 1 })) return 0;
  const purses = pursesThere(s, ch, { type: 'take_offer', offerId: o.id, qty: 1 }), least = products(s, ch).includes(o.item) ? askingPrice(ch, o.item) / 2 : 0;
  if (s.trueLots && !plain(s, ch, { type: 'take_offer', offerId: o.id, qty: 1 })) return split(o.qty, Math.min(spare, o.qty), n => { if (leftFor(s, ch, o, n, purses, { quick: true }) === null) return false; const gain = earns(s, ch, o, n); return gain > 0 && gain >= least * n; });
  for (let qty = Math.min(spare, o.qty); qty > 0; qty--) { if (leftFor(s, ch, o, qty, purses, { quick: true }) === null) continue; const gain = earns(s, ch, o, qty); if (gain > 0 && gain >= least * qty) return qty; }
  return 0;
}
/** How much of this goes to those who pay more, or asked first for the same. */
function promised(s: WorldState, c: Character, o: Offer): number {
  let n = 0, before = true;
  for (const id in s.offers) { const x = s.offers[id]!; if (x === o) before = false; else if (x.side === 'buy' && x.item === o.item && x.by !== c.id && (x.unitPrice > o.unitPrice || (before && x.unitPrice === o.unitPrice)) && lotFor(s, c, x, x.qty) > 0) n += x.qty; }
  return n;
}
/** What somebody has in the bag already and will bring for this order, though they have not said so yet. */
function hasFor(s: WorldState, c: Character, o: Offer): number {
  if (c.id === o.by || c.lodged || holds(s, c, o.item) === 0) return 0;
  const doing = [c.current?.action, ...c.plan], busy = doing.some(a => a?.type === 'gather' && yields(s, a) === o.item); if (c.driver !== 'routine' && !busy) return 0;
  if (s.trueTerms) { const bring = (a: Action | undefined): number => (a?.type === 'take_offer' && own(s.offers, a.offerId)?.side === 'buy' && s.offers[a.offerId]!.item === o.item && s.offers[a.offerId]!.by !== c.id ? a.qty : 0), n = spareOf(s, c, o.item) - doing.reduce((t, a) => t + bring(a), 0) - promised(s, c, o); return n > 0 && lotFor(s, c, o, n) > 0 ? n : 0; }
  const n = spareOf(s, c, o.item) - doing.reduce((t, a) => t + (a?.type === 'take_offer' && a.offerId === o.id ? a.qty : 0), 0); return n > 0 && earns(s, c, o, n) > 0 ? n : 0;
}
/** How much of this order others have in the bag already and will bring, though they have not said so yet. The better paid, or the first of the same, are seen to before it; nothing that anybody has, or has on the way, is counted twice. */
function seenTo(s: WorldState, ch: Character, o: Offer): number {
  const stock = new Map<Character, number>(), wants = Object.values(s.offers).filter(x => x.side === 'buy' && x.item === o.item).sort((a, b) => b.unitPrice - a.unitPrice);
  for (const id in s.characters) {
    const c = s.characters[id]!; if (c === ch || c.lodged || holds(s, c, o.item) === 0) continue;
    const doing = [c.current?.action, ...c.plan]; if (c.driver !== 'routine' && !doing.some(a => a?.type === 'gather' && yields(s, a) === o.item)) continue;
    const n = spareOf(s, c, o.item) - doing.reduce((t, a) => { const x = a?.type === 'take_offer' ? own(s.offers, a.offerId) : undefined; return x?.side === 'buy' && x.item === o.item && x.by !== c.id ? t + (a as { qty: number }).qty : t; }, 0); if (n > 0) stock.set(c, n);
  }
  for (const x of wants) {
    let need = stillWanted(s, ch, x), got = 0;
    // Those first who could not see to this one anyway.
    const able = [...stock].filter(([c, n]) => n > 0 && c.id !== x.by && lotFor(s, c, x, n) > 0).map(([c]) => c); if (x !== o) able.sort((a, b) => Number(a.id !== o.by && lotFor(s, a, o, stock.get(a)!) > 0) - Number(b.id !== o.by && lotFor(s, b, o, stock.get(b)!) > 0));
    for (const c of able) { const n = Math.min(Math.max(0, need), stock.get(c)!); stock.set(c, stock.get(c)! - n); need -= n; got += n; }
    if (x === o) return got;
  }
  return 0;
}
/** Whoever is out for an order that is closed by now, or that others have seen to, leaves what they had still meant to gather for it. */
export function leaveErrand(s: WorldState, ch: Character): void {
  if (!ch.errand || !ch.plan.length || ch.driver !== 'routine') return;
  const o = own(s.offers, ch.errand); let left = o ? Math.max(0, stillWanted(s, ch, o) - holds(s, ch, o.item) - (ch.current?.action.type === 'gather' ? 1 : 0)) : 0;
  if (o && o.item === 'plank') return;
  ch.plan = ch.plan.filter(a => (a.type !== 'gather' && (a.type !== 'craft' || !!o)) || left-- > 0); if (!o) delete ch.errand;
}
/** With time on their hands they fetch what was ordered, or make it, if nobody else is at it already. */
const BY_HAND_WORTH = 5;
function errand(s: WorldState, ch: Character): Action[] | null {
  if ((ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  for (const o of wantedBy(s, ch)) {
    // They would keep it.
    if (ch.coins >= COMFORTABLE && aimFor(s, ch, o.item) > holds(s, ch, o.item)) continue;
    if (o.item === 'plank' ? o.unitPrice < BY_HAND_WORTH : !Object.values(s.rules.nodes).some(n => n.item === o.item)) continue;
    const from = o.item === 'plank' ? 'wood' : o.item; let wanted = stillWanted(s, ch, o);
    // Those who live by it are at their own work. The others may well be fetching it for this.
    for (const id in s.characters) { const c = s.characters[id]!; if (c !== ch && !products(s, c).includes(from)) for (const a of [c.current?.action, ...c.plan]) if (a?.type === 'gather' && (s.trueCounts ? yields(s, a) : own(s.rules.nodes, own(s.nodes, a.targetId)?.kind)?.item) === from || a?.type === 'craft' && own(s.rules.recipes, a.recipe)?.out === o.item) wanted--; if (s.soundPlans && !s.trueLots && c !== ch) wanted -= hasFor(s, c, o); }
    if (s.trueLots) wanted -= seenTo(s, ch, o);
    if (wanted <= 0) continue;
    const go = fetch(s, ch, [[o.item, wanted]], n => nearHouses(s, n.pos), s.soundPlans ? Math.min(4, wanted) : 4), lot = s.trueTerms ? lotFor(s, ch, o, wanted) : wanted; if (go && lot > 0 && earns(s, ch, o, lot) > go.reduce((n, a) => n + feeFor(s, ch.id, a), 0)) { if (s.soundPlans) ch.errand = o.id; return go; }
  }
  return null;
}
/** Whoever has plenty has what they lack fetched, if nobody sells it: a week's logs, planks for the home, what a repair takes. */
const FAIR: Record<string, number> = { wood: 4, plank: 7 };
const fairPrice = (item: string): number => own(FAIR, item) ?? own(FIRST_PRICE, item) ?? 5;
/** What they keep of their purse for the builder and for bread while they have materials brought. */
const FOR_BUILDER = 40, STONE = 'stone';
/** What the place they are building to work in still needs of this, beside what they carry. A home is their own affair and can wait. */
const forSite = (s: WorldState, ch: Character): [string, number][] => {
  const b = Object.values(s.buildings).find(x => x.site && x.ownerId === ch.id && x.kind !== 'house' && x.kind !== 'hut'); return b ? missing(s, b) : [];
};
function order(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s) || !has(s, 'market')) return null;
  const site = forSite(s, ch);
  const home = wantsPiece(s, ch), worn = Object.values(s.buildings).find(b => b.ownerId === ch.id && !b.site && b.condition < SHABBY);
  // Only where there is work for a tool: something to build, or a trade that needs one.
  const handless = (siteOf(s, ch) !== undefined || jobTool(s, ch) !== null) && holds(s, ch, HANDY) + listed(s, ch, HANDY) + holds(s, ch, STONE) === 0 && !cheapest(s, ch, HANDY, 1, true);
  const lacks: [string, number][] = [...(lacksFuel(s, ch) ? [[FUEL, WEEK] as [string, number]] : []), ...(worn ? [[mendsWith(s, worn)[0]!, 2] as [string, number]] : []), ...(home ? lacking(s, home, i => holds(s, ch, i)).filter(([i]) => i === 'plank') : [])];
  // An order for more than they still need is taken back, or the rest of it is.
  for (const id in s.offers) {
    const o = s.offers[id]!; if (o.by !== ch.id || o.side !== 'buy' || o.unitPrice !== fairPrice(o.item)) continue;
    const over = Math.min(o.qty, holds(s, ch, o.item) + o.qty - Math.max(aimFor(s, ch, o.item), site.find(([i]) => i === o.item)?.[1] ?? 0, handless && o.item === STONE ? 1 : 0)), n = s.trueLots && over > 0 ? mostWith(s, ch, o, over) : over, back: Action = { type: 'take_offer', offerId: id, qty: n };
    if (n > 0 && willing(s, ch, back)) return [back];
  }
  const plenty = ch.coins >= PLENTY, wants = site.map(([i, n]): [string, number] => [i, Math.min(n - holds(s, ch, i), Math.floor((ch.coins - Math.max(FOR_BUILDER, owed(s, ch))) / fairPrice(i)))]);
  // One stone for a tool, unless some are on their way already.
  if (handless && ch.coins >= COMFORTABLE && !site.some(([i]) => i === STONE)) wants.push([STONE, 1]);
  for (const [item, qty] of plenty ? [...wants, ...lacks] : wants) {
    if (qty <= 0 || products(s, ch).includes(item) || Object.values(s.offers).some(o => o.by === ch.id && o.side !== 'sell' && o.item === item)) continue;
    const back = takeBack(s, ch, item, qty); if (back) return back;
    const unitPrice = fairPrice(item), o = cheapest(s, ch, item, 1, true); if (o && o.unitPrice <= unitPrice) continue;
    const bid = (n: number): Extract<Action, { type: 'post_offer' }> => ({ type: 'post_offer', side: 'buy', item, qty: n, unitPrice }), keep = site.length > 0 ? Math.max(FOR_BUILDER, owed(s, ch)) : owed(s, ch), n = keep > 0 ? within(s, ch, qty, bid, keep) : mostLeaving(s, ch, qty, bid, 0), lot = n > 0 ? lotOf(s, ch, bid(n)) : null; if (lot) return [lot];
  }
  return null;
}

/** How many stones they carry to a road at once. */
const LOAD = 4;
/** The road the town pays for: with stones of their own, or bought for less than the town gives for them laid. */
function layRoad(s: WorldState, ch: Character): Action[] | null {
  if (!nextTile(s) || !canPay(s)) return null;
  if (paveRefusal(s, ch) === null) return Array.from({ length: Math.min(LOAD, holds(s, ch, 'stone'), stonesWanted(s)) }, () => ({ type: 'build' as const, pave: true as const }));
  const o = cheapest(s, ch, 'stone'); return o && o.unitPrice < tilePay(s) ? buy(s, ch, o, LOAD) : null;
}
function helpTown(s: WorldState, ch: Character): Action[] | null {
  if (s.treasury < fee(s)) return null;
  const worst = Math.min(...Object.values(s.buildings).filter(b => b.ownerId === null).map(b => b.condition));
  return worst < (ch.coins < 10 ? 100 : 70) ? [{ type: 'work_for', employerId: 'treasury', wage: 1 }] : null;
}

const pause = (s: WorldState): Action => ({ type: 'wait', ticks: int(s.rng, 30, 120) });
/** Whoever has asked for something, or been asked, stays where the other can find them. */
const stay = (s: WorldState, ch: Character): Action[] | null =>
  Object.values(s.proposals).some(p => p.from === ch.id || p.to === ch.id) ? (dryHomes(s) ? dryInCall(s, ch) : s.dryWait ? shelter(s, ch, IN_CALL) : null) ?? offTheBed(s, ch) ?? [pause(s)] : null;
/** Those they deal with. */
const partners = (s: WorldState, ch: Character): Character[] => Object.values(s.proposals).flatMap(p => (p.from === ch.id ? [p.to] : p.to === ch.id ? [p.from] : [])).flatMap(id => own(s.characters, id) ?? []);
/** Whoever has to wait where something grows does it beside that, as near as can be and within call, or at least no further off than now. */
const ASIDE = 4;
function offTheBed(s: WorldState, ch: Character): Action[] | null {
  if (!s.trueTerms || !isPlanted(s, ch.pos)) return null;
  const others = partners(s, ch), people = Object.values(s.characters), spots: Pos[] = [], far = (p: Pos): number => Math.abs(p.x - ch.pos.x) + Math.abs(p.y - ch.pos.y);
  for (let y = ch.pos.y - ASIDE; y <= ch.pos.y + ASIDE; y++) for (let x = ch.pos.x - ASIDE; x <= ch.pos.x + ASIDE; x++) {
    const p = { x, y }; if (isWalkable(s, p) && !isPlanted(s, p) && !atInn(s, p) && !isTucked(s, p) && !people.some(c => c !== ch && c.pos.x === x && c.pos.y === y) && others.every(o => distance(p, tile(o.pos)) <= Math.max(IN_CALL, distance(ch.pos, tile(o.pos))))) spots.push(p);
  }
  for (const to of spots.sort((a, b) => far(a) - far(b))) { const go: Action = { type: 'move', to }; if (affords(s, ch, go) && pathTo(s, ch.pos, tile(to), 0)) return [go, pause(s)]; }
  return null;
}
/** A roof for whoever waits for an answer: not further off, nor further from the other, than they can call. */
function dryInCall(s: WorldState, ch: Character): Action[] | null {
  const dry = shelter(s, ch, IN_CALL), first = dry?.[0], at = first?.type === 'move' ? first.to : ch.pos;
  const others = partners(s, ch);
  return dry && others.every(o => distance(at, tile(o.pos)) <= IN_CALL) ? dry : null;
}
const music = (s: WorldState, ch: Character): Action[] | null => tune(s, ch, item => spareOf(s, ch, item));
/** Not every time they have a moment, and not while customers may come. */
const skittles = (s: WorldState, ch: Character): Action[] | null => (!s.games || mind(s, ch) || int(s.rng, 1, 6) > 1 ? null : bowl(s, ch, item => spareOf(s, ch, item)));
const wayHome = (s: WorldState, ch: Character): number => { const b = own(s.buildings, ch.homeId ?? undefined); return b ? distance(ch.pos, footprint(s.rules, b)) : 0; };
/** With time to spare on a dry day they see to the garden, if there is something to do in it. */
function garden(s: WorldState, ch: Character): Action[] | null {
  const h = hourOf(s.tick); if (!s.ownGardens || isWet(s) || h < 6 || h >= DUSK || ch.homeId === null || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  const a: Action = { type: 'build', gardenId: ch.homeId }; return gardenRefusal(s, ch, ch.homeId) === null && willing(s, ch, a) && canSpare(s, ch, [a], wayHome(s, ch)) ? [a] : null;
}
/** With the garden seen to, they fetch flowers for the front of the house, or water those that stand there. */
export function blossom(s: WorldState, ch: Character): Action[] | null {
  const h = hourOf(s.tick), b = own(s.buildings, ch.homeId ?? undefined); if (!s.posies || !b || isWet(s) || h < 6 || h >= DUSK || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  const a: Action = { type: 'build', flowersId: b.id }, no = flowerRefusal(s, ch, b.id); if (!willing(s, ch, a) || (no !== null && (no !== 'bad_target' || b.ownerId !== ch.id))) return null;
  if (flowerWork(s, ch, b) !== 'dig') return canSpare(s, ch, [a], wayHome(s, ch)) ? [a] : null;
  if (flowersWanted(s, ch.name) === 0) return null;
  const to = meadowNear(s, b.pos), go: Action | null = to ? { type: 'move', to } : null; if (to && !canSpare(s, ch, [a, a], distance(ch.pos, tile(to)) + distance(to, footprint(s.rules, b)))) return null; return go && affords(s, ch, go) ? [go, a, a] : null;
}
/** Now and then, on a clear day with snow on the ground, somebody makes a snowman, unless there is one close by. Once begun it gets its head. */
function snowman(s: WorldState, ch: Character): Action[] | null {
  const h = hourOf(s.tick), b = own(s.buildings, ch.homeId ?? undefined); if (!s.snowmen || s.season !== 'winter' || !b || isWet(s) || h < 7 || h >= DUSK || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  const begun = b.snowman?.step ?? 0; if (snowmanRefusal(s, ch, b.id) !== null || (begun === 0 && (snowmanNear(s, b) || int(s.rng, 0, SELDOM * 3) > 0))) return null;
  const a: Action = { type: 'build', snowmanId: b.id }; return willing(s, ch, a) && canSpare(s, ch, Array.from({ length: SNOWMAN - begun }, () => a), wayHome(s, ch)) ? Array.from({ length: SNOWMAN - begun }, () => a) : null;
}
/** Whether they have the coins for something they do only because it is nice: for every step of it and the way there and back, out of what is to spare. Nothing of the kind is begun that the law would not let them finish. */
function canSpare(s: WorldState, ch: Character, steps: Action[], tiles = 0): boolean {
  const walk = s.rules.actions.move, work = s.rules.actions.build; if (!s.fullCost) return true;
  if (!steps.every(a => mayNow(s, ch, a)) || takesCoins(work.effects) || (tiles > 0 && takesCoins(walk.effects))) return false;
  const fees = steps.reduce((n, a) => n + feeFor(s, ch.id, a), 0) + (tiles > 0 && walk.coins !== 0 ? tiles * feeFor(s, ch.id, { type: 'move', to: ch.pos }) : 0); return fees === 0 || ch.coins - fees >= owed(s, ch) + COMFORTABLE;
}
const NEIGHBOURLY = 25;
/** Every so often a free hour goes into learning a trade, by watching somebody who knows it. */
const LESSON = 400;
function watch(s: WorldState, ch: Character): Action[] | null {
  if (!isNewLand(s) || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  const w = toWatch(s, ch, NEIGHBOURLY); return w && int(s.rng, 0, 1) === 0 ? [{ type: 'move', to: w.at }, { type: 'wait', ticks: LESSON }] : null;
}
/** Now and then, over to somebody who is up and about, to stand beside them for a while. */
function visit(s: WorldState, ch: Character, gladly = false): Action[] | null {
  const word = isNewLand(s) && !isWet(s) ? greet(s, ch) : null; if (word) return [word, pause(s)];
  if (!gladly && int(s.rng, 0, s.lingers ? SELDOM : 2) > 0) return null;
  const people = Object.values(s.characters), near = people.filter(c => c.id !== ch.id && c.status === 'awake' && !c.lodged && !isTune(c.current?.action) && !isGame(c.current?.action) && distance(ch.pos, tile(c.pos)) <= NEIGHBOURLY);
  if (near.length === 0) return null;
  // Rather somebody they like, if one is about.
  const dear = s.lingers ? near.filter(c => likes(ch, c.id)) : [], who = pick(s.rng, dear.length > 0 ? dear : near), { x, y } = who.pos;
  if (s.findFriends) { const to = besideThem(s, ch, who); return to ? [{ type: 'move', to }, pause(s)] : null; }
  const beside = [{ x: x - 1, y }, { x: x + 1, y }, { x, y: y + 1 }].filter(p => isWalkable(s, p) && !isPlanted(s, p) && !atInn(s, p) && !isTucked(s, p) && !people.some(c => c.pos.x === p.x && c.pos.y === p.y));
  return beside.length > 0 ? [{ type: 'move', to: pick(s.rng, beside) }, pause(s)] : null;
}
/** How seldom somebody at rest gets up only to be somewhere else. */
const SELDOM = 12;
/** By day, while they are well, and as long as something of theirs is for sale there. */
const worthMinding = (s: WorldState, ch: Character, shop: Id): boolean => isTrading(s) && (ch.illUntil ?? ch.hurtUntil) === undefined && Object.values(s.offers).some(o => o.by === ch.id && o.side === 'sell' && o.shop === shop);
/** Whoever minds their own shop by habit, or is on the way there, turns to something else as soon as that is no more so. */
export function leaveShop(s: WorldState, ch: Character): void {
  const a = ch.current?.action; if (!s.attends || ch.driver !== 'routine' || a?.type !== 'wait' || !a.shopId || own(s.buildings, a.shopId)?.ownerId !== ch.id || worthMinding(s, ch, a.shopId)) return;
  ch.current = null; ch.plan = [];
}
/** Nothing to do, and goods in a shop of their own: they are there to sell them. */
function mind(s: WorldState, ch: Character): Action[] | null {
  const b = s.minds ? shopFor(s, ch) : undefined; if (!b || b.ownerId !== ch.id || !worthMinding(s, ch, b.id) || keeperOf(s, b)) return null;
  const a: Action = { type: 'wait', ticks: SHIFT, shopId: b.id }; return willing(s, ch, a) ? [a] : null;
}
/** After sitting for a while, over to something that is worth a look, on a dry day and where the way costs nothing. */
const LOOK = 450;
function outing(s: WorldState, ch: Character): Action[] | null {
  const h = hourOf(s.tick); if (!restless(s, ch) || !unrestricted(s, 'move') || isWet(s) || h < 7 || h >= DUSK || (ch.illUntil ?? ch.hurtUntil) !== undefined) return null;
  const all = views(s, ch); return all.length > 0 ? [{ type: 'move', to: pick(s.rng, all) }, { type: 'wait', ticks: LOOK }] : null;
}
/** Nothing to do, and nowhere they would rather be: they stay where they are a while longer. */
function linger(s: WorldState, ch: Character): Action[] | null {
  // Nobody stays all morning before the door of somebody else.
  const to = stepAside(s, ch); if (to) return [{ type: 'move', to }, { type: 'wait', ticks: int(s.rng, 150, 350) }]; if (to === null) return null;
  if ((s.outings && sightAt(s, ch)) || atEmptyDoor(s, ch)) return null;
  if (!s.lingers || int(s.rng, 1, 6) === 1 || isPlanted(s, ch.pos) || atInn(s, ch.pos) || isTucked(s, ch.pos) || crowded(s, ch)) return null;
  return [{ type: 'wait', ticks: int(s.rng, 150, 350) }];
}
const SHORE = 20;
/** Now and then, straight over to the water, where there is some close to the houses. */
function shore(s: WorldState, ch: Character, gladly = false): Action[] | null {
  if (!gladly && int(s.rng, 0, s.lingers ? SELDOM : 2) > 0) return null;
  const banks: Pos[] = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    let p = ch.pos;
    for (let n = 0; n < SHORE; n++) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (isWalkable(s, q)) { p = q; continue; }
      if (n > 0 && s.terrain[q.y * s.width + q.x] === 'water' && nearHouses(s, p) && !isPlanted(s, p) && !atInn(s, p) && !isTucked(s, p)) banks.push(p);
      break;
    }
  }
  return banks.length > 0 ? [{ type: 'move', to: pick(s.rng, banks) }, pause(s)] : null;
}
/** Whoever likes company looks for it, whoever does not goes to the water, and some cannot sit still. */
function asTheyLike(s: WorldState, ch: Character): Action[] | null {
  const like = isNight(s.tick) || isWet(s) || (ch.illUntil ?? ch.hurtUntil) !== undefined ? null : likesTo(s, ch), stayOn = (p: Action[] | null): Action[] | null => p && [...p.slice(0, -1), { type: 'wait', ticks: int(s.rng, 400, 900) }];
  return like === 'company' ? stayOn(visit(s, ch, true)) : like === 'shore' ? stayOn(shore(s, ch, true)) : like === 'roams' ? outing(s, ch) ?? stroll(s, ch) : null;
}
function stroll(s: WorldState, ch: Character): Action[] {
  const wait = pause(s);
  // Home, a place for everybody, or where somebody they like lives. Nobody hangs about at the door of a stranger.
  const all: Building[] = Object.values(s.buildings), known = s.lingers ? all.filter(b => b.id === ch.homeId || !['house', 'hut'].includes(b.kind) || Object.values(s.characters).some(o => o.homeId === b.id && likes(ch, o.id))) : [];
  // A friend who is out is looked for where they are. One who cannot be found is not called on.
  const theirs = (b: Building): boolean => !!s.findFriends && b.id !== ch.homeId && ['house', 'hut'].includes(b.kind) && !b.site, buildings = known.length > 0 ? known.filter(b => !theirs(b) || findFriend(s, ch, b) !== null) : all.filter(b => !theirs(b));
  if (buildings.length === 0) return [wait];
  const goal = pick(s.rng, buildings), friend = theirs(goal) ? findFriend(s, ch, goal) : null; if (friend !== null && friend !== 'home') return [{ type: 'move', to: friend }, wait];
  const r = footprint(s.rules, goal), free: Pos[] = [];
  for (let y = r.y - 2; y < r.y + r.h + 2; y++) for (let x = r.x - 2; x < r.x + r.w + 2; x++) if (isWalkable(s, { x, y }) && !isPlanted(s, { x, y })) free.push({ x, y });
  // Looked at one by one, since most will do.
  while (free.length > 0) { const to = pick(s.rng, free); if (!atInn(s, to) && !isTucked(s, to)) return [{ type: 'move', to }, wait]; free.splice(free.indexOf(to), 1); }
  return [wait];
}

/** How far they go for more of the same; and where somebody they have dealings with still finds them. */
const NEAR_BY = 25, IN_CALL = 10;
/** Somebody who has done what they set out to do, and has not thought of anything new yet, goes on with the last work in it that can still be done.
    Not when they have enough of it or need to eat or rest: then habit knows better. While an offer between them and somebody waits, they stay close by. */
export function keepOn(s: WorldState, id: Id, done: readonly Action[]): Action | null {
  const ch = s.characters[id]!, h = hourOf(s.tick), full = (item: string): boolean => holds(s, ch, item) + listed(s, ch, item) >= aim(s, ch, item);
  if (h >= 21 || h < 5 || ch.needs.fed < 50 || ch.needs.energy < 20) return null;
  const reach = Object.values(s.proposals).some(p => p.from === id || p.to === id) ? IN_CALL : NEAR_BY, close = (at: Building | undefined): boolean => !at || distance(ch.pos, footprint(s.rules, at)) <= reach;
  const can = (a: Action): Action | null => (willing(s, ch, a) && actionError(s, id, a) === null ? a : null);
  for (const a of [...done].reverse()) {
    let next: Action | null = null;
    if (a.type === 'gather') {
      const was = own(s.nodes, a.targetId); if (!was || was.tilled || full(yields(s, a) ?? '')) continue;
      const near = (x: ResourceNode): boolean => distance(ch.pos, tile(x.pos)) <= reach, n = was.amount > 0 && near(was) ? was : open(s, ch, x => x.kind === was.kind && !x.tilled && near(x));
      next = n ? can({ ...a, targetId: n.id }) : null;
    } else if (a.type === 'craft') { const r = own(s.rules.recipes, a.recipe); next = r && !full(r.out) && close(own(s.buildings, a.targetId)) ? can(a) : null; }
    else if (a.type === 'build' && (('siteId' in a && !a.inviteId && close(own(s.buildings, a.siteId))) || ('pave' in a && reach === NEAR_BY))) next = can(a);
    if (next) return next;
  }
  return null;
}
