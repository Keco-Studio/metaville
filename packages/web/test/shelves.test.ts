import { expect, test } from 'vitest';
import { laidOut } from '../src/three/shelves';

test('one thing lies on the shelf for each there is, and none for what there is not', () => {
  const at = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [i, 0]),
    stores = [
      { items: ['bread', 'pie'], at: at(4) },
      { items: ['bread'], at: at(3) },
    ],
    n = (stock: { item: string; qty: number }[]) =>
      laidOut(stock, stores).reduce<Record<string, number>>((a, g) => ({ ...a, [g.item]: (a[g.item] ?? 0) + 1 }), {});
  expect(n([])).toEqual({});
  expect(n([{ item: 'bread', qty: 1 }])).toEqual({ bread: 1 });
  expect(n([{ item: 'bread', qty: 5 }])).toEqual({ bread: 5 });
  expect(n([{ item: 'bread', qty: 90 }])).toEqual({ bread: 7 });
  expect(
    n([
      { item: 'bread', qty: 9 },
      { item: 'pie', qty: 1 },
    ])
  ).toEqual({ bread: 6, pie: 1 });
  /* What nobody thought of lies where there is room, and is never out of sight. */ expect(
    n([{ item: 'tool', qty: 3 }])
  ).toEqual({ tool: 3 });
  expect(
    n([
      { item: 'bread', qty: 90 },
      { item: 'ore', qty: 5 },
    ])
  ).toEqual({ bread: 6, ore: 1 });
  const crate = [{ items: ['fish', 'meat', 'berries'], at: at(4) }];
  for (const [f, m, b] of [
    [3, 2, 1],
    [1, 2, 3],
    [9, 9, 1],
  ])
    expect(
      new Set(
        laidOut(
          [
            { item: 'fish', qty: f! },
            { item: 'meat', qty: m! },
            { item: 'berries', qty: b! },
          ],
          crate
        ).map((g) => g.item)
      ).size
    ).toBe(3);
});
