import { applyTick, bringUpToDate, createItem, createWorld, distance, footprint, workOn } from '@metaville/sim';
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
/** Somebody at a site of 10 planks and 6 stone, and what is said of them. */
function atSite(o: { builder?: boolean; bag?: Record<string, number>; has?: Record<string, number>; step?: number; owner?: 'me' | 'other' | 'all'; invited?: boolean; purse?: number }) {
  const s = createWorld(7, 11, 'wild'), [c, x] = Object.values(s.characters) as [Character, Character], hut = s.buildings[c.homeId!]!; for (const p of [c, x]) { p.job = 'baker'; p.skills = {}; p.items = []; } if (o.builder) c.skills.building = 5; x.coins = o.purse ?? x.coins;
  for (const [i, n] of Object.entries(o.bag ?? {})) createItem(s, { kind: 'character', id: c.id }, i, n);
  const b = s.buildings.b900 = { ...structuredClone(hut), id: 'b900', kind: o.owner === 'all' ? 'market' : 'house', ownerId: o.owner === 'all' ? null : o.owner === 'other' ? x.id : c.id, site: { step: o.step ?? 0, has: { ...o.has }, ...(o.invited ? { builder: c.id } : {}) } };
  s.rules.buildings[b.kind]!.cost = { plank: 10, stone: 6 }; const a: Action = { type: 'build', siteId: 'b900' }; c.current = { action: a, path: [], phase: 'doing', ticksLeft: 9, repaths: 0 };
  const said = doing(s, c); c.current.phase = 'walking'; const way = doing(s, c), done = workOn(s, b, c); return { said, way, done, name: x.name };
}
test('bringing something to a site is told apart from building there, by the same rules that decide it', () => {
  const lone = atSite({ bag: { stone: 1 } }); expect([lone.said, lone.way]).toEqual(['bringing stone for their own house', 'on the way to bring stone for their own house']); expect(lone.done).toMatchObject({ brought: 1, stepped: false });
  const few = atSite({ builder: true, bag: { plank: 1 }, owner: 'all' }); expect(few.said).toBe('bringing planks for the market'); expect(few.done.stepped).toBe(false);
  const both = atSite({ builder: true, bag: { plank: 3, stone: 1 }, owner: 'all' }); expect(both.said).toBe('building the market for everyone'); expect(both.done).toMatchObject({ brought: 4, stepped: true });
  const unpaid = atSite({ builder: true, bag: { stone: 2 }, has: { plank: 10 }, owner: 'other', invited: true, purse: 0 }); expect(unpaid.said).toBe(`bringing stone for ${unpaid.name}'s house`); expect(unpaid.done.stepped).toBe(false);
  const paid = atSite({ builder: true, bag: { stone: 2 }, has: { plank: 10 }, owner: 'other', invited: true, purse: 50 }); expect(paid.said).toBe(`building ${paid.name}'s house`); expect(paid.done.stepped).toBe(true);
  const stocked = atSite({ builder: true, has: { plank: 10, stone: 6 }, step: 2 }); expect(stocked.said).toBe('building their own house'); expect(stocked.done).toMatchObject({ brought: 0, stepped: true });
  const mixed = atSite({ bag: { plank: 2, stone: 1 } }); expect(mixed.said).toBe('bringing planks and stone for their own house');
});
test('it is said what is marked out and what is repaired', () => {
  const s = createWorld(7, 11, 'wild'), [c, o] = Object.values(s.characters) as [Character, Character], b = structuredClone(s.buildings[c.homeId!]!), say = (action: Action) => { c.current = { action, path: [], phase: 'doing', ticksLeft: 9, repaths: 0 }; return doing(s, c); };
  for (const land of ['wild', 'settled'] as const) { const w = createWorld(1, 11, land), m = Object.values(w.characters)[0]!; m.current = { action: { type: 'build', kind: 'house', at: { x: 1, y: 1 } }, path: [], phase: 'doing', ticksLeft: 9, repaths: 0 }; expect(doing(w, m)).toBe('marking out a house'); }
  expect(say({ type: 'build', siteId: 'gone' })).toBe('building'); s.buildings.b900 = { ...b, id: 'b900', kind: 'healer', ownerId: c.id };
  expect(say({ type: 'build', repairId: 'b900' })).toBe("repairing the healer's house"); s.buildings.b900 = { ...b, id: 'b900', ownerId: o.id }; o.homeId = 'b900'; expect(say({ type: 'build', repairId: 'b900' })).toBe(`repairing ${o.name}'s home`); c.homeId = 'b900'; o.homeId = null; expect(say({ type: 'build', repairId: 'b900' })).toBe('repairing their home');
});
test('whoever cuts a tree from right behind it is told apart, since the tree would hide them', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, tree = Object.values(s.nodes).find(n => n.kind === 'tree')!, rock = Object.values(s.nodes).find(n => n.kind === 'rock')!;
  const seen = (n: typeof tree, dx: number, dy: number, phase: 'doing' | 'walking' = 'doing') => { c.pos = { x: n.pos.x + dx, y: n.pos.y + dy }; c.current = { action: { type: 'gather', targetId: n.id }, path: [], phase, ticksLeft: 9, repaths: 0 }; return characterView(s, c).behind; };
  expect(seen(tree, 0, -1)).toBe(tree.id); for (const [x, y] of [[0, 1], [-1, 0], [1, 0]] as const) expect(seen(tree, x, y)).toBeUndefined(); expect(seen(rock, 0, -1)).toBeUndefined(); expect(seen(tree, 0, -1, 'walking')).toBeUndefined();
});
test('whoever makes a loaf elsewhere when a hut becomes theirs is not shown at its fire until they are there', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!, home = c.homeId!, b = s.buildings[home]!; for (const o of Object.values(s.characters)) { o.driver = 'human'; o.plan = []; o.current = null; } s.creatures = {}; createItem(s, { kind: 'character', id: c.id }, 'grain', 4); c.homeId = null;
  c.pos = { x: 48, y: 44 }; expect(distance(c.pos, footprint(s.rules, b))).toBeGreaterThan(5); applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'craft', recipe: 'bread_by_hand', targetId: null }] }]); for (let t = 0; t < 50; t++) applyTick(s, []); expect(c.current?.phase).toBe('doing');
  c.homeId = home; const lit = (): boolean => placesOf(s).some(p => p.fire !== undefined); expect(characterView(s, c)).toMatchObject({ doing: 'making bread', making: { item: 'bread' } }); expect(characterView(s, c).atFire).toBeUndefined(); expect(lit()).toBe(false);
  for (let t = 0; t < 4000 && !characterView(s, c).atFire; t++) { applyTick(s, []); if (c.current?.phase === 'walking') { expect(doing(s, c)).toContain('at home'); expect(lit()).toBe(false); } }
  expect(characterView(s, c)).toMatchObject({ atFire: home, doing: 'baking bread over a fire of twigs at home' }); expect(lit()).toBe(true); expect(distance(c.pos, footprint(s.rules, b))).toBeLessThanOrEqual(1);
  for (let t = 0; t < 4000 && c.current; t++) applyTick(s, []); expect(characterView(s, c).atFire).toBeUndefined(); expect(lit()).toBe(false);
});
