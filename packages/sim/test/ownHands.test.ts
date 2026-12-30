import { applyTick, countItem, createItem, createWorld, routinePlan } from '../src/index';
import type { Character, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { smaller } from './sizes-of-old';

/** Somebody with a plain house of their own, few coins and nothing else to do. */
function plain(land: 'wild' | 'settled' = 'wild'): { s: WorldState; c: Character } {
  const s = smaller(createWorld(7, 11, land)), c = Object.values(s.characters).find(x => x.job === 'fisher')!, home = s.buildings[c.homeId!]!; /* Furniture alone. */ delete s.homesGrow;
  s.creatures = {}; s.weather = { ...s.weather, kind: 'clear' }; home.kind = 'house'; home.ownerId = c.id; home.condition = 100; delete home.comfort; delete home.site;
  s.ledger.coins += 30 - c.coins; c.coins = 30; c.needs = { ...c.needs, fed: 100, energy: 100, health: 100 }; for (const id in s.nodes) if (s.nodes[id]!.ownerId === c.id) delete s.nodes[id];
  // Wood and stone for the first tool have to be within reach of the house.
  if (land === 'wild') Object.values(s.nodes).find(n => n.kind === 'rock')!.pos = { x: home.pos.x - 1, y: home.pos.y };
  c.items = []; createItem(s, { kind: 'character', id: c.id }, 'fish', 20); for (const o of Object.values(s.characters)) if (o !== c) { o.driver = 'human'; o.plan = []; o.current = null; } return { s, c };
}
// Most people in a free town stood about from day 5 on, in cold and bare houses that they could not pay to have furnished.
test('whoever has time and a bare home, but not the coins, makes it nicer with their own hands', () => {
  const { s, c } = plain(), home = s.buildings[c.homeId!]!, seen: string[] = [], before = c.coins;
  for (let i = 0; i < 72_000 * 3 && !home.comfort; i++) { c.needs = { ...c.needs, fed: 100, energy: 100 }; for (const e of applyTick(s, [])) if (e.actorId === c.id) seen.push(e.type); }
  expect(home.comfort).toBe(1); expect(seen).toContain('item_crafted'); expect(seen).toContain('furnished'); expect(c.coins).toBeGreaterThanOrEqual(before - 5);
});
test('they do so only for a home of their own that lacks something, by day, and not with what their building needs', () => {
  const goes = (change: (s: WorldState, c: Character) => void): boolean => { const { s, c } = plain(); change(s, c); for (let i = 0; i < 40; i++) if (routinePlan(s, c.id).some(a => (a.type === 'gather' && s.nodes[a.targetId]!.kind === 'tree') || (a.type === 'build' && 'furnishId' in a))) return true; return false; };
  const tool = (s: WorldState, c: Character): void => { for (const i of ['tool', 'wood']) createItem(s, { kind: 'character', id: c.id }, i, 1); };
  expect(goes(tool)).toBe(true); expect(goes((s, c) => { tool(s, c); s.buildings[c.homeId!]!.comfort = 3; })).toBe(false); expect(goes((s, c) => { tool(s, c); s.buildings[c.homeId!]!.kind = 'hut'; s.buildings[c.homeId!]!.ownerId = 'c99'; })).toBe(false);
  expect(goes((s, c) => { tool(s, c); s.tick = 19 * 3000; })).toBe(false);
  // Planks in the bag are used at once.
  expect(goes((s, c) => { createItem(s, { kind: 'character', id: c.id }, 'plank', 8); })).toBe(true);
});
test('they still meet and stroll in between', () => {
  const { s, c } = plain(), kinds = new Set<string>(); createItem(s, { kind: 'character', id: c.id }, 'tool', 1); for (let i = 0; i < 60; i++) kinds.add(routinePlan(s, c.id)[0]!.type); expect(kinds.has('gather')).toBe(true); expect(kinds.has('move')).toBe(true);
  expect(countItem(s, { kind: 'character', id: c.id }, 'fish')).toBeGreaterThan(0);
});
test('nobody goes among the beasts for a chair, nor while hurt or ill', () => {
  const trees = (change: (s: WorldState, c: Character) => void): Set<string> => { const { s, c } = plain(), to = new Set<string>(); for (const i of ['tool', 'wood']) createItem(s, { kind: 'character', id: c.id }, i, 1); change(s, c); for (let i = 0; i < 40; i++) for (const a of routinePlan(s, c.id)) if (a.type === 'gather' && s.nodes[a.targetId]!.kind === 'tree') to.add(a.targetId); return to; };
  expect(trees(() => undefined).size).toBe(1);
  // Only the far woods are left.
  expect(trees(s => { const homes = Object.values(s.buildings); for (const n of Object.values(s.nodes)) if (n.kind === 'tree' && homes.some(b => Math.abs(b.pos.x - n.pos.x) + Math.abs(b.pos.y - n.pos.y) < 25)) n.amount = 0; }).size).toBe(0);
  // What little is left there is for the fires.
  expect(trees(s => { for (const n of Object.values(s.nodes)) if (n.kind === 'tree') n.amount = Math.min(n.amount, 3); }).size).toBe(0);
  expect(trees((s, c) => { c.illUntil = s.tick + 90_000; }).size).toBe(0); expect(trees((s, c) => { c.hurtUntil = s.tick + 90_000; }).size).toBe(0);
});
test('they go by what the work takes now, not by what it took before a law', () => {
  for (const [recipe, input] of [['plank_by_hand', { wood: 3 }], ['tool_by_hand', { wood: 2, stone: 1 }], ['plank_by_hand', { wood: 2, stone: 1 }]] as const) {
    const { s, c } = plain(), home = s.buildings[c.homeId!]!; s.rules = { ...s.rules, recipes: { ...s.rules.recipes, [recipe]: { ...s.rules.recipes[recipe]!, in: { ...input } } } }; let missed = 0;
    if (recipe !== 'tool_by_hand') createItem(s, { kind: 'character', id: c.id }, 'tool', 1); createItem(s, { kind: 'character', id: c.id }, 'stone', 12);
    for (let i = 0; i < 72_000 * 4 && !home.comfort; i++) { c.needs = { ...c.needs, fed: 100, energy: 100 }; for (const e of applyTick(s, [])) if (e.actorId === c.id && e.type === 'action_failed' && e.data.error === 'no_item') missed++; }
    expect(missed, recipe).toBe(0); expect(home.comfort, recipe).toBe(1);
  }
});
test('nobody sets out for wood that others are already taking', () => {
  const { s, c } = plain(), tool = (id: string): void => { for (const i of ['tool', 'wood']) createItem(s, { kind: 'character', id }, i, 1); }; tool(c.id); const aim = (): string | undefined => { for (let i = 0; i < 40; i++) { const a = routinePlan(s, c.id)[0]!; if (a.type === 'gather' && s.nodes[a.targetId]!.kind === 'tree') return a.targetId; } return undefined; };
  const first = aim()!, o = Object.values(s.characters).find(x => x !== c)!; expect(first).toBeDefined(); s.nodes[first]!.amount = 4; o.plan = Array.from({ length: 4 }, () => ({ type: 'gather' as const, targetId: first })); expect(aim()).not.toBe(first); o.plan = []; expect(aim()).toBe(first);
});
