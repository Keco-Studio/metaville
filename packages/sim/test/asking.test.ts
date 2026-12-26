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
