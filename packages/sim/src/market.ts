import { TICKS_PER_DAY, dayOf, own, type Building, type Bundle, type Character, type Id, type Offer, type Pos, type Proposal, type ResourceNode, type WorldEvent, type WorldState } from '@metaville/shared';
import { leaveBare } from './bare';
import { emit, note, relate } from './effects';
import { RULE_WORK, WorkLimit, evalExpr, num, type RuleContext } from './expr';
import { countItem, createItem, destroyItem, moveCoins, moveItem, newId, type Holder, type Purse } from './inventory';
import { avoidKey, buildingReach, frontReach, holderOf, isWhole, personReach, usable, type ActionKind, type Reach } from './kinds';
import { beside, distance, footprint, tile, type Rect } from './path';
import { isNewLand } from './needs';
import { moveOn } from './residents';
import { canBeSold, fee } from './sites';
import { isOpen, sellerOf, shareOf, shopFor, shopOf } from './shops';

// Goods and coins promised in an offer or proposal are moved into it at once, so nobody can
// promise the same thing twice.

/** Five minutes. People think about every two, so a shorter wait would mostly end before they have seen it. */
const PROPOSAL_TICKS = 1500;
export const WORK_TICKS = 1500;
/** Time to walk to the job on top of doing it. */
const WORK_GRACE = 1500;
/** Whoever got no answer about a place does not ask again before this. */
const ASK_AGAIN = 5 * TICKS_PER_DAY;
const MAX_SALES = 500;
const PUBLIC_REPAIR = 10;
export const HIRED_YIELD = 3;

/** What an item has been selling for lately. */
export function recentPrice(s: WorldState, item: string): number | null {
  let qty = 0, total = 0, seen = 0;
  for (let i = s.sales.length - 1; i >= 0 && seen < 10; i--) {
    const x = s.sales[i]!;
    if (x.item !== item) continue;
    seen++; qty += x.qty; total += x.qty * x.unitPrice;
  }
  return qty > 0 ? total / qty : null;
}

function recordSale(c: RuleContext, sellerId: Id, buyerId: Id, item: string, qty: number, total: number, where: { shop?: Id; at?: string; keeper?: Id; /** It was left at the market for whoever ordered it. */ kept?: 1 } = {}): void {
  const s = c.state, unitPrice = total / qty;
  s.sales.push({ tick: s.tick, item, qty, unitPrice });
  if (s.sales.length > MAX_SALES) s.sales.shift();
  emit({ ...c, actorId: sellerId, targetId: buyerId }, 'item_sold', { item, qty, unitPrice, total, ...where });
  if (isNewLand(s)) regulars(s, own(s.characters, sellerId), own(s.characters, buyerId), 1);
}
/** Whoever deals with somebody day after day gets to like them. Once a day, however many things change hands. */
function regulars(s: WorldState, a: Character | undefined, b: Character | undefined, by: number): void {
  const today = dayOf(s.tick); if (!a || !b || a === b || own(a.dealt, b.id) === today) return;
  (a.dealt ??= {})[b.id] = today; (b.dealt ??= {})[a.id] = today; relate(a.relationships, b.id, by); relate(b.relationships, a.id, by);
}
/** In towns of old every deal from hand to hand counts. */
function likeOld(s: WorldState, a: Character, b: Character): void { if (!isNewLand(s)) { relate(a.relationships, b.id, 2); relate(b.relationships, a.id, 2); } }

/** The part of an offer that has to sell for its price to stand, and to rise. */
const SOLD_WELL = 0.25, SOUGHT = 0.35;
function askMore(s: WorldState, o: Offer, by: number): void {
  const seller = own(s.characters, o.by);
  if (!seller) return;
  // Several batches sold in one day are one good day, not several reasons to ask more.
  if (by > 0) { if (own(seller.raised ?? {}, o.item) === dayOf(s.tick)) return; (seller.raised ??= {})[o.item] = dayOf(s.tick); }
  seller.asking[o.item] = Math.max(1, o.unitPrice + by);
}

function marketReach(s: WorldState, ch: Character, /** What is their own can be fetched from there all the same. */ evenRuined = false): Reach | null {
  const markets = Object.values(s.buildings).filter(b => b.kind === 'market' && !b.site && (evenRuined || !isNewLand(s) || usable(s, b))).map(b => footprint(s.rules, b));
  markets.sort((a, b) => distance(ch.pos, a) - distance(ch.pos, b));
  return markets[0] ? { rect: markets[0], range: 1 } : null;
}

