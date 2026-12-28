import { own, type Pos, type Region, type Terrain, type WorldState } from '@metaville/shared';
import { newId } from './inventory';
import { flood, footprint, isWalkable, paved } from './path';
import { int } from './rng';
import { beside } from './upkeep';
import { area, chance, spread } from './worldgen';

const DEEP = 48;
const LARGEST = 192;
const MOST_CREATURES = 60;
/** How far the road runs into new land, and how far a lake stays from its edges. */
const ROAD = 7, SHORE = 9;
const OPEN_GROUND = new Set<Terrain>(['grass', 'tall_grass', 'forest', 'hill']);

const GROUND: Record<Region, Terrain> = { forest: 'forest', meadow: 'tall_grass', hills: 'hill', lake: 'water' };
const GROWS: Record<Exclude<Region, 'lake'>, [string, number][]> = {
  forest: [['tree', 0.6], ['berry_bush', 0.2]], meadow: [['berry_bush', 0.35], ['herb_patch', 0.25]],
  hills: [['rock', 0.3], ['ore_vein', 0.2], ['herb_patch', 0.1]],
};

/** Everywhere that can be reached on foot from the middle of town. */
function reachable(s: WorldState): Uint8Array {
  const all = Object.values(s.buildings), heart = all.find(b => b.kind === 'market') ?? all[0];
  const from = (heart && beside(s, footprint(s.rules, heart))) ?? Object.values(s.characters)[0]?.pos;
  return from ? flood(s, from) : new Uint8Array(s.width * s.height);
}

/** Adds a strip of land behind the east or south wall. Returns why it cannot, having changed nothing, or null. */
export function openRegion(s: WorldState, side: 'east' | 'south', region: Region): string | null {
  const east = side === 'east', w = s.width, h = s.height, width = east ? w + DEEP : w, height = east ? h : h + DEEP;
  if (width > LARGEST || height > LARGEST) return `the world can be no more than ${LARGEST} by ${LARGEST}`;
  // Along the wall, and outward through it. Everything below is worked out in these two directions.
  const edge = east ? w : h, length = east ? h : w, at = (out: number, along: number): Pos => (east ? { x: out, y: along } : { x: along, y: out });
  const now = reachable(s), middle = length / 2;
  const gate = Array.from({ length: length - 8 }, (_, i) => i + 4).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))
    .find(i => { const p = at(edge - 3, i); return now[p.y * w + p.x] === 1; });
  if (gate === undefined) return 'nobody could reach it from the town';

  // Built on a copy, and moved over once it is known to be good.
  const t: WorldState = { ...s, width, height, rng: { ...s.rng }, nodes: { ...s.nodes }, terrain: Array.from({ length: width * height }, (_, i): Terrain => {
    const x = i % width, y = Math.floor(i / width);
    if (x < w && y < h) return s.terrain[y * w + x]!;
    return x < 2 || y < 2 || x >= width - 2 || y >= height - 2 ? 'wall' : 'grass';
  }) };
  const set = (p: Pos, to: Terrain): void => { t.terrain[p.y * width + p.x] = to; };
  const margin = region === 'lake' ? SHORE : 1, from = at(edge + margin, 2 + margin), to = at(edge + DEEP - 3 - margin, length - 3 - margin);
  area(t, from.x, from.y, to.x, to.y, GROUND[region], 3);
  for (let i = edge - 2; i < edge + ROAD; i++) set(at(i, gate), 'path');
  if (region === 'lake') {
    // On the first water from the west, where it can be fished from the shore.
    for (let y = from.y; y <= to.y; y += 4) {
      let x = from.x; while (x < to.x && t.terrain[y * width + x] !== 'water') x++;
      if (own(t.rules.nodes, 'fishing_spot')) spread(t, x, y, x, y, 1, 'water', () => 'fishing_spot');
    }
  } else {
    const grows = GROWS[region].filter(([kind]) => own(t.rules.nodes, kind));
    spread(t, from.x + 1, from.y + 1, to.x - 1, to.y - 1, 3, GROUND[region], chance(t, grows));
  }
  const p = at(edge + ROAD - 1, gate);
  if (reachable(t)[p.y * width + p.x] !== 1) return 'nobody could reach it from the town';
  Object.assign(s, { width, height, terrain: t.terrain, nodes: t.nodes, nextId: t.nextId, rng: t.rng });
  return null;
}

