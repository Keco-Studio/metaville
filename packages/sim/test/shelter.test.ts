import type { WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, createWorld } from '../src/index';
import { shelterOf } from '../src/shelter';

/** Everyone, at ten in the morning, with nothing left to do; and how many of them sit indoors a while later. */
const idle = (kind: 'clear' | 'rain' | 'snow'): { s: WorldState; inside: number } => {
  const s = createWorld(3, 11); while (s.tick < 72000 + 10 * 3000) applyTick(s, []);
  s.weather = { kind, untilTick: s.tick + 90_000 }; for (const c of Object.values(s.characters)) { c.status = 'awake'; c.job = 'none'; c.items = []; c.coins = 0; c.needs = { fed: 90, energy: 95, health: 95 }; c.plan = []; c.current = null; }
  for (const b of Object.values(s.buildings)) b.condition = 100;
  for (let i = 0; i < 1200; i++) applyTick(s, []);
  return { s, inside: Object.values(s.characters).filter(c => shelterOf(s, c)).length };
};
test('whoever has nothing to do goes in out of the wet, home or to the inn', () => {
  for (const kind of ['rain', 'snow'] as const) {
    const { s, inside } = idle(kind); expect(inside).toBeGreaterThanOrEqual(8);
    for (const c of Object.values(s.characters)) { const b = shelterOf(s, c); if (b) expect(b.id === c.homeId || b.kind === 'inn').toBe(true); }
  }
});
test('in dry weather they are out and about', () => { expect(idle('clear').inside).toBe(0); });
/** The same idle town from five in the afternoon on, in dry weather: how many wait at the inn, looked at every so often. */
const evening = (hour: number): number[] => {
  const s = createWorld(3, 11); s.weather.untilTick = 9e6; while (s.tick < 72000 + hour * 3000) applyTick(s, []);
  for (const b of Object.values(s.buildings)) b.condition = 100;
  const seen: number[] = []; for (let i = 0; i < 6000; i++) {
    if (i % 300 === 0) for (const c of Object.values(s.characters)) { c.status = 'awake'; c.job = 'none'; c.items = []; c.coins = 0; c.needs = { fed: 90, energy: 95, health: 95 }; }
    applyTick(s, []); if (i > 1500 && i % 200 === 0) seen.push(Object.values(s.characters).filter(c => shelterOf(s, c)?.kind === 'inn').length);
  }
  return seen;
};
test('in the evening some of the idle gather at the inn, never more than it has places for', () => {
  const seen = evening(17); expect(Math.max(...seen)).toBeGreaterThanOrEqual(3); expect(Math.max(...seen)).toBeLessThanOrEqual(4); expect(seen.reduce((a, b) => a + b, 0) / seen.length).toBeGreaterThan(1.5);
});
test('at noon nobody sits at the inn', () => { expect(Math.max(...evening(12))).toBe(0); });
test('in the wet the inn takes only as many as it has places for, and the rest go home', () => {
  for (const seed of [3, 5, 6]) {
    const s = createWorld(seed, 11); while (s.tick < 72000 + 10 * 3000) applyTick(s, []);
    s.weather = { kind: 'snow', untilTick: s.tick + 90_000 }; for (const b of Object.values(s.buildings)) b.condition = 100;
    for (const c of Object.values(s.characters)) { c.status = 'awake'; c.job = 'none'; c.items = []; c.coins = 0; c.needs = { fed: 90, energy: 95, health: 95 }; c.plan = []; c.current = null; }
    let most = 0; for (let i = 0; i < 2400; i++) { applyTick(s, []); most = Math.max(most, Object.values(s.characters).filter(c => shelterOf(s, c)?.kind === 'inn').length); }
    expect(most).toBeLessThanOrEqual(4); expect(Object.values(s.characters).filter(c => shelterOf(s, c)?.id === c.homeId).length).toBeGreaterThanOrEqual(5);
  }
});
