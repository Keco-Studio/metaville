import { gardenRect } from './garden';
import { distance } from './path';
import type { WorldState } from '@metaville/shared';

/** Compares every coin and item in the world with the ledger. Empty when it all adds up. */
export function audit(s: WorldState): string[] {
  const problems: string[] = [];
  const items = new Map<string, number>();
  let coins = s.treasury;
  const amount = (n: number, where: string): void => {
    if (!Number.isSafeInteger(n) || n < 0) problems.push(`${where} is ${n}`);
  };
  amount(s.treasury, 'treasury');
  const holders = [s.characters, s.piles, s.offers, s.proposals].flatMap(r => Object.values(r));
  const extra = s.willow ? [s.willow.counter] : [];
  for (const h of [...holders, ...extra]) {
    if ('coins' in h) { coins += h.coins; amount(h.coins, `${h.id} coins`); }
    for (const k of h.items) {
      amount(k.qty, `${h.id} ${k.item}`);
      items.set(k.item, (items.get(k.item) ?? 0) + k.qty);
    }
  }
  if (coins !== s.ledger.coins) problems.push(`coins: found ${coins}, expected ${s.ledger.coins}`);
  for (const item of new Set([...items.keys(), ...Object.keys(s.ledger.items)])) {
    const found = items.get(item) ?? 0, want = s.ledger.items[item] ?? 0;
    if (found !== want) problems.push(`${item}: found ${found}, expected ${want}`);
  }
  for (const b of Object.values(s.buildings)) if (b.garden && s.roads) { const r = gardenRect(b.garden); for (const i of s.roads.laid) if (distance({ x: i % s.width, y: Math.floor(i / s.width) }, r) === 0) problems.push(`${b.id} garden lies under a road`); }
  return problems;
}
