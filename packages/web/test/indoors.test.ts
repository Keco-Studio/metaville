import { expect, test } from 'vitest';
import { room } from '../src/art/rooms';
import { Floor, Indoors, type Goal, type Stand } from '../src/indoors';

const ROOMS = [['inn', 5, 3], ['inn', 7, 5], ['house', 4, 3], ['house', 5, 4], ['bakery', 4, 3], ['workshop', 5, 3], ['workshop', 6, 4], ['healer', 4, 3], ['mill', 4, 3]] as const;
const trades = ['farmer', 'miller', 'baker', 'fisher', 'woodcutter', 'miner', 'carpenter', 'cook', 'healer', 'forager', 'hunter'];
const all = ROOMS.flatMap(([kind, w, h]) => (kind === 'house' ? trades : [undefined]).map(t => ({ name: `${kind} ${w}x${h} ${t ?? ''}`, r: room(kind, w, h, 1, t, false, false, 5) })));
type R = (typeof all)[number]['r'];
const bedOf = (r: R, i: number): Goal => ({ at: r.beds![i]!, ...(r.climb ? { up: true as const } : {}), aisle: r.aisles?.[i] });
/** Everything they do until they are there, a picture every 30 ms. */
function walk(who: Indoors, goal: Goal, from = 0): { at: number; s: Stand }[] { const out: { at: number; s: Stand }[] = []; for (let t = from; t < from + 20_000; t += 30) { const s = who.step(t, goal); out.push({ at: t, s }); if (!s.walks) return out; } throw new Error('never got there'); }

