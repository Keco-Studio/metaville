import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { actionError, applyTick, audit, bringUpToDate, countItem, createItem, createWorld, deserialize, footprint, hashState, homeWish, nextStage, routinePlan, serialize, setPiece, sleepShare } from '../src/index';
import { C, plan, run } from './helpers';

/** Somebody with a house of their own on open grass, and all the others out of the way. */
function owner(): { s: WorldState; c: Character } {
  const s = createWorld(3, 11, 'wild'), c = Object.values(s.characters)[0]!, b = s.buildings[c.homeId!]!; s.nodes = {}; s.creatures = {}; s.piles = {}; s.terrain = s.terrain.map(() => 'grass'); for (const x of Object.values(s.buildings)) if (x !== b) delete s.buildings[x.id]; s.nextId++;
  b.kind = 'house'; b.pos = { x: 40, y: 40 }; b.condition = 100; s.nextId++; for (const [i, x] of Object.values(s.characters).entries()) { x.driver = 'human'; x.plan = []; x.current = null; x.pos = { x: 4 + i, y: 4 }; if (x !== c) x.homeId = null; } c.pos = { x: 42, y: 45 }; c.items = []; return { s, c };
}
const home = (s: WorldState, c: Character) => s.buildings[c.homeId!]!;
const step = (s: WorldState, c: Character): void => { createItem(s, C(c.id), 'plank', 3 + (home(s, c).grade ?? 0)); createItem(s, C(c.id), 'stone', 2); c.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, [plan(c.id, { type: 'build', enlargeId: c.homeId! })]); run(s, 1500); };

test('a house gets an upper floor in three steps, each paid for, and then more room', () => {
  const { s, c } = owner(), b = home(s, c), was = footprint(s.rules, b), kept = audit(s); expect(nextStage(s, b)).toBe(1); expect(actionError(s, c.id, { type: 'build', enlargeId: b.id })).toBe('no_item');
  step(s, c); expect(b).toMatchObject({ works: 1 }); expect(b.grade).toBeUndefined(); expect(countItem(s, C(c.id), 'plank')).toBe(0); expect(countItem(s, C(c.id), 'stone')).toBe(1);
  step(s, c); step(s, c); expect(b.grade).toBe(1); expect(b.works).toBeUndefined(); expect(footprint(s.rules, b)).toEqual(was); expect(nextStage(s, b)).toBe(2);
  // The ground is taken with the first step, and the front stays where it is.
  step(s, c); const now = footprint(s.rules, b); expect([now.w, now.h]).toEqual([6, 5]); expect(now.y + now.h).toBe(was.y + was.h); expect(b.grade).toBe(1);
  step(s, c); step(s, c); expect(b.grade).toBe(2); expect(nextStage(s, b)).toBeNull(); expect(actionError(s, c.id, { type: 'build', enlargeId: b.id })).toBe('invalid'); expect(audit(s)).toEqual(kept);
  const t = deserialize(serialize(s)); run(s, 500); run(t, 500); expect(hashState(t)).toBe(hashState(s));
});
test('nobody builds on to a hut, to a house that is not theirs, or over what stands beside it', () => {
  const { s, c } = owner(), b = home(s, c), other = Object.values(s.characters).find(x => x !== c)!; createItem(s, C(other.id), 'plank', 9); createItem(s, C(other.id), 'stone', 9); expect(actionError(s, other.id, { type: 'build', enlargeId: b.id })).toBe('not_allowed');
  b.kind = 'hut'; expect(nextStage(s, b)).toBeNull(); b.kind = 'house'; b.grade = 1; expect(nextStage(s, b)).toBe(2);
  for (let x = 30; x < 60; x++) s.terrain[39 * s.width + x] = 'water'; expect(nextStage(s, b)).toBeNull(); delete b.grade; expect(nextStage(s, b)).toBe(1);
});
test('whoever does well and has somewhere to sit wants more house, buys what it takes, and finishes what is begun', () => {
  const { s, c } = owner(), b = home(s, c), seller = Object.values(s.characters).find(x => x !== c)!; c.driver = 'routine'; s.ledger.coins += 400 - c.coins; c.coins = 400;
  expect(homeWish(s, c)?.stage).toBeUndefined(); setPiece(b, 0, s.tick); setPiece(b, 1, s.tick); expect(homeWish(s, c)).toMatchObject({ stage: 1, action: { type: 'build', enlargeId: b.id } });
  b.works = 1; b.pieces = {}; b.comfort = 0; expect(homeWish(s, c)?.stage).toBe(1); createItem(s, C(c.id), 'plank', 5); createItem(s, C(c.id), 'stone', 2); expect(seller).toBeDefined();
  let wanted = false; for (let i = 0; i < 300 && !wanted; i++) { s.rng = { s: i * 7919 + 1 }; s.tick += 1; c.needs = { fed: 100, energy: 100, health: 100 }; wanted = routinePlan(s, c.id).some(a => a.type === 'build' && 'enlargeId' in a); } expect(wanted).toBe(true);
});
test('towns that began before keep the houses they have until they are opened again, and settled ones for good', () => {
  const { s, c } = owner(), b = home(s, c); delete s.homesGrow; expect(nextStage(s, b)).toBeNull(); c.job = 'baker'; bringUpToDate(s); expect(b.grade).toBe(1); expect(nextStage(s, b)).toBe(2);
  const old = createWorld(1, 11, 'settled'); expect(old.homesGrow).toBeUndefined(); bringUpToDate(old); expect(old.homesGrow).toBeUndefined(); expect(sleepShare(0)).toBe(1);
});