/** What someone has up for sale of one kind, the dearest first. */
const listings = (s: WorldState, by: Id, item: string): Offer[] => Object.values(s.offers).filter(o => o.by === by && o.side === 'sell' && o.item === item).sort((a, b) => b.unitPrice - a.unitPrice);
/** Goods, or the coins put aside for them, go back to whoever made the offer. */
function takeBack(s: WorldState, o: Offer, qty: number): void {
  if (qty >= o.qty) return closeOffer(s, o, true);
  const from = { kind: 'offer' as const, id: o.id }, to = { kind: 'character' as const, id: o.by };
  if (o.side !== 'buy') moveItem(s, from, to, o.item, qty); else moveCoins(s, from, to, qty * o.unitPrice);
  o.qty -= qty;
}
const counter = (s: WorldState, b: Building | undefined): Reach | null => (b ? { rect: footprint(s.rules, b), range: 1 } : null);
export const postOffer: ActionKind<'post_offer'> = {
  reach: (s, ch, a) => (a.side === 'sell' ? counter(s, shopFor(s, ch)) : marketReach(s, ch)),
  check: (s, ch, a) => {
    if (!(a.side === 'sell' ? shopFor(s, ch) : marketReach(s, ch))) return 'bad_target';
    if (!own(s.rules.items, a.item) || !isWhole(a.qty) || !isWhole(a.unitPrice) || !isWhole(a.qty * a.unitPrice)) return 'invalid';
    if (a.side === 'sell') return countItem(s, holderOf(ch), a.item) + listings(s, ch.id, a.item).reduce((n, o) => n + o.qty, 0) >= a.qty ? null : 'no_item';
    return ch.coins >= a.qty * a.unitPrice ? null : 'no_coins';
  },
  coins: (_s, _ch, a) => (a.side === 'buy' ? a.qty * a.unitPrice : 0),
  finish: (c, ch, a) => {
    const s = c.state;
    // Offering again what is up already is how a price is changed. People tried to for days, and could not.
    let short = a.side === 'sell' ? a.qty - countItem(s, holderOf(ch), a.item) : 0;
    for (const o of listings(s, ch.id, a.item)) { if (short <= 0) break; const n = Math.min(short, o.qty); takeBack(s, o, n); short -= n; }
    const id = newId(s, 'o');
    s.offers[id] = {
      id, by: ch.id, side: a.side, item: a.item, qty: a.qty, unitPrice: a.unitPrice, items: [], coins: 0,
      postedTick: s.tick, expiresTick: s.tick + Math.round(num(s.rules, 'offer.days') * TICKS_PER_DAY),
    };
    if (a.side === 'sell' && isNewLand(s)) { const shop = shopFor(s, ch)!; s.offers[id].shop = shop.id; inUse(s, shop); }
    if (a.side === 'sell') { ch.asking[a.item] = a.unitPrice; moveItem(s, holderOf(ch), { kind: 'offer', id }, a.item, a.qty); }
    else moveCoins(s, holderOf(ch), { kind: 'offer', id }, a.qty * a.unitPrice);
    note(c, 'offer_posted', { side: a.side, item: a.item, qty: a.qty, unitPrice: a.unitPrice });
  },
};

