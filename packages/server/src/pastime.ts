import { distance, footprint, isWet, shelterOf, tile } from '@metaville/sim';
import { own, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';

const NEAR = 2;
const turn = (from: Pos, to: Pos): Character['facing'] =>
  Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? (to.x < from.x ? 'left' : 'right') : to.y < from.y ? 'up' : 'down';
const resting = (c: Character): boolean => c.status === 'awake' && !c.lodged && (c.current ? c.current.phase === 'doing' && c.current.action.type === 'wait' : c.plan.length === 0);

/** What someone with nothing to do is looking at: only ever something that is really beside them. */
export function pastime(s: WorldState, c: Character): { doing: string; facing: Character['facing'] } | null {
  if (c.driver === 'human' || !resting(c) || isWet(s) || shelterOf(s, c)) return null;
  let friend: Character | undefined, near = NEAR + 1;
  for (const id in s.characters) {
    const o = s.characters[id]!, d = distance(c.pos, tile(o.pos));
    if (d > 0 && d < near && resting(o) && !shelterOf(s, o)) { friend = o; near = d; }
  }
  if (friend) return { doing: `standing with ${friend.name}`, facing: turn(c.pos, friend.pos) };
  for (const id in s.creatures) {
    const a = s.creatures[id]!, d = distance(c.pos, tile(a.pos));
    if (d > 0 && d <= NEAR) return { doing: `watching a ${(own(s.rules.species, a.species)?.name ?? 'creature').toLowerCase()}`, facing: turn(c.pos, a.pos) };
  }
  for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1]] as const) {
    const to = { x: c.pos.x + x, y: c.pos.y + y };
    if (to.x >= 0 && to.x < s.width && s.terrain[to.y * s.width + to.x] === 'water') return { doing: 'watching the water', facing: turn(c.pos, to) };
  }
  let place: Building | undefined, off = NEAR + 1;
  for (const id in s.buildings) { const d = distance(c.pos, footprint(s.rules, s.buildings[id]!)); if (d < off) { place = s.buildings[id]!; off = d; } }
  if (!place) return null;
  if (place.id === c.homeId) return { doing: 'resting outside their home', facing: c.facing };
  if (place.kind === 'house') {
    const owner = Object.values(s.characters).find(o => o.homeId === place.id);
    return { doing: owner ? `resting outside ${owner.name}'s home` : 'resting outside an empty house', facing: c.facing };
  }
  const r = footprint(s.rules, place);
  if (place.kind === 'market' && off === 1) return { doing: 'looking over the market', facing: turn(c.pos, { x: Math.max(r.x, Math.min(c.pos.x, r.x + r.w - 1)), y: Math.max(r.y, Math.min(c.pos.y, r.y + r.h - 1)) }) };
  return { doing: `resting by the ${place.kind === 'healer' ? "healer's house" : place.kind.replaceAll('_', ' ')}`, facing: c.facing };
}
