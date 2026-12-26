import { TICKS_PER_DAY, TICKS_PER_HOUR } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createWorld, deserialize, distance, footprint, serialize } from '../src/index';
import { C, give, plan, run, runToDawn, testWorld, wallAround } from './helpers';

const withHome = () => { const s = testWorld(); s.buildings.b1 = { id: 'b1', kind: 'house', pos: { x: 6, y: 6 }, ownerId: 'c1', condition: 100 }; s.characters.c1!.homeId = 'b1'; s.characters.c1!.needs.energy = 50; return s; };
const fromHome = (s: ReturnType<typeof testWorld>): number => distance(s.characters.c1!.pos, footprint(s.rules, s.buildings.b1!));

test('whoever goes to sleep walks home first, to the front of the house', () => {
  const s = withHome(); applyTick(s, [plan('c1', { type: 'sleep' })]);
  expect(s.characters.c1!.status).toBe('awake'); run(s, 200);
  expect(s.characters.c1!.status).toBe('asleep'); expect(fromHome(s)).toBe(1); expect(s.characters.c1!.pos.y).toBe(9);
});
test('without a home, or a way there, people sleep where they are', () => {
  const a = testWorld(); a.characters.c1!.needs.energy = 50; applyTick(a, [plan('c1', { type: 'sleep' })]); run(a, 2);
  expect(a.characters.c1).toMatchObject({ status: 'asleep', pos: { x: 2, y: 2 } });
  const b = withHome(); wallAround(b, { x: 2, y: 2 }); applyTick(b, [plan('c1', { type: 'sleep' })]); run(b, 5);
  expect(b.characters.c1).toMatchObject({ status: 'asleep', pos: { x: 2, y: 2 } });
  const c = withHome(); c.rules.actions.move.enabled = false; applyTick(c, [plan('c1', { type: 'sleep' })]); run(c, 20);
  expect(c.characters.c1).toMatchObject({ status: 'asleep', pos: { x: 2, y: 2 } });
});
test('the exhausted drop where they are, even on the way home, and do not walk home after waking', () => {
  const s = withHome(); s.characters.c1!.needs.energy = 0; applyTick(s, [plan('c1', { type: 'sleep' })]); run(s, 60);
  const c = s.characters.c1!, at = { ...c.pos }; expect(c.status).toBe('asleep'); expect(fromHome(s)).toBeGreaterThan(1);
  c.needs.energy = 99.5; run(s, 2000); expect(c.status).toBe('awake'); expect(c.pos).toEqual(at);
});
test('whoever is rested early stays in bed at home until dawn', () => {
  const s = withHome(); s.tick = 22 * TICKS_PER_HOUR; s.characters.c1!.needs.energy = 98; applyTick(s, [plan('c1', { type: 'sleep' })]);
  run(s, 5 * TICKS_PER_HOUR); expect(s.characters.c1!.status).toBe('asleep'); run(s, 3 * TICKS_PER_HOUR); expect(s.characters.c1!.status).toBe('awake');
});
test('in a town living by habit, nearly everyone sleeps at home', () => {
  const s = createWorld(1, 25); run(s, 20 * TICKS_PER_HOUR);
  const asleep = Object.values(s.characters).filter(c => c.status === 'asleep'), home = asleep.filter(c => distance(c.pos, footprint(s.rules, s.buildings[c.homeId!]!)) <= 1);
  expect(asleep.length).toBeGreaterThan(15); expect(home.length / asleep.length).toBeGreaterThan(0.9);
});

test('sleeping rough brings far more colds than sleeping at home', () => {
  let rough = 0, home = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = withHome(); s.rng.s = seed; s.rules.values['health.cold_percent'] = 60; s.tick = 4 * TICKS_PER_HOUR;
    s.characters.c1!.needs.energy = 5; s.characters.c2!.needs.energy = 5;
    applyTick(s, [plan('c1', { type: 'sleep' }), plan('c2', { type: 'sleep' })]);
    for (const e of runToDawn(s)) if (e.type === 'fell_ill') { if (e.actorId === 'c2') rough++; else home++; }
  }
  expect(rough).toBeGreaterThan(15); expect(home).toBeLessThan(rough / 3);
});
test('a cold wears people down and slows their work, but never makes them collapse, and passes', () => {
  const s = testWorld(), c = s.characters.c1!; s.rules.values['health.cold_percent'] = 0; s.rules.values['needs.fed_per_day'] = 0; s.rules.values['needs.energy_per_day'] = 0; c.illUntil = 2 * TICKS_PER_DAY;
  const events = run(s, 2 * TICKS_PER_DAY - 100); expect(c.needs.health).toBeCloseTo(40, 0); expect(c.status).toBe('awake');
  events.push(...run(s, 3000)); expect(c.illUntil).toBeUndefined(); expect(events.filter(e => e.type === 'got_well').map(e => e.actorId)).toEqual(['c1']);
  const time = (ill: boolean): number => { const w = testWorld(); if (ill) w.characters.c1!.illUntil = TICKS_PER_DAY; w.nodes.n1 = { id: 'n1', kind: 'berry_bush', pos: { x: 3, y: 3 }, amount: 5, ownerId: null }; applyTick(w, [plan('c1', { type: 'gather', targetId: 'n1' })]); for (let i = 1; ; i++) if (applyTick(w, []).some(e => e.type === 'item_gathered')) return i; };
  expect(time(true)).toBeGreaterThan(time(false) * 1.3);
});
test('medicine cures a cold at once, bread does not', () => {
  const s = testWorld(), c = s.characters.c1!; c.illUntil = TICKS_PER_DAY; give(s, 'c1', 'medicine', 1); give(s, 'c1', 'bread', 1);
  applyTick(s, [plan('c1', { type: 'eat', item: 'bread' })]); run(s, 300); expect(c.illUntil).toBeDefined();
  applyTick(s, [plan('c1', { type: 'eat', item: 'medicine' })]); const events = run(s, 300);
  expect(c.illUntil).toBeUndefined(); expect(events.map(e => e.type)).toContain('got_well'); expect(audit(s)).toEqual([]); void C;
});
test('towns saved before there were colds get them too, unless a law says otherwise', () => {
  const s = testWorld(); delete s.rules.values['health.cold_percent']; expect(deserialize(serialize(s)).rules.values['health.cold_percent']).toBe(20);
  s.rules.values['health.cold_percent'] = 0; expect(deserialize(serialize(s)).rules.values['health.cold_percent']).toBe(0);
});