/** Whoever sells in a place of their own has a use for it. */
const inUse = (s: WorldState, b: Building): void => { if (b.ownerId !== null) b.used = s.tick; };
/** After a sale at the counter: what whoever keeps the common stall gets of it from the one whose goods they were. And who sold it, and where. */
export function overCounter(s: WorldState, o: Offer, shop: Building, keeper: Character | undefined, total: number): { shop: Id; at: string; keeper?: Id } {
  const other = keeper && keeper.id !== o.by ? keeper : undefined, share = other && shop.kind === 'market' ? shareOf(total) : 0;
  if (share > 0) moveCoins(s, { kind: 'character', id: o.by }, holderOf(other!), share);
  inUse(s, shop); return { shop: shop.id, at: shop.kind, ...(other ? { keeper: other.id } : {}) };
}
/** So long nobody touches what waits for somebody. */
const KEPT_DAYS = 30;
/** They were just about to buy this from somebody else. By habit they look again at what they still need. */
export function thinkAgain(s: WorldState, c: Character, item: string): void {
  const a = c.driver === 'routine' ? c.current?.action : undefined, o = a?.type === 'take_offer' ? own(s.offers, a.offerId) : undefined; if (o?.side === 'sell' && o.by !== c.id && o.item === item) { c.current = null; c.plan = []; }
}
/** Puts something by for somebody who has it paid for already, at the market or, if the town bought it, in that shop. */
export function putBy(s: WorldState, by: Id, item: string, qty: number, unitPrice: number, shop?: Id): Holder {
  let kept = Object.values(s.offers).find(x => x.by === by && x.side === 'kept' && x.item === item && x.shop === shop);
  if (kept) kept.qty += qty; else { const id = newId(s, 'o'); kept = s.offers[id] = { id, by, side: 'kept', item, qty, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + KEPT_DAYS * TICKS_PER_DAY, ...(shop ? { shop, gift: true as const } : {}) }; }
  return { kind: 'offer', id: kept.id };
}
/** Where goods go that somebody ordered: into their hands if they stand there, or else they are put by for them. */
const isAtMarket = (s: WorldState, c: Character): boolean => { const at = marketReach(s, c); return !!at && c.status === 'awake' && distance(c.pos, at.rect) <= at.range; };
function orderedBy(s: WorldState, o: Offer, qty: number): Holder {
  const buyer = s.characters[o.by]!; if (isAtMarket(s, buyer)) { thinkAgain(s, buyer, o.item); return holderOf(buyer); }
  return putBy(s, o.by, o.item, qty, o.unitPrice);
}
export const takeOffer: ActionKind<'take_offer'> = {
  reach: (s, ch, a) => { const o = own(s.offers, a.offerId); return (o && counter(s, shopOf(s, o, ch))) ?? marketReach(s, ch, o?.by === ch.id); },
  check: (s, ch, a) => {
    const o = own(s.offers, a.offerId);
    if (!o || !own(s.characters, o.by)) return 'bad_target';
    if (!isWhole(a.qty)) return 'invalid';
    if (o.by === ch.id) return null;
    if (o.side === 'kept') return 'bad_target';
    if (!isOpen(s, o, ch)) return 'closed';
    const qty = Math.min(a.qty, o.qty);
    if (o.side === 'sell') return ch.coins >= qty * o.unitPrice ? null : 'no_coins';
    return countItem(s, holderOf(ch), o.item) >= qty ? null : 'no_item';
  },
  coins: (s, ch, a) => {
    const o = own(s.offers, a.offerId);
    return o?.side === 'sell' && o.by !== ch.id ? Math.min(a.qty, o.qty) * o.unitPrice : 0;
  },
  finish: (c, ch, a) => {
    const s = c.state, o = s.offers[a.offerId]!, qty = Math.min(a.qty, o.qty), total = qty * o.unitPrice;
    if (o.by === ch.id) { takeBack(s, o, qty); return note(c, 'offer_withdrawn', { item: o.item, qty, ...(o.side === 'kept' ? { kept: 1, ...(o.gift ? { gift: 1 } : {}) } : {}) }); }
    const shop = isNewLand(s) && o.side === 'sell' ? shopOf(s, o, ch) : undefined, keeper = shop && sellerOf(s, o, ch);
    const left = isNewLand(s) && o.side === 'buy' && !isAtMarket(s, s.characters[o.by]!), me = holderOf(ch), poster = { kind: 'character' as const, id: o.by }, held = { kind: 'offer' as const, id: o.id };
    if (o.side === 'sell') { moveItem(s, held, me, o.item, qty); moveCoins(s, me, poster, total); }
    else { moveItem(s, me, isNewLand(s) ? orderedBy(s, o, qty) : poster, o.item, qty); moveCoins(s, held, me, total); }
    o.qty -= qty; o.sold = (o.sold ?? 0) + qty; if (s.trueLots) c.args = { item: o.item, qty, total };
    if (o.qty === 0) {
      delete s.offers[o.id];
      // Sold out within a day: ask a little more next time.
      if (o.side === 'sell' && s.tick - o.postedTick <= TICKS_PER_DAY) askMore(s, o, 1);
    }
    recordSale(c, o.side === 'sell' ? o.by : ch.id, o.side === 'sell' ? ch.id : o.by, o.item, qty, total, shop ? overCounter(s, o, shop, keeper, total) : left ? { kept: 1 } : {});
  },
};

const validBundle = (s: WorldState, b: Bundle): boolean =>
  isWhole(b.coins, 0) && (b.item === null ? b.qty === 0 : isWhole(b.qty) && own(s.rules.items, b.item) !== undefined);
const has = (s: WorldState, ch: Character, b: Bundle) =>
  b.item !== null && countItem(s, holderOf(ch), b.item) < b.qty ? 'no_item' as const : ch.coins < b.coins ? 'no_coins' as const : null;
function hand(s: WorldState, from: Holder & Purse, to: Holder & Purse, b: Bundle): void {
  if (b.item !== null) moveItem(s, from, to, b.item, b.qty);
  moveCoins(s, from, to, b.coins);
}

