import * as fc from 'fast-check';
import { TICKS_PER_DAY } from '@metaville/shared';
import { expect, test } from 'vitest';
import { audit, burnCoins, countItem, createItem, destroyItem, mintCoins, moveCoins, moveItem, newId } from '../src/index';
import { C, give, testWorld } from './helpers';

test('refuses to move more than there is', () => {
  const s = testWorld(); give(s, 'c1', 'grain', 3);
  expect(moveItem(s, C('c1'), C('c2'), 'grain', 4)).toBe(false);
  expect(countItem(s, C('c1'), 'grain')).toBe(3);
  expect(countItem(s, C('c2'), 'grain')).toBe(0);
});

test.each([0, -1, 1.5, NaN])('refuses to move %s coins or goods', n => {
  const s = testWorld(); give(s, 'c1', 'grain', 3);
  expect(moveCoins(s, C('c1'), C('c2'), n)).toBe(false);
  expect(moveItem(s, C('c1'), C('c2'), 'grain', n)).toBe(false);
  expect(s.characters.c1!.coins).toBe(100);
  expect(audit(s)).toEqual([]);
});

test('oldest goods leave first and keep their age', () => {
  const s = testWorld(); give(s, 'c1', 'bread', 2);
  s.tick = 2 * TICKS_PER_DAY; give(s, 'c1', 'bread', 2);
  expect(moveItem(s, C('c1'), C('c2'), 'bread', 3)).toBe(true);
  expect(s.characters.c2!.items).toEqual([
    { item: 'bread', qty: 2, bornDay: 1, wear: 0 }, { item: 'bread', qty: 1, bornDay: 3, wear: 0 },
  ]);
  expect(s.characters.c1!.items).toEqual([{ item: 'bread', qty: 1, bornDay: 3, wear: 0 }]);
});

test('missing holders are refused rather than crashing', () => {
  const s = testWorld(); give(s, 'c1', 'grain', 1);
  expect(moveItem(s, C('c1'), C('nobody'), 'grain', 1)).toBe(false);
  expect(moveCoins(s, C('nobody'), C('c1'), 1)).toBe(false);
  expect(audit(s)).toEqual([]);
});

test('audit notices goods and coins from nowhere', () => {
  const s = testWorld(); expect(audit(s)).toEqual([]);
  s.characters.c1!.coins += 1;
  s.characters.c1!.items.push({ item: 'bread', qty: 1, bornDay: 1, wear: 0 });
  expect(audit(s)).toHaveLength(2);
});

test('ids are never reused', () => {
  const s = testWorld();
  expect(newId(s, 'g')).not.toBe(newId(s, 'g'));
});

test('random transfers always add up', async () => {
  const who = fc.constantFrom('c1', 'c2'), item = fc.constantFrom('grain', 'bread'), n = fc.integer({ min: -2, max: 60 });
  await fc.assert(fc.property(fc.array(fc.tuple(fc.nat(6), who, who, item, n), { maxLength: 200 }), calls => {
    const s = testWorld();
    for (const [op, a, b, it, q] of calls) {
      if (op === 0) createItem(s, C(a), it, q);
      if (op === 1) destroyItem(s, C(a), it, q);
      if (op === 2) moveItem(s, C(a), C(b), it, q);
      if (op === 3) moveCoins(s, C(a), C(b), q);
      if (op === 6) moveCoins(s, C(a), { kind: 'treasury' }, q);
      if (op === 4) mintCoins(s, C(a), q);
      if (op === 5) burnCoins(s, C(a), q);
      expect(audit(s)).toEqual([]);
    }
  }));
});