test('whoever comes in does so by the door, and goes round what stands there', () => {
  for (const { name, r } of all) {
    const f = new Floor({ base: r.base, floor: r.floor! }), { W, D, taken } = r.floor!, places: [string, readonly [number, number]][] = [['maker', r.maker()], ...r.spots.slice(1).map((p, i) => [`spot ${i}`, p] as [string, [number, number]]), ...(r.seats ?? []).map((p, i) => [`seat ${i}`, p] as [string, [number, number]]), ...(r.climb ? [['stairs', r.climb[0]!] as [string, [number, number]]] : [])];
    for (const start of [f.outside, f.seen(-20, D * 0.4), f.seen(W * 0.9, D + 20), f.seen(W + 25, D * 0.3), f.seen(W * 0.4, -25)]) for (const [what, p] of places) {
      let was: [number, number] | null = null, through = 0;
      for (const { s } of walk(Indoors.at(r, { at: p }, start), { at: p })) {
        const [x, y] = f.on([s.x, s.y]), inside = x > 0 && x < W && y > 0 && y < D;
        if (was) { const before = was[0] > 0 && was[0] < W && was[1] > 0 && was[1] < D; if (!before && inside) { expect(Math.abs(x - W / 2), `${name}: ${what} not by the door but at ${x.toFixed()},${y.toFixed()}`).toBeLessThan(16); expect(y).toBeGreaterThan(D - 10); } }
        // The last step may take them close to what they are at.
        if (inside && Math.hypot(s.x - p[0], s.y - p[1]) > 12 && taken.some(([a, b, w, d]) => x > a + 1 && x < a + w - 1 && y > b + 1 && y < b + d - 1)) through++;
        was = [x, y];
      }
      expect(through, `${name}: through the furniture to ${what}`).toBe(0);
    }
  }
});
test('to bed and out again they take every step of the stairs, however soon they are called', () => {
  for (const { name, r } of all.filter(x => x.r.climb)) for (const i of r.beds!.keys()) {
    const f = new Floor({ base: r.base, floor: r.floor! }), who = Indoors.at(r, bedOf(r, i), f.outside), up = walk(who, bedOf(r, i)), end = up.at(-1)!, near = (path: typeof up, p: readonly [number, number]): boolean => path.some(({ s }) => Math.hypot(s.x - p[0], s.y - p[1]) < 4);
    for (const c of r.climb!) expect(near(up, c), `${name} up to bed ${i}`).toBe(true); expect(end.s).toMatchObject({ x: r.beds![i]![0], y: r.beds![i]![1], up: true, walks: false });
    const down = walk(who, who.exit, end.at + 30); for (const c of r.climb!) expect(near(down, c), `${name} down from bed ${i}`).toBe(true); expect(Math.hypot(down.at(-1)!.s.x - f.outside[0], down.at(-1)!.s.y - f.outside[1])).toBeLessThan(2);
    // No picture is far from the one before.
    for (const path of [up, down]) for (const [k, { s }] of path.entries()) if (k) expect(Math.hypot(s.x - path[k - 1]!.s.x, s.y - path[k - 1]!.s.y), `${name}: a leap`).toBeLessThan(8);
    // Woken half way up, they first come to the top, and nobody flies.
    const half = Indoors.at(r, bedOf(r, i), f.outside); let last: Stand | null = null, t = 0; for (; t < (up.length * 30) * 0.7; t += 30) last = half.step(t, bedOf(r, i)); for (; ; t += 30) { const s = half.step(t, half.exit); expect(Math.hypot(s.x - last!.x, s.y - last!.y)).toBeLessThan(8); last = s; if (!s.walks) break; }
  }
});
test('a way goes on while nobody looks, and what changed meanwhile has happened', () => {
  const r = room('inn', 5, 3, 1), f = new Floor({ base: r.base, floor: r.floor! }), steady = walk(Indoors.at(r, bedOf(r, 1), f.outside), bedOf(r, 1)), ms = steady.at(-1)!.at;
  const away = Indoors.at(r, bedOf(r, 1), f.outside); away.step(0, bedOf(r, 1)); away.step(600, bedOf(r, 1)); const back = away.step(2400, bedOf(r, 1)), then = steady.find(p => p.at === 2400)!.s; expect(Math.hypot(back.x - then.x, back.y - then.y)).toBeLessThan(2); expect(away.step(ms + 5000, bedOf(r, 1)).walks).toBe(false);
  const other = Indoors.at(r, bedOf(r, 0)); other.step(0, bedOf(r, 0)); expect(other.step(9000, bedOf(r, 1))).toMatchObject({ x: r.beds![1]![0], walks: false }); expect(Indoors.at(r, bedOf(r, 0)).step(0, bedOf(r, 0))).toMatchObject({ walks: false, up: true });
  // Whoever wants no movement sees none.
  expect(Indoors.at(r, bedOf(r, 1), f.outside).step(0, bedOf(r, 1), true)).toMatchObject({ walks: false, up: true });
});
test('to a bed on the ground floor, a sickbed or the straw of a hut they go by the door too, and never through a wall', () => {
  const rooms = [...all.filter(x => !x.r.climb && x.r.beds?.length), ...[[6, 4], [4, 4], [5, 3]].map(([w, h]) => ({ name: `healer ${w}x${h}`, r: room('healer', w!, h!, 1) })), ...[1, 2, 5, 9].flatMap(seed => [[4, 3], [3, 3]].map(([w, h]) => ({ name: `hut ${w}x${h} ${seed}`, r: room('hut', w!, h!, seed) })))]; expect(rooms.length).toBeGreaterThan(15);
  for (const { name, r } of rooms) for (const i of r.beds!.keys()) {
    const { W, D, end } = r.floor!, f = new Floor({ base: r.base, floor: r.floor! }), bed = bedOf(r, i), who = Indoors.at(r, bed, f.outside), up = walk(who, bed), down = walk(who, who.exit, up.at(-1)!.at + 30);
    expect(up.at(-1)!.s).toMatchObject({ x: bed.at[0], y: bed.at[1] }); expect(up.some(p => p.s.hidden) || down.some(p => p.s.hidden), `${name}: behind the house`).toBe(false);
    for (const { s } of [...up, ...down]) {
      // The pillow lies above the floor, so the last bit of the way to it does not count.
      if (Math.hypot(s.x - bed.at[0], s.y - bed.at[1]) < 48) continue; const [x, y] = f.on([s.x, s.y]);
      const door = end ? Math.abs(y - D / 2) < 16 && x < 9 : Math.abs(x - W / 2) < 16 && y > D - 10; expect(door || (x > 0 && x < W && y > 0 && y < D), `${name}: bed ${i} by way of ${x.toFixed()},${y.toFixed()} of ${W}x${D}`).toBe(true);
    }
  }
});
test('nobody walks over a pillow: they stop beside the bed, lie down, and get up beside it again', () => {
  for (const { name, r } of all.filter(x => x.r.beds?.length)) for (const i of r.beds!.keys()) {
    const bed: Goal = { ...bedOf(r, i), bed: true }, f = new Floor({ base: r.base, floor: r.floor! }), who = Indoors.at(r, bed, f.outside), up = walk(who, bed), down = walk(who, who.exit, up.at(-1)!.at + 30);
    expect(up.at(-1)!.s, name).toMatchObject({ x: bed.at[0], y: bed.at[1], walks: false }); for (const { s } of [...up.slice(0, -1), ...down]) expect(Math.hypot(s.x - bed.at[0], s.y - bed.at[1]), `${name} bed ${i}`).toBeGreaterThan(12);
  }
});
test('who is in a house while a floor is added goes on from there and up the new stairs', () => {
  const one = room('house', 5, 4, 3, 'farmer', false, false, 2, true, 1), two = room('house', 5, 4, 3, 'farmer', false, false, 2, true, 2), f = new Floor({ base: one.base, floor: one.floor! }), g = new Floor({ base: two.base, floor: two.floor! }), a: Goal = { at: one.beds![0]!, bed: true }, b: Goal = { at: two.beds![0]!, bed: true, up: true };
  const who = Indoors.at(one, a, f.outside); let s = who.step(0, a); for (let t = 0; t < 600; t += 30) s = who.step(t, a); expect(who.isIn(two)).toBe(false); expect(who.isIn({ ...one })).toBe(true);
  const [x, y] = f.on([s.x, s.y]), here = g.seen(x, y), then = Indoors.again(two, b, here), way = walk(then, b, 600); expect(Math.hypot(way[0]!.s.x - here[0], way[0]!.s.y - here[1])).toBeLessThan(5); for (const c of two.climb!) expect(way.some(p => Math.hypot(p.s.x - c[0], p.s.y - c[1]) < 6)).toBe(true);
});
test('whoever comes from the far side of a pond goes round it to the door', () => {
  const r = room('house', 5, 4, 3, 'farmer'), f = new Floor({ base: r.base, floor: r.floor! }), corner: [number, number] = [f.outside[0] - 80, f.outside[1] + 60], start: [number, number] = [f.outside[0], f.outside[1] + 90], goal: Goal = { at: r.maker() };
  const way = walk(Indoors.at(r, goal, start, (_, door) => [corner, door]), goal); expect(way.some(p => Math.hypot(p.s.x - corner[0], p.s.y - corner[1]) < 6)).toBe(true); expect(way.at(-1)!.s).toMatchObject({ x: goal.at[0], y: goal.at[1] });
});
test('a place that is nowhere does not stop the town', () => { const r = room('inn', 5, 3, 1); expect(Indoors.at(r, { at: [NaN, 5] }).step(0, { at: [NaN, 5] })).toMatchObject({ walks: false }); });
test('at home too they walk along the upper floor to the side of the bed, and back from there', () => {
  for (const [w, h] of [[4, 3], [5, 4], [6, 5]] as const) for (const t of trades) { const r = room('house', w, h, 1, t, false, false, 5, true, 2), f = new Floor({ base: r.base, floor: r.floor! }), g: Goal = { at: r.bed!, bed: true, up: true, aisle: r.aisles?.[0] }; if (!r.climb) continue;
    const who = Indoors.at(r, g, f.outside), up = walk(who, g), down = walk(who, who.exit, up.at(-1)!.at + 30), all = [...up, ...down]; for (const [k, { s }] of all.entries()) if (k) expect(Math.hypot(s.x - all[k - 1]!.s.x, s.y - all[k - 1]!.s.y), `${t} ${w}x${h}`).toBeLessThan(40);
    expect(up.some(({ s }) => s.walks && Math.hypot(s.x - r.aisles![0]![0], s.y - r.aisles![0]![1]) < 4)).toBe(true); }
});
test('whoever lies down on the floor is walked round, also by those who are on their way already', () => {
  const r = room('inn', 8, 6, 1), f = new Floor({ base: r.base, floor: r.floor! }); let turned = 0;
  for (const [k, p] of r.spots.entries()) for (const [i, mat] of r.mats!.entries()) {
    f.lie([]); const straight = f.way(f.outside, p, false, true); f.lie([mat]); if (r.covers![i]!.includes(k) || !f.treads(straight)) continue;
    turned++; const who = Indoors.at(r, { at: p }, f.outside); let was: Stand | null = null; for (let t = 0; t < 20_000; t += 30) { if (t >= 90) who.lie([mat], t); const s = who.step(t, { at: p }); if (was) expect(Math.hypot(s.x - was.x, s.y - was.y)).toBeLessThan(8); was = s; expect(f.treads([[s.x, s.y]])).toBe(false); if (!s.walks) break; } expect(was).toMatchObject({ x: p[0], y: p[1], walks: false }); }
  expect(turned).toBeGreaterThan(0);
});
test('whoever changes their mind on the way round a pond stays on dry land', () => {
  const r = room('house', 5, 4, 3, 'farmer'), f = new Floor({ base: r.base, floor: r.floor! }), corner: [number, number] = [f.outside[0] - 80, f.outside[1] + 60], start: [number, number] = [f.outside[0], f.outside[1] + 90], goal: Goal = { at: r.maker() }, who = Indoors.at(r, goal, start, (_, door) => [corner, door]);
  for (let t = 0; t < 400; t += 30) who.step(t, goal); const back = walk(who, who.exit, 420); expect(back.some(p => Math.hypot(p.s.x - corner[0], p.s.y - corner[1]) < 6)).toBe(true); expect(back.at(-1)!.s).toMatchObject({ x: f.outside[0], y: f.outside[1] });
});
