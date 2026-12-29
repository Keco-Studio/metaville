import { beastBy, distance, footprint, isWet, nearHouses, shelterOf, tile, watched } from '@metaville/sim';
import { own, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';

const NEAR = 2;
const turn = (from: Pos, to: Pos): Character['facing'] =>
  Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? (to.x < from.x ? 'left' : 'right') : to.y < from.y ? 'up' : 'down';
const resting = (c: Character): boolean => c.status === 'awake' && !c.lodged && (c.current ? c.current.phase === 'doing' && c.current.action.type === 'wait' && !c.current.action.shopId : c.plan.length === 0);

const beside = (s: WorldState, at: Pos): { place: Building | undefined; off: number } => {
  let place: Building | undefined, off = NEAR + 1;
  for (const id in s.buildings) { const d = distance(at, footprint(s.rules, s.buildings[id]!)); if (d < off) { place = s.buildings[id]!; off = d; } }
  return { place, off };
};
/** What a building is called by those who watch. */
export function called(s: WorldState, b: Building): string {
  const kind = b.kind === 'healer' ? "healer's house" : b.kind.replaceAll('_', ' ');
  if (b.site) return `where ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} is being built`;
  if (b.kind !== 'house' && b.kind !== 'hut') return `the ${kind}`;
  const owner = Object.values(s.characters).find(o => o.homeId === b.id);
  return owner ? `${owner.name}'s home` : `an empty ${kind}`;
}
/** What is where they are going: follows "walk" and "walking". Nothing where there is only grass. */
export function whereto(s: WorldState, c: Character, to: Pos): string {
  if (c.driver === 'human') return '';
  const beast = nearHouses(s, c.pos) ? undefined : beastBy(s, c.pos);
  if (beast && distance(to, tile(beast.pos)) > distance(c.pos, tile(beast.pos))) return ` away from a ${(own(s.rules.species, beast.species)?.name ?? 'beast').toLowerCase()}`;
  if ([[-1, 0], [1, 0], [0, 1], [0, -1]].some(([x, y]) => to.x + x! >= 0 && to.x + x! < s.width && s.terrain[(to.y + y!) * s.width + to.x + x!] === 'water')) return ' to the water';
  const { place } = beside(s, to);
  return !place ? '' : place.id === c.homeId ? ' home' : ` to ${called(s, place)}`;
}

/** What someone with nothing to do is looking at: only ever something that is really beside them. */
export function pastime(s: WorldState, c: Character): { doing: string; facing: Character['facing'] } | null {
  if (c.driver === 'human' || !resting(c) || isWet(s) || shelterOf(s, c)) return null;
  const master = watched(s, c); if (master) return { doing: `watching how ${master.name} works`, facing: turn(c.pos, master.pos) };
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
  const { place, off } = beside(s, c.pos); if (!place) return null;
  if (place.id === c.homeId) return { doing: 'resting outside their home', facing: c.facing };
  if (place.kind === 'house' || place.kind === 'hut') return { doing: `resting outside ${called(s, place)}`, facing: c.facing };
  const r = footprint(s.rules, place);
  if (place.kind === 'market' && off === 1) return { doing: 'looking over the market', facing: turn(c.pos, { x: Math.max(r.x, Math.min(c.pos.x, r.x + r.w - 1)), y: Math.max(r.y, Math.min(c.pos.y, r.y + r.h - 1)) }) };
  return { doing: `resting by ${called(s, place)}`, facing: c.facing };
}
