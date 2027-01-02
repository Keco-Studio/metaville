import { hourOf, own, type Building, type Character, type Offer, type WorldState } from '@metaville/shared';
import { holdsJobAt } from './market';
import { isNewLand } from './needs';
import { distance, footprint } from './path';
import { usable } from './kinds';

// Things are sold in a shop, by somebody who is in it: the owner, or whoever keeps it for them.

/** What the keeper of the common stall gets of each sale there, from the one whose goods they were. */
const SHARE = 0.1;
export const shareOf = (total: number): number => Math.max(total >= 5 ? 1 : 0, Math.floor(total * SHARE));
const LIVED_IN = new Set(['house', 'hut', 'inn', 'well', 'market']);
/** A place of somebody's own to sell in. */
const isOwnShop = (s: WorldState, b: Building): boolean => b.ownerId !== null && !LIVED_IN.has(b.kind) && usable(s, b);
const marketOf = (s: WorldState, ch: Character): Building | undefined => Object.values(s.buildings).filter(b => b.kind === 'market' && (isNewLand(s) ? usable(s, b) : !b.site)).sort((a, b) => distance(ch.pos, footprint(s.rules, a)) - distance(ch.pos, footprint(s.rules, b)))[0];
/** Where this person puts up what they sell: at their own place, or else at the market. */
export const shopFor = (s: WorldState, ch: Character): Building | undefined => (isNewLand(s) ? Object.values(s.buildings).find(b => b.ownerId === ch.id && isOwnShop(s, b)) : undefined) ?? marketOf(s, ch);
/** Where an offer is. What the town bought for somebody waits where it was bought. Orders hang at the market, and so does whatever was in a shop that is no more. */
export function shopOf(s: WorldState, o: Offer, ch: Character): Building | undefined {
  const b = own(s.buildings, o.shop ?? null); return b && (o.side === 'kept' || (o.side === 'sell' && b.kind !== 'market' && b.ownerId === o.by && isOwnShop(s, b))) ? b : marketOf(s, ch);
}
export const isThere = (s: WorldState, c: Character, b: Building): boolean => c.status === 'awake' && !c.lodged && c.current?.phase !== 'walking' && distance(c.pos, footprint(s.rules, b)) <= 1;
/** Whether they are in there now to sell what others have made. */
export const keeps = (s: WorldState, c: Character, b: Building): boolean => {
  const a = c.current?.phase === 'doing' ? c.current.action : undefined;
  return !!a && (a.type === 'wait' ? a.shopId === b.id : a.type === 'work_for' && a.employerId === b.ownerId && holdsJobAt(s, c, b)) && isThere(s, c, b);
};
export function keeperOf(s: WorldState, b: Building): Character | undefined { for (const id in s.characters) if (keeps(s, s.characters[id]!, b)) return s.characters[id]; return undefined; }
/** Who hands this over: whoever is selling it, if they are there, or else whoever keeps the place. Nobody means it is closed. */
export function sellerOf(s: WorldState, o: Offer, buyer: Character): Character | undefined {
  const b = shopOf(s, o, buyer); if (!b) return undefined; const by = own(s.characters, o.by); return by && isThere(s, by, b) ? by : keeperOf(s, b);
}
export const isOpen = (s: WorldState, o: Offer, buyer: Character): boolean => !isNewLand(s) || o.by === buyer.id || (o.side === 'buy' ? shopOf(s, o, buyer) : sellerOf(s, o, buyer)) !== undefined;
/** For a town in which everybody else stands still: those who keep a shop go on doing so, and the rest stop. */
export function holdStill(s: WorldState, c: Character): void {
  if (c.current?.phase === 'doing' && isNewLand(s) && Object.values(s.buildings).some(b => keeps(s, c, b))) c.current.ticksLeft = 1e6; else c.current = null;
}