const NEXT_TO: Pos[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
const ALL_AROUND: Pos[] = [...NEXT_TO, { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }];

/** Puts plants or creatures on fitting free ground. Returns how many found room, or why none did. */
export function place(s: WorldState, what: { node: string } | { species: string }, count: number): number | string {
  const plant = 'node' in what, kind = plant ? what.node : what.species;
  const rule = plant ? own(s.rules.nodes, kind) : undefined, habitat = plant ? undefined : own(s.rules.species, kind)?.habitat;
  if (!rule && !habitat) return `there is no ${plant ? 'kind of plant or rock' : 'species'} "${kind}"`;
  const at = (p: Pos): Terrain | undefined => s.terrain[p.y * s.width + p.x], beyond = (p: Pos, by: Pos): Pos => ({ x: p.x + by.x, y: p.y + by.y });
  // More of a kind goes where that kind already is; something new goes on any natural ground.
  const alike = Object.values(s.nodes).filter(n => plant && n.kind === kind), ground = new Set(alike.map(n => at(n.pos)));
  // What stands in the way goes only where most of its kind is: trees in the woods, not in front of the houses.
  if (rule?.tool && ground.size > 1) { const many = (t: Terrain | undefined): number => alike.filter(n => at(n.pos) === t).length, most = [...ground].sort((a, b) => many(b) - many(a))[0]; ground.clear(); ground.add(most); }
  const near = reachable(s), key = (p: Pos): number => p.y * s.width + p.x;
  const taken = new Set([s.nodes, s.piles, s.characters, s.creatures].flatMap(x => Object.values(x)).map(x => key(x.pos)));
  const grows = new Set(Object.values(s.nodes).map(n => key(n.pos)));
  const fits = (p: Pos): boolean => {
    const t = at(p)!;
    // Fishing spots are in the water, within reach of the shore.
    if (t === 'water') return ground.has(t) && !taken.has(key(p)) && NEXT_TO.some(d => near[key(beyond(p, d))] === 1);
    if (near[key(p)] !== 1 || taken.has(key(p)) || !isWalkable(s, p) || paved(s)?.[key(p)]) return false;
    if (!plant) return t === habitat;
    if (alike.length > 0 ? !ground.has(t) : !OPEN_GROUND.has(t)) return false;
    // What is worked with a tool also stands in the way, so it needs open ground all around.
    return !rule!.tool || ALL_AROUND.every(d => isWalkable(s, beyond(p, d)) && !grows.has(key(beyond(p, d))));
  };
  const free: Pos[] = [];
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (fits({ x, y })) free.push({ x, y });
  let done = 0;
  while (done < count && free.length > 0) {
    if (!plant && Object.keys(s.creatures).length >= MOST_CREATURES) break;
    const p = free.splice(int(s.rng, 0, free.length - 1), 1)[0]!;
    if (!fits(p)) continue;
    const id = newId(s, plant ? 'n' : 'a');
    if (plant) s.nodes[id] = { id, kind, pos: p, amount: rule!.max, ownerId: null }; else s.creatures[id] = { id, species: kind, pos: p, ownerId: null };
    taken.add(key(p)); if (plant) grows.add(key(p));
    done++;
  }
  return done > 0 ? done : !plant && Object.keys(s.creatures).length >= MOST_CREATURES ? `there are ${MOST_CREATURES} creatures already` : `there is no room for "${kind}"`;
}
