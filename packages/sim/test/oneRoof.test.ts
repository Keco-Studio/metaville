import type { Action } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, createWorld, isWalkable } from '../src/index';
import { plan } from './helpers';
import { smaller } from './sizes-of-old';

/** Two people before one inn in the rain, or on open ground, three steps apart, where each step costs two coins. */
function pair(roof: boolean) {
  const s = smaller(createWorld(7, 11, 'wild')), [a, b] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]]; s.creatures = {}; delete s.travel; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.current = null; c.plan = []; }
  if (roof) s.buildings.b900 = { id: 'b900', kind: 'inn', pos: { x: 18, y: 12 }, condition: 100, ownerId: null }; a.pos = { x: 18, y: 15 }; b.pos = { x: 21, y: 15 }; expect(isWalkable(s, a.pos) && isWalkable(s, b.pos)).toBe(true); s.tick = 18 * 3000; s.weather = { kind: 'rain', untilTick: 9e9 };
  s.rules = { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: 2 } } }; const had = a.coins, says = () => { const said: string[] = []; for (let i = 0; i < 120; i++) said.push(...applyTick(s, i ? [] : [plan(a.id, { type: 'talk', targetId: b.id, text: 'Listen to that rain.' } as Action)]).map(e => e.type)); return { said: said.includes('talked'), paid: had - a.coins, at: a.pos }; };
  const chats = () => { a.plan = [{ type: 'talk', targetId: b.id, text: 'Listen to that rain.', small: true } as never]; const said: string[] = []; for (let i = 0; i < 120; i++) said.push(...applyTick(s, []).map(e => e.type)); return { said: said.includes('talked'), paid: had - a.coins, at: a.pos }; }; return { says, chats };
}
test('under one roof they talk from where they are, and pay nothing', () => {
  for (const r of [pair(true).says(), pair(true).chats()]) expect(r).toEqual({ said: true, paid: 0, at: { x: 18, y: 15 } });
});
test('in the open they step up to each other, but nobody pays for a walk only to pass the time', () => {
  expect(pair(false).says()).toEqual({ said: true, paid: 4, at: { x: 20, y: 15 } }); expect(pair(false).chats()).toEqual({ said: false, paid: 0, at: { x: 18, y: 15 } });
});
