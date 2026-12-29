import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, bringUpToDate, createWorld, routinePlan } from '../src/index';

/** A town with a market, and somebody who was a fisher until this morning and is a baker now. */
function town(change: (s: WorldState, c: Character) => void = () => undefined) {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; s.creatures = {}; s.nodes = {}; s.offers = {}; s.tick = 72000 + 9 * 3000; s.weather = { kind: 'clear', untilTick: 9e6 }; const m = Object.values(s.buildings).find(b => b.kind === 'market') ?? Object.values(s.buildings).find(b => b.id !== c.homeId)!; m.kind = 'market'; m.ownerId = null; delete m.site;
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; } c.driver = 'routine'; c.job = 'baker'; c.late = { at: s.tick - 3000, for: 'bread' }; c.needs = { fed: 100, energy: 100, health: 100 }; c.coins = 30; c.pos = { x: m.pos.x, y: m.pos.y + 5 };
  const has = (item: string, qty: number): void => { c.items = [{ item, qty, bornDay: 1, wear: 0 }]; }; has('fish', 17); change(s, c);
  const sells = (): [string, number] | null => { const a = routinePlan(s, c.id).find(x => x.type === 'post_offer'); return a?.type === 'post_offer' && a.side === 'sell' ? [a.item, a.qty] : null; };
  return { s, c, has, sells };
}
test('whoever has taken up another trade still sells what is left of the old one, and keeps enough to eat', () => {
  expect(town().sells()).toEqual(['fish', 14]); expect(town(s => { delete s.clearOut; }).sells()).toBeNull();
  const t = town(); for (let i = 0; i < 6000 && Object.keys(t.s.offers).length === 0; i++) applyTick(t.s, []); expect(Object.values(t.s.offers)[0]).toMatchObject({ item: 'fish', qty: 14, side: 'sell', by: t.c.id }); expect(t.sells()?.[0]).not.toBe('fish');
});
test('they do not sell what the new trade is made of, nor wood for the week, nor the last few', () => {
  const t = town(); t.has('fish', 7); expect(t.sells()).toBeNull(); t.has('flour', 12); expect(t.sells()).toBeNull(); t.has('wood', 7); expect(t.sells()).toBeNull(); t.has('ore', 9); expect(t.sells()).toEqual(['ore', 9]); t.has('medicine', 1); expect(t.sells()).toBeNull(); t.has('medicine', 3); expect(t.sells()).toEqual(['medicine', 2]);
});
test('whoever never changed trade is left alone, and older towns learn it', () => {
  expect(town((_, c) => { delete c.late; }).sells()).toBeNull(); const { s } = town(x => { delete x.clearOut; }); bringUpToDate(s); expect(s.clearOut).toBe(true);
});
