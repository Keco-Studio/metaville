import { expect, test } from 'vitest';
import { building } from '../src/art/buildings';
import { tipOf, toward } from '../src/art/people';
import { bite, flames, onStump, workpiece, good, laidOut, millstone, room, wares, type Part } from '../src/art/rooms';
import type { Sprite } from '../src/art/pixels';
import { FALL, RISE } from '../src/art/angle';
import { Floor } from '../src/indoors';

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
const SIZES: [string, number, number][] = [['mill', 4, 3], ['mill', 5, 5], ['mill', 6, 6], ['bakery', 4, 3], ['bakery', 5, 4], ['bakery', 7, 5], ['workshop', 4, 3], ['workshop', 6, 4], ['workshop', 8, 5], ['healer', 4, 3], ['healer', 6, 4], ['healer', 7, 6], ['inn', 5, 3], ['inn', 7, 5], ['inn', 8, 6]];
const KEPT: Record<string, string[]> = { mill: ['grain', 'flour'], bakery: ['flour', 'bread'], workshop: ['wood', 'plank', 'tool'], healer: ['herbs', 'medicine'], inn: ['meal'] };
test('every workplace has room for what is made there and what it is made of', () => {
  for (const [k, w, h] of SIZES) { const r = room(k, w, h, 1); for (const i of KEPT[k]!) expect(r.stores.some(o => o.items.includes(i) && o.at.length > 0), `${k} ${w}×${h} ${i}`).toBe(true); for (const [x, y] of r.stores.flatMap(o => o.at)) expect(x >= 0 && y >= 0 && x < r.sprite.w && y < r.sprite.h, k).toBe(true); }
});
test('one thing lies on the shelf for each there is, and none for what there is not', () => {
  const at = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [i, 0]), stores = [{ items: ['bread', 'pie'], at: at(4) }, { items: ['bread'], at: at(3) }], n = (stock: { item: string; qty: number }[]) => laidOut(stock, stores).reduce<Record<string, number>>((a, g) => ({ ...a, [g.item]: (a[g.item] ?? 0) + 1 }), {});
  expect(n([])).toEqual({}); expect(n([{ item: 'bread', qty: 1 }])).toEqual({ bread: 1 }); expect(n([{ item: 'bread', qty: 5 }])).toEqual({ bread: 5 }); expect(n([{ item: 'bread', qty: 90 }])).toEqual({ bread: 7 });
  expect(n([{ item: 'bread', qty: 9 }, { item: 'pie', qty: 1 }])).toEqual({ bread: 6, pie: 1 }); /* What nobody thought of lies where there is room, and is never out of sight. */ expect(n([{ item: 'tool', qty: 3 }])).toEqual({ tool: 3 }); expect(n([{ item: 'bread', qty: 90 }, { item: 'ore', qty: 5 }])).toEqual({ bread: 6, ore: 1 });
  const crate = [{ items: ['fish', 'meat', 'berries'], at: at(4) }]; for (const [f, m, b] of [[3, 2, 1], [1, 2, 3], [9, 9, 1]]) expect(new Set(laidOut([{ item: 'fish', qty: f! }, { item: 'meat', qty: m! }, { item: 'berries', qty: b! }], crate).map(g => g.item)).size).toBe(3); expect(new Set(['meal', 'bread', 'flour', 'plank', 'tool', 'medicine', 'moon cake'].map(i => good(i).d.join())).size).toBe(7);
});
test('guests at the inn sit on stools of their own, apart from each other and from the cook', () => {
  for (const [w, h, n] of [[5, 3, 1], [7, 5, 7], [8, 6, 7]] as const) { const r = room('inn', w, h, 1), all = [r.sit!.at, ...r.seats!]; expect(r.seats, `${w}×${h}`).toHaveLength(n); expect(r.looks).toHaveLength(n); for (const [x, y] of all) expect(r.sprite.on(x, y)).toBe(true); for (const a of all) for (const b of [...all, r.maker()]) if (a !== b) expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${w}×${h}`).toBeGreaterThan(20); }
  expect(room('mill', 4, 3, 1).seats).toBeUndefined();
});
test("the inn's hearth stands against the wall under the upper floor, and every bed can be walked up to", () => {
  for (const [w, h] of [[5, 3], [7, 5], [8, 6]] as const) { const r = room('inn', w, h, 1); expect(r.aisles).toHaveLength(r.beds!.length); expect(r.beds!.length).toBeGreaterThan(2); for (const [i, a] of r.aisles!.entries()) expect(Math.hypot(a[0] - r.beds![i]![0], a[1] - r.beds![i]![1])).toBeLessThan(45); expect(r.fire![1]).toBeLessThan(r.work[1]); }
});
test('a home fills up as it is furnished', () => {
  const at = (n: number) => room('house', 4, 3, 1, 'fisher', false, false, n).sprite.d.join(); expect(new Set([0, 1, 2, 3].map(at)).size).toBe(4); expect(at(0)).toBe(room('house', 4, 3, 1, 'fisher').sprite.d.join());
});
test('the healing house has a bed to lie in', () => { expect(room('healer', 4, 3, 1).bed).toBeDefined(); });
test('homes and the inn have somewhere to sit, and homes a place for the cat, clear of whoever works there', () => {
  for (const [kind, w, h] of [['house', 4, 3], ['inn', 5, 3]] as const) for (const comfort of [0, 3]) {
    const r = room(kind, w, h, 1, undefined, false, false, comfort), [x, y] = r.sit!.at; expect(r.sprite.on(x, y)).toBe(true);
    for (const b of kind === 'inn' ? [...r.seats!, r.maker()] : [r.mat!]) expect(Math.hypot(x - b[0], y - b[1])).toBeGreaterThan(24);
  }
  expect(room('mill', 4, 3, 1).sit).toBeUndefined();
  // Side by side, whoever stands does not hide the one on the bench.
  const inn = room('inn', 5, 3, 1); for (const [x] of inn.seats!) expect(Math.abs(x - inn.sit!.at[0])).toBeGreaterThan(24);
});
test('four at the inn are all seen: nobody stands across another', () => {
  // A figure is some 24 wide and 28 high up to the chin.
  const inn = room('inn', 5, 3, 1), all = [inn.sit!.at, ...inn.seats!];
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.abs(a[0] - b[0]) > 24 || Math.abs(a[1] - b[1]) > 28, `${a} and ${b}`).toBe(true);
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
  for (const item of ['plank', 'tool'] as const) { const seen = ([0, 1, 2] as const).map(n => [...onStump(item, n).d].join()); expect(new Set(seen).size).toBe(3); }
});
test('every room can be used: nobody stands in the furniture, and there is a way from the door to every place', () => {
  const trades = ['farmer', 'miller', 'baker', 'fisher', 'woodcutter', 'miner', 'carpenter', 'cook', 'healer', 'forager', 'hunter'], rooms: [string, ReturnType<typeof room>][] = [];
  for (const [kind, sizes] of [['bakery', [[4, 3], [5, 4]]], ['workshop', [[4, 3], [6, 4]]], ['healer', [[4, 3], [6, 4]]], ['mill', [[4, 3], [5, 5]]], ['inn', [[5, 3], [7, 5]]]] as const) for (const [w, h] of sizes) rooms.push([`${kind} ${w}x${h}`, room(kind, w, h, 1)]);
  for (const trade of trades) for (const [w, h] of [[4, 3], [5, 4]] as const) for (const seed of [0, 1, 2]) for (const comfort of [0, 5]) rooms.push([`${trade} ${w}x${h} ${seed} ${comfort}`, room('house', w, h, seed, trade, false, false, comfort)]);
  rooms.push(['school', room('school', 5, 4, 1, undefined, true)]);
  const wrong: string[] = [];
  for (const [name, r] of rooms) {
    const { W, D, taken } = r.floor!, on = ([X, Y]: readonly [number, number]): [number, number] => { const dx = X - r.base[0], dy = Y - r.base[1], v = (dy + dx * RISE) / (RISE + FALL); return [Math.round(dx - v + W / 2), Math.round(v + D / 2)]; };
    const free = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < D && !taken.some(([a, b, w, d]) => x > a && x < a + w && y > b && y < b + d), seen = new Set<number>(), next: [number, number][] = [[Math.round(W / 2), Math.floor(D) - 2]];
    if (!free(...next[0]!)) wrong.push(`${name}: something stands in the door`);
    while (next.length) { const [x, y] = next.pop()!, k = y * 1000 + x; if (seen.has(k) || ![-2, 0, 2].every(i => x + i < 0 || x + i >= W || free(x + i, y))) continue; seen.add(k); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (free(x + a, y + b)) next.push([x + a, y + b]); }
    const near = ([x, y]: [number, number], far: number): boolean => { for (let b = -far; b <= far; b++) for (let a = -far; a <= far; a++) if (seen.has((y + b) * 1000 + x + a)) return true; return false; };
    const places: [string, readonly [number, number], number][] = [['maker', r.maker(), 1], ...r.spots.slice(1).map((p, i) => [`spot ${i + 1}`, p, 1] as [string, readonly [number, number], number]), ...(r.seats ?? []).map((p, i) => [`seat ${i}`, p, 1] as [string, readonly [number, number], number]), ...(r.sit ? [['sit', r.sit.at, 9] as [string, readonly [number, number], number]] : []), ...(r.climb ? [['stairs', r.climb[0]!, 1] as [string, readonly [number, number], number]] : [])];
    for (const [what, p, far] of places) if (!near(on(p), far)) wrong.push(`${name}: ${what} at ${on(p)}`);
  }
  // What stands close before somebody would have to be painted over their legs, but people are painted over the whole room.
  for (const [name, r] of rooms) for (const p of [r.maker(), ...r.spots.slice(1), ...(r.seats ?? [])]) { const { W, D, taken } = r.floor!, dx = p[0] - r.base[0], dy = p[1] - r.base[1], v = (dy + dx * RISE) / (RISE + FALL), x = dx - v + W / 2, y = v + D / 2; for (let q = 1; q < 10; q++) if (taken.some(([a, b, w, d]) => x - q > a && x - q < a + w && y + q > b + 1 && y + q < b + d)) { wrong.push(`${name}: something stands before ${Math.round(x)},${Math.round(y)}`); break; } }
  for (const [name, r] of rooms) for (const p of r.seats ?? []) if (Math.hypot(p[0] - r.maker()[0], p[1] - r.maker()[1]) < 26) wrong.push(`${name}: a guest stands in the cook's way at ${p}`);
  expect(wrong.join("\n")).toBe("");
});
test('every guest of the inn walks to their own bed along the foot of the others', () => {
  for (const [w, h] of [[5, 3], [7, 5]] as const) { const r = room('inn', w, h, 1); expect(r.aisles).toHaveLength(r.beds!.length); for (const [i, a] of r.aisles!.entries()) { expect(a[1]).toBeGreaterThan(r.beds![i]![1]); expect(a[1]).toBeLessThan(r.climb![0]![1]); } }
});
test('the chimney stands over the fire', () => {
  for (const [kind, w, h, trade] of [['bakery', 5, 4], ['workshop', 6, 4], ['inn', 7, 5], ['house', 5, 4, 'farmer'], ['house', 5, 4, 'baker']] as const) { const { chimney: c } = building(kind, w, h, 1, undefined, 'summer', trade).solid!, r = room(kind, w, h, 1, trade), { W, D } = r.floor!, dx = r.fire![0] - r.base[0], dy = r.fire![1] - r.base[1], v = (dy + dx * RISE) / (RISE + FALL), x = dx - v + W / 2; void D; expect(Math.abs(x - (c!.x + c!.w / 2)), `${kind} ${trade}`).toBeLessThan(26); }
});
test('the healer works beside the fire, and the baker can reach into the oven', () => {
  for (const [w, h] of [[4, 3], [6, 4]] as const) {
    const h_ = room('healer', w, h, 1), [x, y] = h_.maker(); expect(Math.hypot(x - h_.fire![0], y - h_.fire![1]), `healer ${w}x${h}`).toBeLessThan(45);
    expect(h_.beds).toHaveLength(w > 4 ? 2 : 1);
    const b = room('bakery', w, h, 1), o = b.oven!; expect(b.sprite.on(o.at[0], o.at[1] - 1)).toBe(true);
    expect(Math.hypot(o.work[0] - b.fire![0], o.work[1] - b.fire![1]), `oven ${w}x${h}`).toBeLessThan(25); expect(Math.abs(o.at[0] - o.work[0]), `peel ${w}x${h}`).toBeLessThan(50);
  }
});
test('a house shows how far it has been built on, inside and out', () => {
  for (const trade of ['farmer', 'baker', 'miner']) {
    const one = room('house', 5, 4, 3, trade, false, false, 2, true, 1), two = room('house', 5, 4, 3, trade, false, false, 2, true, 2); expect(one.climb, trade).toBeUndefined(); expect(two.climb, trade).toBeDefined(); expect(two.sprite.h).toBeGreaterThan(one.sprite.h);
    const small = building('house', 5, 4, 3, undefined, 'summer', trade, true, 1), high = building('house', 5, 4, 3, undefined, 'summer', trade, true, 2); expect(high.sprite.h, trade).toBeGreaterThan(small.sprite.h);
  }
});
test('a full inn has a place for everybody: guests stand clear of the cook and of each other, and late sleepers get a bedroll of their own', () => {
  for (const [w, h, rolls] of [[5, 3, 0], [4, 5, 1], [7, 5, 3], [8, 6, 5]] as const) {
    const r = room('inn', w, h, 1), all = [r.sit!.at, ...r.seats!, ...r.spots]; for (const [i, a] of all.entries()) for (const b of [r.maker(), ...all.slice(i + 1)]) expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${w}×${h} ${a} ${b}`).toBeGreaterThan(w === 5 ? 18 : 20);
    expect(r.rolls!.length, `${w}×${h}`).toBeGreaterThanOrEqual(rolls); const heads = [...r.beds!, ...r.rolls!]; for (const [i, a] of heads.entries()) for (const b of heads.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(20);
  }
});
test('no two pieces of furniture stand in each other', () => {
  const wrong: string[] = [];
  for (const [kind, sizes] of [['inn', [[5, 3], [4, 5], [7, 5], [8, 6]]], ['healer', [[4, 3], [4, 4], [5, 4], [6, 4], [7, 6]]]] as const) for (const [w, h] of sizes) {
    const { taken, W } = room(kind, w, h, 1).floor!; for (const [i, [a, b, c, d]] of taken.entries()) { if (a + c > W + 1) wrong.push(`${kind} ${w}x${h} out of the wall ${a},${b},${c},${d}`); for (const [e, f, g, k] of taken.slice(i + 1)) { const x = Math.min(a + c, e + g) - Math.max(a, e), y = Math.min(b + d, f + k) - Math.max(b, f), whole = x >= Math.min(c, g) - 3 && y >= Math.min(d, k) - 3; if (x > 3 && y > 3 && !whole) wrong.push(`${kind} ${w}x${h}: ${[a, b, c, d].map(Math.round)} in ${[e, f, g, k].map(Math.round)}`); } }
  }
  expect(wrong.join('\n')).toBe('');
});
test('however small a law makes them, a house and the healer have a bed and a fire', () => { for (const kind of ['house', 'healer']) { const r = room(kind, 3, 4, 1); expect(r.beds, kind).toHaveLength(1); expect(r.fire).toBeDefined(); } });
test("the baker's peel reaches the loaves in the oven", () => {
  for (const [w, h] of [[4, 3], [5, 4], [7, 5]] as const) { const { at, work } = room('bakery', w, h, 1).oven!, tip = tipOf('peel', true); expect(Math.hypot(at[0] - tip.out - work[0], at[1] - tip.up - work[1]), `${w}×${h}`).toBeLessThan(3); }
});
test('there is always somewhere to stand, in a room of any kind and size', () => {
  for (const kind of ['house', 'mill', 'bakery', 'workshop', 'inn', 'healer', 'school']) for (let w = 1; w <= 9; w++) for (let h = 1; h <= 7; h++) { const r = room(kind, w, h, 1); expect(r.spots.length, `${kind} ${w}×${h}`).toBeGreaterThan(0); for (const p of [...r.spots, r.maker(), r.work]) expect(p.every(Number.isFinite), `${kind} ${w}×${h}`).toBe(true); }
}, 20_000);
test('a new look takes no floor away: the stairs and the beds stay where they were', () => {
  for (const [w, h] of [[5, 3], [7, 5], [8, 6]] as const) { const r = room('inn', w, h, 1, undefined, true); expect(r.climb).toBeDefined(); expect(r.beds!.length).toBeGreaterThan(2); }
  expect(room('house', 5, 4, 1, 'farmer', true, false, 0, true, 2).climb).toBeDefined(); expect(room('house', 5, 4, 1, 'farmer', true, false, 0, true, 1).climb).toBeUndefined();
  const look = { shape: 'cottage', colour: '#884422', accent: '#88aa66' } as const; expect(building('house', 5, 4, 1, look, 'summer', 'farmer', true, 2).sprite.h).toBeGreaterThan(building('house', 5, 4, 1, look, 'summer', 'farmer', true, 1).sprite.h);
});
test('bedrolls lie where nothing else is, one gets to each of them, and all other ways stay open with every one taken', () => {
  for (const kind of ['inn', 'healer']) for (let w = 2; w <= 9; w++) for (let h = 2; h <= 7; h++) {
    const r = room(kind, w, h, 1), name = `${kind} ${w}×${h}`, f = new Floor({ base: r.base, floor: r.floor! }), way = [r.maker(), ...(r.climb ? [r.climb[0]!] : [])]; expect(r.beds?.length, name).toBeGreaterThan(0); expect(r.fire, name).toBeDefined(); expect(r.stores.flatMap(o => o.at).length, name).toBeGreaterThan(2);
    for (const p of way) expect(f.reaches(f.outside, p), name).toBe(true);
    const mats = r.mats!; f.lie(mats); expect(r.rolls).toHaveLength(mats.length); expect(r.besides).toHaveLength(mats.length);
    for (const p of [...way, ...r.besides!]) { expect(f.reaches(f.outside, p), `${name} with all lying`).toBe(true); expect(f.treads(f.way(f.outside, p, false, true)), name).toBe(false); }
    for (const [i, [a, b, c, d]] of mats.entries()) for (const [e, g, k, l] of [...r.floor!.taken, ...mats.slice(i + 1)]) expect(a < e + k && e < a + c && b < g + l && g < b + d, name).toBe(false);
  }
  for (const [kind, w, h, n] of [['inn', 5, 3, 1], ['inn', 8, 6, 6], ['healer', 4, 3, 1], ['healer', 7, 6, 6]] as const) expect(room(kind, w, h, 1).mats!.length, `${kind} ${w}×${h}`).toBeGreaterThanOrEqual(n);
}, 30_000);
test('no bedroll seems to lie on a table or a stool that stands in front of it', () => {
  for (const [kind, w, h] of [['inn', 5, 3], ['inn', 4, 5], ['inn', 7, 5], ['inn', 8, 6], ['healer', 4, 3], ['healer', 5, 4], ['healer', 7, 6]] as const) {
    // Whatever is so high hides the floor that far behind it.
    const r = room(kind, w, h, 1); for (const [a, b, c, d] of r.floor!.taken) for (const [x, y, p, q] of r.mats!) for (const k of c >= 20 ? [9, 18] : [9]) expect(x < a + c + k && x + p > a + k && y < b + d - k && y + q > b - k, `${kind} ${w}×${h}: ${[x, y]} behind ${[a, b, c, d]}`).toBe(false);
  }
});
test('with every bedroll taken there is still a place to stand that is on none of them', () => {
  for (const kind of ['inn', 'healer']) for (let w = 2; w <= 8; w++) for (let h = 2; h <= 6; h++) { const r = room(kind, w, h, 1); if (r.covers) expect(new Set(r.covers.flat()).size, `${kind} ${w}x${h}`).toBeLessThan(r.spots.length); }
});
