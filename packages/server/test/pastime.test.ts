import { expect, test } from 'vitest';
import { createWorld, footprint } from '@metaville/sim';
import type { Pos } from '@metaville/shared';
import { characterView, detailOf } from '../src/view';

function idle() {
  const s = createWorld(1, 11), [c, other] = Object.values(s.characters) as [typeof s.characters[string], typeof s.characters[string]];
  s.tick = 30_000; s.weather = { ...s.weather, kind: 'clear' }; s.creatures = {};
  for (const x of Object.values(s.characters)) { x.pos = { x: 0, y: 0 }; x.status = 'asleep'; }
  const rest = (who: typeof c, pos: Pos): void => { who.status = 'awake'; who.pos = pos; who.facing = 'down'; who.plan = []; who.current = { action: { type: 'wait', ticks: 90 }, path: [], phase: 'doing', ticksLeft: 50, repaths: 0 }; };
  return { s, c, other, rest };
}
const seen = (s: ReturnType<typeof idle>['s'], c: ReturnType<typeof idle>['c']) => { const { doing, facing } = characterView(s, c); return [doing, facing]; };

test('whoever rests beside something looks at it, and the caption says what', () => {
  const { s, c, other, rest } = idle();
  s.terrain = s.terrain.map(() => 'grass'); s.buildings = Object.fromEntries(Object.entries(s.buildings).filter(([, b]) => b.kind === 'market' || b.id === c.homeId));
  s.nodes = {}; rest(c, { x: 5, y: 5 }); expect(seen(s, c)).toEqual(['resting in the grass', 'down']);
  s.terrain[5 * s.width + 4] = 'water'; expect(seen(s, c)).toEqual(['watching the water', 'left']);
  rest(other, { x: 6, y: 5 }); expect(seen(s, c)).toEqual([`keeping ${other.name} company`, 'right']); expect(seen(s, other)).toEqual([`keeping ${c.name} company`, 'left']);
  other.current!.phase = 'walking'; expect(seen(s, c)[0]).toBe('watching the water');
  const beside = (kind: string): Pos => { const r = footprint(s.rules, Object.values(s.buildings).find(b => (kind === 'home' ? b.id === c.homeId : b.kind === kind))!); return { x: r.x, y: r.y + r.h }; };
  rest(c, beside('market')); expect(seen(s, c)).toEqual(['looking over the market', 'up']);
  // Nobody stands and stares at their own wall.
  rest(c, beside('home')); expect(seen(s, c)).toEqual(['resting outside their home', 'down']);
});
test('out in the open the caption names what grows beside them: their own field first, then a tree, somebody else\'s field, a bush', () => {
  const { s, c, other, rest } = idle(); s.buildings = {}; s.terrain = s.terrain.map(() => 'grass'); rest(c, { x: 20, y: 20 });
  const grow = (id: string, kind: string, x: number, y: number, ownerId?: string, amount = 5): void => { s.nodes[id] = { ...Object.values(createWorld(1, 11).nodes)[0]!, id, kind, pos: { x, y }, amount, ...(ownerId ? { ownerId } : {}) } as never; }; s.nodes = {};
  grow('n1', 'berry_bush', 21, 21); expect(seen(s, c)).toEqual(['resting by a berry bush', 'down']);
  grow('n2', 'field', 20, 22, other.id); expect(seen(s, c)[0]).toBe(`resting beside ${other.name}'s field`);
  grow('n3', 'tree', 22, 20, undefined, 0); expect(seen(s, c)[0]).toBe(`resting beside ${other.name}'s field`); s.nodes.n3!.amount = 4; expect(seen(s, c)[0]).toBe('resting under a tree');
  grow('n4', 'field', 23, 18, c.id, 0); expect(seen(s, c)[0]).toBe('looking over their field'); s.nodes.n4!.amount = 9; expect(seen(s, c)).toEqual(['looking over their ripe grain', 'right']);
  c.pos = { x: 40, y: 40 }; expect(seen(s, c)[0]).toBe('resting in the grass'); s.terrain[40 * s.width + 40] = 'path'; expect(seen(s, c)[0]).toBe('resting');
});
test('whoever is played by a person looks where that person turned them, and in the rain nobody admires the water', () => {
  const { s, c, rest } = idle(); s.buildings = {}; s.terrain = s.terrain.map(() => 'grass'); rest(c, { x: 5, y: 5 }); s.terrain[5 * s.width + 4] = 'water';
  c.driver = 'human'; expect(seen(s, c)).toEqual(['resting', 'down']);
  c.driver = 'ai'; s.weather = { ...s.weather, kind: 'rain' }; expect(seen(s, c)).toEqual(['resting', 'down']);
});
test('of two beside them, they keep the nearer company', () => {
  const { s, c, other, rest } = idle(), third = Object.values(s.characters)[2]!; s.buildings = {}; s.terrain = s.terrain.map(() => 'grass');
  rest(c, { x: 5, y: 5 }); rest(other, { x: 7, y: 5 }); rest(third, { x: 4, y: 5 });
  expect(seen(s, c)).toEqual([`keeping ${third.name} company`, 'left']);
});
test('beside any other building the caption names it, and a creature close by is watched', () => {
  const { s, c, rest } = idle(); s.terrain = s.terrain.map(() => 'grass');
  const below = (b: { id: string }, down: number): Pos => { const r = footprint(s.rules, s.buildings[b.id]!); return { x: r.x, y: r.y + r.h - 1 + down }; }, all = Object.values(s.buildings), kind = (k: string) => all.find(b => b.kind === k)!;
  rest(c, below(kind('well'), 2)); expect(seen(s, c)).toEqual(['resting by the well', 'down']);
  rest(c, below(kind('healer'), 1)); expect(seen(s, c)[0]).toBe('resting by the healer\'s house');
  const oren = Object.values(s.characters).find(x => x.job === 'baker')!; rest(c, below({ id: oren.homeId! }, 2)); expect(seen(s, c)[0]).toBe(`resting outside ${oren.name}'s home`);
  const at = c.pos, kindOf = Object.keys(s.rules.species)[0]!; s.creatures = { a1: { id: 'a1', species: kindOf, pos: { x: at.x + 1, y: at.y }, ownerId: null } as never };
  expect(seen(s, c)).toEqual([`watching a ${s.rules.species[kindOf]!.name.toLowerCase()}`, 'right']);
});
// "Walking. Then: rest", said the card, and nobody could tell where to or why.
test('whoever walks somewhere is said to walk to what is there', () => {
  const { s, c, other, rest } = idle(), mill = Object.values(s.buildings).find(b => b.kind === 'mill')!, theirs = s.buildings[other.homeId!]!; s.terrain = s.terrain.map(() => 'grass'); rest(c, { x: 5, y: 5 }); c.driver = 'ai';
  const by = (b: typeof mill): Pos => { const r = footprint(s.rules, b); return { x: r.x, y: r.y + r.h }; }, going = (to: Pos): string => { c.current = { action: { type: 'move', to }, path: [to], phase: 'walking', ticksLeft: 5, repaths: 0 }; return characterView(s, c).doing; };
  expect(going({ x: 1, y: 40 })).toBe('walking'); expect(going(by(mill))).toBe('walking to the mill'); expect(going(by(s.buildings[c.homeId!]!))).toBe('walking home'); expect(going(by(theirs))).toBe(`walking to ${other.name}'s home`);
  mill.site = { step: 1, has: {} }; expect(going(by(mill))).toBe('walking to where a mill is being built'); mill.kind = 'inn'; expect(going(by(mill))).toBe('walking to where an inn is being built'); mill.kind = 'mill'; delete mill.site;
  c.plan = [{ type: 'wait', ticks: 90 }]; expect(going({ x: 1, y: 40 })).toBe('out for a walk'); expect(going(by(mill))).toBe('walking to the mill'); c.plan = [];
  theirs.kind = 'hut'; expect(going(by(theirs))).toBe(`walking to ${other.name}'s home`);
  s.terrain[40 * s.width] = 'water'; expect(going({ x: 1, y: 40 })).toBe('walking to the water');
  // Whoever happens to stand there does not change where they said they were going.
  rest(other, { x: 2, y: 40 }); expect(going({ x: 1, y: 40 })).toBe('walking to the water');
  // Said of what comes next as well; and whoever is steered by a person goes where that person likes.
  c.plan = [{ type: 'move', to: by(mill) }]; expect(detailOf(s, c, { feelings: () => [], days: () => [], eventsAbout: () => [] } as never).plan).toContain('walk to the mill'); c.driver = 'human'; expect(going(by(mill))).toBe('walking');
});
test('whoever gets out of the way of a beast is said to, and whoever walks towards one or among houses is not', () => {
  const s = createWorld(7, 11, 'wild'), c = Object.values(s.characters)[0]!; c.driver = 'routine'; s.terrain = s.terrain.map(() => 'forest'); for (const b of Object.values(s.buildings)) b.pos = { x: 4, y: 4 }; c.pos = { x: 40, y: 60 }; s.creatures = { a900: { id: 'a900', species: 'tusker', pos: { x: 44, y: 60 }, ownerId: null } } as never;
  const says = (to: { x: number; y: number }) => { c.current = { action: { type: 'move', to }, path: [to], phase: 'walking', ticksLeft: 5, repaths: 0 }; return characterView(s, c).doing; };
  expect(says({ x: 20, y: 60 })).toMatch(/^walking away from a \w+/); expect(says({ x: 42, y: 60 })).not.toContain('away'); for (const b of Object.values(s.buildings)) b.pos = { x: 40, y: 58 }; expect(says({ x: 20, y: 60 })).not.toContain('away');
});
test('digging and sowing a plot are not called gathering', () => {
  const { s, c, rest } = idle(); rest(c, { x: 5, y: 5 }); const at = (tilled?: 'grass' | 'dug', plan = 0): string[] => { s.nodes = { n900: { id: 'n900', kind: 'field', pos: { x: 5, y: 6 }, amount: 3, ownerId: c.id, ...(tilled ? { tilled } : {}) } as never }; const a = { type: 'gather' as const, targetId: 'n900' }; c.current = { ...c.current!, action: a }; c.plan = Array.from({ length: plan }, () => a); return [characterView(s, c).doing, ...detailOf(s, c, { days: () => [], eventsAbout: () => [] } as never).plan]; };
  expect(at('grass')[0]).toBe('digging over their plot'); expect(at('dug')[0]).toBe('sowing grain'); expect(at()[0]).toBe('gathering grain'); expect(at('grass', 2).join('; ')).toBe('digging over their plot; sow grain; gather grain');
});

