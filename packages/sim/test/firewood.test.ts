import { EXPERIMENTS, probe } from '../src/nonsense';
import * as inventory from '../src/inventory';
import { applyTick, audit, countItem, createItem, createWorld, routinePlan } from '../src/index';
import type { Character, WorldState } from '@metaville/shared';
import { expect, test, vi } from 'vitest';

/** Everybody still, one of them in bed at home from nine in the evening. */
function night(wood: number, land: 'wild' | 'settled' = 'wild'): { s: WorldState; c: Character; home: WorldState['buildings'][string]; until: (hour: number) => void } {
  const s = createWorld(7, 11, land), c = Object.values(s.characters)[0]!, home = s.buildings[c.homeId!]!; s.creatures = {}; s.tick = 21 * 3000;
  for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; x.items = []; } home.condition = 100; c.pos = { x: home.pos.x, y: home.pos.y + 3 }; c.needs = { fed: 100, energy: 40, health: 100 };
  s.ledger.items = {}; for (const id in s.offers) delete s.offers[id]; if (wood) createItem(s, { kind: 'character', id: c.id }, 'wood', wood); c.plan = [{ type: 'sleep' }];
  return { s, c, home, until: hour => { do applyTick(s, []); while (s.tick % 72_000 !== hour * 3000); } };
}
const logs = (s: WorldState, c: Character): number => countItem(s, { kind: 'character', id: c.id }, 'wood');
// The fires at home burned night after night, and nobody ever put a log on one.
test('a fire at home takes one log a night, burns until dawn, and does not burn without', () => {
  const a = night(2); a.until(22); expect(a.home.fire).toBeDefined(); expect(logs(a.s, a.c)).toBe(1); a.until(4); expect(a.home.fire).toBeDefined(); expect(logs(a.s, a.c)).toBe(1); a.until(6); expect(a.home.fire).toBeUndefined();
  const b = night(0); b.until(22); expect(b.home.fire).toBeUndefined(); b.until(4); expect(b.home.fire).toBeUndefined();
  // Whoever is out lights nothing at home, and in towns that were there already all stays as it was.
  const d = night(2); d.c.pos = { x: 1, y: 1 }; d.c.plan = []; d.until(4); expect(d.home.fire).toBeUndefined(); expect(logs(d.s, d.c)).toBe(2);
  const e = night(2, 'settled'); e.until(4); expect(e.home.fire).toBeUndefined(); expect(logs(e.s, e.c)).toBe(2);
});
test('the log that is burned is taken off the books', () => { const a = night(2), wrong = audit(a.s).filter(x => x.includes('wood')).length; a.until(23); expect(logs(a.s, a.c)).toBe(1); expect(audit(a.s).filter(x => x.includes('wood')).length).toBe(wrong); });
test('in a cold home people catch colds twice as often', () => {
  const ill = (wood: number): number => { let n = 0; for (let k = 0; k < 40; k++) { const t = night(wood); t.s.rng = { s: k * 7919 + 1 }; t.s.weather = { ...t.s.weather, kind: 'clear' }; t.s.rules = { ...t.s.rules, values: { ...t.s.rules.values, 'health.cold_percent': 80 } }; t.s.tick = 72_000 + 4 * 3000; t.until(6); if (t.c.illUntil !== undefined) n++; } return n; };
  const warm = ill(2), cold = ill(0); expect(warm).toBeGreaterThan(5); expect(cold).toBeGreaterThan(warm * 1.4);
});
test('by habit people see to wood for the night in the afternoon, bought if they can and fetched near the houses if not', () => {
  const scene = (hour: number) => { const t = night(0), c = t.c; t.s.tick = hour * 3000; c.driver = 'routine'; c.plan = []; c.needs = { fed: 100, energy: 100, health: 100 }; createItem(t.s, { kind: 'character', id: c.id }, 'tool', 1); for (const id in t.s.nodes) if (t.s.nodes[id]!.ownerId === c.id) delete t.s.nodes[id]; return t; };
  const first = (t: ReturnType<typeof scene>) => routinePlan(t.s, t.c.id)[0]!, fetches = (t: ReturnType<typeof scene>): boolean => { const a = first(t); return a.type === 'gather' && t.s.nodes[a.targetId]!.kind === 'tree'; };
  expect(fetches(scene(14))).toBe(true); const has = scene(14); createItem(has.s, { kind: 'character', id: has.c.id }, 'wood', 1); expect(fetches(has)).toBe(false);
  const ill = scene(14); ill.c.illUntil = ill.s.tick + 90_000; expect(fetches(ill)).toBe(false);
  const rich = scene(14), by = Object.values(rich.s.characters)[4]!, b = Object.values(rich.s.buildings)[0]!; rich.s.buildings.b900 = { ...b, id: 'b900', kind: 'market', ownerId: null, pos: { x: b.pos.x + 8, y: b.pos.y } }; rich.s.offers.o900 = { id: 'o900', by: by.id, side: 'sell', item: 'wood', qty: 9, unitPrice: 3, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; createItem(rich.s, { kind: 'offer', id: 'o900' }, 'wood', 9); rich.s.nextId++; rich.s.ledger.coins += 90 - rich.c.coins; rich.c.coins = 90;
  expect(first(rich)).toMatchObject({ type: 'take_offer', offerId: 'o900' });
  // A warm night is worth more to whoever can afford it: at nine a log those with 166 coins went to bed cold.
  rich.s.offers.o901 = { id: 'o901', by: rich.c.id, side: 'buy', item: 'wood', qty: 6, unitPrice: 4, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 };
  const dear = (coins: number): string => { rich.s.offers.o900!.unitPrice = 9; rich.s.ledger.coins += coins - rich.c.coins; rich.c.coins = coins; return first(rich).type; }; expect(dear(166)).toBe('take_offer'); expect(dear(40)).toBe('gather');
});
test('the daily check finds out when fires burn without wood', () => { const only = EXPERIMENTS.filter(e => e.id === 'fire_from_nothing'); expect(only).toHaveLength(1); const s = createWorld(7, 11, 'wild'); expect(probe(s, only)).toMatchObject({ findings: [], skipped: [] });
  // As it was when a fire took nothing.
  const real = inventory.destroyItem; vi.spyOn(inventory, 'destroyItem').mockImplementation((w, h, item, n) => item === 'wood' || real(w, h, item, n)); try { expect(probe(s, only).findings).toHaveLength(1); } finally { vi.restoreAllMocks(); }
  expect(probe(createWorld(7, 11, 'settled'), only)).toMatchObject({ findings: [], skipped: [] }); });
// Fenn had two logs and 264 coins, made a plank of them at nine in the evening, and slept in the cold.
test('late in the day nobody makes a plank of the log for tonight; earlier there is time for another', () => {
  const at = (hour: number, wood: number) => { const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), c = all.find(x => x.job === 'fisher')!, rich = all.find(x => x.job === 'healer')!; s.creatures = {}; for (const x of all) { x.items = []; x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; } for (const id in s.offers) delete s.offers[id];
    const b = Object.values(s.buildings)[0]!; s.buildings.b900 = { ...b, id: 'b900', kind: 'market', ownerId: null, pos: { x: 47, y: 47 }, condition: 100 }; for (const x of Object.values(s.buildings)) x.condition = 100; for (const id in s.nodes) if (s.nodes[id]!.ownerId === c.id) delete s.nodes[id];
    for (const [i, n] of [['tool', 1], ['wood', wood]] as const) createItem(s, { kind: 'character', id: c.id }, i, n); c.job = 'idler'; s.tick = hour * 3000; s.offers.o900 = { id: 'o900', by: rich.id, side: 'buy', item: 'plank', qty: 1, unitPrice: 7, items: [], coins: 0, postedTick: 0, expiresTick: 9e9 }; return routinePlan(s, c.id)[0]!; };
  const plank = { type: 'craft', recipe: 'plank_by_hand' }; expect(at(9, 2)).toMatchObject(plank); expect(at(18, 2)).not.toMatchObject(plank); expect(at(18, 3)).toMatchObject(plank);
});
