import { TICKS_PER_DAY, own, type Action, type Character, type WorldState } from '@metaville/shared';
import { expect, test, vi } from 'vitest';
import { applyTick, audit, actionError, canFarm, causeFor, createItem, createWorld, deserialize, EXPERIMENTS, isBuilder, probe, reasonToBuild, routinePlan, serialize, trained } from '../src/index';
import * as callings from '../src/callings';
import * as costs from '../src/costs';
import { aim, mayOpen, maySell } from '../src/may';
import { moveOn, newWishes } from '../src/residents';
import { enough, loads } from '../src/stock';

/** Five farmers whose grain nobody buys, and one healer who asks what they like. */
function crowded(medicine = 25, grain = 1): { s: WorldState; farmers: Character[]; healer: Character } {
  // Here they change only because they must.
  const s = createWorld(19, 25, 'wild'); delete s.selves; s.tick = 12 * TICKS_PER_DAY + 7 * 3000 - 1; const all = Object.values(s.characters), farmers = all.filter(c => c.job === 'farmer'), healer = all.find(c => c.job === 'healer')!; expect(farmers.length).toBeGreaterThan(3);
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
  const few = crowded(); for (const f of few.farmers) if (f !== few.farmers[2]) f.job = 'fisher'; expect(turns(few.s)).toEqual([]);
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

// Corin lay asleep with thirty grain unsold, and woke up a cook.
test('nobody takes up a trade in their sleep, or while they lie there: somebody awake does, or they themselves another morning', () => {
  const lying = (status: 'asleep' | 'collapsed', alone: boolean) => { const { s, farmers } = crowded(), p = farmers[2]!; p.status = status; if (status === 'asleep') { p.needs.energy = 5; p.current = { action: { type: 'sleep' }, path: [], phase: 'doing', ticksLeft: 9000, repaths: 0 }; } if (alone) for (const f of farmers) if (f !== p) { s.treasury -= 100; f.coins += 100; } return { s, p, farmers }; };
  for (const status of ['asleep', 'collapsed'] as const) {
    const { s, p, farmers } = lying(status, false), next = farmers.filter(f => f !== p).sort((a, b) => a.coins - b.coins)[0]!; expect(turns(s)).toEqual([{ id: next.id, from: 'farmer', to: 'healer' }]); expect([p.job, p.late, p.skills.farming]).toEqual(['farmer', undefined, p.skills.farming]);
    const one = lying(status, true); expect(turns(one.s)).toEqual([]); expect(one.p.job).toBe('farmer'); one.p.status = 'awake'; one.p.current = null; one.p.needs = { fed: 90, energy: 90, health: 90 }; one.s.tick += TICKS_PER_DAY - 1; expect(turns(one.s).map(t => t.id)).toEqual([one.p.id]);
  }
  // Whoever falls down at that very moment does not get up a healer.
  const { s, farmers } = crowded(), p = farmers[2]!; p.needs = { fed: 0, energy: 50, health: 0.0001 }; const seen = applyTick(s, []); expect(seen.some(e => e.type === 'character_collapsed' && e.actorId === p.id)).toBe(true); expect(seen.filter(e => e.type === 'new_trade').map(e => e.actorId)).not.toContain(p.id);
});
const forbid = (s: WorldState, ...what: ('craft' | 'build' | 'post_offer')[]): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions } }; for (const a of ['craft', 'build', 'post_offer'] as const) s.rules.actions[a] = { ...s.rules.actions[a], enabled: !what.includes(a) }; };
test('nobody takes up a trade that the law forbids, or builds a place for it', () => {
  for (const what of ['craft', 'build', 'post_offer'] as const) { const { s } = crowded(); forbid(s, what); expect(turns(s), what).toEqual([]); forbid(s); s.tick += TICKS_PER_DAY - 1; expect(turns(s), what).toHaveLength(1); }
  // With a place that is anybody's nothing has to be built.
  const open = crowded(); open.s.buildings.b901!.ownerId = null; forbid(open.s, 'build'); expect(turns(open.s)).toHaveLength(1);
  const { s, farmers, healer } = crowded(), p = farmers[2]!; turns(s); s.buildings.b950 = { id: 'b950', kind: 'house', pos: { x: 20, y: 20 }, ownerId: p.id, condition: 100 }; p.homeId = 'b950'; p.troubles = {};
  expect(reasonToBuild(s, p)?.kind).toBe('healer'); forbid(s, 'craft'); expect(reasonToBuild(s, p)).toBeNull(); expect(causeFor(s, p, 'healer')).toBeNull(); forbid(s); expect(causeFor(s, p, 'healer')).toMatch(/^Halden|is the only one/);
  // Nor is the first of its kind called for, when nothing may be made in it.
  delete s.buildings.b901; for (const c of Object.values(s.characters)) c.troubles = { untreated: 9 }; expect(causeFor(s, healer, 'healer')).toBeTruthy(); forbid(s, 'craft'); expect(causeFor(s, healer, 'healer')).toBeNull(); healer.homeId = 'b950'; s.buildings.b950.ownerId = healer.id; expect(reasonToBuild(s, healer)?.kind).not.toBe('healer');
});
test('the daily checks notice a trade taken up asleep, or against the law', () => {
  const look = EXPERIMENTS.filter(e => ['trade_in_sleep', 'trade_forbidden'].includes(e.id)); expect(look).toHaveLength(2); for (const people of [11, 25] as const) expect(probe(createWorld(7, people, 'wild'), look)).toMatchObject({ findings: [], skipped: [] }); expect(probe(createWorld(7, 11), look)).toMatchObject({ findings: [], skipped: [] });
  const real = callings.runCallings, spy = vi.spyOn(callings, 'runCallings').mockImplementation((s, events) => { const was = Object.values(s.characters).map(c => [c, c.status] as const), rules = s.rules; for (const [c] of was) c.status = 'awake'; s.rules = { ...rules, actions: { ...rules.actions, craft: { ...rules.actions.craft, enabled: true } } }; real(s, events); s.rules = rules; for (const [c, x] of was) c.status = x; });
  try { expect(probe(createWorld(7, 11, 'wild'), look).findings.map(f => f.id)).toEqual(['trade_in_sleep', 'trade_forbidden']); } finally { spy.mockRestore(); }
});