/** What is in a bundle, in words. */
export const goodsText = (b: Bundle): string => [b.item && `${b.qty} ${b.item}`, b.coins > 0 && `${b.coins} coins`].filter(Boolean).join(' and ') || 'nothing';
/** The same exchange seen from the other side, whatever the price. */
const mirrors = (p: Proposal, give: Bundle, want: Bundle): boolean => p.give.item === want.item && p.give.qty === want.qty && p.want.item === give.item && p.want.qty === give.qty;
/** Whoever pays someone for goods has paid the bill that person sent them for the same sum. A miller once paid for the grain, then paid the bill for it. */
function settleBill(s: WorldState, payer: Id, seller: Id, paid: Bundle, got: Bundle): void {
  if (paid.coins === 0 || got.item === null) return;
  for (const x of Object.values(s.proposals)) if (x.kind === 'trade' && x.from === seller && x.to === payer && x.give.item === null && x.give.coins === 0 && x.want.item === null && x.want.coins === paid.coins) closeProposal(s, x);
}
const alike = (a: Bundle, b: Bundle): boolean => a.item === b.item && a.qty === b.qty && a.coins === b.coins;
export const trade: ActionKind<'trade'> = {
  reach: (s, _ch, a) => personReach(s, 'accept' in a ? own(s.proposals, a.accept)?.from ?? '' : 'buildingId' in a ? own(s.buildings, a.buildingId)?.ownerId ?? '' : a.targetId, 3),
  check: (s, ch, a) => {
    if ('accept' in a) {
      const p = own(s.proposals, a.accept);
      if (!p || p.to !== ch.id || agreed(p) || (p.kind === 'work' && (hired(s, p.from) || own(s.characters, p.from)?.lodged))) return 'bad_target';
      if (p.place) return !stands(s, p) ? 'bad_target' : atWork(s, s.buildings[p.place]!) ? 'busy' : null;
      return p.kind === 'work' && p.job && !canStart(s, p) ? 'bad_target' : has(s, ch, p.want);
    }
    if ('buildingId' in a) {
      const b = own(s.buildings, a.buildingId), owner = own(s.characters, b?.ownerId ?? null);
      return !b || !owner || owner === ch || owner.lodged || !canBeSold(s, b) ? 'bad_target' : !isWhole(a.coins) ? 'invalid' : ch.coins < a.coins ? 'no_coins' : owner.status === 'asleep' ? 'asleep' : null;
    }
    if (!own(s.characters, a.targetId) || a.targetId === ch.id) return 'bad_target';
    if (!validBundle(s, a.give) || !validBundle(s, a.want)) return 'invalid';
    if (a.give.item === null && a.want.item === null && a.give.coins + a.want.coins === 0) return 'invalid';
    return has(s, ch, a.give);
  },
  coins: (s, _ch, a) => ('accept' in a ? own(s.proposals, a.accept)?.want.coins ?? 0 : 'buildingId' in a ? a.coins : a.give.coins),
  finish: (c, ch, a) => {
    const s = c.state;
    if ('buildingId' in a) {
      const owner = s.buildings[a.buildingId]!.ownerId!, give = { item: null, qty: 0, coins: a.coins }, before = Object.values(s.proposals).find(p => p.place === a.buildingId && p.from === ch.id);
      // Habit asks once, and leaves it at that for a good while.
      if (ch.driver === 'routine') ch.avoid[avoidKey(a)] = s.tick + ASK_AGAIN;
      if (before) closeProposal(s, before);
      const id = propose(s, 'trade', ch.id, owner, give, { item: null, qty: 0, coins: 0 }); s.proposals[id]!.place = a.buildingId;
      hand(s, holderOf(ch), { kind: 'proposal', id }, give); return note({ ...c, targetId: owner }, 'trade_proposed', { proposal: id, kind: s.buildings[a.buildingId]!.kind, coins: a.coins });
    }
    let met: Proposal | undefined;
    if (!('accept' in a)) {
      // Nothing is asked for, so there is nothing to answer. Debts stood unpaid while the coins waited to be accepted.
      if (a.want.item === null && a.want.coins === 0) {
        const to = s.characters[a.targetId]!;
        hand(s, holderOf(ch), holderOf(to), a.give); relate(to.relationships, ch.id, 2);
        return note(c, 'traded', { got: goodsText(a.want), gave: goodsText(a.give) });
      }
      // Said again, a proposal waits longer; they may be accepting it right now. On other terms it takes the place of the one before.
      const before = Object.values(s.proposals).filter(p => p.kind === 'trade' && !p.place && p.from === ch.id && p.to === a.targetId),
        same = before.find(p => alike(p.give, a.give) && alike(p.want, a.want));
      // The other has offered the same or better already: that is a deal. Two people once took each other's offer, and one paid twice.
      met = Object.values(s.proposals).find(p => p.kind === 'trade' && !p.place && p.from === a.targetId && p.to === ch.id && mirrors(p, a.give, a.want) && a.give.coins >= p.want.coins && a.want.coins <= p.give.coins);
      if (!met && same) { same.expiresTick = s.tick + PROPOSAL_TICKS; return note(c, 'trade_proposed', { proposal: same.id }); }
      for (const p of before) closeProposal(s, p);
      if (!met) {
        settleBill(s, ch.id, a.targetId, a.give, a.want);
        const id = propose(s, 'trade', ch.id, a.targetId, a.give, a.want);
        hand(s, holderOf(ch), { kind: 'proposal', id }, a.give);
        return note(c, 'trade_proposed', { proposal: id });
      }
    }
    const p = met ?? s.proposals['accept' in a ? a.accept : '']!, from = s.characters[p.from]!, held = { kind: 'proposal' as const, id: p.id };
    if (p.kind === 'work') {
      // What it takes is put aside at once, so that it is there when the work is done, and nothing else gets made of it.
      if (p.job?.recipe) putAside(s, p, p.job.recipe);
      moveCoins(s, holderOf(ch), held, p.want.coins);
      const job = { type: 'work_for' as const, employerId: ch.id, wage: p.want.coins }, now = from.current?.action;
      p.expiresTick = s.tick + workTicks(s, from.id, job) + WORK_GRACE;
      // The answer has come, so any other request to the same employer is dropped, even one half spoken.
      for (const x of Object.values(s.proposals)) if (x !== p && x.kind === 'work' && x.from === from.id && x.to === ch.id) closeProposal(s, x);
      if (now?.type === 'wait' || (now?.type === 'work_for' && now.employerId === ch.id)) from.current = null;
      if (from.status !== 'collapsed') from.plan = [job];
      return note({ ...c, targetId: from.id }, 'hired', { wage: p.want.coins });
    }
    if (p.place) {
      const b = s.buildings[p.place]!, paid = p.give.coins; hand(s, held, holderOf(ch), p.give); delete s.proposals[p.id]; b.ownerId = from.id; if (isNewLand(s)) { b.used = s.tick; moveOn([from], b.kind, from.id); }
      // It is not theirs to sell any more, whoever else has asked.
      for (const x of Object.values(s.proposals)) if (x.place === b.id) closeProposal(s, x);
      if (isNewLand(s)) regulars(s, ch, from, 2); else likeOld(s, ch, from); return note({ ...c, targetId: from.id }, 'place_sold', { kind: b.kind, coins: paid });
    }
    hand(s, held, holderOf(ch), p.give);
    hand(s, holderOf(ch), holderOf(from), p.want);
    delete s.proposals[p.id];
    for (const x of Object.values(s.proposals)) if (x.kind === 'trade' && !x.place && x.from === ch.id && x.to === from.id && mirrors(x, p.give, p.want)) closeProposal(s, x);
    settleBill(s, from.id, ch.id, p.give, p.want); settleBill(s, ch.id, from.id, p.want, p.give);
    const goods = (b: Bundle): boolean => b.item !== null && b.coins === 0, money = (b: Bundle): boolean => b.item === null && b.coins > 0;
    if (goods(p.give) && money(p.want)) { likeOld(s, ch, from); recordSale(c, from.id, ch.id, p.give.item!, p.give.qty, p.want.coins); }
    else if (money(p.give) && goods(p.want)) { likeOld(s, ch, from); recordSale(c, ch.id, from.id, p.want.item!, p.want.qty, p.give.coins); }
    else { likeOld(s, ch, from); if (isNewLand(s)) regulars(s, ch, from, 2); note({ ...c, targetId: from.id }, 'traded', { got: goodsText(p.give), gave: goodsText(p.want) }); }
  },
};

