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
