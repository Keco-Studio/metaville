import type { WorldState } from '@metaville/shared';
import { beforeAll, expect, test } from 'vitest';
import { applyTick, audit, bringUpToDate, createWorld, deserialize, distance, footprint, isWalkable, pathTo, serialize } from '../src/index';
import { ROOMS } from '../src/roomier';

/** A wild town of before the larger buildings, after some days. */
function before(seed: number, days: number): WorldState {
  const s = createWorld(seed, 11, 'wild'); delete s.roomier; for (const [kind, { was: [w, h] }] of Object.entries(ROOMS)) Object.assign(s.rules.buildings[kind]!, { w, h });
  for (let i = 0; i < 72_000 * days; i++) applyTick(s, []); return s;
}
const saved: string[] = [], again = (n: number): WorldState => deserialize(saved[n]!);
beforeAll(() => { for (const seed of [1, 4, 6]) saved.push(serialize(before(seed, 5))); }, 90_000);

test('what stands in an older town grows where there is room for it, and never onto anything', () => {
  let grown = 0;
  for (const n of saved.keys()) {
    const s = again(n), was = new Map(Object.values(s.buildings).map(b => [b.id, footprint(s.rules, b)])), kept = audit(s), doors = Object.values(s.buildings).filter(b => b.kind !== 'hut' && !b.site).map(b => b.id), from = Object.values(s.characters)[0]!.pos;
    const reached = doors.filter(id => pathTo(s, from, was.get(id)!, 1) !== null); bringUpToDate(s); expect(audit(s)).toEqual(kept);
    const now = Object.values(s.buildings).map(b => ({ b, r: footprint(s.rules, b) }));
    for (const { b, r } of now) {
      const o = was.get(b.id)!; if (r.w > o.w) { grown++; expect([r.w, r.h]).toEqual(ROOMS[b.kind]!.now); expect(b.site).toBeUndefined(); } else expect(r).toEqual(o);
      // It still covers all the ground that it covered.
      expect(r.x <= o.x && r.y <= o.y && r.x + r.w >= o.x + o.w && r.y + r.h >= o.y + o.h).toBe(true);
      if (r.w > o.w) for (const x of [...Object.values(s.characters), ...Object.values(s.nodes), ...Object.values(s.piles), ...Object.values(s.creatures)]) expect(distance(x.pos, r)).toBeGreaterThan(0);
      for (const { b: p, r: q } of now) if (p !== b) expect(r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h, `${b.id} ${p.id}`).toBe(false);
      expect(isWalkable(s, { x: r.x, y: r.y })).toBe(false);
    }
    for (const id of reached) expect(pathTo(s, from, footprint(s.rules, s.buildings[id]!), 1), id).not.toBeNull();
    // Once is enough, and the town lives on.
    const one = serialize(s); bringUpToDate(s); expect(serialize(s)).toBe(one); for (let i = 0; i < 20_000; i++) applyTick(s, []); expect(audit(s)).toEqual(kept);
  }
  expect(grown).toBeGreaterThan(3);
});
test('a town that is only replayed keeps its sizes, and so does what a law has given another size', () => {
  const s = again(0), boxes = (): string => JSON.stringify(Object.values(s.buildings).map(b => footprint(s.rules, b))), was = boxes(); for (let i = 0; i < 10; i++) applyTick(s, []); expect(boxes()).toBe(was);
  Object.assign(s.rules.buildings.house!, { w: 4, h: 4 }); s.ruleVersion++; bringUpToDate(s, new Set(['house'])); expect(s.rules.buildings.house).toMatchObject({ w: 4, h: 4 }); expect(s.rules.buildings.inn).toMatchObject({ w: 8, h: 6 });
  const settled = createWorld(1, 11, 'settled'); const sizes = JSON.stringify(settled.rules.buildings); delete settled.roomier; bringUpToDate(settled); expect(JSON.stringify(settled.rules.buildings)).toBe(sizes);
});