const deny = (s: WorldState, what: 'craft' | 'build' | 'post_offer', requires: unknown = false): void => { s.rules = { ...s.rules, actions: { ...s.rules.actions, [what]: { ...s.rules.actions[what], requires } } } as never; };
const settleIn = (s: WorldState, p: Character): void => { s.buildings.b950 = { id: 'b950', kind: 'house', pos: { x: 20, y: 20 }, ownerId: p.id, condition: 100 }; p.homeId = 'b950'; p.troubles = {}; };
// "Nobody may make anything" can be said as a condition as well as by a switch, and Lise built a healing house in which she was never allowed to work.
test('a trade forbidden by a condition is as forbidden as one switched off, unless the condition can still be met', () => {
  for (const what of ['craft', 'build', 'post_offer'] as const) {
    const { s } = crowded(); deny(s, what); expect(turns(s), what).toEqual([]); deny(s, what, true); s.tick += TICKS_PER_DAY - 1; expect(turns(s), what).toHaveLength(1);
    const mid = crowded(), p = mid.farmers[2]!; turns(mid.s); settleIn(mid.s, p); expect(causeFor(mid.s, p, 'healer')).toBeTruthy(); deny(mid.s, what); expect(causeFor(mid.s, p, 'healer'), what).toBeNull(); expect(reasonToBuild(mid.s, p), what).toBeNull(); deny(mid.s, what, true); expect(reasonToBuild(mid.s, p)?.kind).toBe('healer');
  }
  // They have no herbs yet, and few coins: both can change.
  for (const requires of [{ cmp: '>=', a: { count: 'herbs', of: 'actor' }, b: 2 }, { cmp: '>=', a: { stat: 'coins', of: 'actor' }, b: 50 }, { all: [{ cmp: '<', a: { stat: 'coins', of: 'actor' }, b: 2 }, { may_use: 'target' }] }]) { const { s } = crowded(); deny(s, 'craft', requires); expect(turns(s), JSON.stringify(requires)).toHaveLength(1); }
  const { s, healer } = crowded(); delete s.buildings.b901; for (const c of Object.values(s.characters)) c.troubles = { untreated: 9 }; expect(causeFor(s, healer, 'healer')).toBeTruthy(); deny(s, 'craft'); expect(causeFor(s, healer, 'healer')).toBeNull();
});
test('whoever may use a place that is there needs none of their own, whatever makes it so', () => {
  const morning = (change: (s: WorldState, p: Character) => void, build = false) => { const { s, farmers } = crowded(), p = farmers[2]!; if (!build) forbid(s, 'build'); change(s, p); return { s, p, went: turns(s).length === 1 }; }, common = (s: WorldState): void => { s.rules = { ...s.rules, values: { ...s.rules.values, 'property.enforced': false } }; };
  expect(morning(() => {}).went).toBe(false); expect(morning(s => { s.buildings.b901!.ownerId = null; }).went).toBe(true); expect(morning((s, p) => { s.buildings.b901!.ownerId = p.id; }).went).toBe(true); expect(morning(common).went).toBe(true); expect(morning(s => { s.buildings.b901!.ownerId = null; s.buildings.b901!.condition = 0; }).went).toBe(false);
  // Splitting planks by hand takes no trade, and is no reason to take one up.
  const hands = crowded(12), w = hands.s; const id = `o${w.nextId++}`; w.offers[id] = { id, by: hands.healer.id, side: 'sell', item: 'plank', qty: 1, unitPrice: 9, items: [], coins: 0, postedTick: w.tick, expiresTick: w.tick + 90_000 }; createItem(w, { kind: 'offer', id }, 'plank', 1); w.buildings.b971 = { id: 'b971', kind: 'workshop', pos: { x: 40, y: 2 }, ownerId: Object.values(w.characters).find(c => c.job === 'carpenter')!.id, condition: 100 }; const open = structuredClone(w); expect(turns(open).map(t => t.to)).toEqual(['carpenter']); forbid(w, 'build'); expect(turns(w)).toEqual([]);
  // Nor do they build a second one next to it.
  const { s, p } = morning(() => {}, true); settleIn(s, p); expect(reasonToBuild(s, p)?.kind).toBe('healer'); common(s); expect(reasonToBuild(s, p)).toBeNull(); expect(causeFor(s, p, 'healer')).toBeNull();
  // Where the poorest has nowhere to work and another has, the other goes.
  const two = morning(s => { const f = Object.values(s.characters).filter(c => c.job === 'farmer')[0]!; s.buildings.b970 = { id: 'b970', kind: 'healer', pos: { x: 40, y: 2 }, ownerId: f.id, condition: 100 }; }); expect(two.went).toBe(true); expect(two.p.job).toBe('farmer');
});

