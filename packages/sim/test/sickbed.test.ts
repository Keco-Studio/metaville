import type { Character, WorldState } from '@metaville/shared';
import { TICKS_PER_HOUR } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, createWorld, distance, footprint, inSickbed } from '../src/index';

/** Late in the evening, with someone tired, away from home, and wounded for two days. */
const town = () => {
  const s = createWorld(1, 11), by = (job: string): Character => Object.values(s.characters).find(c => c.job === job)!, healer = Object.values(s.buildings).find(b => b.kind === 'healer')!;
  s.tick = 22 * TICKS_PER_HOUR; for (const c of Object.values(s.characters)) { c.driver = 'ai'; c.needs = { fed: 95, energy: 60, health: 60 }; }
  return { s, by, near: (c: Character) => distance(c.pos, footprint(s.rules, healer)) <= 1 };
};
const hurt = (s: WorldState, c: Character, hours = 48) => { c.hurtUntil = s.tick + hours * TICKS_PER_HOUR; };
const toBed = (s: WorldState, ...who: Character[]) => applyTick(s, who.map(c => ({ kind: 'plan' as const, characterId: c.id, actions: [{ type: 'sleep' as const }] })));
const go = (s: WorldState, hours: number) => { for (let i = 0; i < hours * TICKS_PER_HOUR; i++) applyTick(s, []); };

test('whoever is wounded or ill sleeps at the healer and mends three times as fast; the sound sleep at home', () => {
  const { s, by, near } = town(), w = by('woodcutter'), f = by('fisher'); hurt(s, w); toBed(s, w, f); go(s, 1);
  expect([near(w), inSickbed(s, w), near(f)]).toEqual([true, true, false]);
  const left = w.hurtUntil! - s.tick; go(s, 2); expect(left - (w.hurtUntil! - s.tick)).toBeGreaterThan(5.9 * TICKS_PER_HOUR); expect(left - (w.hurtUntil! - s.tick)).toBeLessThan(6.1 * TICKS_PER_HOUR);
});
test('there is one bed: the second patient goes home', () => {
  const { s, by, near } = town(), a = by('woodcutter'), b = by('miner'); hurt(s, a); hurt(s, b); toBed(s, a, b); go(s, 2);
  expect([a, b].filter(near)).toHaveLength(1); expect([a.status, b.status]).toEqual(['asleep', 'asleep']);
});
test('they lie in until they are well, and once well do not get up in the night to walk home', () => {
  const { s, by, near } = town(), w = by('woodcutter'); hurt(s, w, 6); toBed(s, w); go(s, 4); expect(w.hurtUntil).toBeUndefined(); expect([near(w), w.status]).toEqual([true, 'asleep']);
  const d = town(), m = d.by('miner'); d.s.tick = 10 * TICKS_PER_HOUR; m.needs.energy = 99; hurt(d.s, m, 9); toBed(d.s, m); go(d.s, 2); expect(m.status).toBe('asleep'); go(d.s, 3); expect([m.status, m.hurtUntil]).toEqual(['awake', undefined]);
});
