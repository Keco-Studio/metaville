import { TICKS_PER_DAY, TICKS_PER_HOUR, type Character, type Creature } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, createWorld, distance } from '../src/index';
import { fierceness, hunt } from '../src/beasts';
import { runCreatures } from '../src/creatures';
import { gazeOf } from '../src/wits';

const town = () => { const s = createWorld(3, 11, 'wild'), cat = Object.values(s.creatures).find(a => a.species === 'cragcat')!; for (const c of Object.values(s.characters)) c.status = 'asleep'; return { s, cat }; };
const live = (s: ReturnType<typeof town>['s'], n: number, each: () => void = () => {}): void => { for (let i = 0; i < n; i++) { s.tick++; runCreatures(s, []); each(); } };

test('a cragcat sleeps through the middle of the day in its den, and is about at dusk', () => {
  const { s, cat } = town(); s.tick = 9 * TICKS_PER_HOUR; live(s, 2 * TICKS_PER_HOUR); expect(cat.mood).toBe('asleep'); expect(distance(cat.pos, { ...cat.den!, w: 1, h: 1 })).toBe(0);
  s.tick = 17 * TICKS_PER_HOUR; const been = new Set<string>(); live(s, 3 * TICKS_PER_HOUR, () => been.add(`${cat.pos.x},${cat.pos.y}`)); expect(been.size).toBeGreaterThan(8);
});
test('a beast walks to somewhere and does not turn on the spot', () => {
  const { s, cat } = town(); s.tick = 17 * TICKS_PER_HOUR; const way: { x: number; y: number }[] = [{ ...cat.pos }]; live(s, 3 * TICKS_PER_HOUR, () => { const p = way.at(-1)!; if (p.x !== cat.pos.x || p.y !== cat.pos.y) way.push({ ...cat.pos }); });
  const back = way.filter((p, i) => i > 1 && p.x === way[i - 2]!.x && p.y === way[i - 2]!.y).length; expect(way.length).toBeGreaterThan(10); expect(back / way.length).toBeLessThan(0.15);
});
test('while somebody looks its way it does not stir, and once they turn it comes on', () => {
  const { s, cat } = town(), c = Object.values(s.characters)[0] as Character; s.tick = 17 * TICKS_PER_HOUR; c.status = 'awake'; c.pos = { x: cat.pos.x - 5, y: cat.pos.y }; c.facing = 'right'; const from = { ...cat.pos };
  live(s, 300); expect(cat.mood).toBe('stalking'); expect(cat.pos).toEqual(from); c.facing = 'left'; live(s, 60); expect(cat.pos).not.toEqual(from);
});
test('it feeds only on what grows right beside it, once a day, and never in its sleep', () => {
  const { s, cat } = town(), herbs = () => Object.values(s.nodes).filter(n => n.kind === 'herb_patch').map(n => n.amount), sum = () => herbs().reduce((n, x) => n + x, 0); for (const a of Object.values(s.creatures)) if (a !== cat) delete s.creatures[a.id];
  s.tick = 11 * TICKS_PER_HOUR; let had = sum(), meals = 0; const by = Object.values(s.nodes).filter(n => n.kind === 'herb_patch');
  live(s, 3 * TICKS_PER_DAY, () => { const now = sum(); if (now < had) { meals++; expect(cat.mood).toBe('feeding'); expect(Math.min(...by.map(n => Math.abs(n.pos.x - cat.pos.x) + Math.abs(n.pos.y - cat.pos.y)))).toBeLessThanOrEqual(1); } had = now; }); expect(meals).toBeLessThanOrEqual(4); expect(meals).toBeGreaterThan(0);
});
test('it wakes when a house goes up beside its den, and finds itself another', () => {
  const { s, cat } = town(); s.tick = 10 * TICKS_PER_HOUR; live(s, TICKS_PER_HOUR); expect(cat.mood).toBe('asleep'); const den = { ...cat.den! };
  s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: den.x + 1, y: den.y }, ownerId: null, condition: 100 }; let was = { ...cat.pos };
  live(s, 1500, () => { if (cat.pos.x !== was.x || cat.pos.y !== was.y) expect(cat.mood).not.toBe('asleep'); was = { ...cat.pos }; }); expect(cat.mood).toBe('asleep'); expect(cat.den).not.toEqual(den);
});
test('it creeps up to somebody, and strikes from no nearer than a leap', () => {
  const { s, cat } = town(), c = Object.values(s.characters)[0] as Character; s.tick = 17 * TICKS_PER_HOUR; c.status = 'awake'; c.pos = { x: cat.pos.x + 5, y: cat.pos.y }; c.facing = 'right'; live(s, 5); expect(cat.mood).toBe('stalking'); live(s, 200);
  expect(Math.abs(cat.pos.x - c.pos.x) + Math.abs(cat.pos.y - c.pos.y)).toBeLessThanOrEqual(5); expect(Math.abs(cat.pos.x - c.pos.x) + Math.abs(cat.pos.y - c.pos.y)).toBeGreaterThanOrEqual(2);
});
test('it turns on a hunter who has found it, and runs when the shot goes wide', () => {
  const { s, cat } = town(), c = Object.values(s.characters)[0] as Character; c.status = 'awake'; c.pos = { x: cat.pos.x + 2, y: cat.pos.y }; c.current = { action: { type: 'hunt', targetId: cat.id }, path: [], phase: 'doing', ticksLeft: 400, repaths: 0 };
  live(s, 5); expect(cat.mood).toBe('bay'); const from = { ...cat.pos };
  for (let i = 0; i < 60 && cat.mood !== 'fleeing'; i++) { s.creatures[cat.id] = cat; hunt.finish({ state: s, events: [], actorId: c.id, args: {}, work: { left: 1e6 }, depth: 0 }, c, { type: 'hunt', targetId: cat.id }); }
  expect(cat.mood).toBe('fleeing'); s.creatures[cat.id] = cat; c.current = null; live(s, 60); expect(Math.abs(cat.pos.x - c.pos.x) + Math.abs(cat.pos.y - c.pos.y)).toBeGreaterThan(Math.abs(from.x - c.pos.x) + 1); live(s, 60); expect(cat.mood).not.toBe('fleeing');
});
test('right on top of what they pick they are turned to the right, as they are drawn', () => {
  const { s, cat } = town(), c = Object.values(s.characters)[0] as Character; c.status = 'awake'; c.pos = { x: cat.pos.x - 5, y: cat.pos.y }; c.facing = 'up'; s.nodes = { h1: { id: 'h1', kind: 'herb_patch', pos: { ...c.pos }, amount: 4, ownerId: null } }; c.current = { action: { type: 'gather', targetId: 'h1' }, path: [], phase: 'doing', ticksLeft: 9999, repaths: 0 };
  expect(gazeOf(s, c)).toBe('right'); delete s.surer; expect(gazeOf(s, c)).toBe('up');
});
test('beasts never come among the houses, and there is meat to be had as before', () => {
  const s = createWorld(2, 11, 'wild'); let caught = 0; for (let i = 0; i < 6 * TICKS_PER_DAY; i++) for (const e of applyTick(s, [])) { if (e.type === 'hunted') caught++; if (e.type === 'wounded') expect(String(e.data.beast)).toMatch(/^a\d+$/); }
  const near = Object.values(s.creatures).filter((a: Creature) => fierceness(s, a) > 0 && Object.values(s.buildings).some(b => distance(a.pos, { ...b.pos, w: 4, h: 3 }) <= 1)); expect(near).toEqual([]); expect(caught).toBeGreaterThan(5);
});
test('whoever picks or cuts something is turned sideways to it, and sees what comes from that side', () => {
  const { s, cat } = town(), c = Object.values(s.characters)[0] as Character; s.tick = 17 * TICKS_PER_HOUR; c.status = 'awake'; c.pos = { x: cat.pos.x - 5, y: cat.pos.y }; c.facing = 'up'; const from = { ...cat.pos };
  s.nodes = { h1: { id: 'h1', kind: 'herb_patch', pos: { x: c.pos.x, y: c.pos.y - 1 }, amount: 4, ownerId: null } }; c.current = { action: { type: 'gather', targetId: 'h1' }, path: [], phase: 'doing', ticksLeft: 9999, repaths: 0 }; expect(gazeOf(s, c)).toBe('right');
  live(s, 200); expect(cat.pos).toEqual(from); s.nodes.h1!.kind = 'tree'; expect(gazeOf(s, c)).toBe('left'); live(s, 60); expect(cat.pos).not.toEqual(from);
});
test('with two on one tile either side of what is picked is watched, for either may stand there', () => {
  for (const both of [true, false]) {
    const { s, cat } = town(), [c, o] = Object.values(s.characters) as [Character, Character]; s.surer = true; if (both) s.eitherSide = true; else delete s.eitherSide; s.tick = 17 * TICKS_PER_HOUR; c.status = 'awake'; c.pos = { x: cat.pos.x + 5, y: cat.pos.y }; const from = { ...cat.pos };
    s.nodes = { h1: { id: 'h1', kind: 'herb_patch', pos: { ...c.pos }, amount: 4, ownerId: null } }; c.current = { action: { type: 'gather', targetId: 'h1' }, path: [], phase: 'doing', ticksLeft: 9999, repaths: 0 }; o.status = 'asleep'; o.pos = { ...c.pos };
    live(s, 100); expect(cat.mood).toBe('stalking'); if (both) expect(cat.pos).toEqual(from); else expect(cat.pos).not.toEqual(from);
    if (both) { o.pos = { x: 1, y: 1 }; live(s, 60); expect(cat.pos).not.toEqual(from); }
  }
});