// Under a law that let nobody work longer than 700 ticks at a thing, two carpenters became healers and built a house for it. Medicine takes 800 at the least.
const arg = (name: string, cmp: string, b: number): unknown => ({ cmp, a: { arg: name }, b });
const herbs = (cmp: string, b: number): unknown => ({ cmp, a: { count: 'herbs', of: 'actor' }, b }), coins = (cmp: string, b: number): unknown => ({ cmp, a: { stat: 'coins', of: 'actor' }, b });
const LAWS: [string, 'craft' | 'build' | 'post_offer', unknown, boolean][] = [
  ['no work may take long', 'craft', arg('base_ticks', '<=', 700), false], ['only those who know how are quick enough', 'craft', arg('base_ticks', '<=', 1000), false], ['no hasty work', 'craft', arg('base_ticks', '>=', 2), true],
  ['no ground may be marked', 'build', arg('base_ticks', '<', 200), false], ['ground may be marked, and nothing raised on it', 'build', arg('base_ticks', '<=', 200), false], ['only so long at a time', 'build', arg('base_ticks', '<=', 500), true],
  ['no single things', 'post_offer', arg('qty', '>=', 2), true], ['only single things', 'post_offer', arg('qty', '<=', 1), true], ['nothing', 'post_offer', arg('qty', '<', 1), false], ['more than anybody ever has of it', 'post_offer', arg('qty', '>=', 50), false], ['nothing dear', 'post_offer', arg('unitPrice', '<=', 1), false],
  ['fewer herbs than it takes', 'craft', herbs('<', 2), false], ['just as many as it takes', 'craft', herbs('=', 2), true], ['herbs, which can be fetched', 'craft', herbs('>=', 4), true], ['more coins than there are', 'craft', coins('>=', 1_000_000), false],
  ['a little grain about them, as the custom is', 'craft', { cmp: '>=', a: { count: 'grain', of: 'actor' }, b: 1 }, true], ['more herbs than it takes', 'craft', herbs('>=', 7), true], ['only the hale', 'craft', { cmp: '>=', a: { stat: 'health', of: 'actor' }, b: 95 }, true], ['grain to show at the market', 'post_offer', { cmp: '>=', a: { count: 'grain', of: 'actor' }, b: 1 }, true],
  ['four herbs with whoever owns the place', 'craft', { cmp: '=', a: { count: 'herbs', of: 'target_owner' }, b: 4 }, true], ['twice their herbs are eight', 'craft', { cmp: '=', a: { op: '*', a: { count: 'herbs', of: 'actor' }, b: 2 }, b: 8 }, true], ['half their herbs are two', 'craft', { cmp: '=', a: { op: '/', a: { count: 'herbs', of: 'actor' }, b: 2 }, b: 2 }, true], ['herbs and grain are seven', 'craft', { cmp: '=', a: { op: '+', a: { count: 'herbs', of: 'actor' }, b: { count: 'grain', of: 'actor' } }, b: 7 }, true],
  ['a few coins, but not many', 'craft', { all: [coins('>=', 30), coins('<=', 39)] }, true], ['neither', 'craft', { all: [coins('>=', 39), coins('<=', 30)] }, false], ['either', 'craft', { any: [coins('>=', 1_000_000), herbs('=', 3)] }, true],
];
test.each(LAWS)('%s: nobody takes up or builds for a trade that the law keeps them from, or is kept from one it allows', (_name, what, requires, open) => {
  const { s, farmers } = crowded(), p = farmers[2]!; deny(s, what, requires); expect(turns(s)).toHaveLength(open ? 1 : 0);
  // The same when the law comes after they have changed, and before they have built.
  const mid = crowded(), q = mid.farmers[2]!; turns(mid.s); settleIn(mid.s, q); expect(reasonToBuild(mid.s, q)?.kind).toBe('healer'); const at = JSON.stringify([q.coins, q.items, q.late, q.job]); deny(mid.s, what, requires);
  expect(reasonToBuild(mid.s, q)?.kind ?? null).toBe(open ? 'healer' : null); expect(JSON.stringify([q.coins, q.items, q.late, q.job])).toBe(at); void p;
});
// Mira was let into a trade that asked for more coins than there are, because hers and the town's were each counted as all of them.
test('no coin is thought to be in two purses at once', () => {
  const both = (b: number): unknown => ({ cmp: '>=', a: { op: '+', a: { stat: 'coins', of: 'actor' }, b: { stat: 'coins', of: 'treasury' } }, b });
  for (const [more, open] of [[1, false], [0, true], [-100, true]] as const) {
    const { s } = crowded(); deny(s, 'craft', both(s.ledger.coins + more)); expect(turns(s), String(more)).toHaveLength(open ? 1 : 0);
    const mid = crowded(), q = mid.farmers[2]!; turns(mid.s); settleIn(mid.s, q); deny(mid.s, 'craft', both(mid.s.ledger.coins + more)); expect(reasonToBuild(mid.s, q)?.kind ?? null, String(more)).toBe(open ? 'healer' : null);
  }
  const { s } = crowded(), all = s.ledger.coins; deny(s, 'craft', { all: [coins('>=', all - 100), { cmp: '>=', a: { stat: 'coins', of: 'treasury' }, b: 200 }] }); expect(turns(s)).toEqual([]);
  // What it could be like is a town in which everything adds up, and in which it really can be done.
  for (const b of [0, 100]) { const { s, healer } = crowded(); deny(s, 'craft', both(all - b)); const was = JSON.stringify(s), a = { type: 'craft', recipe: 'medicine', targetId: 'b901' } as const, way = costs.wayTo(s, healer, a)!; expect(audit(way)).toEqual([]); expect(actionError(way, healer.id, a)).toBeNull(); expect(JSON.stringify(s)).toBe(was); }
});
// Under a law against small loads, Odette held twelve meals, offered nine of them forty-nine times, and sold none.
test('whoever makes something for sale makes and offers as much as the law asks for, as long as anybody could', () => {
  for (const [job, item, usual, most] of [['baker', 'pie', 10, 16], ['cook', 'meal', 10, 16], ['healer', 'medicine', 4, 8]] as const) for (const asked of [usual - 1, usual, usual + 1, most, most + 1]) {
    const s = createWorld(19, 25, 'wild'), p = Object.values(s.characters).find(c => c.job === job)!, made = Object.entries(s.rules.recipes).find(([, r]) => r.out === item)!, name = `${item}, ${asked} or more`; s.tick = 9 * 3000;
    s.buildings = { b900: { id: 'b900', kind: 'market', pos: { x: 2, y: 2 }, ownerId: null, condition: 100 }, b901: { id: 'b901', kind: made[1].building!, pos: { x: 10, y: 2 }, ownerId: p.id, condition: 100 } }; expect(loads(s, item)[1], item).toBe(most);
    deny(s, 'post_offer', arg('qty', '>=', asked)); expect(maySell(s, p, item), name).toBe(asked <= most); for (const other of ['farmer', job]) { p.job = other; expect(mayOpen(s, p, made[0]), `${name}, by a ${other}`).toBe(asked <= most); }
    // They go on until there is enough for a load that may be sold, and stop there where none may.
    p.items = []; p.needs = { fed: 100, energy: 100, health: 100 }; const next = (): Action | undefined => { p.needs = { fed: 100, energy: 100, health: 100 }; return routinePlan(s, p.id)[0]; }; let load = 0, had = 0; const stop = asked <= most ? 40 : enough(s, item) + 2;
    for (; had < stop; had++) { const a = next(); if (a?.type === 'post_offer' && a.item === item) { load = a.qty; break; } createItem(s, { kind: 'character', id: p.id }, item, 1); }
    if (asked <= most) { expect(load, name).toBeGreaterThanOrEqual(asked); expect(actionError(s, p.id, { type: 'post_offer', side: 'sell', item, qty: load, unitPrice: 5 }), name).toBeNull(); expect(aim(s, p, item), name).toBeGreaterThanOrEqual(had); } else { expect(load, name).toBe(0); expect(aim(s, p, item)).toBe(enough(s, item)); }
  }
});
test('a price that all the coins in town could not pay is as good as a ban', () => {
  for (const [coinsAsked, open] of [[5, true], [1_000_000, false]] as const) { const { s } = crowded(); s.rules = { ...s.rules, actions: { ...s.rules.actions, craft: { ...s.rules.actions.craft, coins: coinsAsked } } } as never; expect(turns(s)).toHaveLength(open ? 1 : 0); }
});
test('one of two may leave a trade that feeds neither, and the last one stays', () => {
  const two = crowded(); for (const f of two.farmers) if (f !== two.farmers[2] && f !== two.farmers[0]) f.job = 'fisher'; expect(turns(two.s)).toHaveLength(1);
  const one = crowded(); for (const f of one.farmers) if (f !== one.farmers[2]) f.job = 'fisher'; expect(turns(one.s)).toEqual([]);
});