function propose(s: WorldState, kind: Proposal['kind'], from: Id, to: Id, give: Bundle, want: Bundle): Id {
  const id = newId(s, 'p');
  s.proposals[id] = { id, kind, from, to, give: { ...give }, want: { ...want }, items: [], coins: 0, expiresTick: s.tick + PROPOSAL_TICKS };
  return id;
}

/** A work proposal holds the wage once the employer has said yes. */
const agreed = (p: Proposal): boolean => p.kind === 'work' && p.coins > 0;
export const agreement = (s: WorldState, workerId: Id, employerId: Id): Proposal | undefined =>
  Object.values(s.proposals).find(p => agreed(p) && p.from === workerId && p.to === employerId);

/** The job this person has been hired for and not yet finished. */
export const hired = (s: WorldState, workerId: Id): Proposal | undefined =>
  Object.values(s.proposals).find(p => agreed(p) && p.from === workerId);

function workTicks(s: WorldState, actorId: Id, a: { employerId: Id; wage: number }): number {
  try {
    const n = evalExpr({ state: s, events: [], actorId, args: { base_ticks: WORK_TICKS, employerId: a.employerId, wage: a.wage }, work: { left: RULE_WORK }, depth: 0 }, s.rules.actions.work_for.ticks);
    return Math.min(TICKS_PER_DAY, Math.max(1, Math.ceil(n)));
  } catch (e) { if (e instanceof WorkLimit) return 1; throw e; }
}

