import { expect, test } from 'vitest';
import { onTheWay } from '../src/climb';
import { building } from '../src/art/buildings';
import { room } from '../src/art/rooms';

test('somebody goes along the whole way at an even pace and looks where they go', () => {
  const way = [[0, 0], [10, 0], [10, 30], [0, 30]] as const;
  expect(onTheWay(way, 0)).toEqual({ x: 0, y: 0, left: false }); expect(onTheWay(way, 0.2)).toEqual({ x: 10, y: 0, left: false }); expect(onTheWay(way, 0.5)).toEqual({ x: 10, y: 15, left: false });
  expect(onTheWay(way, 1)).toEqual({ x: 0, y: 30, left: true }); expect(onTheWay(way, 7)).toEqual({ x: 0, y: 30, left: true }); expect(onTheWay([[4, 5], [4, 5]], 0.5)).toEqual({ x: 4, y: 5, left: false });
});
test('where there is an upper floor, the way to every bed goes up the stairs', () => {
  for (const [kind, w, h] of [['house', 5, 4], ['inn', 5, 3], ['inn', 7, 5]] as const) {
    const r = ['fisher', 'farmer', 'baker', 'healer', 'carpenter', 'miller', 'woodcutter'].flatMap(trade => [1, 2, 3, 4, 5, 6].map(seed => room(kind, w, h, seed, trade))).find(x => x.climb)!, [foot, , top, last] = r.climb!; expect(r.sprite.on(foot![0], foot![1]), kind).toBe(true); expect(foot![1] - top![1]).toBeGreaterThan(50);
    expect(r.beds!.length, kind).toBeGreaterThan(kind === 'inn' ? 2 : 0); for (const [i, b] of r.beds!.entries()) { expect(b[1]).toBeLessThan(foot![1] - 30); expect(b[0]).toBeGreaterThan(top![0]); for (const o of r.beds!.slice(i + 1)) expect(Math.hypot(o[0] - b[0], o[1] - b[1])).toBeGreaterThan(18); } expect(last![0]).toBeGreaterThan(top![0]);
  }
  expect(room('healer', 6, 4, 1).beds).toHaveLength(2);
}, 20_000);
test('goods lie in the crates of a market, each pile from the front to the back, and the posts stand before them', () => {
  for (const [w, h] of [[4, 2], [6, 3], [8, 4]] as const) {
    const m = building('market', w, h, 1), all = m.slots!.flat(); for (const [x, y] of all) { expect(m.sprite.on(x, y), `${w}x${h}`).toBe(true); expect(y).toBeLessThan(m.sprite.h); }
    for (const pile of m.slots!) { expect(pile).toHaveLength(3); expect(pile[0]![1]).toBeGreaterThan(pile[1]![1]); expect(pile[1]![1]).toBeGreaterThan(pile[2]![1]); }
    expect(m.before!.w).toBe(m.sprite.w); let on = 0; for (let i = 3; i < m.before!.d.length; i += 4) if (m.before!.d[i]) on++; expect(on).toBeGreaterThan(200); expect(on).toBeLessThan(m.sprite.w * m.sprite.h * 0.6);
  }
});
