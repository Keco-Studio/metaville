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