type Work = { node: ResourceNode } | { building: Building; /** Null if there is nothing to make, only to sell. */ recipe: string | null };
/** Where hired help is useful: a field with something left, or a workshop with ingredients to hand. Whoever is at one already stays there. */
export function workplace(s: WorldState, employerId: Id, at: Pos): Work | null {
  const here = (r: Rect): number => (distance(at, r) <= 1 ? 1 : 0);
  const node = Object.values(s.nodes).filter(n => n.ownerId === employerId && n.amount > 0).sort((a, b) => here(tile(b.pos)) - here(tile(a.pos)) || b.amount - a.amount)[0];
  // Whoever has work in their workshop did not hire anybody to cut their grain.
  if (node && (!isNewLand(s) || here(tile(node.pos)))) return { node };
  for (const building of Object.values(s.buildings).sort((a, b) => here(footprint(s.rules, b)) - here(footprint(s.rules, a)))) {
    if (building.ownerId !== employerId || !usable(s, building)) continue;
    const recipe = Object.keys(s.rules.recipes).find(r => canMake(s, employerId, building.kind, r));
    if (recipe) return { building, recipe };
  }
  // A shop with goods in it and nobody to sell them.
  const boss = isNewLand(s) ? own(s.characters, employerId) : undefined, shop = boss && shopFor(s, boss);
  if (boss && shop && shop.ownerId === employerId && usable(s, shop)) {
    const wares = Object.values(s.offers).filter(o => o.by === employerId && o.side === 'sell' && shopOf(s, o, boss) === shop);
    if (wares.some(o => !sellerOf(s, o, boss))) return { building: shop, recipe: null };
  }
  return node ? { node } : null;
}
/** Work agreed on before it was written down what: where the helper is, or else what there is to do. It never asks who keeps the shop now, since that may be the helper. */
function unwritten(s: WorldState, p: Proposal, at: Pos): Work | null {
  const near = (r: Rect): boolean => distance(at, r) <= 1, fields = Object.values(s.nodes).filter(n => n.ownerId === p.to && n.amount > 0).sort((a, b) => b.amount - a.amount), here = fields.find(n => near(tile(n.pos))); if (here) return { node: here };
  const mine = Object.values(s.buildings).filter(b => b.ownerId === p.to && usable(s, b)).sort((a, b) => Number(near(footprint(s.rules, b))) - Number(near(footprint(s.rules, a))));
  for (const building of mine) { const recipe = Object.keys(s.rules.recipes).find(r => canMake(s, p.to, building.kind, r)); if (recipe) return { building, recipe }; }
  const boss = own(s.characters, p.to), shop = boss && shopFor(s, boss); if (shop && shop.ownerId === p.to && (near(footprint(s.rules, shop)) || Object.values(s.offers).some(o => o.by === p.to && o.side === 'sell' && shopOf(s, o, boss) === shop))) return { building: shop, recipe: null };
  return fields[0] ? { node: fields[0] } : null;
}
/** Writes that down in a town saved before, once, with what the work takes put aside. Where there is nothing left to do, all goes back. */
export function writeDownJobs(s: WorldState): void {
  if (!isNewLand(s)) return;
  for (const p of Object.values(s.proposals)) if (p.kind === 'work' && !p.job) {
    const from = own(s.characters, p.from), w = from && unwritten(s, p, from.pos); if (!w) { closeProposal(s, p); continue; }
    p.job = jobOf(w); if (agreed(p) && p.job.recipe) putAside(s, p, p.job.recipe);
  }
}
/** What was agreed on stays as it was, whatever comes in or goes out in the meantime. Only a field that is bare is changed for another. */
function agreedWork(s: WorldState, p: Proposal, at: Pos): Work | null {
  const j = p.job; if (!j) return isNewLand(s) ? unwritten(s, p, at) : workplace(s, p.to, at);
  if (j.recipe === undefined) { const mine = Object.values(s.nodes).filter(n => n.ownerId === p.to && n.amount > 0), node = mine.find(n => n.id === j.at) ?? mine.sort((a, b) => b.amount - a.amount)[0]; return node ? { node } : null; }
  const building = own(s.buildings, j.at); return building && building.ownerId === p.to && usable(s, building) ? { building, recipe: j.recipe } : null;
}
const jobOf = (w: Work): NonNullable<Proposal['job']> => ('node' in w ? { at: w.node.id } : { at: w.building.id, recipe: w.recipe });
/** Whether what they asked for is still the work there is. */
export function sameWork(s: WorldState, p: Proposal, at: Pos): boolean { const w = p.job && workplace(s, p.to, at), j = w && jobOf(w); return !p.job || (!!j && j.at === p.job.at && j.recipe === p.job.recipe); }
/** How many times over somebody hired could make this with what its owner has. */
function batches(s: WorldState, id: Id, recipe: string): number {
  const r = own(s.rules.recipes, recipe); return r ? Math.min(HIRED_YIELD, ...Object.entries(r.in).map(([i, n]) => Math.floor(countItem(s, { kind: 'character', id }, i) / n))) : 0;
}
/** All that so many batches take, counted once and before anything is moved. */
function putAside(s: WorldState, p: Proposal, recipe: string): void {
  const times = batches(s, p.to, recipe); if (times > 0) for (const [item, n] of Object.entries(own(s.rules.recipes, recipe)!.in)) moveItem(s, { kind: 'character', id: p.to }, { kind: 'proposal', id: p.id }, item, n * times);
}
function canStart(s: WorldState, p: Proposal): boolean {
  const w = agreedWork(s, p, own(s.characters, p.from)?.pos ?? { x: 0, y: 0 }); if (!w || 'node' in w) return !!w;
  // A law may have moved the making of it to another kind of place since they asked.
  return w.recipe !== null ? own(s.rules.recipes, w.recipe)?.building === w.building.kind && batches(s, p.to, w.recipe) > 0 : Object.values(s.offers).some(o => o.by === p.to && o.side === 'sell' && shopOf(s, o, s.characters[p.to]!) === w.building);
}
/** Whether what was offered for a place can still be accepted: it is theirs, and one that can be sold. */
const stands = (s: WorldState, p: Proposal): boolean => { const b = own(s.buildings, p.place ?? null); return !!b && b.ownerId === p.to && canBeSold(s, b); };
/** Whether somebody is making something in there, for themselves or for its owner, or has been taken on to. */
export const atWork = (s: WorldState, b: Building): boolean => Object.values(s.characters).some(c => c.current?.phase === 'doing' && c.current.action.type === 'craft' && c.current.action.targetId === b.id)
  || Object.values(s.proposals).some(p => { if (!agreed(p) || p.to !== b.ownerId) return false; const w = own(s.characters, p.from) && agreedWork(s, p, s.characters[p.from]!.pos); return !!w && 'building' in w && w.building === b; });
