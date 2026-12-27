import type { WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { SITE_STEPS, applyTick, audit, countItem, createWorld, distance, footprint, isWalkable, usable } from '../src/index';
import { C, field, give, plan, run, testWorld } from './helpers';

const work = (s: WorldState, id: string, who = 'c1'): void => { applyTick(s, [plan(who, { type: 'build', siteId: id })]); run(s, 700); };
test('a building goes up step by step, from what is carried there, and is of no use before it is finished', () => {
  const s = testWorld(); for (const c of Object.values(s.characters)) c.job = 'carpenter'; applyTick(s, [plan('c1', { type: 'build', kind: 'well', at: { x: 5, y: 5 } })]); run(s, 400);
  const b = Object.values(s.buildings)[0]!; expect(b.site).toEqual({ step: 0, has: {} }); expect(usable(s, b)).toBe(false);
  // Nothing brought, nothing built.
  work(s, b.id); expect(b.site!.step).toBe(0);
  give(s, 'c1', 'stone', 4); work(s, b.id); expect(b.site).toEqual({ step: 1, has: { stone: 4 }, hands: ['c1'] }); expect(countItem(s, C('c1'), 'stone')).toBe(0); expect(audit(s)).toEqual([]);
  work(s, b.id); expect(b.site!.step).toBe(2); work(s, b.id); expect(b.site!.step).toBe(2);
  // Somebody else brings the rest, and takes home what is too much.
  give(s, 'c2', 'stone', 9); for (let i = 0; i < SITE_STEPS - 2; i++) work(s, b.id, 'c2');
  expect(b.site).toBeUndefined(); expect(usable(s, b)).toBe(true); expect(b.ownerId).toBe('c1'); expect(countItem(s, C('c2'), 'stone')).toBe(5); expect(audit(s)).toEqual([]);
});
test('a plot has to be dug and sown before anything grows on it', () => {
  const s = testWorld(); s.nodes.n1 = { ...field('n1', 3, 3, 0), tilled: 'grass' }; const go = (): void => { applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); run(s, 400); };
  go(); expect(s.nodes.n1).toMatchObject({ tilled: 'dug', amount: 0 });
  go(); expect(s.nodes.n1.tilled).toBe('dug'); expect(s.characters.c1!.lastError).toBe('no_item');
  give(s, 'c1', 'grain', 1); go(); expect(s.nodes.n1.tilled).toBeUndefined(); expect(s.nodes.n1.amount).toBe(0); expect(countItem(s, C('c1'), 'grain')).toBe(0); expect(audit(s)).toEqual([]);
});
for (const n of [11, 25] as const) test(`a town of ${n} begins with a hut and a plot for each, well apart, and nothing else that anybody made`, () => {
  for (const seed of [1, 2, 3]) {
    const s = createWorld(seed, n, 'wild'), all = Object.values(s.characters), huts = Object.values(s.buildings), plots = Object.values(s.nodes).filter(x => x.kind === 'field');
    expect(all).toHaveLength(n); expect(huts.map(b => b.kind)).toEqual(Array(n).fill('hut')); expect(audit(s)).toEqual([]);
    expect(s.terrain.filter(t => t === 'soil')).toHaveLength(0);
    for (const c of all) {
      const mine = plots.filter(p => p.ownerId === c.id), home = s.buildings[c.homeId!]!; expect(home.ownerId).toBe(c.id); expect(mine.length).toBeGreaterThan(1); expect(mine.every(p => p.tilled === 'grass' && p.amount === 0)).toBe(true);
      for (const p of mine) { expect(distance(p.pos, footprint(s.rules, home))).toBeLessThan(9); for (const q of plots) if (q.ownerId !== c.id) expect(Math.abs(p.pos.x - q.pos.x) >= 8 || Math.abs(p.pos.y - q.pos.y) >= 5, `${n} ${seed}`).toBe(true); }
      expect(isWalkable(s, c.pos)).toBe(true);
    }
  }
});