test('the daily check holds a new trade against what the law in force really lets them do', () => {
  const look = EXPERIMENTS.filter(e => e.id === 'trade_in_vain'), town = (what: 'craft' | 'post_offer' = 'craft', requires: unknown = true): WorldState => { const s = createWorld(7, 11, 'wild'); deny(s, what, requires); return s; };
  for (const [, what, requires] of LAWS) if (what !== 'build') expect(probe(town(what, requires), look), JSON.stringify(requires)).toMatchObject({ findings: [], skipped: [] });
  // As it was: work that takes a moment, and a bag with a million of everything.
  const spy = vi.spyOn(costs, 'everMay').mockReturnValue(true);
  try {
    expect(probe(town(), look)).toMatchObject({ findings: [], skipped: [] });
    for (const [what, requires] of [['craft', arg('base_ticks', '<=', 700)], ['craft', herbs('<', 2)], ['craft', { cmp: '>=', a: { op: '+', a: { stat: 'coins', of: 'actor' }, b: { stat: 'coins', of: 'treasury' } }, b: 900_000_000 }], ['post_offer', arg('qty', '<', 1)]] as const) expect(probe(town(what, requires), look).findings.map(f => f.id), JSON.stringify(requires)).toEqual(['trade_in_vain']);
  } finally { spy.mockRestore(); }
});

