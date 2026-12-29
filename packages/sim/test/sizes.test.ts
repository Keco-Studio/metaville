import type { Input, RuleChange, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createWorld, deserialize, distance, footprint, isWalkable, probe, serialize } from '../src/index';
import { smaller } from './sizes-of-old';

const wider = (s: WorldState, w: number, h = 3): RuleChange[] => [{ in: 'buildings', key: 'house', to: { ...s.rules.buildings.house!, w, h } }];
const boxes = (s: WorldState, ids = Object.keys(s.buildings)) => ids.map(id => footprint(s.rules, s.buildings[id]!));
const open = (s: WorldState): number => s.terrain.filter((_, i) => isWalkable(s, { x: i % s.width, y: Math.floor(i / s.width) })).length;
/** Announces the law, lets its day come, and brings it in. */
function enact(s: WorldState, changes: RuleChange[]): string[] {
  const told = [...applyTick(s, [{ kind: 'announce_law', title: 'Houses', reason: 'room', prediction: 'more room', changes } as Input])], l = Object.values(s.laws)[0]!;
  l.effectTick = s.tick; told.push(...applyTick(s, [{ kind: 'enact_law', lawId: l.id }])); return told.map(e => e.type);
}

test('a law about the size of houses leaves those that stand as they were built', () => {
  const s = createWorld(4, 11, 'settled'), ids = Object.keys(s.buildings), before = boxes(s), walk = open(s);
  expect(enact(s, wider(s, 5))).toContain('law_enacted'); expect(s.rules.buildings.house!.w).toBe(5);
  expect(boxes(s, ids)).toEqual(before); expect(open(s)).toBe(walk); expect(audit(s)).toEqual([]);
  // One that is begun now has the new size, and what is saved and opened again is the same.
  expect(footprint(s.rules, { kind: 'house', pos: { x: 1, y: 1 } }).w).toBe(5); expect(boxes(deserialize(serialize(s)), ids)).toEqual(before);
});
test('a house marked out during the notice keeps its size, and so does one built under the law when it is taken back', () => {
  const s = smaller(createWorld(4, 11, 'wild')), old = { ...s.rules.buildings.house! }, put = (id: string, x: number): void => { s.buildings[id] = { id, kind: 'house', pos: { x, y: 3 }, ownerId: null, condition: 100, site: { step: 1, has: {} } }; s.nextId++; };
  put('b1001', 3); enact(s, wider(s, 6, 4)); put('b1002', 12); expect(boxes(s, ['b1001', 'b1002']).map(r => [r.w, r.h])).toEqual([[4, 3], [6, 4]]);
  applyTick(s, [{ kind: 'repeal_law', lawId: 'l1', title: 'Houses', changes: [{ in: 'buildings', key: 'house', to: old }] }]); put('b1003', 22);
  expect(s.rules.buildings.house!.w).toBe(4); expect(boxes(s, ['b1001', 'b1002', 'b1003']).map(r => [r.w, r.h])).toEqual([[4, 3], [6, 4], [4, 3]]);
  // Back at the size the law gives, nothing more needs to be remembered of it.
  expect(s.buildings.b1001!.size).toBeUndefined(); expect(s.buildings.b1002!.size).toEqual({ w: 6, h: 4 });
});
test('rules put in all at once leave standing houses alone too', () => {
  const s = createWorld(4, 11, 'settled'), before = boxes(s), rules = structuredClone(s.rules); rules.buildings.house!.h = 4;
  applyTick(s, [{ kind: 'set_rules', rules }]); expect(s.rules.buildings.house!.h).toBe(4); expect(boxes(s)).toEqual(before);
});
test('the morning checks say so when two buildings share ground, or one stands on water or a road', () => {
  const at = (change: (s: WorldState) => void): string[] => { const s = createWorld(4, 11, 'settled'); change(s); return probe(s).findings.map(f => `${f.id}: ${f.evidence}`); }, first = (s: WorldState) => Object.values(s.buildings).find(b => b.kind === 'house')!;
  for (const land of ['settled', 'wild'] as const) for (const seed of [1, 2, 3, 4, 5, 6]) for (const n of [11, 25] as const) expect(probe(createWorld(seed, n, land)).findings, `${land} ${seed} ${n}`).toEqual([]);
  expect(at(s => { const b = first(s); s.buildings.b9 = { ...structuredClone(b), id: 'b999', pos: { x: b.pos.x + 1, y: b.pos.y } }; })).toEqual([expect.stringMatching(/^stand_in_each_other: .* share the same ground/)]);
  expect(at(s => { const b = first(s); s.terrain[b.pos.y * s.width + b.pos.x] = 'water'; })).toEqual([expect.stringMatching(/^stand_in_each_other: .* on water/)]);
  expect(at(s => { const b = first(s); s.terrain[b.pos.y * s.width + b.pos.x] = 'path'; })).toEqual([expect.stringMatching(/^stand_in_each_other: .* on a road/)]);
});
test('on crowded land every check still finds a place to be tried', () => {
  for (const [seed, n, land, w, h] of [[3, 11, 'settled', 5, 3], [3, 25, 'wild', 6, 4], [4, 11, 'settled', 6, 4], [1, 25, 'settled', 6, 4], [2, 10, 'settled', 6, 4]] as const) {
    const s = createWorld(seed, n, land); enact(s, wider(s, w, h)); const p = probe(s); expect(p.findings, `${land} ${seed}`).toEqual([]); expect(p.skipped, `${land} ${seed}`).toEqual([]);
  }
});
test('a day with wider houses goes by as it should', () => {
  const s = createWorld(4, 11, 'settled'), ids = Object.keys(s.buildings), before = boxes(s); enact(s, wider(s, 5)); for (let i = 0; i < 72_000; i++) applyTick(s, []);
  expect(audit(s)).toEqual([]); expect(boxes(s, ids)).toEqual(before); expect(probe(s)).toMatchObject({ findings: [], skipped: [] });
}, 30_000);
/** Fenn marks out a house from its right-hand side, and halfway through it the law makes houses larger. */
function marking(shut = false): { s: WorldState; ch: WorldState['characters'][string]; events: string[] } {
  const s = createWorld(4, 11, 'settled'), ch = Object.values(s.characters)[6]!, at = { x: 53, y: 61 }, events: string[] = [];
  for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; }
  ch.pos = { x: at.x + 4, y: at.y + 1 }; const go = (n: number, input: Input[] = []): void => { for (let i = 0; i < n; i++) events.push(...applyTick(s, i === 0 ? input : []).filter(e => e.actorId === ch.id).map(e => `${e.type} ${e.data.error ?? ''}`.trim())); };
  go(100, [{ kind: 'plan', characterId: ch.id, actions: [{ type: 'build', kind: 'house', at }] }]); expect(ch.current?.phase).toBe('doing'); expect(distance(ch.pos, { ...at, w: 4, h: 3 })).toBe(1);
  // With water all round the larger site there is no way off it.
  if (shut) for (let y = at.y - 1; y <= at.y + 4; y++) for (let x = at.x - 1; x <= at.x + 6; x++) if (distance({ x, y }, { ...at, w: 6, h: 4 }) === 1) s.terrain[y * s.width + x] = 'water';
  go(1500, [{ kind: 'set_rules', rules: { ...s.rules, buildings: { ...s.rules.buildings, house: { ...s.rules.buildings.house!, w: 6, h: 4 } } } }]); return { s, ch, events };
}
const exits = (s: WorldState, p: { x: number; y: number }): number => [[0, 1], [1, 0], [0, -1], [-1, 0]].filter(([x, y]) => isWalkable(s, { x: p.x + x!, y: p.y + y! })).length;
test('whoever is marking out a house when a law makes houses larger steps off the ground first', () => {
  const { s, ch } = marking(), site = Object.values(s.buildings).find(b => b.site)!; expect(footprint(s.rules, site)).toEqual({ x: 53, y: 61, w: 6, h: 4 });
  expect(distance(ch.pos, footprint(s.rules, site))).toBeGreaterThan(0); expect(isWalkable(s, ch.pos)).toBe(true); expect(exits(s, ch.pos)).toBeGreaterThan(0);
  const to = { x: 60, y: 61 }; applyTick(s, [{ kind: 'plan', characterId: ch.id, actions: [{ type: 'move', to }] }]); for (let i = 0; i < 100; i++) applyTick(s, []); expect(ch.pos).toEqual(to); expect(audit(s)).toEqual([]);
});
test('if there is no way off the larger ground, nothing is marked out and nothing is paid', () => {
  const { s, ch, events } = marking(true), coins = createWorld(4, 11, 'settled').characters[ch.id]!.coins;
  expect(Object.values(s.buildings).some(b => b.site)).toBe(false); expect(events).toContain('action_failed unreachable'); expect(ch.coins).toBe(coins);
});
test('the morning checks name whoever is shut in, and where', () => {
  const s = createWorld(4, 11, 'settled'), c = Object.values(s.characters)[2]!, b = Object.values(s.buildings).find(x => x.kind === 'house')!; c.pos = { x: b.pos.x + 1, y: b.pos.y + 1 };
  expect(probe(s).findings).toEqual([expect.objectContaining({ id: 'shut_in', evidence: `${c.name} is shut in at ${c.pos.x}, ${c.pos.y}` })]);
});
/** Somebody stands on open ground 6 wide and 4 high, walled in but for the given gaps, and marks out a house of that size there. */
function stepsOff(from: [number, number], gaps: [number, number][] | 'open'): { path: number; pos: [number, number]; site: boolean; s: WorldState } {
  const s = createWorld(4, 11, 'settled'), ch = Object.values(s.characters)[0]!, at = { x: 10, y: 6 }, r = { ...at, w: 6, h: 4 }; s.rules = { ...s.rules, buildings: { ...s.rules.buildings, house: { ...s.rules.buildings.house!, w: 6, h: 4 } } };
  for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; } for (const n of Object.values(s.nodes)) if (distance(n.pos, { x: 5, y: 2, w: 16, h: 13 }) === 0) delete s.nodes[n.id]; s.nextId++;
  for (let y = 2; y < 15; y++) for (let x = 5; x < 21; x++) s.terrain[y * s.width + x] = gaps === 'open' || distance({ x, y }, r) !== 1 || gaps.some(([i, j]) => at.x + i === x && at.y + j === y) ? 'grass' : 'water';
  ch.pos = { x: at.x + from[0], y: at.y + from[1] }; applyTick(s, [{ kind: 'plan', characterId: ch.id, actions: [{ type: 'build', kind: 'house', at }] }]); const path = ch.current?.path.length ?? 0;
  for (let i = 0; i < 600; i++) applyTick(s, []); return { path, pos: [ch.pos.x - at.x, ch.pos.y - at.y], site: Object.values(s.buildings).some(b => b.site), s };
}
test('whoever stands on the ground takes the nearest way off it, on whichever side that is', () => {
  for (const [from, to, n] of [[[5, 1], [6, 1], 1], [[0, 2], [-1, 2], 1], [[2, 0], [2, -1], 1], [[3, 3], [3, 4], 1], [[4, 1], [4, -1], 2]] as [[number, number], [number, number], number][]) expect(stepsOff(from, 'open'), `from ${from}`).toMatchObject({ path: n, pos: to, site: true });
});
test('a single gap to the side is way enough, and with none nothing is marked out', () => {
  expect(stepsOff([3, 1], [[6, 1]])).toMatchObject({ path: 3, pos: [6, 1], site: true }); expect(stepsOff([3, 1], [[-1, 2]])).toMatchObject({ path: 5, pos: [-1, 2], site: true });
  const none = stepsOff([3, 1], []); expect(none).toMatchObject({ pos: [3, 1], site: false }); expect(audit(none.s)).toEqual([]);
});
test('whoever is on the way to mark out a house goes by its size as the law has it now, and takes no step too many', () => {
  /** Orders a house of the old size, lets some ticks go by, changes the size, and says how many steps it all took. */
  const go = (from: { x: number; y: number }, w: number, h: number, wait: number, ordered: 'before' | 'after', saved = false): { steps: number; site: boolean; repaths: number } => {
    let s = createWorld(4, 11, 'settled'); const id = Object.keys(s.characters)[0]!, at = { x: 10, y: 6 }; for (const c of Object.values(s.characters)) { c.driver = 'human'; c.plan = []; c.current = null; }
    for (const n of Object.values(s.nodes)) if (distance(n.pos, { x: 4, y: 2, w: 20, h: 14 }) === 0) delete s.nodes[n.id]; s.nextId++; for (let y = 2; y < 16; y++) for (let x = 4; x < 24; x++) s.terrain[y * s.width + x] = 'grass';
    const order: Input = { kind: 'plan', characterId: id, actions: [{ type: 'build', kind: 'house', at }] }, law = (): Input => ({ kind: 'set_rules', rules: { ...s.rules, buildings: { ...s.rules.buildings, house: { ...s.rules.buildings.house!, w, h } } } });
    let steps = 0, last = from, repaths = 0; s.characters[id]!.pos = { ...from }; const tick = (...input: Input[]): void => { applyTick(s, input); const c = s.characters[id]!; if (c.pos.x !== last.x || c.pos.y !== last.y) steps++; last = { ...c.pos }; repaths = Math.max(repaths, c.current?.repaths ?? 0); };
    if (ordered === 'before') { tick(order); for (let i = 0; i < wait; i++) tick(); tick(law()); } else { tick(law()); tick(order); }
    if (saved) s = deserialize(serialize(s)); for (let i = 0; i < 900; i++) tick(); return { steps, site: Object.values(s.buildings).some(b => b.site), repaths };
  };
  for (const [x, y] of [[16, 7], [18, 7], [20, 7], [12, 14], [11, 7], [5, 5]] as const) for (const [w, h] of [[6, 4], [5, 3], [4, 3], [2, 2], [1, 1]] as const) {
    const fresh = go({ x, y }, w, h, 0, 'after'), early = go({ x, y }, w, h, 0, 'before'); expect(early.site, `${x},${y} ${w}x${h}`).toBe(true); expect(early.steps, `${x},${y} ${w}x${h}`).toBe(fresh.steps); expect(early.repaths).toBeLessThan(5);
  }
  expect(go({ x: 20, y: 7 }, 6, 4, 4, 'before', true)).toMatchObject({ steps: 4, site: true });
}, 30_000);
test('whoever is on the way to a plot that the law has since made too large for the ground stops there, and pays for no further step', () => {
  /** On the way to mark out a house at 10, 6, with each step costing a coin, when houses become 6 wide and 4 high and something is in the way of that. */
  const go = (wait: number, prepare: (s: WorldState) => void, meanwhile: (s: WorldState) => void = () => {}): { steps: number; coins: number; fails: (string | undefined)[]; site: boolean; s: WorldState } => {
    const s = createWorld(4, 11, 'settled'), all = Object.values(s.characters), c = all[0]!, at = { x: 10, y: 6 }; for (const x of all) { x.driver = 'human'; x.plan = []; x.current = null; }
    for (const n of Object.values(s.nodes)) if (distance(n.pos, { x: 4, y: 2, w: 24, h: 14 }) === 0) delete s.nodes[n.id]; s.nextId++; for (let y = 2; y < 16; y++) for (let x = 4; x < 28; x++) s.terrain[y * s.width + x] = 'grass';
    c.pos = { x: 25, y: 7 }; prepare(s); applyTick(s, [{ kind: 'set_rules', rules: { ...s.rules, actions: { ...s.rules.actions, move: { ...s.rules.actions.move, coins: 1 } } } }]);
    applyTick(s, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'build', kind: 'house', at }] }]); for (let i = 0; i < wait; i++) applyTick(s, []); expect(c.current?.phase).toBe('walking');
    meanwhile(s); const coins = c.coins, fails: (string | undefined)[] = []; let steps = 0, last = c.pos;
    for (let i = 0; i < 900; i++) { const ev = applyTick(s, i === 0 ? [{ kind: 'set_rules', rules: { ...s.rules, buildings: { ...s.rules.buildings, house: { ...s.rules.buildings.house!, w: 6, h: 4 } } } }] : []); if (c.pos !== last) steps++; last = c.pos; for (const e of ev) if (e.type === 'action_failed' && e.actorId === c.id) fails.push(e.data!.error as string); if (i === 8) for (const x of all.slice(1, 2)) if (distance(x.pos, { ...at, w: 6, h: 4 }) === 0) x.pos = { x: 5, y: 14 }; }
    expect(audit(s)).toEqual([]); return { steps, coins: coins - c.coins, fails, site: Object.values(s.buildings).some(b => b.site), s };
  };
  const inTheWay: [string, (s: WorldState) => void][] = [
    ['water', s => { s.terrain[7 * s.width + 15] = 'water'; }], ['a road', s => { s.terrain[7 * s.width + 15] = 'path'; }], ['a tree', s => { s.nodes.n9 = { id: 'n9', kind: 'tree', pos: { x: 15, y: 9 }, amount: 3, ownerId: null }; }],
    ['a house', s => { s.buildings.b9 = { id: 'b9', kind: 'house', pos: { x: 12, y: 9 }, ownerId: null, condition: 100 }; }]];
  for (const [what, prepare] of inTheWay) for (const wait of [0, 5, 12]) expect(go(wait, prepare), `${what}, ${wait}`).toMatchObject({ steps: 0, coins: 0, fails: ['bad_target'], site: false });
  // The other reasons stand, whoever happens to be on the ground just then.
  const crossing = (s: WorldState): void => { Object.values(s.characters)[1]!.pos = { x: 14, y: 8 }; };
  const wall = (s: WorldState): void => { for (let x = 0; x < s.width; x++) for (const y of [5, 10]) s.terrain[y * s.width + x] = 'water'; }, square = (s: WorldState): void => { s.plan = { areas: { square: { x: 15, y: 6, w: 6, h: 6, by: 'c1', why: 'x', against: [] } } }; };
  const dear = (s: WorldState): void => { applyTick(s, [{ kind: 'set_rules', rules: { ...s.rules, actions: { ...s.rules.actions, build: { ...s.rules.actions.build, coins: Object.values(s.characters)[0]!.coins + 1 } } } }]); };
  for (const who of [undefined, crossing]) for (const wait of [0, 5]) {
    expect(go(wait, wall, who), `the only way through, ${wait}`).toMatchObject({ steps: 0, coins: 0, fails: ['blocks_way'], site: false }); expect(go(wait, square, who), `the square, ${wait}`).toMatchObject({ steps: 0, coins: 0, fails: ['planned'], site: false });
    expect(go(wait, () => {}, s => { who?.(s); dear(s); }), `too dear, ${wait}`).toMatchObject({ steps: 0, coins: 0, site: false });
  }
  // Somebody who only happens to be walking across it is gone by the time they get there.
  expect(go(0, () => {}, s => { Object.values(s.characters)[1]!.pos = { x: 14, y: 8 }; }), 'a passer-by').toMatchObject({ steps: 9, fails: [], site: true });
}, 30_000);
test('whatever makes a plot useless while somebody is on the way there, they take no further step, and what does not concern it changes nothing', () => {
  const go = (wait: number, change: (s: WorldState, id: string) => void, saved = false): { steps: number; fails: (string | undefined)[]; site: boolean } => {
    let s = createWorld(4, 11, 'settled'); const id = Object.keys(s.characters)[0]!; for (const x of Object.values(s.characters)) { x.driver = 'human'; x.plan = []; x.current = null; }
    for (const n of Object.values(s.nodes)) if (distance(n.pos, { x: 4, y: 2, w: 24, h: 14 }) === 0) delete s.nodes[n.id]; s.nextId++; for (let y = 2; y < 16; y++) for (let x = 4; x < 28; x++) s.terrain[y * s.width + x] = 'grass';
    s.characters[id]!.pos = { x: 25, y: 7 }; const move = { ...s.rules.actions.move, coins: 1 }; applyTick(s, [{ kind: 'set_rules', rules: { ...s.rules, actions: { ...s.rules.actions, move } } }]);
    applyTick(s, [{ kind: 'plan', characterId: id, actions: [{ type: 'build', kind: 'house', at: { x: 10, y: 6 } }] }]); for (let i = 0; i < wait; i++) applyTick(s, []);
    change(s, id); if (saved) s = deserialize(serialize(s)); const c = s.characters[id]!, fails: (string | undefined)[] = []; let steps = 0, last = c.pos;
    for (let i = 0; i < 900; i++) { const ev = applyTick(s, []); if (c.pos !== last) steps++; last = c.pos; for (const e of ev) if (e.type === 'action_failed' && e.actorId === id) fails.push(e.data!.error as string); } expect(audit(s)).toEqual([]); return { steps, fails, site: Object.values(s.buildings).some(b => b.site) };
  };
  const set = (s: WorldState, build: object): void => { const c = Object.values(s.characters)[0]!, at = c.pos; applyTick(s, [{ kind: 'set_rules', rules: { ...s.rules, actions: { ...s.rules.actions, build: { ...s.rules.actions.build, ...build } } } }]); expect(c.pos).toEqual(at); };
  const area = (x: number) => (s: WorldState): void => { s.plan = { areas: { square: { x, y: 6, w: 6, h: 6, by: 'c1', why: 'x', against: [] } } }; };
  // Two ticks a step: these are moments at which the next tick does not take one.
  for (const wait of [0, 2, 6]) for (const saved of [false, true]) {
    expect(go(wait, (s, id) => set(s, { coins: s.characters[id]!.coins + 1 }), saved), `too dear, ${wait}`).toEqual({ steps: 0, fails: ['no_coins'], site: false });
    expect(go(wait, s => set(s, { requires: false }), saved), `forbidden, ${wait}`).toEqual({ steps: 0, fails: ['not_allowed'], site: false });
    expect(go(wait, area(12), saved), `set aside, ${wait}`).toEqual({ steps: 0, fails: ['planned'], site: false });
    const rest = go(wait, () => {}, saved); expect(rest.site).toBe(true); expect(go(wait, area(18), saved)).toEqual(rest); expect(go(wait, s => set(s, { coins: 1 }), saved)).toEqual(rest);
  }
}, 30_000);
