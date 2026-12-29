import type { Action, Character } from '@metaville/shared';
import { applyTick, countItem, createItem, createWorld, destroyItem, routinePlan } from '../src/index';
import { atStall } from './helpers';

export const bag = (c: Character) => ({ kind: 'character' as const, id: c.id }), qty = { arg: 'qty' };
export const least = (n: number): object => ({ cmp: '>=', a: qty, b: n }), most = (n: number): object => ({ cmp: '<=', a: qty, b: n }), over = (n: number, take: number): object => ({ op: '*', a: take, b: { op: 'max', a: 0, b: { op: '-', a: qty, b: n } } }), under = (n: number, take: number): object => ({ op: '*', a: take, b: { op: 'max', a: 0, b: { op: '-', a: n, b: qty } } });
export const from = (who: string, amount: number | object): object => ({ do: 'transfer_coins', from: who, to: 'treasury', amount });
/** A dry morning at the market. Nobody but whom a test names does anything by habit. */
export function market(flag = true) {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), of = (job: string): Character => all.find(c => c.job === job)!; s.creatures = {}; s.offers = {}; s.tick = 72000 + 10 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; if (!flag) { delete s.trueLots; delete s.fullCost; }
  s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: 47, y: 47 }, ownerId: null, condition: 100 } as never; for (const id in s.nodes) if (['rock', 'ore_vein'].includes(s.nodes[id]!.kind)) s.nodes[id]!.amount = 0;
  for (const c of all) { c.driver = 'human'; c.plan = []; c.current = null; c.needs = { fed: 100, energy: 100, health: 100 }; for (const k of new Set(c.items.map(i => i.item))) destroyItem(s, bag(c), k, countItem(s, bag(c), k)); createItem(s, bag(c), 'tool', 1); }
  const purse = (c: Character, n: number): void => { s.treasury += c.coins - n; c.coins = n; };
  return { s, all, of, purse, give: (c: Character, item: string, n: number): void => createItem(s, bag(c), item, n),
    law: (requires: object | true, coins: object | number = 0, effects: object[] = []): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions, take_offer: { ...s.rules.actions.take_offer, requires: requires as never, coins: coins as never, effects: effects as never } } }; },
    onSale: (when: object | true, effect: object): void => { s.rules = { ...s.rules, triggers: [...s.rules.triggers, { id: 'extra', on: 'item_sold', when, effects: [effect] } as never] }; },
    walk: (coins: number): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins } } }; },
    sells: (c: Character, item: string, n: number, unitPrice: number): string => { const id = `s_${item}`; s.offers[id] = { id, by: c.id, side: 'sell', item, qty: n, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: 9e6 }; s.nextId++; createItem(s, { kind: 'offer', id }, item, n); atStall(s, c.id); return id; },
    wants: (c: Character, item: string, n: number, unitPrice: number): string => { const id = `b_${item}_${unitPrice}`; s.offers[id] = { id, by: c.id, side: 'buy', item, qty: n, unitPrice, items: [], coins: n * unitPrice, postedTick: s.tick, expiresTick: 9e6 }; s.nextId++; s.treasury -= Math.max(0, n * unitPrice - c.coins); c.coins = Math.max(0, c.coins - n * unitPrice); return id; },
    first: (c: Character): Action | undefined => { c.driver = 'routine'; return routinePlan(s, c.id)[0]; }, run: (n: number, ok = (): boolean => false) => { const seen = []; for (let i = 0; i < n && !ok(); i++) seen.push(...applyTick(s, [])); return seen; } };
}
