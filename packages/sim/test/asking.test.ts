import { expect, test } from 'vitest';
import { TICKS_PER_DAY } from '@metaville/shared';
import { applyTick } from '../src/index';
import { give, plan, testWorld } from './helpers';

const sellOut = (s: ReturnType<typeof testWorld>, unitPrice: number): void => {
  give(s, 'c1', 'plank', 1); s.characters.c1!.asking.plank ??= unitPrice; const price = s.characters.c1!.asking.plank!;
  applyTick(s, [plan('c1', { type: 'post_offer', side: 'sell', item: 'plank', qty: 1, unitPrice: price })]); for (let i = 0; i < 400 && Object.keys(s.offers).length === 0; i++) applyTick(s, []);
  const o = Object.keys(s.offers)[0]!; expect(o).toBeDefined(); applyTick(s, [plan('c2', { type: 'take_offer', offerId: o, qty: 1 })]); for (let i = 0; i < 400 && s.offers[o]; i++) applyTick(s, []); expect(s.offers[o]).toBeUndefined();
};
test('selling out raises the price once a day, not every time', () => {
  const s = testWorld(); s.buildings.b1 = { id: 'b1', kind: 'market', pos: { x: 4, y: 3 }, ownerId: null, condition: 100 }; const c = s.characters.c1!;
  sellOut(s, 3); expect(c.asking.plank).toBe(4); sellOut(s, 3); sellOut(s, 3); expect(c.asking.plank).toBe(4);
  s.tick += TICKS_PER_DAY; for (const p of Object.values(s.characters)) p.needs = { fed: 100, energy: 100, health: 100 }; sellOut(s, 3); expect(c.asking.plank).toBe(5);
});
test('a price rises when a third of the goods went for it, stands when a quarter did, and falls when hardly any did', () => {
  const after = (sold: number): number => {
    const s = testWorld(), c = s.characters.c1!; s.buildings.b1 = { id: 'b1', kind: 'market', pos: { x: 4, y: 3 }, ownerId: null, condition: 100 }; for (const x of Object.values(s.characters)) x.driver = 'ai';
    give(s, 'c1', 'plank', 8); applyTick(s, [plan('c1', { type: 'post_offer', side: 'sell', item: 'plank', qty: 8, unitPrice: 3 })]); for (let i = 0; i < 400 && Object.keys(s.offers).length === 0; i++) applyTick(s, []);
    const o = Object.values(s.offers)[0]!; if (sold > 0) { applyTick(s, [plan('c2', { type: 'take_offer', offerId: o.id, qty: sold })]); for (let i = 0; i < 400 && o.qty === 8; i++) applyTick(s, []); }
    expect(o.qty).toBe(8 - sold); s.tick = o.expiresTick - 1; applyTick(s, []); expect(s.offers).toEqual({}); return c.asking.plank!;
  };
  expect([after(0), after(1), after(2), after(3), after(6)]).toEqual([2, 2, 3, 4, 4]);
});
