import type { Building, Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { findFriend } from '../src/company';
import { applyTick, bringUpToDate, createWorld, distance, footprint, routinePlan, tile } from '../src/index';

/** Somebody with time to spare on a dry morning, and a friend whose home is close by. There is nothing else in town. */
function town(flag = true) {
  const s: WorldState = createWorld(7, 11, 'wild'), [c, o] = Object.values(s.characters) as [Character, Character]; s.creatures = {}; s.nodes = {}; s.offers = {}; s.season = 'summer'; s.terrain = s.terrain.map(() => 'path'); s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; if (!flag) delete s.findFriends;
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; x.relationships = {}; x.pos = { x: 5, y: 5 }; x.needs = { fed: 100, energy: 100, health: 100 }; }
  const mine = s.buildings[c.homeId!]!, theirs = s.buildings[o.homeId!]!; for (const [b, x] of [[mine, 40], [theirs, 52]] as [Building, number][]) { b.kind = 'house'; b.condition = 100; b.pos = { x, y: 40 }; } s.buildings = { [mine.id]: mine, [theirs.id]: theirs }; c.pos = { x: 41, y: 47 }; c.relationships[o.id] = 12;
  const r = footprint(s.rules, theirs), busy = (at: { x: number; y: number }): void => { o.pos = at; o.current = { action: { type: 'gather', targetId: 'n0' }, path: [], phase: 'doing', ticksLeft: 9e6, repaths: 0 }; };
  /** Where they set out for, of many mornings. */
  const ways = () => Array.from({ length: 150 }, () => routinePlan(s, c.id)).flatMap(p => (p[0]?.type === 'move' ? [p[0].to] : []));
  const atDoor = (p: { x: number; y: number }): boolean => distance(p, r) <= 2, beside = (p: { x: number; y: number }): boolean => p.y === o.pos.y && Math.abs(p.x - o.pos.x) === 2;
  return { s, c, o, theirs, r, busy, ways, atDoor, beside };
}
test('whoever calls on a friend who is out goes to where the friend is, and not to an empty house', () => {
  const t = town(); t.busy({ x: 48, y: 56 }); const all = t.ways(); expect(all.some(t.beside)).toBe(true); expect(all.some(t.atDoor)).toBe(false);
  const old = town(false); old.busy({ x: 48, y: 56 }); expect(old.ways().some(old.atDoor)).toBe(true);
  // At their side, and never before them; and only somebody they like.
  const find = () => findFriend(t.s, t.c, t.theirs); expect(find()).toEqual({ x: 46, y: 56 }); t.s.terrain[56 * t.s.width + 46] = 'water'; expect(find()).toEqual({ x: 50, y: 56 }); t.c.relationships = {}; expect(find()).toBeNull(); t.c.relationships[t.o.id] = 12; t.busy({ x: t.r.x + 1, y: t.r.y + t.r.h + 1 }); expect(find()).toBe('home');
});
test('a friend who is at home is called on there, and one who is too far off, asleep or near a beast is left alone', () => {
  const t = town(); t.busy({ x: t.r.x + 1, y: t.r.y + t.r.h + 1 }); expect(t.ways().some(t.atDoor)).toBe(true);
  const left = (at: { x: number; y: number }): void => { t.busy(at); const all = t.ways(); expect(all.some(p => t.atDoor(p) || distance(p, tile(at)) <= 2)).toBe(false); }; left({ x: 90, y: 90 });
  t.s.creatures.b1 = { id: 'b1', species: Object.entries(t.s.rules.species).find(([, x]) => x.fierce)![0], ownerId: null, pos: { x: 48, y: 58 } } as never; left({ x: 48, y: 56 }); t.s.creatures = {};
  t.busy({ x: 48, y: 56 }); t.o.status = 'asleep'; expect(t.ways().some(p => t.atDoor(p) || t.beside(p))).toBe(false);
});
test('nobody plants themselves right before somebody else, so that only one of the two is seen', () => {
  const before = (flag: boolean): boolean => { const t = town(flag); t.busy({ x: 48, y: 56 }); return t.ways().some(p => p.x === 48 && p.y === 57); }; expect(before(false)).toBe(true); expect(before(true)).toBe(false);
  // Whoever finds that they stand before somebody at work steps aside; behind them or next to them they may stay.
  const next = (x: number, y: number) => { const t = town(); t.busy({ x: 48, y: 56 }); t.c.pos = { x, y }; return Array.from({ length: 40 }, () => routinePlan(t.s, t.c.id)); }, stays = (x: number, y: number): boolean => next(x, y).some(p => p[0]?.type === 'wait');
  for (const y of [57, 58]) { expect(stays(48, y)).toBe(false); expect(next(48, y).some(p => p[0]?.type === 'move' && p[0].to.y === y && Math.abs(p[0].to.x - 48) === 1)).toBe(true); } expect(stays(50, 56)).toBe(true); expect(stays(48, 54)).toBe(true);
});
test('nobody stays at the door of somebody who is not there', () => {
  const sits = (flag: boolean): boolean => { const t = town(flag); t.busy({ x: 90, y: 90 }); t.c.pos = { x: t.r.x + 1, y: t.r.y + t.r.h + 1 }; return Array.from({ length: 60 }, () => routinePlan(t.s, t.c.id)).some(p => p[0]?.type === 'wait'); };
  expect(sits(false)).toBe(true); expect(sits(true)).toBe(false);
  // It is different with somebody there, and before their own door.
  const t = town(); t.c.pos = { x: t.r.x + 1, y: t.r.y + t.r.h + 1 }; t.busy({ x: t.r.x + 2, y: t.r.y + t.r.h + 1 }); expect(Array.from({ length: 60 }, () => routinePlan(t.s, t.c.id)).some(p => p[0]?.type === 'wait')).toBe(true);
});
test('they really get there; and older towns learn it', () => {
  const t = town(); t.busy({ x: 48, y: 56 }); t.c.driver = 'routine'; let there = false; for (let i = 0; i < 12000 && !there; i++) { t.c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(t.s, []); there = t.beside(t.c.pos); } expect(there).toBe(true);
  const old = town(false).s; bringUpToDate(old); expect(old.findFriends).toBe(true);
});
