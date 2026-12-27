import { defaultRules, applyTick, createWorld, lawRefusal, lawful, actionError } from '../src/index';
import type { RuleChange, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { person, give, plan, run, testWorld } from './helpers';

const s = createWorld(1, 11), r = s.rules, no = (...changes: RuleChange[]): string | null => lawRefusal(s, changes);
const recipe = (more: object): RuleChange => ({ in: 'recipes', key: 'new_one', to: { in: { grain: 2 }, out: 'bread', qty: 1, building: null, ticks: 200, skill: 'baking', ...more } });
const trigger = (...effects: object[]): RuleChange => ({ in: 'triggers', key: 'gift', to: { id: 'gift', on: 'day_start', when: true, effects } });
test('no law can make something out of nothing', () => {
  expect(no({ in: 'buildings', key: 'house', to: { ...r.buildings.house, cost: {} } })).toContain('built of something');
  expect(no(recipe({ in: {} }))).toContain('made of something');
  expect(no(trigger({ do: 'create_item', to: 'treasury', item: 'bread', qty: 5 }))).toContain('from nothing');
  expect(no(trigger({ do: 'destroy_item', from: 'actor', item: 'grain', qty: 1 }, { do: 'create_item', to: 'actor', item: 'bread', qty: 5 }))).toContain('from nothing');
  // One loaf becomes three sacks of flour, each of which becomes two loaves.
  expect(no(recipe({ in: { bread: 1 }, out: 'flour', qty: 3 }))).toContain('round and round');
  // The town may put money about, but nobody finds it in their pocket.
  expect(no(trigger({ do: 'mint_coins', to: 'actor', amount: 5 }))).toContain('coins'); expect(no(trigger({ do: 'mint_coins', to: 'treasury', amount: 5 }))).toBeNull();
});
test('no law can make work take no time, teach a trade overnight, or ask for what cannot be had', () => {
  expect(no({ in: 'actions', key: 'build', to: { ...r.actions.build, ticks: 1 } })).toContain('takes time');
  expect(no({ in: 'actions', key: 'craft', to: { ...r.actions.craft, ticks: { op: '*', a: { arg: 'base_ticks' }, b: 0 } } })).toContain('takes time');
  expect(no(recipe({ ticks: 1 }))).toContain('takes time');
  expect(no(trigger({ do: 'change_skill', who: 'actor', skill: 'building', by: 50 }))).toContain('learned');
  expect(no({ in: 'items', key: 'silk', to: { name: 'Silk', tags: [], feeds: 0, heals: 0, wearLimit: null } }, recipe({ in: { silk: 1 } }))).toContain('silk');
  expect(no({ in: 'nodes', key: 'tree', to: { ...r.nodes.tree, item: 'berries' } }, recipe({ in: { wood: 1 }, out: 'plank' }), { in: 'buildings', key: 'well', to: { ...r.buildings.well, cost: { wood: 4 } } })).toContain('nowhere left');
});
test('a law gives out only what was really used up, whoever has it', () => {
  const swap = [{ do: 'destroy_item' as const, from: 'actor' as const, item: 'stone', qty: 1 }, { do: 'create_item' as const, to: 'actor' as const, item: 'plank', qty: 1 }]; expect(no(trigger(...swap))).toBeNull(); expect(no(trigger(...[...swap].reverse()))).toContain('from nothing');
  const t = testWorld(), held = (i: string) => t.characters.c1!.items.filter(k => k.item === i).reduce((n, k) => n + k.qty, 0); t.rules.actions.wait.effects = swap; give(t, 'c1', 'stone', 2);
  for (let i = 0; i < 5; i++) { applyTick(t, [plan('c1', { type: 'wait', ticks: 1 })]); run(t, 5); } expect([held('stone'), held('plank')]).toEqual([0, 2]);
});
test('a law cannot teach building at all, nor any trade to those who do not work at it', () => {
  const teach = (n: 'wait' | 'gather', skill: string): RuleChange => ({ in: 'actions', key: n, to: { ...r.actions[n], effects: [...r.actions[n].effects, { do: 'change_skill', who: 'actor', skill, by: 1 }] } });
  expect(no(teach('wait', 'building'))).toContain('beside a builder'); expect(no(teach('gather', 'building'))).toContain('beside a builder'); expect(no(teach('wait', 'baking'))).toContain('by doing'); expect(no(teach('gather', 'farming'))).toBeNull();
  // What a law is called changes nothing about it.
  const named = (key: string, on: string): RuleChange => ({ in: 'triggers', key, to: { id: key, on, when: true, effects: [{ do: 'change_skill', who: 'actor', skill: 'healing', by: 1 }] } });
  for (const key of ['gift', 'craft', 'item_crafted', 'gather']) { expect(no(named(key, 'item_eaten')), key).toContain('by doing'); expect(no(named(key, 'item_crafted')), key).toBeNull(); }
});
test('ordinary laws still pass, and rules from before are not held against a new law', () => {
  expect(no(recipe({}))).toBeNull(); expect(no({ in: 'values', key: 'work.public_wage', to: 6 })).toBeNull(); expect(no({ in: 'buildings', key: 'house', to: { ...r.buildings.house, cost: { wood: 20 } } })).toBeNull();
  expect(no({ in: 'actions', key: 'build', to: { ...r.actions.build, ticks: { op: '*', a: { arg: 'base_ticks' }, b: 2 } } })).toBeNull();
  const old = createWorld(1, 11); old.rules.buildings.well!.cost = {}; expect(lawful(old, [{ in: 'values', key: 'work.public_wage', to: 6 }]).ok).toBe(true);
});
const pass = (): WorldState => { const w = testWorld(); for (let y = 0; y < 12; y++) if (y < 4 || y > 6) w.terrain[y * 12 + 6] = 'wall'; w.characters.c1!.pos = { x: 2, y: 5 }; w.characters.c2 = person('c2', 9, 9); return w; };
test('nobody can build across the only way through', () => {
  const w = pass(); expect(actionError(w, 'c1', { type: 'build', kind: 'house', at: { x: 5, y: 4 } })).toBe('blocks_way');
  applyTick(w, [plan('c1', { type: 'build', kind: 'house', at: { x: 5, y: 4 } })]); run(w, 400); expect(Object.keys(w.buildings)).toHaveLength(0);
  // Beside it there is room to walk round.
  expect(actionError(w, 'c1', { type: 'build', kind: 'house', at: { x: 1, y: 8 } })).toBeNull(); w.terrain[2 * 12 + 6] = 'grass'; w.terrain[1 * 12 + 6] = 'grass'; expect(actionError(w, 'c1', { type: 'build', kind: 'house', at: { x: 5, y: 4 } })).toBeNull();
});
test('in every town it takes a builder', () => {
  const w = createWorld(1, 11), by = (job: string) => Object.values(w.characters).find(c => c.job === job)!; w.buildings.b999 = { id: 'b999', kind: 'well', pos: { x: 45, y: 60 }, ownerId: by('baker').id, condition: 100, site: { step: 0, has: { stone: 8 } } };
  expect(actionError(w, by('baker').id, { type: 'build', siteId: 'b999' })).toBe('not_allowed'); expect(actionError(w, by('carpenter').id, { type: 'build', siteId: 'b999' })).toBeNull();
});
test('the first rules keep to the principles themselves', () => { expect(Object.keys(defaultRules().recipes).length).toBeGreaterThan(0); expect(unnaturalNow()).toEqual([]); });
import { unnatural } from '../src/principles';
const unnaturalNow = (): string[] => [createWorld(1, 11), createWorld(1, 11, 'wild')].flatMap(w => unnatural(w, { ...w.rules, recipes: {}, buildings: {}, nodes: {}, species: {}, triggers: [] }, w.rules));
