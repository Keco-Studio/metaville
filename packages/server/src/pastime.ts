import { bowling, mates, beastBy, distance, fieldRect, footprint, inBed, isWet, nearHouses, playing, shelterOf, sightAt, tile, watched, outAtWork, workmate } from '@metaville/sim';
import { own, type Building, type Character, type Pos, type ResourceNode, type WorldState } from '@metaville/shared';

const NEAR = 2, /** From here on a field is cut. */ RIPE = 4;
const turn = (from: Pos, to: Pos): Character['facing'] =>
  Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? (to.x < from.x ? 'left' : 'right') : to.y < from.y ? 'up' : 'down';
const resting = (c: Character): boolean => c.status === 'awake' && !c.lodged && (c.current ? c.current.phase === 'doing' && c.current.action.type === 'wait' && !c.current.action.shopId && !c.current.action.flute && !c.current.action.skittles : c.plan.length === 0 || (c.plan[0]!.type === 'wait' && !('shopId' in c.plan[0]!) && !('flute' in c.plan[0]!) && !('skittles' in c.plan[0]!)));

const beside = (s: WorldState, at: Pos): { place: Building | undefined; off: number } => {
  let place: Building | undefined, off = NEAR + 1;
  for (const id in s.buildings) { const d = distance(at, footprint(s.rules, s.buildings[id]!)); if (d < off) { place = s.buildings[id]!; off = d; } }
  return { place, off };
};
/** Between two rests, or just arrived to have one: to those who watch they are at rest already. */
export const atEase = (c: Character): boolean => !c.current && c.driver === 'routine' && (c.plan.length === 0 ? c.idle === true : resting(c));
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

/** Away from any building: what grows beside them. */
function outdoors(s: WorldState, c: Character): { doing: string; facing: Character['facing'] } | null {
  let mine: ResourceNode | undefined, tree = false, theirs: string | undefined, bush = false;
  for (const id in s.nodes) {
    const n = s.nodes[id]!; if (Math.abs(n.pos.x - c.pos.x) > 6 || Math.abs(n.pos.y - c.pos.y) > 6) continue;
    if (n.kind === 'field') { if (distance(c.pos, fieldRect(n.pos)) > NEAR) continue; if (n.ownerId === c.id) { if (!mine || n.amount > mine.amount) mine = n; } else theirs ??= own(s.characters, n.ownerId ?? null)?.name; }
    else if (n.amount > 0 && distance(c.pos, tile(n.pos)) <= NEAR) { if (n.kind === 'tree') tree = true; else if (n.kind === 'berry_bush') bush = true; }
  }
  if (mine) { const r = fieldRect(mine.pos); return { doing: mine.amount >= RIPE ? 'looking over their ripe grain' : 'looking over their field', facing: turn(c.pos, { x: Math.max(r.x, Math.min(c.pos.x, r.x + r.w - 1)), y: Math.max(r.y, Math.min(c.pos.y, r.y + r.h - 1)) }) }; }
  const doing = tree ? 'resting under a tree' : theirs ? `resting beside ${theirs}'s field` : bush ? 'resting by a berry bush' : ['grass', 'tall_grass'].includes(s.terrain[c.pos.y * s.width + c.pos.x]!) ? 'resting in the grass' : null;
  return doing ? { doing, facing: c.facing } : null;
}
/** How much open water it takes, and how long they keep at it. */
const OPEN = 4, SPELL = 2400;
/** Now and then, whoever stands before open water skips pebbles across it. */
const skipping = (s: WorldState, c: Character, dx: number, dy: number): boolean => s.season !== 'winter' && (Math.floor(s.tick / SPELL) + [...c.id].reduce((n, x) => n + x.charCodeAt(0), 0)) % 3 === 0
  && Array.from({ length: OPEN }, (_, i) => ({ x: c.pos.x + dx * (i + 1), y: c.pos.y + dy * (i + 1) })).every(p => p.x >= 0 && p.x < s.width && s.terrain[p.y * s.width + p.x] === 'water');
/** What someone with nothing to do is looking at: only ever something that is really beside them. */
export function pastime(s: WorldState, c: Character): { doing: string; facing: Character['facing']; skips?: true; gazes?: true } | null {
  if (c.driver === 'human' || !resting(c) || isWet(s) || shelterOf(s, c)) return null;
  const master = watched(s, c); if (master) return { doing: `watching how ${master.name} works`, facing: turn(c.pos, master.pos) };
  const player = playing(s, c.pos, 4, c); if (player) return { doing: `listening to ${player.name} play`, facing: turn(c.pos, player.pos) };
  const host = bowling(s, c.pos, 3, c); if (host && !host.current?.held && mates(s, host).includes(c)) return { doing: `playing skittles with ${host.name}`, facing: turn(c.pos, host.pos) };
  // Whoever has to wait among what grows there does not lie down in it.
  if (inBed(s, c.pos)) return { doing: 'standing in a garden bed', facing: c.facing };
  const x = sightAt(s, c); if (x) return { doing: x.what === 'flowers' ? `looking at ${x.by.name}'s flowers` : x.what === 'snowman' ? `looking at ${x.by.name}'s snowman` : x.what === 'garden' ? `looking at ${x.by.name}'s garden` : `watching ${x.by.name} at work`, facing: turn(c.pos, x.to), gazes: true };
  let friend: Character | undefined, near = NEAR + 1;
  for (const id in s.characters) {
    const o = s.characters[id]!, d = distance(c.pos, tile(o.pos));
    if (d > 0 && d < near && resting(o) && !shelterOf(s, o)) { friend = o; near = d; }
  }
  const mate = friend ? undefined : workmate(s, c); if (mate) { const at = outAtWork(s, mate); return { doing: `keeping ${mate.name} company at ${at === 'stall' ? 'the market stall' : at === 'shop' ? 'the shop' : 'work'}`, facing: turn(c.pos, mate.pos), gazes: true }; }
  if (friend) return { doing: `keeping ${friend.name} company`, facing: turn(c.pos, friend.pos) };
  for (const id in s.creatures) {
    const a = s.creatures[id]!, d = distance(c.pos, tile(a.pos));
    if (d > 0 && d <= NEAR) return { doing: `watching a ${(own(s.rules.species, a.species)?.name ?? 'creature').toLowerCase()}`, facing: turn(c.pos, a.pos) };
  }
  for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1]] as const) {
    const to = { x: c.pos.x + x, y: c.pos.y + y };
    if (to.x >= 0 && to.x < s.width && s.terrain[to.y * s.width + to.x] === 'water') return skipping(s, c, x, y) ? { doing: 'skipping pebbles on the water', facing: turn(c.pos, to), skips: true } : { doing: 'watching the water', facing: turn(c.pos, to) };
  }
  const { place, off } = beside(s, c.pos); if (!place) return outdoors(s, c);
  if (place.id === c.homeId) return { doing: 'resting outside their home', facing: c.facing };
  if (place.kind === 'house' || place.kind === 'hut') return { doing: `resting outside ${called(s, place)}`, facing: c.facing };
  const r = footprint(s.rules, place);
  if (place.kind === 'market' && off === 1) return { doing: 'looking over the market', facing: turn(c.pos, { x: Math.max(r.x, Math.min(c.pos.x, r.x + r.w - 1)), y: Math.max(r.y, Math.min(c.pos.y, r.y + r.h - 1)) }) };
  return { doing: `resting by ${called(s, place)}`, facing: c.facing };
}