test('whoever watches a craft being done is said to, and looks that way', () => {
  const { s, c, other, rest } = idle(); s.buildings = {}; s.terrain = s.terrain.map(() => 'grass'); s.rules.buildings.hut = { ...s.rules.buildings.house! }; c.job = 'fisher'; other.job = 'baker'; rest(c, { x: 5, y: 5 }); rest(other, { x: 7, y: 5 });
  other.current = { ...other.current!, action: { type: 'craft', recipe: 'bread', targetId: 'b1' } }; expect(seen(s, c)).toEqual([`watching how ${other.name} works`, 'right']); c.skills.baking = 5; expect(seen(s, c)[0]).toBe('resting in the grass');
});
test('with open water before them they skip pebbles across it now and then; not over a puddle, nor over ice', () => {
  const { s, c, rest } = idle(); s.buildings = {}; s.nodes = {}; s.season = 'summer'; s.terrain = s.terrain.map((_, i) => (i % s.width < 5 ? 'water' : 'grass')); rest(c, { x: 5, y: 5 });
  const all = (): string[] => Array.from({ length: 40 }, (_, i) => { s.tick = 30_000 + i * 600; const v = characterView(s, c); expect(v.facing).toBe('left'); expect(v.skips === true).toBe(v.doing === 'skipping pebbles on the water'); return v.doing; });
  const some = all(), n = some.filter(d => d === 'skipping pebbles on the water').length; expect(n).toBeGreaterThan(5); expect(n).toBeLessThan(30); expect(some).toContain('watching the water');
  s.season = 'winter'; expect(new Set(all())).toEqual(new Set(['watching the water'])); s.season = 'summer'; s.terrain[5 * s.width + 2] = 'grass'; expect(new Set(all())).toEqual(new Set(['watching the water']));
});
test('whoever stands in a garden bed is said to, and does not rest there', () => {
  const { s, c, rest } = idle(); s.terrain = s.terrain.map(() => 'grass'); s.nodes = {}; const h = s.buildings[c.homeId!]!; h.pos = { x: 20, y: 20 }; h.garden = { step: 3, at: { x: 27, y: 24 }, tick: s.tick }; s.buildings = { [h.id]: h };
  rest(c, { x: 28, y: 24 }); expect(seen(s, c)[0]).toBe('standing in a garden bed'); rest(c, { x: 28, y: 27 }); expect(seen(s, c)[0]).not.toBe('standing in a garden bed');
});
test('whoever has gone to see the flowers of a neighbour is said to look at them, and is turned that way', () => {
  const { s, c, other, rest } = idle(); s.outings = true; s.terrain = s.terrain.map(() => 'grass'); s.nodes = {}; const h = s.buildings[other.homeId!]!; h.kind = 'house'; h.ownerId = other.id; h.pos = { x: 20, y: 20 }; h.flowers = { n: 3, tick: 0 }; s.buildings = { [h.id]: h }; const r = footprint(s.rules, h), at = { x: 21, y: 20 + r.h + 1 };
  rest(c, at); expect(characterView(s, c)).toMatchObject({ doing: `looking at ${other.name}'s flowers`, facing: 'up', gazes: true }); rest(c, { x: 5, y: 5 }); expect(characterView(s, c)).not.toHaveProperty('gazes');
  delete h.flowers; h.site = { step: 1, has: {} } as never; rest(c, { x: 21, y: 20 + r.h + 1 }); rest(other, { x: 20, y: 20 + r.h }); other.current!.action = { type: 'build', siteId: h.id }; expect(characterView(s, c).doing).toBe(`watching ${other.name} at work`);
});
test('of two steps with flowers the plan names the second as what it will be then', () => {
  const { s, c, rest } = idle(); s.posies = true; s.season = 'spring'; const h = s.buildings[c.homeId!]!; h.kind = 'house'; h.ownerId = c.id; delete h.flowers; rest(c, { x: 5, y: 5 }); const a = { type: 'build' as const, flowersId: h.id }, plan = (): string[] => detailOf(s, c, { eventsAbout: () => [], days: () => [] } as never).plan;
  c.plan = [{ type: 'move', to: { x: 9, y: 9 } }, a, a]; expect(plan().slice(-2)).toEqual(['dig up wild flowers', 'plant flowers by their home']); c.current!.action = a; c.plan = [a]; expect(plan()).toEqual(['plant flowers by their home']); c.posy = true; c.plan = []; expect(plan()).toEqual([]);
});
test('whoever stands beside somebody who gathers, builds or sells keeps them company, and the caption says at what', () => {
  const { s, c, other, rest } = idle(); s.findFriends = true; s.terrain = s.terrain.map(() => 'grass'); s.nodes = {}; const market = Object.values(s.buildings).find(b => b.kind === 'market')!; s.buildings = { [market.id]: market };
  rest(c, { x: 5, y: 5 }); rest(other, { x: 6, y: 5 }); const at = (action: object): void => { other.current!.action = action as never; }; c.relationships[other.id] = 10;
  at({ type: 'gather', targetId: 'n1' }); expect(seen(s, c)).toEqual([`keeping ${other.name} company at work`, 'right']); at({ type: 'wait', ticks: 90, shopId: market.id }); expect(seen(s, c)[0]).toBe(`keeping ${other.name} company at the market stall`);
  market.kind = 'bakery'; expect(seen(s, c)[0]).toBe(`keeping ${other.name} company at the shop`);
  // Not one they hardly know, who only walks by, who works indoors, or in a town that does not know it.
  c.relationships[other.id] = 0; expect(seen(s, c)[0]).toBe('resting in the grass'); c.relationships[other.id] = 10; other.current!.phase = 'walking'; expect(seen(s, c)[0]).toBe('resting in the grass'); other.current!.phase = 'doing'; at({ type: 'craft', recipe: 'bread', targetId: market.id }); expect(seen(s, c)[0]).toBe('resting in the grass');
  at({ type: 'gather', targetId: 'n1' }); delete s.findFriends; expect(seen(s, c)[0]).toBe('resting in the grass');
});
test('whoever keeps a shop or the stall is turned to those who come, whichever way they walked up', () => {
  const { s, c, rest } = idle(), market = Object.values(s.buildings).find(b => b.kind === 'market')!; rest(c, { x: market.pos.x - 1, y: market.pos.y + 1 }); c.facing = 'up'; c.current!.action = { type: 'wait', ticks: 90, shopId: market.id };
  expect(characterView(s, c)).toMatchObject({ facing: 'down', serves: expect.any(String) }); c.driver = 'human'; expect(characterView(s, c).facing).toBe('up'); expect(characterView(s, c)).toHaveProperty('serves');
});
