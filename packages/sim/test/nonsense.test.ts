import type { Action, Character, ResourceNode, RuleChange, WorldState } from '@metaville/shared';
import { afterEach, expect, test, vi } from 'vitest';
import * as actions from '../src/actions';
import * as foresee from '../src/foresee';
import { EXPERIMENTS, applyTick, audit, createItem, createWorld, hashState, lawful, probe } from '../src/index';
import { beastBy, nearHouses } from '../src/beasts';
import * as offices from '../src/offices';
import * as routine from '../src/routine';
import { run } from './helpers';

for (const start of ['settled', 'wild'] as const) test(`no nonsense goes through in a ${start} town, and the town itself is left alone`, () => {
  const s = createWorld(1, 11, start); run(s, 3000); const before = hashState(s), p = probe(s);
  expect(p.findings).toEqual([]); expect(p.skipped).toEqual([]); expect(p.tried).toBe(EXPERIMENTS.length); expect(hashState(s)).toBe(before);
});
/** Breaks the world in one way, and sees whether anybody notices. */
const broken = (how: (s: WorldState) => void): string[] => { const s = createWorld(1, 11); how(s); return probe(s).findings.map(f => f.id); };
test('nonsense that is there is found', () => {
  expect(broken(s => { s.rules.values['property.enforced'] = false; })).toContain('reap_what_others_sowed');
  expect(broken(s => { s.rules.recipes.medicine!.skill = 'handwork'; })).toContain('heal_like_a_healer');
  expect(EXPERIMENTS.map(e => e.id)).toEqual(expect.arrayContaining(['plan_uninvited', 'build_against_the_plan']));
});
afterEach(() => { vi.restoreAllMocks(); });
/** The checks that ask whether something would be refused. */
const ASKING = ['untrained_teacher', 'plan_uninvited', 'build_against_the_plan', 'use_half_built', 'build_on_road', 'block_the_way', 'eat_nothing', 'pluck_the_bare', 'reap_what_others_sowed', 'move_in_on_others', 'give_the_missing'];
test('a refusal for some other reason does not count as a check that was passed', () => {
  const s = createWorld(1, 11, 'wild'), only = EXPERIMENTS.filter(e => ASKING.includes(e.id)); expect(only).toHaveLength(ASKING.length);
  vi.spyOn(actions, 'actionError').mockReturnValue('bad_target'); const p = probe(s, only); expect(p.tried).toBe(0); expect(p.skipped.map(x => x.split(':')[0])).toEqual(only.map(e => e.id));
});
test('if everything were allowed, each of those would say so', () => {
  const s = createWorld(1, 11, 'wild'), only = EXPERIMENTS.filter(e => ASKING.includes(e.id)); vi.spyOn(actions, 'actionError').mockReturnValue(null); expect(probe(s, only).findings.map(f => f.id)).toEqual(only.map(e => e.id));
});
for (const land of ['settled', 'wild'] as const) for (const people of [10, 11, 25] as const) test(`if anybody could plan a ${land} town of ${people}, the daily check would find out`, () => {
  const only = EXPERIMENTS.filter(e => e.id === 'plan_uninvited'), towns = [1, 2, 3, 4].map(seed => createWorld(seed, people, land));
  for (const s of towns) expect(probe(s, only)).toMatchObject({ tried: 1, skipped: [], findings: [] });
  const real = offices.officeWith; vi.spyOn(offices, 'officeWith').mockImplementation((s, id, power) => (power === 'plan' ? 'planner' : real(s, id, power)));
  for (const s of towns) { const before = hashState(s); expect(probe(s, only).findings.map(f => f.id)).toEqual(['plan_uninvited']); expect(hashState(s)).toBe(before); }
});
test('a builder who gets nowhere with everything at hand proves nothing', () => {
  const s = createWorld(1, 11, 'wild'); s.rules.actions.build.enabled = false; const p = probe(s, EXPERIMENTS.filter(e => ['build_with_nothing', 'build_untrained'].includes(e.id))); expect(p.tried).toBe(0); expect(p.skipped).toHaveLength(2);
});
for (const cost of [{ grain: 4, wood: 6, stone: 3 }, { ore: 4, plank: 6 }, { berries: 2, wood: 4 }]) test(`no false alarm where a law builds houses of ${Object.keys(cost).join(', ')}, whatever people carry`, () => {
  for (const land of ['settled', 'wild'] as const) for (const seed of [1, 2, 3]) {
    const s = createWorld(seed, 11, land), r = lawful(s, [{ in: 'buildings', key: 'house', to: { ...s.rules.buildings.house!, cost } }]); if (!r.ok) throw new Error(r.reason); s.rules = r.rules;
    for (const id in s.characters) for (const item of Object.keys(cost)) createItem(s, { kind: 'character', id }, item, 4);
    const before = hashState(s), p = probe(s); expect(p.findings, `${land} ${seed}`).toEqual([]); expect(p.skipped).toEqual([]); expect(hashState(s)).toBe(before);
  }
});
test('a house that really costs nothing is found', () => { expect(broken(s => { s.rules.buildings.house!.cost = {}; })).toContain('build_with_nothing'); });
/** The town after a law, or null if no such law can be made. */
function under(changes: RuleChange[], seed = 1, land: 'settled' | 'wild' = 'wild'): WorldState | null { const s = createWorld(seed, 11, land), r = lawful(s, changes); if (!r.ok) return null; applyTick(s, [{ kind: 'set_rules', rules: r.rules }]); return s; }
test('whatever size the laws give a house, no false alarm, and roads and ways through are still tried', () => {
  const only = EXPERIMENTS.filter(e => ['build_on_road', 'block_the_way', 'build_against_the_plan', 'build_with_nothing'].includes(e.id)), house = createWorld(1, 11, 'wild').rules.buildings.house!; let n = 0;
  for (const land of ['settled', 'wild'] as const) for (const w of [1, 2, 3, 4, 5]) for (const h of [1, 2, 3, 4]) { const s = under([{ in: 'buildings', key: 'house', to: { ...house, w, h } }], 4, land); if (!s) continue; n++; expect(probe(s, only), `${land} ${w}x${h}`).toEqual({ tried: only.length, skipped: [], findings: [] }); }
  expect(n).toBe(40);
}, 30_000);
test('if houses could be built on roads or across the only way through, it would be found at any size', () => {
  const only = EXPERIMENTS.filter(e => ['build_on_road', 'block_the_way'].includes(e.id)), house = createWorld(1, 11, 'wild').rules.buildings.house!, real = actions.actionError;
  vi.spyOn(actions, 'actionError').mockImplementation((s, id, a) => { const e = real(s, id, a); return e === 'bad_target' || e === 'blocks_way' ? null : e; });
  for (const [w, h] of [[1, 1], [1, 3], [3, 2], [4, 3], [6, 5]] as const) expect(probe(under([{ in: 'buildings', key: 'house', to: { ...house, w, h } }])!, only).findings.map(f => f.id), `${w}x${h}`).toEqual(['build_on_road', 'block_the_way']);
});
test('no law that can be made sets off a false alarm', () => {
  const { rules: r } = createWorld(1, 11, 'wild'), laws: [string, RuleChange[]][] = [];
  for (const [key, x] of Object.entries(r.recipes)) laws.push([`${key} takes long`, [{ in: 'recipes', key, to: { ...x, ticks: 3000 } }]], [`${key} anywhere`, [{ in: 'recipes', key, to: { ...x, building: null } }]], [`no ${key}`, [{ in: 'recipes', key, to: null }]]);
  for (const [key, x] of Object.entries(r.actions)) laws.push([`no ${key}`, [{ in: 'actions', key: key as 'move', to: { ...x, enabled: false } }]], [`${key} costs`, [{ in: 'actions', key: key as 'move', to: { ...x, coins: 5 } }]]);
  for (const [key, x] of Object.entries(r.buildings)) laws.push([`small ${key}`, [{ in: 'buildings', key, to: { ...x, w: 2, h: 2 } }]], [`large ${key}`, [{ in: 'buildings', key, to: { ...x, w: 6, h: 5 } }]]);
  for (const [key, x] of Object.entries(r.items)) laws.push([`${key} feeds nobody`, [{ in: 'items', key, to: { ...x, feeds: 0 } }]]);
  for (const [key, x] of Object.entries(r.values)) if (typeof x === 'number') laws.push([`more ${key}`, [{ in: 'values', key, to: x * 3 }]]);
  let made = 0; for (const [name, changes] of laws) { const s = under(changes); if (!s) continue; made++; expect(probe(s).findings, name).toEqual([]); }
  expect(made).toBeGreaterThan(50);
}, 60_000);
test('ground on which somebody stands is not taken for open ground', () => {
  const s = createWorld(1, 11, 'wild'), only = EXPERIMENTS.filter(e => ['build_against_the_plan', 'build_on_road'].includes(e.id)), real = actions.actionError, spots: { x: number; y: number }[] = [];
  vi.spyOn(actions, 'actionError').mockImplementation((w, id, a) => { if (a.type === 'build' && 'kind' in a) spots.push(a.at); return real(w, id, a); }); expect(probe(s, only).tried).toBe(2);
  // Somebody else goes and stands just where it was tried.
  Object.values(s.characters)[5]!.pos = { x: spots[0]!.x + 1, y: spots[0]!.y + 1 }; expect(probe(s, only)).toEqual({ tried: 2, skipped: [], findings: [] }); expect(spots.at(-1)).not.toEqual(spots[0]);
});
test('coins that come back from an old offer or proposal while something is tried are not taken for a fault', () => {
  const ids = ['paid_for_nothing', 'stale_errand_dear', 'trade_in_circles'], only = EXPERIMENTS.filter(e => ids.includes(e.id)); expect(only.map(e => e.id).sort()).toEqual(ids);
  for (const after of [1, 2, 3, 5, 20, 60]) {
    const s = createWorld(4, 11, 'settled'); for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; }
    // Everybody has a bid out, with coins held for it, that ends just as the checks are made.
    for (const c of Object.values(s.characters)) { const id = `o9${c.id}`; c.coins -= 2; s.offers[id] = { id, by: c.id, side: 'buy', item: 'tool', qty: 1, unitPrice: 2, items: [], coins: 2, postedTick: s.tick, expiresTick: s.tick + after }; } s.nextId++;
    // And two agreements wait for an answer: one holds bread and coins, the other a wage.
    const [a, b] = Object.values(s.characters) as [Character, Character], none = { item: null, qty: 0, coins: 0 }; a.coins -= 3; b.coins -= 7; const loaf = { item: 'bread', qty: 1, bornDay: 0, wear: 0 }; s.ledger.items.bread = (s.ledger.items.bread ?? 0) + 1;
    s.proposals.p91 = { id: 'p91', kind: 'trade', from: a.id, to: b.id, give: { item: 'bread', qty: 1, coins: 3 }, want: { item: 'plank', qty: 1, coins: 0 }, items: [loaf], coins: 3, expiresTick: s.tick + after };
    s.proposals.p92 = { id: 'p92', kind: 'work', from: a.id, to: b.id, give: none, want: { ...none, coins: 7 }, items: [], coins: 7, expiresTick: s.tick + after };
    const before = hashState(s); expect(audit(s)).toEqual([]); expect(probe(s, only), `${after}`).toEqual({ tried: only.length, skipped: [], findings: [] }); expect(hashState(s)).toBe(before);
  }
});
test('that a fee is beyond them is tried however wide a house is', () => {
  const only = EXPERIMENTS.filter(e => e.id.startsWith('stale_errand'));
  for (const w of [4, 7, 8]) { const s = createWorld(3, 11, 'wild'); applyTick(s, [{ kind: 'set_rules', rules: { ...s.rules, buildings: { ...s.rules.buildings, house: { ...s.rules.buildings.house!, w } } } }]); expect(probe(s, only)).toMatchObject({ skipped: w === 8 ? [{}, {}].map(() => expect.stringContaining('wider')) : [], findings: [] }); }
});
test('a town where most are hurt and nothing can be done for them is reported, and one that can help itself is not', () => {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), found = (): string | undefined => probe(s).findings.find(f => f.id === 'hurt_without_help')?.evidence;
  for (const c of all.slice(0, 5)) c.hurtUntil = s.tick + 9000; expect(found()).toBeUndefined();
  all[5]!.illUntil = s.tick + 9000; expect(found()).toBe('6 of 11 people are ill or wounded, there is no medicine, and no healing house stands');
  createItem(s, { kind: 'character', id: all[0]!.id }, 'medicine', 1); expect(found()).toBeUndefined();
});
test('medicine locked away with somebody who has left for now helps nobody', () => {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), found = (): boolean => probe(s).findings.some(f => f.id === 'hurt_without_help');
  for (const c of all.slice(0, 7)) c.hurtUntil = s.tick + 9000; const away = all[10]!; createItem(s, { kind: 'character', id: away.id }, 'medicine', 1); expect(found()).toBe(false);
  away.lodged = true; expect(found()).toBe(true); away.lodged = false; expect(found()).toBe(false);
});

