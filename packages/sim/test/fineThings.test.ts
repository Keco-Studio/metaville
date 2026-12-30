import { ActionSchema, piecesOf, type Action, type Character, type WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { FURNISH_PLANKS, PIECES, actionError, applyTick, audit, countItem, createItem, createWorld, deserialize as load, hashState, materials, optionsFor, routinePlan, serialize, setPiece, useOwnParts } from '../src/index';

const NOW = { ownParts: true } as WorldState, deserialize = load;
/** A town saved before fine things had their own parts, opened now. */
const fromOld = (s: WorldState): WorldState => { delete s.ownParts; const w = load(serialize(s)); useOwnParts(w); return w; };
/** A cook with so many pieces at home, nobody else about, and nothing in the bags. */
function home(comfort: number, coins = 260) {
  const s = createWorld(7, 11, 'wild'), all = Object.values(s.characters), c = all.find(x => x.job === 'cook')!, b = Object.values(s.buildings)[0]!; /* Furniture alone. */ delete s.homesGrow; s.creatures = {}; s.offers = {}; s.nodes = {};
  for (const x of all) { x.driver = 'human'; x.plan = []; x.current = null; x.needs = { fed: 100, energy: 100, health: 100 }; }
  s.buildings.b900 = { ...b, id: 'b900', kind: 'house', ownerId: c.id, pos: { x: 60, y: 60 }, condition: 100, comfort }; delete s.buildings.b900.site; c.homeId = 'b900'; c.pos = { x: 60, y: 64 };
  s.ledger.coins += coins - c.coins; c.coins = coins; s.ledger.items = {}; for (const x of [...all, ...Object.values(s.piles)]) x.items = []; s.tick = 9 * 3000; return { s, c, b: s.buildings.b900! };
}
const give = (s: WorldState, c: Character, what: [string, number][]) => { for (const [item, n] of what) createItem(s, { kind: 'character', id: c.id }, item, n); }, has = (s: WorldState, c: Character, item: string) => countItem(s, { kind: 'character', id: c.id }, item);
const put: Action = { type: 'build', furnishId: 'b900' };

test('every fine thing is made of what it is made of, and the plain ones of planks', () => {
  const of = (i: number) => Object.fromEntries(materials(NOW, i)); for (const i of [0, 1, 2]) expect(of(i)).toEqual({ plank: FURNISH_PLANKS });
  expect(of(3)).toEqual({ plank: 2, berries: 4 }); expect(of(4)).toEqual({ plank: 4, ore: 3 }); expect(of(5)).toEqual({ stone: 4, wood: 1 });
  for (const i of [3, 4, 5]) {
    const { s, c, b } = home(i); give(s, c, [['plank', 8]]); expect(actionError(s, c.id, put)).toBe('no_item'); give(s, c, materials(NOW, i).map(([k, n]): [string, number] => [k, n - 1]).filter(([k, n]) => k !== 'plank' && n > 0)); expect(actionError(s, c.id, put)).toBe('no_item');
    give(s, c, materials(NOW, i).filter(([k]) => k !== 'plank').map(([k]) => [k, 1])); expect(actionError(s, c.id, put)).toBeNull(); const before = materials(NOW, i).map(([k]) => has(s, c, k));
    const seen: unknown[] = []; for (let t = 0; t < 1500 && b.comfort === i; t++) for (const e of applyTick(s, t ? [] : [{ kind: 'plan', characterId: c.id, actions: [put] }])) if (e.type === 'furnished') seen.push(e.data.thing);
    expect(seen).toEqual([PIECES[i]]); materials(NOW, i).forEach(([k, n], j) => expect(before[j]! - has(s, c, k)).toBe(n)); expect(audit(s)).toEqual([]);
  }
});
test('the menu says what the next one takes', () => {
  const says = (i: number) => { const { s, c } = home(i); c.pos = { x: 60, y: 63 }; return optionsFor(s, c.id).map(o => o.label).find(l => l.startsWith('Furnish')); };
  expect(says(0)).toContain('a chair · 8 planks'); expect(says(3)).toContain('a painting · 2 planks and 4 berries'); expect(says(4)).toContain('a tall clock · 4 planks and 3 ore'); expect(says(5)).toContain('a tree in a pot · 4 stones and 1 wood');
});
test('by habit they put it up once they have it all, and not before', () => {
  for (const i of [3, 4, 5]) { const { s, c } = home(i, 110); c.driver = 'routine'; give(s, c, [materials(NOW, i)[0]!]); expect(routinePlan(s, c.id)).not.toContainEqual(put); give(s, c, [...materials(NOW, i).slice(1), ['wood', 6]]); expect(routinePlan(s, c.id)[0]).toEqual(put); }
});
/** Starts it with everything for a clock and for a chair in the bag. After so many ticks the oldest chair is gone. */
function begun(a: (s: WorldState, c: Character) => Action, at: number, save = false) {
  const h = home(4); let s = h.s; give(s, h.c, [['plank', 8], ['ore', 3]]); applyTick(s, [{ kind: 'plan', characterId: h.c.id, actions: [a(s, h.c)] }]); const seen: string[] = [], look = (e: { type: string; data: Record<string, unknown> }[]) => { for (const x of e) if (x.type === 'furnished' || x.type === 'action_failed') seen.push(x.type + ' ' + (x.data.thing ?? x.data.error)); };
  for (let t = 0; t < 1500; t++) { if (t === at) { setPiece(s.buildings.b900!, 0, null); if (save) s = deserialize(serialize(s)); } look(applyTick(s, [])); } const c = s.characters[h.c.id]!; return { s, c, seen, bag: [has(s, c, 'plank'), has(s, c, 'ore')] };
}
const menu = (s: WorldState, c: Character): Action => { const at = c.pos; c.pos = { x: 60, y: 63 }; const o = optionsFor(s, c.id).find(x => x.label.startsWith('Furnish'))!; c.pos = at; return o.action; };
test('whoever set out to make a clock does not make a chair because the old one broke meanwhile', () => {
  for (const from of [menu, () => put]) for (const at of [2, 300]) for (const save of [false, true]) { const { s, seen, bag } = begun(from, at, save); expect(seen).toEqual(['action_failed bad_target']); expect(bag).toEqual([8, 3]); expect(piecesOf(s.buildings.b900!)).toEqual([1, 2, 3]); expect(audit(s)).toEqual([]); }
  const { seen, bag } = begun(menu, 9999); expect(seen).toEqual(['furnished a tall clock']); expect(bag).toEqual([4, 0]);
});
test('work begun or planned before things had their own materials takes nothing new: the fine ones are dropped, the plain ones are finished', () => {
  for (const i of [0, 2, 3, 4, 5]) for (const phase of ['walking', 'doing', 'plan'] as const) for (const more of [false, true]) {
    const { s, c } = home(i); give(s, c, [['plank', 8], ...(more ? [['ore', 3], ['berries', 4], ['stone', 4], ['wood', 1]] as [string, number][] : [])]);
    if (phase === 'plan') c.plan = [put, { type: 'wait', ticks: 5 }]; else c.current = { action: put, path: [], phase, ticksLeft: 300, repaths: 0 };
    const old = fromOld(s), o = old.characters[c.id]!, before = structuredClone(o.items), seen: string[] = []; for (let t = 0; t < 1500; t++) for (const e of applyTick(old, [])) if (e.type === 'furnished') seen.push(String(e.data.thing));
    if (i < 3) { expect(seen).toEqual([PIECES[i]]); expect(has(old, o, 'plank')).toBe(0); if (more) expect(has(old, o, 'ore')).toBe(3); } else { expect(seen).toEqual([]); expect(o.items).toEqual(before); } expect(audit(old)).toEqual([]);
  }
});
test('of several pieces planned in an old town only the plain ones are kept', () => {
  const { s, c } = home(1); give(s, c, [['plank', 24], ['ore', 3], ['berries', 4]]); c.current = { action: put, path: [], phase: 'doing', ticksLeft: 300, repaths: 0 }; c.plan = [put, put]; const old = fromOld(s), o = old.characters[c.id]!;
  expect(o.current!.action).toEqual({ ...put, piece: 1 }); expect(o.plan).toEqual([{ ...put, piece: 2 }]); for (let t = 0; t < 2500; t++) applyTick(old, []); expect(piecesOf(old.buildings.b900!)).toEqual([0, 1, 2]); expect([has(old, o, 'plank'), has(old, o, 'berries')]).toEqual([8, 4]);
});
test('a plan that names no piece is the same after a save', () => {
  const { s, c } = home(3); give(s, c, [['plank', 20], ['ore', 9], ['berries', 9]]); applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'wait', ticks: 5 }, put, put] }]); const again = deserialize(serialize(s)); expect(again.characters[c.id]!.plan).toEqual([{ ...put, piece: 3 }, { ...put, piece: 4 }]); expect(hashState(again)).toBe(hashState(s));
});
test('nobody can ask for a piece out of its turn, and two in one plan are the next two', () => {
  const { s, c } = home(3); give(s, c, [['plank', 20], ['ore', 9], ['stone', 9], ['wood', 9], ['berries', 9]]); expect(ActionSchema.safeParse({ ...put, piece: 3 }).success).toBe(true); expect(ActionSchema.safeParse({ ...put, piece: 9 }).success).toBe(false);
  for (const piece of [0, 4, 5]) expect(actionError(s, c.id, { ...put, piece } as Action)).toBe('bad_target'); expect(actionError(s, c.id, { ...put, piece: 3 } as Action)).toBeNull();
  applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [put, put] }]); for (let t = 0; t < 2400; t++) applyTick(s, []); expect(piecesOf(s.buildings.b900!)).toEqual([0, 1, 2, 3, 4]);
});
test('a piece that is named, or already being made, counts when the next one is left open', () => {
  for (const first of [{ ...put, piece: 3 } as Action, put]) for (const later of [false, true]) {
    const { s, c, b } = home(3); give(s, c, [['plank', 20], ['ore', 9], ['berries', 9]]); applyTick(s, [{ kind: 'plan', characterId: c.id, actions: later ? [first] : [first, put] }]); for (let t = 0; t < 200; t++) applyTick(s, []);
    if (later) applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [put] }]); for (let t = 0; t < 1500; t++) applyTick(s, []); expect(piecesOf(b)).toEqual([0, 1, 2, 3, 4]);
  }
});
test('one order more than the home has room for is let go with the others, and what else was planned stays', () => {
  const wait: Action = { type: 'wait', ticks: 5 }, move: Action = { type: 'move', to: { x: 60, y: 65 } };
  for (const i of [3, 4, 5]) for (const busy of [true, false]) {
    const { s, c, b } = home(i); b.pieces = Object.fromEntries([0, 1, 2, 3, 4, 5].filter(k => k !== i).map(k => [k, -1])); b.comfort = 5; give(s, c, [['plank', 32], ['ore', 3], ['berries', 4], ['stone', 4], ['wood', 1]]);
    if (busy) c.current = { action: put, path: [], phase: 'doing', ticksLeft: 300, repaths: 0 }; c.plan = busy ? [put, wait, move] : [wait, put, put, move];
    let old = fromOld(s); expect(old.characters[c.id]!.plan).toEqual([wait, move]); expect(old.characters[c.id]!.current).toBeNull(); const before = structuredClone(old.characters[c.id]!.items);
    for (let t = 0; t < 2500; t++) { if (t === 300) { old = load(serialize(old)); useOwnParts(old); } applyTick(old, []); } expect(old.characters[c.id]!.items).toEqual(before); expect(piecesOf(old.buildings.b900!)).not.toContain(i);
  }
  // The last plain piece is still made, and only once.
  const { s, c, b } = home(2); b.pieces = { 0: -1, 1: -1, 3: -1, 4: -1, 5: -1 }; b.comfort = 5; give(s, c, [['plank', 32], ['stone', 4], ['wood', 1]]); c.current = { action: put, path: [], phase: 'doing', ticksLeft: 300, repaths: 0 }; c.plan = [put]; const old = fromOld(s); expect(old.characters[c.id]!.plan).toEqual([]); for (let t = 0; t < 1500; t++) applyTick(old, []); expect(has(old, old.characters[c.id]!, 'plank')).toBe(24); expect(piecesOf(old.buildings.b900!)).toHaveLength(6);
});
