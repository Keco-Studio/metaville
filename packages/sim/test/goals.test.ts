import { expect, test } from 'vitest';
import { RESIDENTS, applyTick, createItem, createWorld } from '../src/index';
import type { WorldState } from '@metaville/shared';

/** The last step of a building, done by whoever knows how, for its owner. */
function finish(s: WorldState, kind: string, owner: string): void {
  const fenn = Object.values(s.characters).find(c => c.job === 'carpenter')!, own = Object.values(s.characters).find(c => c.name === owner)!, at = { x: 40, y: 40 }, id = `b9${kind}${owner}`;
  for (const n of Object.values(s.nodes)) if (n.pos.x > 30 && n.pos.x < 52 && n.pos.y > 32 && n.pos.y < 50) delete s.nodes[n.id]; s.nextId++; for (let y = 34; y < 50; y++) for (let x = 32; x < 52; x++) s.terrain[y * s.width + x] = 'grass'; s.creatures = {};
  s.buildings[id] = { id, kind, pos: at, ownerId: own.id, condition: 100, why: 'x', site: { step: 4, has: { ...s.rules.buildings[kind]!.cost } , builder: fenn.id } }; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; c.coins += 50; s.ledger.coins += 50; }
  fenn.pos = { x: 40, y: 40 + s.rules.buildings[kind]!.h }; own.pos = { x: 42, y: 41 + s.rules.buildings[kind]!.h };
  for (let i = 0; i < 6 && s.buildings[id]!.site; i++) { applyTick(s, [{ kind: 'plan', characterId: fenn.id, actions: [{ type: 'build', siteId: id }] }]); for (let k = 0; k < 4000 && fenn.current; k++) applyTick(s, []); }
  expect(s.buildings[id]!.site, fenn.lastError ?? '').toBeUndefined();
}
const wants = (s: WorldState, name: string): string => Object.values(s.characters).find(c => c.name === name)!.goals[1]!;
const later = (name: string): string => RESIDENTS.find(r => r.name === name)!.goals[1]!;
test('whoever wanted a house and has one wants something else, but not because a neighbour has one', () => {
  const s = createWorld(1, 11, 'wild'); expect(wants(s, 'Mira')).toBe('Have a house that keeps the rain out');
  finish(s, 'house', 'Oren'); expect(wants(s, 'Mira')).toBe('Have a house that keeps the rain out'); finish(s, 'house', 'Mira'); expect(wants(s, 'Mira')).toBe(later('Mira'));
});
test('once there is a workshop or an inn, nobody still wants the first one', () => {
  const s = createWorld(1, 11, 'wild'); finish(s, 'workshop', 'Fenn'); expect([wants(s, 'Fenn'), wants(s, 'Isolde')]).toEqual([later('Fenn'), later('Isolde')]); expect(wants(s, 'Petra')).toContain('Open an inn');
  finish(s, 'inn', 'Petra'); expect(wants(s, 'Petra')).toBe(later('Petra'));
  const t = createWorld(1, 11, 'wild'); finish(t, 'workshop', 'Isolde'); expect(wants(t, 'Isolde')).not.toMatch(/^Own /);
});
test('what somebody else wrote for a person stays as it is', () => { const s = createWorld(1, 11, 'wild'), mira = Object.values(s.characters)[0]!; mira.goals[1] = 'See the sea'; finish(s, 'house', 'Mira'); expect(wants(s, 'Mira')).toBe('See the sea'); });
