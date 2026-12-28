import { expect, test } from 'vitest';
import type { WorldEvent } from '@metaville/shared';
import { parcel } from '../src/art/rooms';
import { along, passings } from '../src/exchange';

const e = (type: string, data: object, targetId: string | undefined = 'b') => ({ tick: 1, type, actorId: 'a', ...(targetId ? { targetId } : {}), data }) as WorldEvent;
test('goods go to whoever gets them, and coins the other way', () => {
  expect(passings(e('item_sold', { item: 'bread', qty: 2, total: 10 }))).toEqual([{ what: 'bread', from: 'a', to: 'b' }, { what: 'coin', from: 'b', to: 'a' }]);
  // Whoever keeps the shop hands it over, though the goods are somebody else's.
  for (const type of ['item_sold', 'town_bought']) expect(passings(e(type, { item: 'bread', qty: 2, total: 10, keeper: 'k' }))[0]).toEqual({ what: 'bread', from: 'k', to: 'b' });
  expect(passings(e('item_sold', { item: 'bread', qty: 2, total: 10, keeper: 'k' }))[1]).toEqual({ what: 'coin', from: 'b', to: 'k' });
  // What the town bought for somebody who is not there stays at the counter.
  expect(passings(e('town_bought', { item: 'bread', qty: 1, total: 8, use: 'poor', kept: 1 }))).toEqual([{ what: 'coin', to: 'a' }]);
  // What was ordered is left at the counter, and fetched from there.
  expect(passings(e('item_sold', { item: 'wood', qty: 1, total: 3, kept: 1 }))).toEqual([{ what: 'wood', from: 'a' }, { what: 'coin', to: 'a' }]);
  expect(passings({ ...e('offer_withdrawn', { item: 'wood', qty: 1, kept: 1 }), targetId: undefined } as never)).toEqual([{ what: 'wood', to: 'a' }]); expect(passings(e('offer_withdrawn', { item: 'wood', qty: 1 }))).toEqual([]);
  expect(passings(e('gave', { item: 'fish', qty: 1 }))).toEqual([{ what: 'fish', from: 'a', to: 'b' }]);
  expect(passings(e('worked', { wage: 5 }))).toEqual([{ what: 'coin', from: 'b', to: 'a' }]);
  // In a swap, it is the one who said yes who tells of it.
  expect(passings(e('traded', { got: '3 herbs and 5 coins', gave: '1 moon_cake' }))).toEqual([{ what: 'herbs', from: 'b', to: 'a' }, { what: 'coin', from: 'b', to: 'a' }, { what: 'moon_cake', from: 'a', to: 'b' }]);
  expect(passings(e('traded', { got: 'nothing', gave: '1 coins' }))).toEqual([{ what: 'coin', from: 'a', to: 'b' }]);
  expect(passings({ ...e('town_bought', { item: 'plank', qty: 3, total: 12 }), targetId: undefined } as never)).toEqual([{ what: 'plank', from: 'a' }, { what: 'coin', to: 'a' }]);
  expect(passings({ ...e('public_work', { kind: 'well', wage: 4 }), targetId: undefined } as never)).toEqual([{ what: 'coin', to: 'a' }]);
  expect(passings(e('talked', { text: 'hi' }))).toEqual([]);
});
test('it flies in an arc between two who are near, and between two who are far apart it leaves the one and comes up above the other', () => {
  const from = { x: 0, y: 0 }, to = { x: 100, y: 0 };
  expect(along(0, from, to)).toMatchObject({ x: 0, y: 0 }); expect(along(1, from, to)!.x).toBe(100); expect(along(1, from, to)!.y).toBeCloseTo(0); expect(along(0.5, from, to)!.y).toBeLessThan(-15);
  const far = along(0.5, from, { x: 2000, y: 0 })!; expect(far.x).toBe(2000); expect(far.y).toBeLessThan(0);
  // First it goes off to the side of whoever parts with it, so that nobody seems to be paid for buying.
  const gone = along(0.45, from, { x: 2000, y: 0 })!; expect(gone.x).toBeGreaterThan(20); expect(gone.x).toBeLessThan(80);
  expect(along(0.95, from, undefined)!.x).toBeGreaterThan(40); expect(along(0.95, from, undefined)!.alpha).toBeLessThan(0.5);
  expect(along(0.5, undefined, to)!.x).toBe(100);
  expect(along(0.5, undefined, undefined)).toBeNull(); expect(along(1.1, from, to)).toBeNull();
});
test('everything that is bought and sold has a picture of its own, and so has a coin', () => {
  const all = ['coin', 'grain', 'flour', 'bread', 'fish', 'berries', 'herbs', 'wood', 'ore', 'stone', 'plank', 'tool', 'medicine', 'meat', 'meal', 'moon_cake'];
  expect(new Set(all.map(i => parcel(i).d.join())).size).toBe(all.length);
});
