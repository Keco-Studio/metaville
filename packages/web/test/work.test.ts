import { expect, test } from 'vitest';
import { aimAt, bowAt, busyWith, outfit, person, tipOf, toolFor, type Tool } from '../src/art/people';
import { onStump, room } from '../src/art/rooms';
import { building } from '../src/art/buildings';
import { site } from '../src/art/sites';
import { P } from '../src/art/pixels';

test('each job is done with the tool for it', () => {
  const of = (doing: string): Tool | null => busyWith(doing);
  expect(['digging over their plot', 'digging a garden', 'digging up wild flowers', 'planting flowers by their home', 'watering the flowers by their home', 'tending their garden', 'sowing grain'].map(of)).toEqual(['spade', 'spade', 'spade', 'trowel', 'can', 'hoe', 'hands']);
  expect([toolFor('plank', 1), toolFor('plank', 2), toolFor('tool', 0), toolFor('meal', 1), toolFor('bread', 0), toolFor('bread', 2), toolFor('flour', 1)]).toEqual(['saw', 'hands', 'hammer', 'spoon', 'hands', 'peel', 'hands']);
});
test('what works the ground comes down to the ground, and what works at a bench stays above it', () => {
  for (const tool of ['spade', 'hoe', 'trowel'] as const) { const t = tipOf(tool); expect(Math.abs(t.up), tool).toBeLessThan(6); expect(t.out, tool).toBeGreaterThan(8); }
  for (const tool of ['hammer', 'saw', 'spoon', 'peel', 'hands'] as const) { const t = tipOf(tool, true); expect(t.up, tool).toBeGreaterThan(14); expect(t.up, tool).toBeLessThan(33); }
});
test('the tip is where the tool is drawn', () => {
  const o = outfit({ id: 'c1', name: 'Fenn', job: 'carpenter', look: { hair: '#a34e2b', shirt: '#c45d8a' } } as Parameters<typeof outfit>[0]);
  for (const [tool, bench] of [['spade', false], ['hoe', false], ['trowel', false], ['hammer', false], ['hammer', true], ['saw', true], ['spoon', true], ['peel', true]] as const) {
    const s = person(o, 'side', { kind: 'work', frame: 2, tool, ...(bench ? { bench } : {}) }), t = tipOf(tool, bench), x = 44 + t.out * 1.5, y = 81 - t.up * 1.5; let near = Infinity;
    for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (s.on(i, j)) near = Math.min(near, Math.hypot(i - x, j - y));
    expect(near, `${tool} ${bench}`).toBeLessThan(4);
  }
});
test('whoever makes something stands on the floor at the end of the table, within reach of it', () => {
  for (const [kind, w, h, item] of [['workshop', 4, 3, 'tool'], ['workshop', 6, 4, 'plank'], ['inn', 5, 3, 'meal'], ['inn', 7, 5, 'meal'], ['bakery', 4, 3, 'bread'], ['bakery', 5, 4, 'pie'], ['healer', 4, 3, 'medicine'], ['healer', 6, 4, 'medicine'], ['mill', 4, 3, 'flour'], ['mill', 5, 5, 'flour'], ['house', 4, 3, 'meal'], ['house', 5, 4, 'meal']] as const)
    for (const part of [0, 1, 2] as const) { const r = room(kind, w, h, 1), [x, y] = r.maker(), { out, up } = tipOf(toolFor(item, part), true); expect(Math.abs(x - out - r.work[0]), `${kind} ${w}x${h} ${item} ${part}: across`).toBeLessThan(17); expect(r.work[1] - (y - up), `${kind} ${w}x${h} ${item} ${part}: above`).toBeGreaterThan(-1); expect(r.work[1] - (y - up)).toBeLessThan(18); expect(r.sprite.on(x, y - 1) && r.sprite.on(x - 5, y) && r.sprite.on(x + 5, y), `${kind} ${w}x${h} ${item} ${part} at ${x},${y}`).toBe(true); expect(x).toBeGreaterThan(r.work[0]); }
});
test('a building and a building site have a wall to work at', () => {
  for (const p of [building('house', 5, 4, 1), building('market', 6, 3, 1), site('house', 5, 4, 2, 1, { stone: true, wood: true }), site('hut', 4, 3, 1, 1, { stone: false, wood: false }), building('hut', 4, 3, 1)]) { expect(p.wall!.to[0]).toBeGreaterThan(p.wall!.from[0]); expect(p.wall!.to[1]).toBeLessThan(p.wall!.from[1]); }
});
test('a bow points where the beast is, up and down as well', () => { expect([aimAt(50, 0), aimAt(0, -50), aimAt(-9, 50), aimAt(40, -40)]).toEqual([0, -6, 6, -3]); });
test('the hammer comes down on the middle of the hot iron, from above', () => {
  // The iron lies 3 to the right of the middle of the picture and 13 above the board, and the head of the hammer is some 5 high.
  for (const [w, h] of [[4, 3], [5, 3], [6, 4]] as const) { const r = room('workshop', w, h, 1), [x, y] = r.maker(), { out, up } = tipOf('hammer', true); expect(Math.abs(x - out - (r.work[0] + 2)), `${w}x${h}`).toBeLessThan(3); const above = r.work[1] - 13 - (y - up); expect(above, `${w}x${h}`).toBeGreaterThan(-1); expect(above, `${w}x${h}`).toBeLessThan(5); }
});
test('a bow that points up or down is held out clear of the hat', () => {
  expect(bowAt(0).out).toBeCloseTo(tipOf('bow').out); expect(bowAt(6).out).toBeGreaterThan(13); expect(bowAt(-6).out).toBe(bowAt(6).out);
});
test('out of doors too the saw and the hammer meet what they work on, not the air above it', () => {
  // The piece stands 4 below their feet, 44 high, with its middle 20 before them; they are turned to the left, as at a bench.
  for (const [item, tool] of [['plank', 'saw'], ['tool', 'hammer']] as const) for (const part of [0, 1] as const) { const s = onStump(item, part), { out, up } = tipOf(tool, true), x = 18 + 20 - out, y = 44 - 4 - up; let gap = 99; for (let j = 0; j < 44; j++) for (let i = -2; i <= 2; i++) if (s.on(Math.round(x) + i, j)) gap = Math.min(gap, Math.abs(j - y)); expect(gap, `${item} ${part}: ${tool} at ${x.toFixed(1)},${y.toFixed(1)}`).toBeLessThan(4); }
});
test('in every picture of the stroke the saw is in the wood, and never in what holds it up', () => {
  const o = outfit({ id: 'c1', name: 'Fenn', job: 'carpenter', look: { hair: '#a34e2b', shirt: '#c45d8a' } } as Parameters<typeof outfit>[0]), iron = P.iron.map(c => [...c].slice(0, 3).join());
  const at = (s: { d: ArrayLike<number>; w: number }, i: number, j: number): string => Array.from({ length: 3 }, (_, k) => s.d[(j * s.w + i) * 4 + k]).join();
  // Out of doors the piece is 36 by 44 with its middle 20 before them and its foot 4 below theirs. On the bench it is 26 high, and lies as far off as the room says.
  const shop = room('workshop', 5, 3, 1), [mx, my] = shop.maker();
  for (const part of [0, 1] as const) for (const [name, far, foot] of [['outside', 20, 44 - 4], ['at the bench', mx - shop.work[0], 23 + my - shop.work[1]]] as const) for (const frame of [0, 1, 2, 3]) {
    const s = person(o, 'side', { kind: 'work', frame, tool: 'saw', bench: true }); let wood = 0, below = 0;
    for (let j = 0; j < s.h; j++) for (let i = 62; i < s.w; i++) if (s.on(i, j) && iron.includes(at(s, i, j))) { const x = Math.round(18 + far - (i - 44) / 1.5), y = Math.round(foot - (81 - j) / 1.5); if (x >= 3 && x < 34 && y >= 15 && y < 23) wood++; if (y >= 23) below++; }
    expect(wood, `${name} ${part} ${frame}`).toBeGreaterThan(8); expect(below, `${name} ${part} ${frame}`).toBe(0);
  }
});