// Corin made planks all day and still wanted to sell more grain than Mira.
test('whoever gives up a trade gives up what they wanted from it, and nothing else', () => {
  const after = (goals: string[], change: (s: WorldState, p: Character) => void = () => {}): { s: WorldState; p: Character } => { const { s, farmers } = crowded(), p = farmers[2]!; p.goals = goals; change(s, p); expect(turns(s)).toHaveLength(1); return { s, p }; };
  expect(after(['Do as little farming as possible', 'Sell more grain than Mira all the same']).p.goals).toEqual(['Do as little farming as possible', "Open a healer's house"]);
  expect(after(['Buy low before others notice', 'Be asked for advice by everyone']).p.goals).toEqual(['Buy low before others notice', 'Be asked for advice by everyone']);
  // What the second of them speaks of goes with the first.
  const [one, two, ...none] = after(['Own more fields than anyone', 'Have others work them for a wage']).p.goals; expect(one).toBe("Open a healer's house"); expect(two).not.toMatch(/them|field/); expect(two).toBeTruthy(); expect(none).toEqual([]);
  // Somebody who was sent here wants what whoever sent them wrote down.
  expect(after(['Sell more grain than Mira'], (_s, p) => { p.joined = true; }).p.goals).toEqual(['Sell more grain than Mira']);
  const shared = after(['Sell more grain than Mira', 'Make one true friend'], s => { s.buildings.b901!.ownerId = null; }).p; expect(shared.goals[0]).not.toMatch(/grain|Open/); expect(shared.goals[1]).toBe('Make one true friend');
});
test('once they have the place they want to do well in it, however they came by it, and a second change of trade is no different', () => {
  const start = (): { s: WorldState; p: Character; healer: Character } => { const { s, farmers, healer } = crowded(), p = farmers[2]!; p.goals = ['Get a fair price for grain', 'Make one true friend']; turns(s); expect(p.goals[0]).toBe("Open a healer's house"); return { s, p, healer }; };
  const built = start(); moveOn(Object.values(built.s.characters), 'mill', built.p.id); expect(built.p.goals[0]).toBe("Open a healer's house"); moveOn(Object.values(built.s.characters), 'healer', built.healer.id); expect(built.p.goals[0]).toBe("Open a healer's house"); moveOn(Object.values(built.s.characters), 'healer', built.p.id); const well = built.p.goals[0]; expect(well).not.toMatch(/Open|grain/);
  const { s, p, healer } = start(); for (const c of [p, healer]) { c.driver = 'human'; c.needs = { fed: 90, energy: 90, health: 90 }; } s.treasury -= 10; p.coins += 10; p.pos = { x: 14, y: 9 }; healer.pos = { x: 15, y: 9 };
  const does = (c: Character, action: object): void => { applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [action as never] }]); for (let i = 0; i < 400 && (c.current || c.plan.length > 0); i++) applyTick(s, []); };
  does(p, { type: 'trade', buildingId: 'b901', coins: 5 }); does(healer, { type: 'trade', accept: Object.keys(s.proposals)[0] }); expect(s.buildings.b901!.ownerId).toBe(p.id); expect(p.goals).toEqual([well, 'Make one true friend']);
  const again = { goals: [well!, 'Make one true friend'] }; newWishes(again, 'healer', 'miller', false); expect(again.goals).toEqual(['Open a mill', 'Make one true friend']); newWishes(again, 'miller', 'cook', false); expect(again.goals).toEqual(['Open an inn', 'Make one true friend']);
});
test('a wish that somebody wrote for the one they sent is theirs, whatever it says, and whoever has their own workshop no longer wants one', () => {
  const mine = { id: 'j1', joined: true as const, goals: ["Open a healer's house", 'Own a workshop one day'] }; moveOn([mine], 'healer', 'j1'); moveOn([mine], 'workshop', 'j1'); newWishes(mine, 'healer', 'miller', false); expect(mine.goals).toEqual(["Open a healer's house", 'Own a workshop one day']);
  const fenn = { id: 'c1', goals: ['x', 'Have a workshop before Isolde does'] }, isolde = { id: 'c2', goals: ['y', 'Own a workshop one day'] }; moveOn([fenn, isolde], 'workshop', 'c1'); expect(isolde.goals[1]).toBe('Own the workshop one day'); moveOn([fenn, isolde], 'workshop', 'c2'); expect(isolde.goals[1]).toBe('Make the workshop earn more than anything else in town');
});
// Under a law against small lots a village tried two hundred and fifty times in two days to sell three planks or to order six logs.
test('nobody puts up what the law refuses, to sell or to buy, in a whole town', () => {
  for (const [seed, least] of [[21, 10]] as const) {
    const s = createWorld(seed, 25, 'wild'); for (let i = 0; i < 72000 * 8; i++) applyTick(s, []); deny(s, 'post_offer', arg('qty', '>=', least)); let refused = 0, posted = 0;
    for (let i = 0; i < 72000; i++) { for (const e of applyTick(s, [])) { if (e.type === 'offer_posted') posted++; if (e.type === 'action_failed' && e.data.error === 'not_allowed' && own(s.characters[e.actorId!]!.avoid, 'post_offer') !== undefined) refused++; } }
    expect(refused, `seed ${seed}`).toBe(0); expect(posted, `seed ${seed}`).toBeGreaterThan(5);
  }
}, 90_000);
test('makers go on until they have the load that may be sold and what they keep for themselves', () => {
  const s = createWorld(19, 25, 'wild'), p = Object.values(s.characters).find(c => c.job === 'cook')!; p.personality = 'Restless and ambitious'; s.tick = 9 * 3000; s.nodes = {};
  s.buildings = { ...s.buildings, b900: { id: 'b900', kind: 'market', pos: { x: 2, y: 2 }, ownerId: null, condition: 100 }, b901: { id: 'b901', kind: 'inn', pos: { x: 10, y: 2 }, ownerId: p.id, condition: 100 } };
  const held = { of: 'actor', count: 'meal' }; deny(s, 'post_offer', { all: [arg('qty', '>=', 10), { any: [{ cmp: '==', a: held, b: 0 }, { cmp: '>=', a: held, b: { op: '+', a: { arg: 'qty' }, b: 3 } }] }] } as never);
  p.items = []; p.needs = { fed: 100, energy: 100, health: 100 }; const give = (item: string, n: number): void => createItem(s, { kind: 'character', id: p.id }, item, n); give('meal', 12); give('fish', 1); give('berries', 1); expect(aim(s, p, 'meal')).toBe(13);
  expect(routinePlan(s, p.id)[0]).toMatchObject({ type: 'craft', recipe: 'meal' }); give('meal', 1); const a = routinePlan(s, p.id)[0]!; expect(a).toMatchObject({ type: 'post_offer', side: 'sell', item: 'meal', qty: 10 }); expect(actionError(s, p.id, a)).toBeNull();
});
