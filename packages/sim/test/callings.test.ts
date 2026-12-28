import { TICKS_PER_DAY, type Character, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, actionError, canFarm, causeFor, createItem, createWorld, deserialize, EXPERIMENTS, isBuilder, probe, reasonToBuild, routinePlan, serialize, trained } from '../src/index';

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
// Four carpenters stood by tools at a coin apiece, and none of them could leave: each had changed trade once already.
test('whoever has given a new trade a fair try and cannot live by it either may leave it too', () => {
  const after = (days: number, tool: number): unknown[] => { const { s, farmers } = crowded(25, 3), late = farmers.slice(0, 4);
    for (const c of late) { c.job = 'carpenter'; c.late = { at: s.tick - days * TICKS_PER_DAY, for: 'tool' }; const id = `o${s.nextId++}`; s.offers[id] = { id, by: c.id, side: 'sell', item: 'tool', qty: 3, unitPrice: tool, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90_000 }; createItem(s, { kind: 'offer', id }, 'tool', 3); s.buildings[`b96${c.id}`] = { id: `b96${c.id}`, kind: 'workshop', pos: { x: 20, y: 2 }, ownerId: c.id, condition: 100 }; }
    return turns(s).map(t => [t.from, t.to]); };
  expect(after(12, 1)).toEqual([['carpenter', 'healer']]); expect(after(4, 1)).toEqual([]); expect(after(12, 12)).toEqual([]);
});

// Fenn had put up half the town. The morning he turned healer he could not lay the first stone of his own house, and was taught to build by somebody he might have taught.
test('a carpenter who takes up another trade is still a builder', () => {
  const { s, farmers } = crowded(25, 3); for (const [i, c] of farmers.slice(0, 3).entries()) { c.job = 'carpenter'; const id = `o${s.nextId++}`; s.offers[id] = { id, by: c.id, side: 'sell', item: 'tool', qty: 3, unitPrice: 1, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90_000 }; createItem(s, { kind: 'offer', id }, 'tool', 3); s.buildings[`b97${i}`] = { id: `b97${i}`, kind: 'workshop', pos: { x: 20 + 8 * i, y: 2 }, ownerId: c.id, condition: 100 }; }
  const p = farmers[2]!; expect(isBuilder(p)).toBe(true); expect(turns(s)).toEqual([{ id: p.id, from: 'carpenter', to: 'healer' }]); expect(isBuilder(p)).toBe(true); expect(p.skills.building).toBe(5);
  const again = deserialize(serialize(s)), q = again.characters[p.id]!, owner = again.characters[farmers[4]!.id]!; expect(isBuilder(q)).toBe(true);
  for (const [id, by] of [['b980', q], ['b981', owner]] as const) again.buildings[id] = { id, kind: 'house', pos: { x: id === 'b980' ? 60 : 70, y: 60 }, ownerId: by.id, condition: 100, site: { step: 0, has: { ...again.rules.buildings.house!.cost } } };
  expect(actionError(again, q.id, { type: 'build', siteId: 'b980' })).toBeNull(); expect(actionError(again, owner.id, { type: 'build', siteId: 'b981', inviteId: q.id })).toBeNull();
});
test('the reason for a workshop of their own names what they came for, at the price they would have to pay', () => {
  const { s, farmers } = crowded(), p = farmers[2]!; turns(s); expect(p.late).toMatchObject({ for: 'medicine' }); s.buildings.b950 = { id: 'b950', kind: 'house', pos: { x: 20, y: 20 }, ownerId: p.id, condition: 100 }; p.homeId = 'b950'; p.troubles = {};
  const offer = (by: Character, unitPrice: number): void => { const id = `o${s.nextId++}`; s.offers[id] = { id, by: by.id, side: 'sell', item: 'medicine', qty: 1, unitPrice, items: [], coins: 0, postedTick: s.tick, expiresTick: s.tick + 90_000 }; createItem(s, { kind: 'offer', id }, 'medicine', 1); };
  offer(p, 9); offer(farmers[0]!, 30); expect(causeFor(s, p, 'healer')).toMatch(/medicine costs 25$/); offer(farmers[1]!, 22); expect(causeFor(s, p, 'healer')).toMatch(/medicine costs 22$/);
  for (const [id, o] of Object.entries(s.offers)) if (o.item === 'medicine' && o.by !== p.id) delete s.offers[id]; expect(causeFor(s, p, 'healer')).toMatch(/is the only one with a healer's house$/);
});
// The daily check took an apprentice for the town's healer, and told the owner that farmers were as good as healers.
test('the daily checks know a master from a beginner, whoever has changed trade', () => {
  const look = EXPERIMENTS.filter(e => ['build_with_nothing', 'build_untrained', 'untrained_teacher', 'swap_the_builder', 'rushed_step', 'heal_like_a_healer'].includes(e.id)); expect(look).toHaveLength(6);
  for (const jobs of [['healer', 'cook'], ['cook', 'healer'], ['carpenter', 'miner'], ['miner', 'carpenter'], ['healer', 'healer']]) for (const only of [false, true]) { const s = createWorld(19, 25, 'wild'), all = Object.values(s.characters), first = all.filter(c => c.job !== 'carpenter'); for (const [i, job] of jobs.entries()) { first[i]!.job = job; first[i]!.late = { at: 0, for: 'medicine' }; } if (only) for (const c of all) if (c.job === 'healer' && !c.late) c.job = 'farmer';
    expect(probe(s, look), `${jobs} ${only}`).toMatchObject({ findings: [], skipped: [] }); }
});
