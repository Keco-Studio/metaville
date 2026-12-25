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
  for (const h of [s.characters, s.piles, s.offers, s.proposals].flatMap(r => Object.values(r))) {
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
  return problems;
}