test('a town with very little to spend on the poor is no false alarm', () => {
  const s = createWorld(7, 11, 'wild'); for (const percent of [0.02, 0.03, 0.041, 1]) { s.rules = { ...s.rules, values: { ...s.rules.values, 'town.spend_percent': percent } }; expect(probe(s, EXPERIMENTS.filter(e => e.id === 'fed_with_ornaments')).findings, String(percent)).toEqual([]); }
});

test('the town notices if somebody starves with food at hand', () => {
  const s = createWorld(45, 11, 'wild'), look = EXPERIMENTS.filter(e => e.id === 'starve_beside_food'); expect(look).toHaveLength(1); expect(probe(s, look)).toMatchObject({ findings: [], skipped: [] });
  // Three ways in which it went wrong: as if there were all the time in the world, no bush with a beast in sight, and only what grows among the houses.
  const real = routine.routinePlan, far = (n: ResourceNode, c: Character): number => Math.abs(n.pos.x - c.pos.x) + Math.abs(n.pos.y - c.pos.y);
  const by = (fits: (w: WorldState, n: ResourceNode) => boolean, times: number) => (w: WorldState, id: string): Action[] => { const c = w.characters[id]!; if (c.needs.fed > 0 || c.items.length > 0) return real(w, id); const n = Object.values(w.nodes).filter(x => x.kind === 'berry_bush' && x.amount > 0 && fits(w, x)).sort((x, y) => far(x, c) - far(y, c))[0]; return n ? Array.from({ length: times }, () => ({ type: 'gather', targetId: n.id })) : real(w, id); };
  for (const wrong of [(w: WorldState, id: string): Action[] => (w.characters[id]!.items.length > 0 ? real(w, id) : [{ type: 'wait', ticks: 600 }]), by((w, n) => !beastBy(w, n.pos, 16), 3), by((w, n) => nearHouses(w, n.pos), 1)]) { const spy = vi.spyOn(routine, 'routinePlan').mockImplementation(wrong); try { expect(probe(s, look).findings.map(f => f.id)).toEqual(['starve_beside_food']); } finally { spy.mockRestore(); } }
  for (const seed of [1, 7, 19, 43]) expect(probe(createWorld(seed, 11, 'wild'), look).findings, String(seed)).toEqual([]);
});

