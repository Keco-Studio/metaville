import { dayOf, own, type Id, type Stack, type WorldState } from '@metaville/shared';

// The only code that moves, creates or destroys goods and coins. The ledger holds the totals that
// should exist; only createItem, destroyItem, wearTool, mintCoins and burnCoins change it.

export type Holder = { kind: 'character' | 'pile' | 'offer' | 'proposal' | 'counter'; id: Id };
export type Purse = { kind: 'character' | 'offer' | 'proposal' | 'counter'; id: Id } | { kind: 'treasury' };

/** No amount of printing takes the world past this, so totals always stay exact. */
const MOST = 1e12;
const whole = (n: number): boolean => Number.isSafeInteger(n) && n > 0;

function stacksOf(s: WorldState, h: Holder): Stack[] | undefined {
  switch (h.kind) {
    case 'character': return own(s.characters, h.id)?.items;
    case 'pile': return own(s.piles, h.id)?.items;
    case 'offer': return own(s.offers, h.id)?.items;
    case 'proposal': return own(s.proposals, h.id)?.items;
    case 'counter': return s.willow?.counter.id === h.id ? s.willow.counter.items : undefined;
  }
}

const count = (stacks: Stack[], item: string): number =>
  stacks.reduce((n, k) => (k.item === item ? n + k.qty : n), 0);

/** Keeps stacks oldest first, merging only identical ones. */
function put(stacks: Stack[], add: Stack): void {
  const same = stacks.find(k => k.item === add.item && k.bornDay === add.bornDay && k.wear === add.wear);
  if (same) { same.qty += add.qty; return; }
  const at = stacks.findIndex(k => k.bornDay > add.bornDay);
  stacks.splice(at < 0 ? stacks.length : at, 0, { ...add });
}

/** Removes the oldest units. The caller has checked there are enough. */
function take(stacks: Stack[], item: string, qty: number): Stack[] {
  const out: Stack[] = [];
  for (let i = 0; i < stacks.length && qty > 0;) {
    const k = stacks[i]!;
    if (k.item !== item) { i++; continue; }
    const n = Math.min(k.qty, qty);
    out.push({ ...k, qty: n });
    qty -= n; k.qty -= n;
    if (k.qty === 0) stacks.splice(i, 1); else i++;
  }
  return out;
}

export const countItem = (s: WorldState, h: Holder, item: string): number => count(stacksOf(s, h) ?? [], item);

export function createItem(s: WorldState, h: Holder, item: string, qty: number): void {
  const to = stacksOf(s, h);
  const there = own(s.ledger.items, item) ?? 0;
  if (!to || !whole(qty) || there >= MOST) return;
  qty = Math.min(qty, MOST - there);
  put(to, { item, qty, bornDay: dayOf(s.tick), wear: 0 });
  s.ledger.items[item] = there + qty;
}

export function destroyItem(s: WorldState, h: Holder, item: string, qty: number): boolean {
  const from = stacksOf(s, h);
  if (!from || !whole(qty) || count(from, item) < qty) return false;
  take(from, item, qty);
  s.ledger.items[item] = (own(s.ledger.items, item) ?? 0) - qty;
  return true;
}

export function moveItem(s: WorldState, from: Holder, to: Holder, item: string, qty: number): boolean {
  const a = stacksOf(s, from), b = stacksOf(s, to);
  if (!a || !b || !whole(qty) || count(a, item) < qty) return false;
  for (const k of take(a, item, qty)) put(b, k);
  return true;
}

function purse(s: WorldState, p: Purse): { get(): number; add(n: number): void } | undefined {
  if (p.kind === 'treasury') return { get: () => s.treasury, add: n => { s.treasury += n; } };
  const o = p.kind === 'counter' ? (s.willow?.counter.id === p.id ? s.willow.counter : undefined) : p.kind === 'character' ? own(s.characters, p.id) : p.kind === 'offer' ? own(s.offers, p.id) : own(s.proposals, p.id);
  return o && { get: () => o.coins, add: n => { o.coins += n; } };
}

export function moveCoins(s: WorldState, from: Purse, to: Purse, amount: number): boolean {
  const a = purse(s, from), b = purse(s, to);
  if (!a || !b || !whole(amount) || a.get() < amount) return false;
  a.add(-amount); b.add(amount);
  return true;
}

export function mintCoins(s: WorldState, to: Purse, amount: number): void {
  const p = purse(s, to);
  if (!p || !whole(amount) || s.ledger.coins >= MOST) return;
  amount = Math.min(amount, MOST - s.ledger.coins);
  p.add(amount); s.ledger.coins += amount;
}

export function burnCoins(s: WorldState, from: Purse, amount: number): boolean {
  const p = purse(s, from);
  if (!p || !whole(amount) || p.get() < amount) return false;
  p.add(-amount); s.ledger.coins -= amount;
  return true;
}

export const newId = (s: WorldState, prefix: string): Id => `${prefix}${s.nextId++}`;

/** Uses a tool once. The most worn one goes first, and is destroyed when it reaches its limit. */
export function wearTool(s: WorldState, h: Holder, item: string, limit: number | null): void {
  const stacks = stacksOf(s, h);
  const used = stacks?.filter(k => k.item === item).sort((a, b) => b.wear - a.wear)[0];
  if (!stacks || !used || limit === null) return;
  used.qty--;
  if (used.qty === 0) stacks.splice(stacks.indexOf(used), 1);
  if (used.wear + 1 < limit) put(stacks, { ...used, qty: 1, wear: used.wear + 1 });
  else s.ledger.items[item] = (own(s.ledger.items, item) ?? 0) - 1;
}
