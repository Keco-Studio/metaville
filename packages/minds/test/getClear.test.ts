import { expect, test } from 'vitest';
import type { Character, WorldState } from '@metaville/shared';
import { applyTick, createWorld, distance, isWalkable, nearHouses, pathTo, tile } from '@metaville/sim';
import { observe } from '../src/index';

const empty = { days: [], notes: [], recent: [] };
/** Somebody out in the hills with a beast two tiles off. */
function stalked(seed: number, job = 'miner'): { s: WorldState; me: Character } {
  const s = createWorld(seed, 11, 'wild'), me = Object.values(s.characters).find(c => c.job === job)!, hut = s.buildings[me.homeId!]!;
  const out: { x: number; y: number }[] = []; for (let y = 2; y < s.height - 2; y++) for (let x = 2; x < s.width - 2; x++) if (isWalkable(s, { x, y }) && isWalkable(s, { x: x + 2, y }) && !nearHouses(s, { x, y }) && distance({ x, y }, tile(hut.pos)) > 9 && pathTo(s, hut.pos, tile({ x, y }), 0)) out.push({ x, y });
  me.pos = out[Math.floor(out.length / 2)]!; for (const id in s.creatures) delete s.creatures[id];
  s.creatures.a900 = { id: 'a900', species: 'cragcat', pos: { x: me.pos.x + 2, y: me.pos.y }, ownerId: null }; return { s, me };
}
const offered = (text: string): { x: number; y: number } | null => { const m = /Beasts never come near a building\. To be safe from it, go first: (\{.*?\}\})/.exec(text); return m ? (JSON.parse(m[1]!) as { to: { x: number; y: number } }).to : null; };

// Oren, Tobin, Petra and Mira each saw the beast, went off "to get clear" to a spot in the same hills, and were wounded there.
test('whoever is close to a beast is told where it cannot follow, and is safe there', () => {
  for (const seed of [1, 3, 7]) {
    const { s, me } = stalked(seed), to = offered(observe(s, me.id, empty)); expect(to).not.toBeNull(); expect(nearHouses(s, to!)).toBe(true); expect(pathTo(s, me.pos, tile(to!), 0)).not.toBeNull();
    me.pos = { ...to! }; for (const c of Object.values(s.characters)) c.driver = 'human'; expect(offered(observe(s, me.id, empty))).toBeNull();
    for (let i = 0; i < 6000; i++) applyTick(s, []); expect(me.hurtUntil).toBeUndefined();
  }
});
test('nobody is sent away without a beast near, and a sound hunter is left to hunt', () => {
  const { s, me } = stalked(7); s.creatures.a900!.pos = { x: me.pos.x, y: me.pos.y > 30 ? me.pos.y - 12 : me.pos.y + 12 }; expect(offered(observe(s, me.id, empty))).toBeNull();
  const h = stalked(7, 'hunter'); expect(offered(observe(h.s, h.me.id, empty))).toBeNull(); h.me.hurtUntil = h.s.tick + 9000; expect(offered(observe(h.s, h.me.id, empty))).not.toBeNull();
});

// Isolde was sent past the very beast she was to get away from, with a safe place just as near the other way.
test('the way to safety does not lead past the beast', () => {
  let near = 0, clean = 0;
  for (const seed of [5, 12, 26]) {
    const s = createWorld(seed, 11, 'wild'), me = Object.values(s.characters).find(c => c.job === 'miner')!; for (const c of Object.values(s.characters)) c.driver = 'human'; while (s.tick < 18240) applyTick(s, []);
    const from = seed === 5 ? { x: 7, y: 36 } : null, spots = from ? [from] : Object.values(s.creatures).filter(a => a.ownerId === null && s.rules.species[a.species]!.fierce).flatMap(a => [[4, 0], [-4, 0], [0, 4], [0, -4], [3, 1], [-3, -1]].map(([x, y]) => ({ x: a.pos.x + x!, y: a.pos.y + y! }))).filter(p => isWalkable(s, p) && !nearHouses(s, p)).slice(0, 12);
    for (const p of spots) {
      const w = structuredClone(s), c = w.characters[me.id]!; c.pos = { ...p }; const to = offered(observe(w, c.id, empty)); if (!to) continue; near++;
      const path = pathTo(w, p, tile(to), 0)!, out = path.findIndex(q => nearHouses(w, q)), beasts = Object.values(w.creatures).filter(a => a.ownerId === null && w.rules.species[a.species]!.fierce), close = (q: { x: number; y: number }): number => Math.min(...beasts.map(a => Math.abs(a.pos.x - q.x) + Math.abs(a.pos.y - q.y)));
      // From some places every way leads past one.
      const ways: { x: number; y: number }[][] = []; for (let y = 0; y < w.height; y += 2) for (let x = 0; x < w.width; x += 2) if (isWalkable(w, { x, y }) && nearHouses(w, { x, y })) { const way = pathTo(w, p, tile({ x, y }), 0); if (way) ways.push(way.slice(0, way.findIndex(q => nearHouses(w, q)))); }
      if (ways.some(way => way.every(q => close(q) > 2))) expect(path.slice(0, out).filter(q => close(q) <= 2), `${seed} ${JSON.stringify(p)}`).toEqual([]); if (path.slice(0, out).every(q => close(q) > 2)) clean++;
      if (from) { applyTick(w, [{ kind: 'plan', characterId: c.id, actions: [{ type: 'move', to }] }]); for (let i = 0; i < 300 && !nearHouses(w, c.pos); i++) applyTick(w, []); expect([nearHouses(w, c.pos), c.hurtUntil]).toEqual([true, undefined]); }
    }
  }
  expect(near).toBeGreaterThan(5); expect(clean).toBeGreaterThan(5);
});
