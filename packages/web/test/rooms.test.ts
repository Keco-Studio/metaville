import { expect, test } from 'vitest';
import { building } from '../src/art/buildings';
import { toward } from '../src/art/people';
import { bite, flames, onGround, onStump, workpiece, good, stocked, millstone, room, wares, type Part } from '../src/art/rooms';
import type { Sprite } from '../src/art/pixels';

const painted = (s: Sprite): number => { let n = 0; for (let k = 3; k < s.d.length; k += 4) if (s.d[k]) n++; return n; };

for (const kind of ['house', 'hut', 'mill', 'bakery', 'workshop', 'inn', 'healer', 'moon temple', 'constructor']) test(`a building has a room at any size, as wide as the building itself, and people stand on its floor: ${kind}`, () => {
  for (const [w, h] of [[1, 1], [2, 5], [4, 3], [5, 3], [12, 8]] as const) for (const seed of [1, 4, 9]) {
    const r = room(kind, w, h, seed, 'fisher'), b = building(kind, w, h, seed, undefined, 'summer', 'fisher');
    expect(r.sprite.w, `${kind} ${w}x${h}`).toBe(b.sprite.w); expect(r.base[0]).toBe(b.base[0]);
    for (const [x, y] of [...r.spots, r.work]) expect(r.sprite.on(x, y - 1), `${kind} ${w}x${h} at ${x},${y}`).toBe(true);
  }
});
test('each workplace has its own room, and a home has a bed', () => {
  const all = ['mill', 'bakery', 'workshop', 'inn', 'healer'].map(k => room(k, 4, 3, 1)); expect(new Set(all.map(r => painted(r.sprite) + r.sprite.d.reduce((a, b) => (a * 31 + b) % 1e9, 7))).size).toBe(5);
  for (const k of ['bakery', 'inn', 'healer', 'workshop'].entries()) expect(room(k[1], 4, 3, 1).fire).toBeDefined();
  expect(room('mill', 4, 3, 1).stone).toBeDefined(); expect(room('house', 4, 3, 1).bed).toBeDefined(); expect(room('inn', 5, 3, 1).bed).toBeUndefined();
});
test('a hut has a bed of straw, seen when the near side is lifted off', () => {
  const r = room('hut', 4, 3, 1), shut = building('hut', 4, 3, 1); expect(r.bed).toBeDefined(); expect(r.sprite.on(...r.bed!)).toBe(true); expect(r.sprite.h).toBe(shut.sprite.h); expect(r.sprite.d).not.toEqual(shut.sprite.d); expect(r.fire).toBeDefined();
});
test('what is being made changes from start to end, even things invented later', () => {
  for (const item of ['meal', 'bread', 'flour', 'plank', 'tool', 'medicine', 'moon cake']) { const [a, , c] = ([0, 1, 2] as Part[]).map(p => wares(item, p)); expect(painted(a!), item).toBeGreaterThan(40); expect(c!.d).not.toEqual(a!.d); }
  expect(flames(0).d).not.toEqual(flames(1).d); expect(millstone(0).d).not.toEqual(millstone(3).d);
});
test('people look at whoever they talk to', () => {
  expect(toward(3, 0)).toEqual({ view: 'side', flip: false }); expect(toward(-3, 0)).toEqual({ view: 'side', flip: true });
  expect(toward(0, 2)).toEqual({ view: 'down', flip: false }); expect(toward(0, -2)).toEqual({ view: 'up', flip: false });
  expect(toward(2, 2)).toEqual({ view: 'front', flip: false }); expect(toward(-2, -2)).toEqual({ view: 'back', flip: true });
});
test('it is dark outside the windows at night', () => {
  const day = room('inn', 5, 3, 1).sprite, night = room('inn', 5, 3, 1, undefined, false, true).sprite; expect(night.w).toBe(day.w); expect(night.d).not.toEqual(day.d);
});
test('food in the hand looks like what it is', () => {
  const all = ['meal', 'bread', 'fish', 'medicine', 'berries', 'meat', 'moon cake'].map(bite); for (const b of all) expect(painted(b)).toBeGreaterThan(20);
  expect(new Set(all.map(b => b.d.join())).size).toBe(7);
});
test('shelves fill up with what has been made', () => {
  expect([0, 1, 3, 4, 13, 20].map(stocked)).toEqual([0, 1, 1, 2, 5, 5]);
  for (const k of ['mill', 'bakery', 'workshop', 'inn', 'healer']) { const r = room(k, 4, 3, 1); expect(r.stock, k).toHaveLength(5); for (const [x, y] of r.stock) expect(r.sprite.on(x, y), k).toBe(true); }
  expect(new Set(['meal', 'bread', 'flour', 'plank', 'tool', 'medicine', 'moon cake'].map(i => good(i).d.join())).size).toBe(7);
});
test('the inn has room for guests at its table', () => { const r = room('inn', 5, 3, 1); expect(r.seats).toHaveLength(3); for (const [x, y] of r.seats!) expect(r.sprite.on(x, y)).toBe(true); for (const a of r.seats!) for (const b of [...r.seats!, r.spots[0]!]) if (a !== b) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(30); expect(room('mill', 4, 3, 1).seats).toBeUndefined(); });
test('a home fills up as it is furnished', () => {
  const at = (n: number) => room('house', 4, 3, 1, 'fisher', false, false, n).sprite.d.join(); expect(new Set([0, 1, 2, 3].map(at)).size).toBe(4); expect(at(0)).toBe(room('house', 4, 3, 1, 'fisher').sprite.d.join());
});
test('the healing house has a bed to lie in', () => { expect(room('healer', 4, 3, 1).bed).toBeDefined(); });
test('homes and the inn have somewhere to sit, and homes a place for the cat, clear of whoever works there', () => {
  for (const [kind, w, h] of [['house', 4, 3], ['inn', 5, 3]] as const) for (const comfort of [0, 3]) {
    const r = room(kind, w, h, 1, undefined, false, false, comfort), [x, y] = r.sit!.at; expect(r.sprite.on(x, y)).toBe(true);
    for (const b of kind === 'inn' ? [...r.seats!, r.spots[0]!] : [r.mat!]) expect(Math.hypot(x - b[0], y - b[1])).toBeGreaterThan(24);
  }
  expect(room('mill', 4, 3, 1).sit).toBeUndefined();
  // Side by side, whoever stands does not hide the one on the bench.
  const inn = room('inn', 5, 3, 1); for (const [x] of inn.seats!) expect(Math.abs(x - inn.sit!.at[0])).toBeGreaterThan(48);
});
test('four at the inn are all seen: nobody stands across another', () => {
  const inn = room('inn', 5, 3, 1), xs = [inn.sit!.at, ...inn.seats!].map(p => p[0]).sort((a, b) => a - b);
  for (let n = 1; n < xs.length; n++) expect(xs[n]! - xs[n - 1]!).toBeGreaterThan(42);
});
test('a hut without wood has no flame before it, open or shut', () => {
  const same = (a: { d: ArrayLike<number> }, b: { d: ArrayLike<number> }): boolean => Array.from(a.d).every((v, i) => v === b.d[i]);
  expect(same(building('hut', 4, 3, 1).sprite, building('hut', 4, 3, 1, undefined, 'summer', undefined, false).sprite)).toBe(false); expect(same(building('house', 6, 4, 1).sprite, building('house', 6, 4, 1, undefined, 'summer', undefined, false).sprite)).toBe(true);
  for (const kind of ['hut', 'house']) expect(same(room(kind, 6, 4, 1).sprite, room(kind, 6, 4, 1, undefined, false, false, 0, false).sprite), kind).toBe(false);
});
test('each finer piece can be seen in the room', () => {
  const drawn = (comfort: number): string => JSON.stringify([...room('house', 4, 3, 1, undefined, false, false, comfort).sprite.d]); const all = [3, 4, 5, 6].map(drawn); expect(new Set(all).size).toBe(4);
});
test('a home without a chair but with a painting shows just that', () => {
  const drawn = (pieces: number | number[]): string => JSON.stringify([...room('house', 4, 3, 1, undefined, false, false, pieces).sprite.d]); expect(drawn([0, 1, 2])).toBe(drawn(3)); expect(new Set([drawn([]), drawn([3]), drawn([0]), drawn([0, 3])]).size).toBe(4);
});

test('whoever saws or hammers out of doors has the wood before them, and nobody else does', () => {
  const v = { status: 'awake', indoors: undefined, making: { item: 'plank', part: 1, stock: 0 } } as const;
  expect(workpiece(v)).toBe('plank'); expect(workpiece({ ...v, making: { ...v.making, item: 'tool' } })).toBe('tool');
  expect(workpiece({ ...v, making: { ...v.making, item: 'bread' } })).toBe('bread'); expect(workpiece({ ...v, making: { ...v.making, item: 'flour' } })).toBeNull(); expect(workpiece({ ...v, making: undefined })).toBeNull(); expect(workpiece({ ...v, indoors: 'b1' })).toBeNull(); expect(workpiece({ ...v, status: 'asleep' })).toBeNull();
  // It can be seen how far they are.
  for (const item of ['bread', 'pie', 'meal']) { const seen = ([0, 1, 2] as const).map(n => [...onStump(item, n).d].join()); expect(new Set(seen).size).toBe(3); }
  for (const item of ['plank', 'tool'] as const) { const seen = ([0, 1, 2] as const).map(n => [...onGround(item, n).d].join()); expect(new Set(seen).size).toBe(3); }
});
