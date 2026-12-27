import type { Input, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem } from '../src/index';
import { C, give, plan, run, marketWorld } from './helpers';

const act = (s: WorldState, i: Input) => { applyTick(s, [i]); return run(s, 60); };
const shop = (qty = 10, unitPrice = 9) => { const s = marketWorld(); for (const c of Object.values(s.characters)) c.driver = 'ai'; give(s, 'c1', 'ore', qty); act(s, plan('c1', { type: 'post_offer', side: 'sell', item: 'ore', qty, unitPrice })); return { s, id: Object.keys(s.offers)[0]! }; };

test('whoever takes their own offer gets it back, without a sale', () => {
  const { s, id } = shop(), had = s.characters.c1!.coins, ev = act(s, plan('c1', { type: 'take_offer', offerId: id, qty: 4 }));
  expect([countItem(s, C('c1'), 'ore'), s.offers[id]!.qty, s.characters.c1!.coins]).toEqual([4, 6, had]); expect(ev.map(e => e.type)).toContain('offer_withdrawn'); expect(ev.map(e => e.type)).not.toContain('item_sold');
  act(s, plan('c1', { type: 'take_offer', offerId: id, qty: 99 })); expect(s.offers).toEqual({}); expect(countItem(s, C('c1'), 'ore')).toBe(10); expect(audit(s)).toEqual([]);
});
test('coins set aside for buying come back too', () => {
  const s = marketWorld(), had = s.characters.c1!.coins; act(s, plan('c1', { type: 'post_offer', side: 'buy', item: 'ore', qty: 5, unitPrice: 4 })); expect(s.characters.c1!.coins).toBe(had - 20);
  act(s, plan('c1', { type: 'take_offer', offerId: Object.keys(s.offers)[0]!, qty: 2 })); expect(s.characters.c1!.coins).toBe(had - 12); expect(audit(s)).toEqual([]);
});
test('goods already on the market can be offered again at another price, the dearest first', () => {
  const { s, id } = shop(); give(s, 'c1', 'ore', 6); act(s, plan('c1', { type: 'post_offer', side: 'sell', item: 'ore', qty: 6, unitPrice: 5 }));
  act(s, plan('c1', { type: 'post_offer', side: 'sell', item: 'ore', qty: 12, unitPrice: 3 })); expect(s.offers[id]).toBeUndefined();
  expect(Object.values(s.offers).map(o => [o.qty, o.unitPrice]).sort((a, b) => a[1]! - b[1]!)).toEqual([[12, 3], [4, 5]]); expect(audit(s)).toEqual([]);
  act(s, plan('c1', { type: 'post_offer', side: 'sell', item: 'ore', qty: 17, unitPrice: 2 })); expect(s.characters.c1!.lastError).toBe('no_item'); expect(Object.keys(s.offers)).toHaveLength(2);
});
