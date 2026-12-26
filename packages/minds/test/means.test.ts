import { expect, test } from 'vitest';
import { createItem, createWorld } from '@metaville/sim';
import { observe } from '../src/observe';

const none = { days: [], notes: [], recent: [] };
const town = () => { const s = createWorld(1, 10), [a, b] = Object.values(s.characters); return { s, a: a!, b: b!, see: () => observe(s, a!.id, none) }; };

test('people are told when they cannot pay for what they are offered', () => {
  const { s, a, b, see } = town(); a.coins = 3;
  s.proposals.p7 = { id: 'p7', kind: 'trade', from: b.id, to: a.id, give: { item: 'grain', qty: 6, coins: 0 }, want: { item: null, qty: 0, coins: 18 }, items: [], coins: 0, expiresTick: s.tick + 900 };
  expect(see()).toContain('You cannot accept: you are short of 15 coins'); expect(see()).not.toContain('"accept":"p7"');
  a.coins = 18; expect(see()).toContain('"accept":"p7"');
});
test('people hear that their goods are piling up, and that they can afford a proper meal', () => {
  const { s, a, b, see } = town(); expect(see()).not.toContain('unsold'); expect(see()).not.toContain('proper food');
  createItem(s, { kind: 'character', id: a.id }, 'medicine', 14); expect(see()).toContain('You have 14 medicine unsold');
  a.coins = 100; a.needs.fed = 55; s.offers.o9 = { id: 'o9', by: b.id, side: 'sell', item: 'meal', qty: 3, unitPrice: 9, expiresTick: s.tick + 900 } as never;
  expect(see()).toContain('proper food'); expect(see()).toContain('{"type":"take_offer","offerId":"o9","qty":1}');
  a.coins = 12; expect(see()).not.toContain('proper food');
});
