import { applyTick, bringUpToDate, createItem, createWorld } from '@metaville/sim';
import { expect, test } from 'vitest';
import type { Action, Character } from '@metaville/shared';
import { characterView, doing, placesOf } from '../src/view';

test('the fire at home is seen to burn while somebody bakes over it, and only then', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; createItem(s, { kind: 'character', id: c.id }, 'grain', 4); createItem(s, { kind: 'character', id: c.id }, 'wood', 2);
  const lit = () => placesOf(s).filter(b => b.fire !== undefined).map(b => b.id); const seen: string[][] = []; expect(lit()).toEqual([]);
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); let done = false;
  for (let t = 0; t < 3000 && !done; t++) { done = applyTick(s, []).some(e => e.type === 'item_crafted'); if (c.current?.phase === 'doing') { seen.push(lit()); expect(characterView(s, c).doing).toBe('baking bread over a fire of twigs at home'); } }
  expect(done).toBe(true); expect(seen.length).toBeGreaterThan(100); for (const x of seen) expect(x).toEqual([c.homeId]); expect(lit()).toEqual([]); expect(s.buildings[c.homeId!]!.fire).toBeUndefined();
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'plank_by_hand', targetId: null }] }]); for (let t = 0; t < 50; t++) applyTick(s, []); expect(c.current?.phase).toBe('doing'); expect(lit()).toEqual([]);
});
test('in a house they bake indoors, at a hut before it', () => {
  for (const kind of ['house', 'hut']) {
    const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, home = s.buildings[c.homeId!]!; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; home.kind = kind; createItem(s, { kind: 'character', id: c.id }, 'grain', 4);
    applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); for (let t = 0; t < 1000 && c.current?.phase !== 'doing'; t++) applyTick(s, []);
    expect(c.current?.phase).toBe('doing'); expect(characterView(s, c).indoors).toBe(kind === 'house' ? home.id : undefined); expect(characterView(s, c).atFire).toBe(kind === 'hut' ? home.id : undefined); expect(characterView(s, c).making).toMatchObject({ item: 'bread' });
  }
});
test('a log that burns already is named as such, and no home far away is lit for a loaf begun elsewhere before', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; createItem(s, { kind: 'character', id: c.id }, 'grain', 4);
  delete s.homeFires; applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'move', to: { x: 48, y: 44 } }, { type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); for (let t = 0; t < 4000 && c.current?.action.type !== 'craft'; t++) applyTick(s, []); for (let t = 0; t < 50; t++) applyTick(s, []);
  for (const now of [false, true]) { if (now) bringUpToDate(s); expect(c.current?.phase).toBe('doing'); expect(characterView(s, c).doing).toBe('making bread'); expect(placesOf(s).filter(b => b.fire !== undefined)).toEqual([]); }
  c.current = null; applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); s.buildings[c.homeId!]!.fire = s.tick + 90_000; expect(characterView(s, c).doing).toContain('home');
  for (let t = 0; t < 4000 && !characterView(s, c).making; t++) applyTick(s, []); expect(characterView(s, c).doing).toBe('baking bread over the fire at home');
});
test('it is said what is being built, and for whom', () => {
  const s = createWorld(7, 11, 'wild'), [c, o] = Object.values(s.characters) as [Character, Character], b = structuredClone(s.buildings[c.homeId!]!), say = (action: Action) => { c.current = { action, path: [], phase: 'doing', ticksLeft: 9, repaths: 0 }; return doing(s, c); };
  s.buildings.b900 = { ...b, id: 'b900', kind: 'house', ownerId: c.id, site: { step: 1 } as never }; expect(say({ type: 'build', siteId: 'b900' })).toBe('building their own house');
  s.buildings.b900.ownerId = o.id; expect(say({ type: 'build', siteId: 'b900' })).toBe(`building ${o.name}'s house`);
  s.buildings.b900 = { ...s.buildings.b900, kind: 'inn', ownerId: null }; expect(say({ type: 'build', siteId: 'b900' })).toBe('building the inn for everyone'); s.buildings.b900.kind = 'healer'; s.buildings.b900.ownerId = c.id; expect(say({ type: 'build', siteId: 'b900' })).toBe("building their own healer's house");
  expect(say({ type: 'build', kind: 'house', at: { x: 1, y: 1 } })).toBe('marking out a house'); expect(say({ type: 'build', siteId: 'gone' })).toBe('building');
  delete s.buildings.b900.site; expect(say({ type: 'build', repairId: 'b900' })).toBe("repairing the healer's house"); s.buildings.b900 = { ...b, id: 'b900', ownerId: o.id }; o.homeId = 'b900'; expect(say({ type: 'build', repairId: 'b900' })).toBe(`repairing ${o.name}'s home`); c.homeId = 'b900'; o.homeId = null; expect(say({ type: 'build', repairId: 'b900' })).toBe('repairing their home');
});
test('whoever cuts a tree from right behind it is told apart, since the tree would hide them', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, tree = Object.values(s.nodes).find(n => n.kind === 'tree')!, rock = Object.values(s.nodes).find(n => n.kind === 'rock')!;
  const seen = (n: typeof tree, dx: number, dy: number, phase: 'doing' | 'walking' = 'doing') => { c.pos = { x: n.pos.x + dx, y: n.pos.y + dy }; c.current = { action: { type: 'gather', targetId: n.id }, path: [], phase, ticksLeft: 9, repaths: 0 }; return characterView(s, c).behind; };
  expect(seen(tree, 0, -1)).toBe(tree.id); for (const [x, y] of [[0, 1], [-1, 0], [1, 0]] as const) expect(seen(tree, x, y)).toBeUndefined(); expect(seen(rock, 0, -1)).toBeUndefined(); expect(seen(tree, 0, -1, 'walking')).toBeUndefined();
});
