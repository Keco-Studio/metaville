import { type RuleChange, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { EXPERIMENTS, applyTick, actionError, causeFor, createWorld, audit, explain, isBuilder, lawful, optionsFor, probe, reasonToBuild, shelterOf } from '../src/index';
import { plan } from './helpers';

// What a second pair of eyes found on 27 December 2026.
const wild = (): WorldState => createWorld(1, 11, 'wild');
test('the silly things are still tried when everybody has learned to build', () => {
  const s = wild(); for (const c of Object.values(s.characters)) c.skills.building = 20; const p = probe(s); expect(p.skipped).toEqual([]); expect(p.tried).toBe(EXPERIMENTS.length); expect(p.findings).toEqual([]);
});
test('grain that comes back from the market is not taken for a harvest', () => {
  const s = wild(), a = Object.values(s.characters).find(c => c.job !== 'carpenter')!; a.items = []; s.offers.o900 = { id: 'o900', by: a.id, side: 'sell', item: 'grain', qty: 5, unitPrice: 3, items: [{ item: 'grain', qty: 5, bornDay: 1, wear: 0 }], coins: 0, postedTick: s.tick, expiresTick: s.tick + 72000 };
  s.ledger.items.grain = (s.ledger.items.grain ?? 0) + 5; for (const expires of [1000, 30000, 69100]) { s.offers.o900.expiresTick = s.tick + expires; expect(probe(s, EXPERIMENTS.filter(e => e.id === 'harvest_grass')).findings).toEqual([]); }
});
test('a builder is paid in whole coins or does not work', () => {
  const s = wild(), all = Object.values(s.characters), builder = all.find(c => c.job === 'carpenter')!, owner = all[0]!; for (const c of all) c.driver = 'human'; s.rules.values['work.public_wage'] = 4.5;
  s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 48, y: 47 }, ownerId: owner.id, condition: 100, site: { step: 0, has: { ...s.rules.buildings.house!.cost }, builder: builder.id } }; const had = [builder.coins, owner.coins];
  applyTick(s, [plan(builder.id, { type: 'build', siteId: 'b900' })]); for (let i = 0; i < 900; i++) applyTick(s, []); expect(s.buildings.b900.site!.step).toBe(1); expect([builder.coins, owner.coins]).toEqual([had[0]! + 4, had[1]! - 4]);
});
test('ground marked out for an inn is no home and no roof, and a bed at the inn is not a home of their own', () => {
  const s = wild(), inn = s.buildings.b900 = { id: 'b900', kind: 'inn', pos: { x: 48, y: 47 }, ownerId: null, condition: 100, site: { step: 0, has: {} } } as WorldState['buildings'][string];
  const come = (id: string, name: string) => { applyTick(s, [{ kind: 'arrive', characterId: id, name, look: { hair: '#333333', shirt: '#aa3333' }, personality: 'Calm', goals: ['Live'], job: 'fisher', grant: { kit: true, coinLimit: 20 } }]); return s.characters[id]!; };
  const j = come('j1', 'Nell'); expect(j.homeId).toBeNull(); s.weather = { kind: 'rain', untilTick: s.tick + 9000 }; expect(shelterOf(s, j)).toBeUndefined(); expect(causeFor(s, j, 'house')).toBe('they have no home of their own'); expect(reasonToBuild(s, j)).toMatchObject({ kind: 'house' });
  delete inn.site; const k = come('j2', 'Orla'); expect(k.homeId).toBe('b900'); expect(causeFor(s, k, 'house')).toBe('they have no home of their own');
  // A hut of their own ends that, and calls for no second one. A house later takes its place, and the hut goes.
  j.driver = 'human'; j.job = 'carpenter'; s.weather = { kind: 'clear', untilTick: s.tick }; s.buildings.b902 = { id: 'b902', kind: 'hut', pos: { x: 40, y: 60 }, ownerId: j.id, condition: 100, site: { step: 4, has: { ...s.rules.buildings.hut!.cost } } };
  const finish = (id: string) => { j.needs = { fed: 100, energy: 100, health: 100 }; applyTick(s, [plan(j.id, { type: 'build', siteId: id })]); for (let i = 0; i < 1500; i++) applyTick(s, []); }; finish('b902'); expect(j.homeId).toBe('b902'); expect(causeFor(s, j, 'hut')).toBeNull(); expect(causeFor(s, j, 'house')).toBeNull();
  s.buildings.b903 = { id: 'b903', kind: 'house', pos: { x: 40, y: 65 }, ownerId: j.id, condition: 100, site: { step: 4, has: { ...s.rules.buildings.house!.cost } } }; finish('b903'); expect(j.homeId).toBe('b903'); expect(s.buildings.b902).toBeUndefined(); expect(s.buildings.b900).toBeDefined();
  // Once their house stands it is their home, and nobody pulls the inn down.
  k.driver = 'human'; k.skills.building = 9; s.buildings.b901 = { id: 'b901', kind: 'house', pos: { x: 40, y: 54 }, ownerId: k.id, condition: 100, site: { step: 4, has: { ...s.rules.buildings.house!.cost } } };
  applyTick(s, [plan(k.id, { type: 'build', siteId: 'b901' })]); for (let i = 0; i < 1500; i++) applyTick(s, []); expect(k.homeId).toBe('b901'); expect(s.buildings.b900).toBeDefined();
});
test('building is learned beside a builder and in no other way, whatever a recipe or a field is said to teach', () => {
  const s = wild(), r = s.rules; const says = (c: RuleChange): string => { const x = lawful(s, [c]); return x.ok ? 'accepted' : x.reason; };
  expect(says({ in: 'recipes', key: 'plank_by_hand', to: { ...r.recipes.plank_by_hand!, skill: 'building' } })).toContain('beside a builder'); expect(says({ in: 'nodes', key: 'field', to: { ...r.nodes.field!, skill: 'building' } })).toContain('beside a builder');
  // Even where an older saved world has such a rule.
  r.recipes.plank_by_hand!.skill = 'building'; const c = Object.values(s.characters).find(x => x.job === 'baker')!; c.driver = 'human'; c.items = [{ item: 'wood', qty: 20, bornDay: 1, wear: 0 }]; s.ledger.items.wood = (s.ledger.items.wood ?? 0) + 20;
  for (let n = 0; n < 3; n++) { applyTick(s, [plan(c.id, { type: 'craft', recipe: 'plank_by_hand', targetId: null })]); for (let i = 0; i < 1500; i++) applyTick(s, []); } expect(c.items.some(k => k.item === 'plank')).toBe(true); expect(c.skills.building ?? 0).toBe(0); expect(isBuilder(c)).toBe(false);
});
for (const kind of ['house', 'market']) test(`an invited builder at work on a ${kind} cannot be swapped for another halfway, and is paid`, () => {
  const s = wild(), all = Object.values(s.characters), owner = all[0]!, [b, other] = all.filter(c => c !== owner).slice(0, 2) as [typeof owner, typeof owner]; for (const c of all) c.driver = 'human'; b.job = other.job = 'carpenter';
  s.buildings.b900 = { id: 'b900', kind, pos: { x: 48, y: 47 }, ownerId: owner.id, condition: 100, site: { step: 0, has: { ...s.rules.buildings[kind]!.cost }, builder: b.id } }; for (const [i, c] of [owner, b, other].entries()) c.pos = { x: 47 + i, y: 51 };
  const had = b.coins; applyTick(s, [plan(b.id, { type: 'build', siteId: 'b900' })]); for (let i = 0; i < 100; i++) applyTick(s, []); expect(b.current).not.toBeNull();
  applyTick(s, [plan(owner.id, { type: 'build', siteId: 'b900', inviteId: other.id })]); for (let i = 0; i < 700; i++) applyTick(s, []); expect(s.buildings.b900.site!.step).toBe(1); expect(b.coins).toBe(had + 4); expect(s.buildings.b900.site!.builder).toBe(b.id); expect(owner.lastError).toBe('busy'); expect(audit(s)).toEqual([]);
  // Between two steps they may ask somebody else.
  applyTick(s, [plan(owner.id, { type: 'build', siteId: 'b900', inviteId: other.id })]); for (let i = 0; i < 100; i++) applyTick(s, []); expect(s.buildings.b900.site!.builder).toBe(other.id);
});
test('one piece of work teaches one lesson at most, however a law cuts it up', () => {
  const s = wild(), lesson = { do: 'change_skill', who: 'actor', skill: 'healing', by: 1 }, on = (key: string, ...effects: object[]): RuleChange => ({ in: 'triggers', key, to: { id: key, on: 'item_crafted', when: true, effects } });
  expect(lawful(s, [on('practice', lesson)]).ok).toBe(true); expect(lawful(s, [on('practice', { ...lesson, by: 0.5 }, { ...lesson, by: 0.5 })]).ok).toBe(true); expect(lawful(s, [on('practice', lesson, lesson)]).ok).toBe(false); expect(lawful(s, [on('one', lesson), on('two', lesson)]).ok).toBe(false);
  // Craft itself and what follows from crafting are one piece of work, and so is a law added to an earlier one.
  const craft = s.rules.actions.craft; expect(lawful(s, [on('one', lesson), { in: 'actions', key: 'craft', to: { ...craft, effects: [...craft.effects, lesson] } }]).ok).toBe(false);
  const first = lawful(s, [on('one', lesson)]); if (!first.ok) throw new Error(first.reason); s.rules = first.rules; expect(lawful(s, [on('two', lesson)]).ok).toBe(false); expect(lawful(s, [{ in: 'values', key: 'work.public_wage', to: 5 }]).ok).toBe(true);
});
test('a player is told the wage that is really paid', () => {
  const s = wild(), all = Object.values(s.characters), a = all[0]!, b = all.find(c => c.job === 'carpenter')!; s.rules.values['work.public_wage'] = 4.5; s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 48, y: 47 }, ownerId: a.id, condition: 100, site: { step: 0, has: {} } };
  a.pos = b.pos = { x: 48, y: 51 }; expect(optionsFor(s, a.id).find(o => o.label.startsWith(`Ask ${b.name} to build`))!.label).toContain('4 coins a step');
});
const minus900 = { op: '-' as const, a: { arg: 'base_ticks' }, b: 900 }, tenth = { op: '*' as const, a: { arg: 'base_ticks' }, b: 0.1 };
test('no law makes real work take no time, however it is written, and an old one that does is held to a tenth', () => {
  const s = wild(), change = (n: 'build' | 'craft' | 'gather', ticks: unknown): RuleChange => ({ in: 'actions', key: n, to: { ...s.rules.actions[n], ticks } });
  for (const n of ['build', 'craft', 'gather'] as const) { expect(lawful(s, [change(n, minus900)]).ok, n).toBe(false); expect(lawful(s, [change(n, tenth)]).ok, n).toBe(true); expect(lawful(s, [change(n, { ...tenth, b: 0.5 })]).ok, n).toBe(true); }
  const all = Object.values(s.characters), b = all.find(c => c.job === 'carpenter')!, owner = all[0]!; for (const c of all) c.driver = 'human'; s.rules.actions.build.ticks = minus900;
  s.buildings.b900 = { id: 'b900', kind: 'house', pos: { x: 48, y: 47 }, ownerId: owner.id, condition: 100, site: { step: 0, has: { ...s.rules.buildings.house!.cost }, builder: b.id } }; b.pos = { x: 48, y: 50 };
  applyTick(s, [plan(b.id, { type: 'build', siteId: 'b900' })]); let n = 1; while (s.buildings.b900.site!.step === 0 && n < 900) { applyTick(s, []); n++; } expect(n).toBeGreaterThanOrEqual(50);
  s.rules.actions.build.ticks = { arg: 'base_ticks' }; expect(probe(s).findings).toEqual([]);
});
test('town work is offered, taken and paid at one and the same wage', () => {
  const s = wild(), all = Object.values(s.characters), c = all[0]!; for (const x of all) x.driver = 'human'; s.rules.values['work.public_wage'] = 4.5; const well = s.buildings.b900 = { id: 'b900', kind: 'well', pos: { x: 48, y: 47 }, ownerId: null, condition: 50 }; c.pos = { x: 48, y: 49 };
  const job = { type: 'work_for' as const, employerId: 'treasury', wage: 4 }, purse = (n: number): void => { s.ledger.coins += n - s.treasury; s.treasury = n; };
  purse(3); expect(actionError(s, c.id, job)).toBe('no_coins'); expect(explain('no_coins', job)).toContain('The town'); expect(explain('no_coins', { type: 'build', siteId: 'b900' })).toContain('Whoever pays');
  for (const n of [5, 4]) { purse(n); const had = c.coins, was = well.condition; expect(actionError(s, c.id, job)).toBeNull(); applyTick(s, [plan(c.id, job)]); for (let i = 0; i < 3000 && (c.current || c.plan.length > 0); i++) applyTick(s, []); expect(c.coins).toBe(had + 4); expect(s.treasury).toBe(n - 4); expect(well.condition).toBeGreaterThan(was); }
  expect(audit(s)).toEqual([]);
});
const only = (s: WorldState, id: string) => probe(s, EXPERIMENTS.filter(e => e.id === id)), ran = { tried: 1, skipped: [], findings: [] };
test('the checks on building run whoever is poor, whatever building costs, and however short a step is', () => {
  const poor = (s: WorldState, ...who: number[]): void => { const all = Object.values(s.characters).filter(c => c.job !== 'carpenter'); for (const i of who) { s.ledger.coins += 2 - all[i]!.coins; all[i]!.coins = 2; } };
  const cases: ((s: WorldState) => void)[] = [s => poor(s, 0), s => { poor(s, 0, 1); s.rules.actions.build.coins = 4; }, s => { s.rules.actions.build.coins = 4; }, s => { s.rules.actions.build.ticks = tenth; }, s => { s.ledger.coins -= s.treasury; s.treasury = 0; }];
  for (const [i, how] of cases.entries()) for (const id of ['swap_the_builder', 'rushed_step']) { const s = wild(); how(s); const before = JSON.stringify(s); expect(only(s, id), `${id}, case ${i}`).toEqual(ran); expect(JSON.stringify(s)).toBe(before); }
});
test('a check that could not be carried out says why, and is not counted as passed', () => {
  const s = wild(); s.rules.actions.build.enabled = false;
  for (const id of ['swap_the_builder', 'rushed_step']) { const p = only(s, id); expect(p).toMatchObject({ tried: 0, findings: [] }); expect(p.skipped[0]).toMatch(new RegExp(`^${id}: .*not_enabled`)); }
});
test('a rule that is there already is called that, and not a law that slipped through', () => {
  const s = wild(); s.rules.actions.build.ticks = minus900; expect(only(s, 'law_less_time').findings[0]!.evidence).toContain('already in force'); expect(only(s, 'rushed_step')).toEqual(ran);
});