/** When somebody should be at the stall. */
export const isTrading = (s: WorldState): boolean => { const h = hourOf(s.tick); return h >= 7 && h < 20; };
/** The stall, if there are goods on it and nobody is there to sell them, or on the way. */
export function unkept(s: WorldState, ch: Character): Building | undefined {
  const b = isNewLand(s) && isTrading(s) ? marketOf(s, ch) : undefined; if (!b || !usable(s, b) || !Object.values(s.offers).some(o => o.side === 'sell' && shopOf(s, o, ch) === b)) return undefined;
  return Object.values(s.characters).some(c => c !== ch && [c.current?.action, ...c.plan].some(a => a?.type === 'wait' && a.shopId === b.id)) ? undefined : b;
}
/** What is for sale at each market, the most of it first: for those who watch. */
export function marketStock(s: WorldState): Record<string, { item: string; qty: number }[]> {
  const all: Record<string, Record<string, number>> = {};
  // In a settled town whatever is for sale can be bought at any market, wherever the seller is.
  const every = isNewLand(s) ? null : Object.values(s.buildings).filter(b => b.kind === 'market' && !b.site);
  for (const o of Object.values(s.offers)) {
    const by = own(s.characters, o.by); if (!by || o.side !== 'sell' || o.qty <= 0) continue;
    const b = every ? undefined : shopOf(s, o, by); for (const m of every ?? (b?.kind === 'market' ? [b] : [])) { const at = (all[m.id] ??= {}); at[o.item] = (own(at, o.item) ?? 0) + o.qty; }
  }
  return Object.fromEntries(Object.entries(all).map(([id, at]) => [id, Object.entries(at).map(([item, qty]) => ({ item, qty })).sort((a, b) => b.qty - a.qty || (a.item < b.item ? -1 : 1))]));
}
/** What there is in a workplace of the things that are worked up and made there: all that its owner has, and has put up for sale. Undefined where nothing is made. */
export function workStock(s: WorldState, b: Building): { item: string; qty: number }[] | undefined {
  const by = b.site || b.kind === 'market' ? undefined : own(s.characters, b.ownerId); if (!by) return undefined;
  const all: Record<string, number> = {}; for (const r of Object.values(s.rules.recipes)) if (r.building === b.kind) for (const i of [r.out, ...Object.keys(r.in)]) all[i] = 0;
  for (const k of by.items) if (own(all, k.item) !== undefined) all[k.item]! += k.qty;
  for (const o of Object.values(s.offers)) if (o.by === by.id && o.side === 'sell' && own(all, o.item) !== undefined) all[o.item]! += o.qty;
  const has = Object.entries(all).filter(([, n]) => n > 0).map(([item, qty]) => ({ item, qty })); return Object.keys(all).length ? has.sort((a, c) => (a.item < c.item ? -1 : a.item > c.item ? 1 : 0)) : undefined;
}
/** What can be bought in each shop that somebody has of their own, empty where nothing is for sale just now: for those who watch. */
export function shopGoods(s: WorldState): Record<string, { item: string; qty: number }[]> {
  const all: Record<string, { item: string; qty: number }[]> = {}; if (!isNewLand(s)) return all;
  for (const b of Object.values(s.buildings)) if (isOwnShop(s, b)) all[b.id] = [];
  for (const o of Object.values(s.offers)) {
    const by = own(s.characters, o.by), at = by && o.side === 'sell' && o.qty > 0 ? own(all, shopOf(s, o, by)?.id ?? null) : undefined; if (!at) continue;
    const same = at.find(x => x.item === o.item); if (same) same.qty += o.qty; else at.push({ item: o.item, qty: o.qty });
  }
  for (const at of Object.values(all)) at.sort((a, b) => (a.item < b.item ? -1 : 1));
  return all;
}
/** What is on show in each shop, first of all what can be bought there now: for those who watch. */
export function shopFronts(s: WorldState): Record<string, { wares: string; open: boolean }> {
  const all: Record<string, { wares: string; open: boolean }> = {}; if (!isNewLand(s)) return all;
  for (const o of Object.values(s.offers)) { const by = own(s.characters, o.by), b = by && o.side === 'sell' ? shopOf(s, o, by) : undefined; if (!b || own(all, b.id)?.open) continue; const open = sellerOf(s, o, by!) !== undefined; if (open || !own(all, b.id)) all[b.id] = { wares: o.item, open }; }
  return all;
}