/** What somebody has up for sale of this. */
export const listedBy = (s: WorldState, id: Id, item: string): number => Object.values(s.offers).reduce((n, o) => (o.side === 'sell' && o.by === id && o.item === item ? n + o.qty : n), 0);
/** Where someone hired works, once they have been taken on. */
export const jobSite = (s: WorldState, ch: Character, employerId: Id): Work | null => { const p = agreement(s, ch.id, employerId); return p ? agreedWork(s, p, ch.pos) : null; };
export const holdsJobAt = (s: WorldState, ch: Character, b: Building): boolean => { const w = b.ownerId ? jobSite(s, ch, b.ownerId) : null; return !!w && 'building' in w && w.building === b; };
function canMake(s: WorldState, id: Id, building: string, recipe: string): boolean {
  const r = s.rules.recipes[recipe]!;
  return r.building === building && Object.entries(r.in).every(([i, n]) => countItem(s, { kind: 'character', id }, i) >= n);
}

export function worstPublicBuilding(s: WorldState): Building | undefined {
  return Object.values(s.buildings).filter(b => b.ownerId === null && b.condition < 100).sort((a, b) => a.condition - b.condition)[0];
}

export const workFor: ActionKind<'work_for'> = {
  reach: (s, ch, a) => {
    if (a.employerId === 'treasury') return frontReach(s, worstPublicBuilding(s)?.id ?? null);
    if (!agreement(s, ch.id, a.employerId)) return personReach(s, a.employerId, 3);
    const w = jobSite(s, ch, a.employerId);
    return !w ? null : 'node' in w ? { rect: tile(w.node.pos), range: 1 } : buildingReach(s, w.building.id);
  },
  check: (s, ch, a) => {
    if (a.employerId === 'treasury') {
      if (!worstPublicBuilding(s)) return 'bad_target';
      return s.treasury >= fee(s) ? null : 'no_coins';
    }
    if (!own(s.characters, a.employerId) || a.employerId === ch.id || !(agreement(s, ch.id, a.employerId) ? jobSite(s, ch, a.employerId) : workplace(s, a.employerId, ch.pos))) return 'bad_target';
    return isWhole(a.wage) ? null : 'invalid';
  },
  baseTicks: (s, ch, a) => (a.employerId === 'treasury' || agreement(s, ch.id, a.employerId) ? WORK_TICKS : 10),
  finish: (c, ch, a) => {
    const s = c.state;
    if (a.employerId === 'treasury') {
      const b = worstPublicBuilding(s)!, wage = fee(s);
      b.condition = Math.min(100, b.condition + PUBLIC_REPAIR);
      moveCoins(s, { kind: 'treasury' }, holderOf(ch), wage);
      return note(c, 'public_work', { wage, kind: b.kind });
    }
    const p = agreement(s, ch.id, a.employerId);
    if (!p) {
      if (ch.driver === 'routine') ch.avoid[avoidKey(a)] = s.tick + TICKS_PER_DAY;
      const none = { item: null, qty: 0, coins: 0 };
      const id = propose(s, 'work', ch.id, a.employerId, none, { ...none, coins: a.wage }); if (isNewLand(s)) s.proposals[id]!.job = jobOf(workplace(s, a.employerId, ch.pos)!);
      return note({ ...c, targetId: a.employerId }, 'work_proposed', { proposal: id, wage: a.wage });
    }
    const w = agreedWork(s, p, ch.pos)!, boss = { kind: 'character' as const, id: a.employerId };
    if ('node' in w) {
      const item = own(s.rules.nodes, w.node.kind)?.item, qty = Math.min(HIRED_YIELD, w.node.amount);
      w.node.amount -= qty; leaveBare(s, w.node);
      if (item) createItem(s, boss, item, qty);
    } else if (w.recipe !== null) {
      const r = own(s.rules.recipes, w.recipe), from: Holder = p.job ? { kind: 'proposal', id: p.id } : boss;
      for (let i = 0; r && i < HIRED_YIELD && r.building === w.building.kind && Object.entries(r.in).every(([item, n]) => countItem(s, from, item) >= n); i++) {
        for (const [item, n] of Object.entries(r.in)) destroyItem(s, from, item, n);
        createItem(s, boss, r.out, r.qty); if (isNewLand(s)) w.building.used = s.tick;
      }
    }
    const wage = p.coins;
    moveCoins(s, { kind: 'proposal', id: p.id }, holderOf(ch), wage);
    // What was put aside and not needed goes back.
    closeProposal(s, p);
    note({ ...c, targetId: a.employerId }, 'worked', { wage });
  },
};

