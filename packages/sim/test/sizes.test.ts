import type { Input, RuleChange, WorldState } from '@metaville/shared';
import { expect, test } from 'vitest';
import { applyTick, audit, createWorld, deserialize, footprint, isWalkable, probe, serialize } from '../src/index';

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
  const s = createWorld(4, 11, 'wild'), old = { ...s.rules.buildings.house! }, put = (id: string, x: number): void => { s.buildings[id] = { id, kind: 'house', pos: { x, y: 3 }, ownerId: null, condition: 100, site: { step: 1, has: {} } }; s.nextId++; };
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
