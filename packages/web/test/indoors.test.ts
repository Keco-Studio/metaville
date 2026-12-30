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