/** Gives back whatever is held. If its owner is gone, goods are left on the ground and coins go to the town. */
function refund(s: WorldState, held: (Offer | Proposal), kind: 'offer' | 'proposal', ownerId: Id): void {
  const from = { kind, id: held.id }, owner = own(s.characters, ownerId);
  let to: Holder = { kind: 'character', id: ownerId };
  if (!owner && held.items.length > 0) {
    const market = Object.values(s.buildings).find(b => b.kind === 'market');
    to = { kind: 'pile', id: newId(s, 'g') };
    s.piles[to.id] = { id: to.id, pos: { ...(market?.pos ?? { x: 0, y: 0 }) }, items: [], day: dayOf(s.tick) };
  }
  for (const item of new Set(held.items.map(k => k.item))) moveItem(s, from, to, item, countItem(s, from, item));
  moveCoins(s, from, owner ? { kind: 'character', id: ownerId } : { kind: 'treasury' }, held.coins);
}
export function closeOffer(s: WorldState, o: Offer, /** They are there and take it. */ inHand = false): void {
  // What waits for somebody is at that counter, wherever they are themselves. If they do not come for it, that is where it lies.
  const at = o.side === 'kept' && !inHand ? own(s.buildings, o.shop ?? null) ?? Object.values(s.buildings).find(b => b.kind === 'market' && !b.site) : undefined;
  if (at && countItem(s, { kind: 'offer', id: o.id }, o.item) > 0) {
    const id = newId(s, 'g'); s.piles[id] = { id, pos: beside(s, footprint(s.rules, at)) ?? { ...at.pos }, items: [], day: dayOf(s.tick) }; moveItem(s, { kind: 'offer', id: o.id }, { kind: 'pile', id }, o.item, o.qty);
  }
  refund(s, o, 'offer', o.by); delete s.offers[o.id];
}
/** A trade returns to whoever proposed it; a wage returns to the employer. */
export function closeProposal(s: WorldState, p: Proposal): void {
  refund(s, p, 'proposal', p.kind === 'work' ? p.to : p.from);
  delete s.proposals[p.id];
}

/** When the next offer runs out. An offer never changes its end, and a new one takes a new id, so until then there is nothing to look for. */
const nextEnd = new WeakMap<WorldState['offers'], { nextId: number; tick: number }>();
export function expireOffers(s: WorldState, events: WorldEvent[]): void {
  const known = nextEnd.get(s.offers);
  if (known?.nextId !== s.nextId || known.tick <= s.tick) {
    endOffers(s, events);
    nextEnd.set(s.offers, { nextId: s.nextId, tick: Object.values(s.offers).reduce((t, o) => Math.min(t, o.expiresTick), Infinity) });
  }
  for (const p of Object.values(s.proposals)) if (p.expiresTick <= s.tick || (p.place && !stands(s, p))) closeProposal(s, p);
}
function endOffers(s: WorldState, events: WorldEvent[]): void {
  for (const o of Object.values(s.offers)) if (o.expiresTick <= s.tick) {
    closeOffer(s, o);
    // Too dear only if hardly any of it went. Whoever sells by the pile never sells out, and could once only ask less: down to one coin.
    if (o.side === 'sell') { const part = (o.sold ?? 0) / ((o.sold ?? 0) + o.qty); if (part < SOLD_WELL) askMore(s, o, -1); else if (part >= SOUGHT) askMore(s, o, 1); }
    events.push({ tick: s.tick, type: 'offer_expired', actorId: o.by, data: { item: o.item, qty: o.qty, ...(o.side === 'kept' ? { kept: 1 } : {}) } });
  }
}

/** Returns everything held by offers and proposals whose action has been switched off. What has been paid for already stays where it is: it can still be fetched, or can be again once fetching is allowed. */
export function releaseDisabled(s: WorldState): void {
  const on = s.rules.actions;
  if (!on.post_offer.enabled || !on.take_offer.enabled) for (const o of Object.values(s.offers)) if (o.side !== 'kept') closeOffer(s, o);
  for (const p of Object.values(s.proposals)) if (!on[p.kind === 'trade' ? 'trade' : 'work_for'].enabled) closeProposal(s, p);
}
