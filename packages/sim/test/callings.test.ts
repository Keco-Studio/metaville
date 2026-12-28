import { TICKS_PER_DAY, type Character, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, canFarm, causeFor, createItem, createWorld, isBuilder, reasonToBuild, routinePlan, trained } from '../src/index';

/** Five farmers whose grain nobody buys, and one healer who asks what they like. */
function crowded(medicine = 25, grain = 1): { s: WorldState; farmers: Character[]; healer: Character } {
  const s = createWorld(19, 25, 'wild'); s.tick = 12 * TICKS_PER_DAY + 7 * 3000 - 1; const all = Object.values(s.characters), farmers = all.filter(c => c.job === 'farmer'), healer = all.find(c => c.job === 'healer')!; expect(farmers.length).toBeGreaterThan(3);
  for (const [i, kind] of (['market', 'healer'] as const).entries()) s.buildings[`b90${i}`] = { id: `b90${i}`, kind, pos: { x: 2 + 8 * i, y: 2 }, ownerId: kind === 'healer' ? healer.id : null, condition: 100 };
  const put = (by: Character, item: string, qty: number, unitPrice: number): void => { const id = `o${s.nextId++}`; s.offers[id] = { id, by: by.id, side: 'sell', item, qty, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90_000 }; createItem(s, { kind: 'offer', id }, item, qty); };
  for (const f of farmers) put(f, 'grain', 14, grain); put(healer, 'medicine', 2, medicine);
  for (const [i, c] of all.entries()) { const n = c === farmers[2] ? 3 : 20 + i; s.treasury += c.coins - n; c.coins = n; } return { s, farmers, healer };
}
const turns = (s: WorldState): { id?: string | undefined; from: unknown; to: unknown }[] => applyTick(s, []).filter(e => e.type === 'new_trade').map(e => ({ id: e.actorId, from: e.data.from, to: e.data.to }));

test('where too many live by the same thing, the poorest of them takes up what the town is short of, one at a time', () => {
  const { s, farmers } = crowded(), poorest = farmers[2]!; expect(turns(s)).toEqual([{ id: poorest.id, from: 'farmer', to: 'healer' }]); expect(poorest.job).toBe('healer'); expect(audit(s)).toEqual([]);
  // Nobody follows while the first has yet to find out whether it feeds them.
  s.tick += TICKS_PER_DAY - 1; expect(turns(s)).toEqual([]);
});
test('nobody gives up a trade without a cause, or leaves the town without anybody in it', () => {
  expect(turns(crowded(12).s)).toEqual([]); expect(turns(crowded(25, 3).s)).toEqual([]);
  const few = crowded(); for (const f of few.farmers.slice(2)) f.job = 'fisher'; expect(turns(few.s)).toEqual([]);
  const minds = crowded(); for (const f of minds.farmers) f.driver = 'ai'; expect(turns(minds.s)).toEqual([]);
  const rich = crowded(); for (const f of rich.farmers) { rich.s.treasury -= 200; f.coins += 200; } expect(turns(rich.s)).toEqual([]);
  const settled = createWorld(19, 25); settled.tick = 12 * TICKS_PER_DAY + 7 * 3000 - 1; expect(turns(settled)).toEqual([]);
});
test('a new trade is a word and not yet a skill, and the old one is not forgotten', () => {
  const { s, farmers, healer } = crowded(), p = farmers[2]!; turns(s); expect(trained(s, p, 'medicine')).toBe(false); expect(trained(s, healer, 'medicine')).toBe(true); expect(canFarm(p)).toBe(true);
  p.skills.healing = 5; expect(trained(s, p, 'medicine')).toBe(true); p.job = 'carpenter'; expect(isBuilder(p)).toBe(false);
});
test("they need a place to work, and another's is not theirs: so they build one, and say why", () => {
  const { s, farmers, healer } = crowded(), p = farmers[2]!; turns(s); s.buildings.b950 = { id: 'b950', kind: 'house', pos: { x: 20, y: 20 }, ownerId: p.id, condition: 100 }; p.homeId = 'b950'; p.troubles = {};
  const why = `${healer.name} is the only one with a healer's house, and medicine costs 25`; expect(reasonToBuild(s, p)).toEqual({ kind: 'healer', why }); expect(causeFor(s, p, 'healer')).toBe(why);
  expect(causeFor(s, healer, 'healer')).toBeNull(); expect(causeFor(s, farmers[0]!, 'healer')).toBeNull();
  s.buildings.b901!.ownerId = null; expect(reasonToBuild(s, p)).toBeNull(); s.buildings.b901!.ownerId = healer.id;
  s.buildings.b951 = { id: 'b951', kind: 'healer', pos: { x: 30, y: 20 }, ownerId: p.id, condition: 100 }; expect(reasonToBuild(s, p)).toBeNull(); createItem(s, { kind: 'character', id: p.id }, 'herbs', 4); p.needs = { fed: 100, energy: 100, health: 100 }; p.pos = { x: 32, y: 24 };
  let made = false; for (let i = 0; i < 30_000 && !made; i++) { p.needs = { fed: 100, energy: 100, health: 100 }; made = applyTick(s, []).some(e => e.type === 'item_crafted' && e.actorId === p.id && e.data.item === 'medicine'); } expect(made).toBe(true); void routinePlan;
});
