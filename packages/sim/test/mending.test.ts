import type { WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, countItem, routinePlan } from '../src/index';
import { C, give, marketWorld, plan, run } from './helpers';

const worn = (kind: string, ownerId: string | null = null): WorldState => { const s = marketWorld(); for (const c of Object.values(s.characters)) c.driver = 'ai'; s.buildings.b2 = { id: 'b2', kind, pos: { x: 1, y: 5 }, ownerId, condition: 40 }; return s; };
const mend = (s: WorldState): number => { applyTick(s, [plan('c1', { type: 'build', repairId: 'b2' })]); run(s, 400); return Math.round(s.buildings.b2!.condition); };
test('a well is mended with stone, not with planks', () => {
  const s = worn('well'); give(s, 'c1', 'plank', 2); expect(mend(s)).toBe(40); expect(s.characters.c1!.lastError).toBe('no_item');
  give(s, 'c1', 'stone', 1); expect(mend(s)).toBeGreaterThan(50); expect([countItem(s, C('c1'), 'plank'), countItem(s, C('c1'), 'stone')]).toEqual([2, 0]); expect(audit(s)).toEqual([]);
});
test('a house takes either, whichever they carry more of', () => {
  const s = worn('house'); give(s, 'c1', 'stone', 3); give(s, 'c1', 'plank', 1); expect(mend(s)).toBeGreaterThan(50); expect([countItem(s, C('c1'), 'plank'), countItem(s, C('c1'), 'stone')]).toEqual([1, 2]);
});
test('by habit an owner buys whichever is cheaper', () => {
  const s = worn('house', 'c1'); s.characters.c1!.job = 'fisher';
  for (const [id, item, unitPrice] of [['o1', 'plank', 4], ['o2', 'stone', 3]] as const) s.offers[id] = { id, by: 'c2', side: 'sell', item, qty: 9, unitPrice, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 };
  expect(routinePlan(s, 'c1')[0]).toMatchObject({ type: 'take_offer', offerId: 'o2' });
});
test('by habit an owner does not wait until the house is half a ruin', () => {
  const s = worn('house', 'c1'); s.characters.c1!.job = 'fisher'; give(s, 'c1', 'stone', 1);
  s.buildings.b2!.condition = 80; expect(routinePlan(s, 'c1')[0]).not.toMatchObject({ type: 'build' }); s.buildings.b2!.condition = 74; expect(routinePlan(s, 'c1')[0]).toEqual({ type: 'build', repairId: 'b2' });
});
test('whoever mends a building stands before it, where the work can be seen', () => {
  const s = worn('house'); s.characters.c1!.pos = { x: 2, y: 3 }; give(s, 'c1', 'plank', 1); expect(mend(s)).toBeGreaterThan(50);
  const b = s.buildings.b2!, p = s.characters.c1!.pos; expect(p.y).toBe(b.pos.y + s.rules.buildings.house!.h); expect(p.x).toBeGreaterThanOrEqual(b.pos.x); expect(p.x).toBeLessThan(b.pos.x + s.rules.buildings.house!.w); expect(s.characters.c1!.facing).toBe('up');
});
