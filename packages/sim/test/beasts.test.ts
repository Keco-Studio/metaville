import { parseRules, TICKS_PER_DAY, type Pos, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { breed, applyTick, audit, countItem, createWorld, deserialize, distance, footprint, isWalkable, nearHouses, optionsFor, routinePlan, serialize } from '../src/index';
import { C, give, plan, run, runToDawn, testWorld } from './helpers';

/** A clearing in the woods, with c1 in it and c2 far off. */
const woods = (at: Pos = { x: 3, y: 2 }, species = 'tusker'): WorldState => {
  const s = testWorld(); s.terrain.fill('forest'); s.characters.c2!.lodged = true;
  s.creatures.a1 = { id: 'a1', species, pos: at, ownerId: null };
  return s;
};
const hurts = (s: WorldState, ticks: number) => run(s, ticks).filter(e => e.type === 'wounded');
/** Hunts until something comes of it. */
const huntDown = (s: WorldState): void => { for (let i = 0; i < 20 && s.creatures.a1; i++) { delete s.characters.c1!.hurtUntil; s.characters.c1!.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' })]); run(s, 500); } };

test('whoever lingers beside a beast is hurt by it, once, and never laid low', () => {
  const s = woods(), c = s.characters.c1!, events = hurts(s, 6000);
  expect(events).toMatchObject([{ actorId: 'c1', data: { by: 'tusker', hunting: 0 } }]);
  expect(c.hurtUntil).toBeGreaterThan(s.tick); expect(c.needs.health).toBeLessThan(80); expect(c.needs.health).toBeGreaterThan(20);
  const weak = woods(); weak.characters.c1!.needs.health = 22; hurts(weak, 6000);
  expect(weak.characters.c1!.needs.health).toBeGreaterThanOrEqual(15); expect(weak.characters.c1!.status).not.toBe('collapsed');
});
test('a beast creeps up on whoever comes near, but not on the wounded nor out of its own land', () => {
  const gap = (hurt: boolean, land: 'forest' | 'grass'): number => { const s = woods({ x: 8, y: 2 }); if (hurt) s.characters.c1!.hurtUntil = 1e6; s.terrain = s.terrain.map((t, i) => (i % 12 < 7 ? land : t)); let near = 99; for (let i = 0; i < 240; i++) { applyTick(s, []); near = Math.min(near, distance(s.creatures.a1!.pos, { x: 2, y: 2, w: 1, h: 1 })); } return near; };
  expect(gap(false, 'forest')).toBe(2);  expect(gap(false, 'grass')).toBeGreaterThanOrEqual(5);
});
test('hunter and beast face each other at the length of a spear, never on the same spot', () => {
  for (const at of [{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 9, y: 7 }]) { const s = woods(at); give(s, 'c1', 'tool', 1); applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' })]); for (let i = 0; i < 300 && s.characters.c1!.current?.phase !== 'doing'; i++) applyTick(s, []);
    expect(s.characters.c1!.current?.phase).toBe('doing'); const a = s.creatures.a1!.pos, c = s.characters.c1!.pos; expect([Math.abs(a.x - c.x), a.y - c.y]).toEqual([2, 0]); expect(s.characters.c1!.facing).toBe(a.x > c.x ? 'right' : 'left'); }
});
test('beasts leave alone whoever keeps away, whoever sleeps, and whoever is among houses', () => {
  const far = woods({ x: 9, y: 9 });
  far.terrain = far.terrain.map((_, i) => (i % 12 > 7 ? 'forest' : 'grass')); expect(hurts(far, 6000)).toEqual([]);
  const abed = woods(); abed.characters.c1!.status = 'asleep'; abed.characters.c1!.needs.energy = 1; applyTick(abed, [plan('c1', { type: 'sleep' })]); expect(hurts(abed, 1000)).toEqual([]);
  const home = woods(); home.buildings.b1 = { id: 'b1', kind: 'well', pos: { x: 2, y: 4 }, ownerId: null, condition: 100 }; expect(hurts(home, 300)).toEqual([]);
  const tame = woods({ x: 3, y: 2 }, 'mossling'); expect(hurts(tame, 6000)).toEqual([]);
});
test('a wound slows work and keeps health from mending until it closes, or medicine closes it at once', () => {
  const s = testWorld(), c = s.characters.c1!; c.hurtUntil = s.tick + 2000; c.needs.health = 60; run(s, 1500);
  expect(c.needs.health).toBe(60);
  expect(run(s, 700).map(e => e.type)).toContain('healed'); expect(c.hurtUntil).toBeUndefined(); expect(c.needs.health).toBeGreaterThan(60);
  c.hurtUntil = s.tick + 90_000; give(s, 'c1', 'herbs', 1); give(s, 'c1', 'medicine', 1);
  applyTick(s, [plan('c1', { type: 'eat', item: 'herbs' })]); run(s, 65); expect(c.hurtUntil).toBeDefined();
  applyTick(s, [plan('c1', { type: 'eat', item: 'medicine' })]); expect(run(s, 65)).toContainEqual(expect.objectContaining({ type: 'healed', data: { by: 'medicine' } })); expect(c.hurtUntil).toBeUndefined();
});
test('work takes a wounded person half as long again', () => {
  const time = (hurt: boolean): number => { const s = testWorld(); if (hurt) s.characters.c1!.hurtUntil = 1e6; s.nodes.n1 = { id: 'n1', kind: 'berry_bush', pos: { x: 2, y: 2 }, amount: 5, ownerId: null }; applyTick(s, [plan('c1', { type: 'gather', targetId: 'n1' })]); let n = 0; while (countItem(s, C('c1'), 'berries') === 0) { applyTick(s, []); n++; } return n; };
  expect(time(true)).toBeCloseTo(time(false) * 1.5, -1);
});
test('hunting needs a tool, brings meat, and takes the beast out of the woods', () => {
  const s = woods({ x: 5, y: 5 }); applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' })]); run(s, 3);
  expect(s.characters.c1!.lastError).toBe('no_tool');
  give(s, 'c1', 'tool', 1); huntDown(s);
  expect(s.creatures.a1).toBeUndefined(); expect(countItem(s, C('c1'), 'meat')).toBe(3); expect(s.characters.c1!.skills.hunting).toBeGreaterThan(0); expect(audit(s)).toEqual([]);
});
test('a gentle creature is not hunted, and a beast makes no friends', () => {
  const s = woods({ x: 3, y: 3 }, 'mossling'); give(s, 'c1', 'tool', 1); give(s, 'c1', 'berries', 3);
  applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' })]); run(s, 3); expect(s.characters.c1!.lastError).toBe('bad_target');
  s.creatures.a1!.species = 'tusker'; applyTick(s, [plan('c1', { type: 'befriend', targetId: 'a1' })]); run(s, 3); expect(s.characters.c1!.lastError).toBe('bad_target');
});
test('a hunt may wound the hunter, and practice makes that rarer', () => {
  const rate = (skill: number): number => { let n = 0; for (let seed = 1; seed <= 120; seed++) { const s = woods({ x: 3, y: 2 }); s.rng.s = seed * 7919; s.characters.c1!.skills.hunting = skill; give(s, 'c1', 'tool', 1); applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' })]); n += run(s, 450).filter(e => e.type === 'wounded' && e.data.hunting).length; } return n / 120; };
  const green = rate(0), old = rate(40); expect(green).toBeGreaterThan(0.2); expect(green).toBeLessThan(0.5); expect(old).toBeLessThan(green); expect(old).toBeGreaterThan(0);
});
test('hunted beasts come back slowly, and never past what the woods hold', () => {
  const s = createWorld(1, 10), count = () => Object.values(s.creatures).filter(a => a.species === 'tusker').length;
  for (const a of Object.values(s.creatures)) if (a.species === 'tusker') delete s.creatures[a.id];
  runToDawn(s); expect(count()).toBe(2); s.tick += 60; for (let i = 0; i < 6; i++) { s.tick += TICKS_PER_DAY - 3000 - (s.tick % 3000); runToDawn(s); } expect(count()).toBeLessThanOrEqual(6);
});
test('beasts begin well away from houses', () => {
  for (const seed of [1, 2, 3]) { const s = createWorld(seed, 25); for (const a of Object.values(s.creatures)) if (s.rules.species[a.species]!.fierce) for (const b of Object.values(s.buildings)) expect(distance(a.pos, footprint(s.rules, b))).toBeGreaterThan(4); }
});
test('Kell the hunter lives in a town of eleven and in one of twenty-five, and hunts by habit unless wounded', () => {
  for (const n of [11, 25] as const) expect(Object.values(createWorld(1, n).characters).filter(c => c.job === 'hunter').map(c => c.name)).toEqual(['Kell']);
  const s = createWorld(1, 11), k = Object.values(s.characters).find(c => c.job === 'hunter')!; k.needs = { fed: 100, energy: 100, health: 100 };
  expect(Object.keys(s.characters)).toHaveLength(11); expect(countItem(s, C(k.id), 'tool')).toBe(1);
  expect(routinePlan(s, k.id)[0]).toMatchObject({ type: 'hunt' });
  k.hurtUntil = s.tick + 9000; expect(routinePlan(s, k.id).some(a => a.type === 'hunt')).toBe(false);
});
test('by habit, the wounded buy medicine with their own coins', () => {
  const s = createWorld(1, 11), all = Object.values(s.characters), w = all.find(c => c.job === 'woodcutter')!, h = all.find(c => c.job === 'healer')!; w.needs = { fed: 90, energy: 90, health: 70 };
  give(s, h.id, 'medicine', 1); applyTick(s, [plan(h.id, { type: 'post_offer', side: 'sell', item: 'medicine', qty: 1, unitPrice: 9 })]); for (let i = 0; i < 3000 && Object.keys(s.offers).length === 0; i++) applyTick(s, []);
  w.hurtUntil = s.tick + 90_000; w.needs = { fed: 90, energy: 90, health: 70 };
  expect(routinePlan(s, w.id)[0]).toMatchObject({ type: 'take_offer' });
});
test('someone in control is offered the hunt, and not a beast to befriend', () => {
  const s = woods(); expect(optionsFor(s, 'c1').filter(o => 'targetId' in o.action && o.action.targetId === 'a1').map(o => o.label)).toEqual(['Hunt the Tusker']);
});
test('towns saved before there were beasts still load, and may hunt what the world mind adds', () => {
  const s = createWorld(1, 10), old = JSON.parse(serialize(s)); delete old.rules.actions.hunt;
  const back = deserialize(JSON.stringify(old)); expect(back.rules.actions.hunt.enabled).toBe(true); expect(parseRules(back.rules).ok).toBe(true);
});
test('where few are left the beasts come back faster, so that hunting stays a living', () => {
  const s = createWorld(1, 11), n = (k: string) => Object.values(s.creatures).filter(a => a.species === k).length, keep = (k: string, left: number) => { for (const a of Object.values(s.creatures).filter(a => a.species === k).slice(left)) delete s.creatures[a.id]; };
  keep('tusker', 0); keep('cragcat', 3); breed(s); expect([n('tusker'), n('cragcat')]).toEqual([2, 4]);
});
test('seventy hunts make a hunter: fewer wounds and surer catches than on the first day', () => {
  const rate = (skill: number, type: string): number => { let n = 0; for (let seed = 1; seed <= 150; seed++) { const s = woods({ x: 3, y: 2 }); s.rng.s = seed * 7919; s.characters.c1!.skills.hunting = skill; give(s, 'c1', 'tool', 1); applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' })]); n += run(s, 450).filter(e => e.type === type && (type !== 'wounded' || e.data.hunting)).length; } return n / 150; };
  expect(rate(7, 'wounded')).toBeLessThan(rate(0, 'wounded') * 0.6); expect(rate(7, 'hunted')).toBeGreaterThan(rate(0, 'hunted') + 0.15);
});
// Kell went on hunting at health 15, where another wound cost nothing more: four wounds in one morning.
test('whoever hunts while badly hurt may be laid low by it, and a beast that comes by itself never does that', () => {
  const s = woods({ x: 3, y: 2 }), c = s.characters.c1!; c.pos = { x: 5, y: 2 }; give(s, 'c1', 'tool', 9); let down = 0, bitten = 0;
  for (let i = 0; i < 40 && !down; i++) {
    s.creatures.a1 = { id: 'a1', species: 'tusker', pos: { x: 3, y: 2 }, ownerId: null }; c.hurtUntil = s.tick + 90000; c.needs = { fed: 100, energy: 100, health: 15 }; c.pos = { x: 5, y: 2 }; if (countItem(s, C('c1'), 'tool') === 0) give(s, 'c1', 'tool', 9);
    applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' })]); for (const e of run(s, 700)) { if (e.type === 'wounded') bitten++; if (e.type === 'character_collapsed') down++; }
  }
  expect([bitten, down]).toEqual([1, 1]); expect(audit(s)).toEqual([]);
});
// A house went up beside a cragcat, which then stood at its wall for five days: every step away was still too near a house.
test('a beast that a house was built beside goes away, and stays away', () => {
  for (const seed of [7, 11, 23]) {
    const s = createWorld(seed, 11, 'wild'); for (const c of Object.values(s.characters)) { c.driver = 'human'; c.status = 'asleep'; c.needs.energy = 0; }
    const hut = Object.values(s.buildings)[0]!, r = footprint(s.rules, hut), spot = [{ x: r.x + r.w, y: r.y + 1 }, { x: r.x - 1, y: r.y + 1 }].find(p => isWalkable(s, p))!; s.creatures = { a1: { id: 'a1', species: 'cragcat', pos: spot, ownerId: null } }; expect(nearHouses(s, spot)).toBe(true);
    let out = -1; for (let i = 0; i < 6000; i++) { applyTick(s, []); const near = nearHouses(s, s.creatures.a1!.pos); if (!near && out < 0) out = i; if (out >= 0) expect(near).toBe(false); }
    expect(out, `${seed}`).toBeGreaterThan(-1); expect(out).toBeLessThan(3000);
  }
});
test('a hunter whose health runs out falls right there, with what they carry beside them', () => {
  const s = woods({ x: 3, y: 2 }), c = s.characters.c1!; give(s, 'c1', 'tool', 60); give(s, 'c1', 'bread', 3); let checked = 0;
  for (let i = 0; i < 60 && !checked; i++) {
    s.creatures.a1 = { id: 'a1', species: 'tusker', pos: { x: 3, y: 2 }, ownerId: null }; c.hurtUntil = s.tick + 90000; c.needs = { fed: 100, energy: 100, health: 15 }; c.pos = { x: 5, y: 2 };
    applyTick(s, [plan('c1', { type: 'hunt', targetId: 'a1' }, { type: 'move', to: { x: 8, y: 2 } })]);
    for (let j = 0; j < 700 && !checked; j++) { const ev = applyTick(s, []); if (c.needs.health > 0) continue; checked++; expect(ev.map(e => e.type)).toEqual(expect.arrayContaining(['wounded', 'character_collapsed'])); expect(c.status).toBe('collapsed'); expect(c.items).toEqual([]); expect(Object.values(s.piles).some(p => p.pos.x === c.pos.x && p.pos.y === c.pos.y && p.items.some(k => k.item === 'bread'))).toBe(true); const at = { ...c.pos }; expect(run(s, 120).filter(e => e.type === 'character_collapsed')).toEqual([]); expect(c.pos).toEqual(at); }
  }
  expect(checked).toBe(1); expect(audit(s)).toEqual([]);
});