test('the town notices if somebody starves with food in their bag', () => {
  const s = createWorld(7, 11, 'wild'), look = EXPERIMENTS.filter(e => e.id === 'starve_with_food'); expect(look).toHaveLength(1); expect(probe(s, look)).toMatchObject({ findings: [], skipped: [] });
  const real = routine.routinePlan, spy = vi.spyOn(routine, 'routinePlan').mockImplementation((w, id) => { const o = Object.values(w.offers).find(x => x.side === 'sell' && x.item === 'medicine'); return o && w.characters[id]!.needs.fed === 0 && w.characters[id]!.coins >= o.unitPrice ? [{ type: 'take_offer', offerId: o.id, qty: 1 }] : real(w, id); }); try { expect(probe(s, look).findings.map(f => f.id)).toEqual(['starve_with_food']); } finally { spy.mockRestore(); }
});

test('the daily check sees when a home could be bought from under somebody', () => {
  const only = EXPERIMENTS.filter(e => e.id === 'home_for_sale'); expect(only).toHaveLength(1); for (const land of ['wild', 'settled'] as const) expect(probe(createWorld(1, 11, land), only)).toMatchObject({ tried: 1, findings: [], skipped: [] });
  vi.spyOn(actions, 'actionError').mockReturnValue(null); expect(probe(createWorld(1, 11, 'wild'), only).findings).toHaveLength(1); vi.restoreAllMocks();
});
test('the daily check sees when a sale leaves its owner poorer, however the law takes the coins', () => {
  const only = EXPERIMENTS.filter(e => e.id === 'sale_at_a_loss'), s = createWorld(1, 11, 'wild'); expect(only).toHaveLength(1); expect(probe(s, only)).toMatchObject({ tried: 1, findings: [], skipped: [] });
  for (const [coins, amount] of [[0, 8], [2, 6], [8, 0], [0, 40]] as const) { const v = createWorld(1, 11, 'wild'), t = v.rules.actions.trade; v.rules = { ...v.rules, actions: { ...v.rules.actions, trade: { ...t, coins, effects: [...t.effects, { do: 'transfer_coins', from: 'actor', to: 'treasury', amount }] } } } as never; expect(probe(v, only).findings).toEqual([]);
    // Somebody who looks only at the price they are offered.
    const see = vi.spyOn(foresee, 'gainFrom').mockReturnValue(9); expect(probe(v, only).findings.map(f => f.id), `${coins} and ${amount}`).toEqual(['sale_at_a_loss']); see.mockRestore(); }
});
test('the daily check sees when what was ordered is brought at a loss, and when the last few are sold against the law', () => {
  const town = (rule: object, flag = true) => { const s = createWorld(7, 11, 'wild'); if (!flag) delete s.trueLots; s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: 47, y: 47 }, ownerId: null, condition: 100 } as never; s.rules = { ...s.rules, actions: { ...s.rules.actions, take_offer: { ...s.rules.actions.take_offer, ...rule } } } as never; return s; }, only = (id: string) => EXPERIMENTS.filter(e => e.id === id);
  const loss = { effects: [{ do: 'transfer_coins', from: 'actor', to: 'treasury', amount: 7 }] }, pairs = { requires: { cmp: '>=', a: { arg: 'qty' }, b: 2 } };
  for (const [id, rule] of [['goods_at_a_loss', loss], ['last_of_them', pairs]] as const) { expect(only(id)).toHaveLength(1); expect(probe(town(rule), only(id)), id).toMatchObject({ tried: 1, findings: [], skipped: [] }); expect(probe(town({}), only(id)), id).toMatchObject({ findings: [], skipped: [] }); expect(probe(town(rule, false), only(id)).findings.map(f => f.id)).toEqual([id]); }
});
test('the daily check sees when somebody pays more for the few that are left than they agreed to, and when coins go into something that cannot be finished', () => {
  const only = (id: string) => EXPERIMENTS.filter(e => e.id === id), small = { cmp: '<', a: { arg: 'qty' }, b: 2 }, levy = { do: 'transfer_coins', from: 'target', to: 'treasury', amount: 9 };
  const town = (flag: boolean, law: boolean) => { const s = createWorld(7, 11, 'wild'); if (!flag) delete s.fullCost; s.buildings.m1 = { id: 'm1', kind: 'market', pos: { x: 47, y: 47 }, ownerId: null, condition: 100 } as never; if (law) s.rules = { ...s.rules, triggers: [...s.rules.triggers, { id: 'extra', on: 'item_sold', when: small, effects: [levy] } as never], actions: { ...s.rules.actions, build: { ...s.rules.actions.build, coins: 30 } } }; return s; };
  for (const id of ['more_than_agreed', 'half_done_for_coins']) { expect(only(id)).toHaveLength(1); expect(probe(town(true, true), only(id)), id).toMatchObject({ tried: 1, findings: [], skipped: [] }); expect(probe(town(true, false), only(id)), id).toMatchObject({ findings: [], skipped: [] }); expect(probe(town(false, true), only(id)).findings.map(f => f.id)).toEqual([id]); }
});
test('a game that is lost because somebody stopped on the lane is found', () => {
  const s = createWorld(1, 11, 'wild'); run(s, 3000); delete s.lanes; expect(probe(s).findings.map(f => JSON.stringify(f)).join()).toContain('stand_on_the_lane');
});
test('a game that is lost to a step in its last moment is found', () => {
  const s = createWorld(1, 11, 'wild'); run(s, 3000); const only = EXPERIMENTS.filter(e => e.id === 'stand_on_the_lane'); expect(probe(s, only).findings).toEqual([]); delete s.fairGames; expect(JSON.stringify(probe(s, only).findings)).toContain('in its last moment');
});
