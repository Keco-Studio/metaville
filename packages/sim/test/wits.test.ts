import { TICKS_PER_DAY, TICKS_PER_HOUR, type Character, type Creature } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, createWorld, distance } from '../src/index';
import { fierceness, hunt } from '../src/beasts';
import { runCreatures } from '../src/creatures';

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
test('it creeps up to somebody, keeps still while they look, and strikes from no nearer than a leap', () => {
  const { s, cat } = town(), c = Object.values(s.characters)[0] as Character; s.tick = 17 * TICKS_PER_HOUR; c.status = 'awake'; c.pos = { x: cat.pos.x + 5, y: cat.pos.y }; c.facing = 'right'; live(s, 5); expect(cat.mood).toBe('stalking'); live(s, 200);
  expect(Math.abs(cat.pos.x - c.pos.x) + Math.abs(cat.pos.y - c.pos.y)).toBeLessThanOrEqual(5); expect(Math.abs(cat.pos.x - c.pos.x) + Math.abs(cat.pos.y - c.pos.y)).toBeGreaterThanOrEqual(2);
});
test('it turns on a hunter who has found it, and runs when the shot goes wide', () => {
  const { s, cat } = town(), c = Object.values(s.characters)[0] as Character; c.status = 'awake'; c.pos = { x: cat.pos.x + 2, y: cat.pos.y }; c.current = { action: { type: 'hunt', targetId: cat.id }, path: [], phase: 'doing', ticksLeft: 400, repaths: 0 };
  live(s, 5); expect(cat.mood).toBe('bay'); const from = { ...cat.pos };
  for (let i = 0; i < 60 && cat.mood !== 'fleeing'; i++) { s.creatures[cat.id] = cat; hunt.finish({ state: s, events: [], actorId: c.id, args: {}, work: { left: 1e6 }, depth: 0 }, c, { type: 'hunt', targetId: cat.id }); }
  expect(cat.mood).toBe('fleeing'); s.creatures[cat.id] = cat; c.current = null; live(s, 60); expect(Math.abs(cat.pos.x - c.pos.x) + Math.abs(cat.pos.y - c.pos.y)).toBeGreaterThan(Math.abs(from.x - c.pos.x) + 1); live(s, 60); expect(cat.mood).not.toBe('fleeing');
});
test('beasts never come among the houses, and there is meat to be had as before', () => {
  const s = createWorld(2, 11, 'wild'); let caught = 0, hurt = 0; for (let i = 0; i < 6 * TICKS_PER_DAY; i++) for (const e of applyTick(s, [])) { if (e.type === 'hunted') caught++; if (e.type === 'wounded') hurt++; }
  const near = Object.values(s.creatures).filter((a: Creature) => fierceness(s, a) > 0 && Object.values(s.buildings).some(b => distance(a.pos, { ...b.pos, w: 4, h: 3 }) <= 1)); expect(near).toEqual([]); console.log({ caught, hurt }); expect(caught).toBeGreaterThan(5);
});
