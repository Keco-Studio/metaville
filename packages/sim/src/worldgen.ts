import { HOUSE, ROOMS } from './roomier';
import { millField, riverside } from './riverside';
import { JOBS, TICKS_PER_HOUR, type Character, type Id, type Pos, type Terrain, type WorldState } from '@metaville/shared';
import { release } from './beasts';
import { defaultRules } from './defaultRules';
import { createItem, newId } from './inventory';
import { distance, findPath, footprint, isWalkable } from './path';
import { isNewLand } from './needs';
import { founders } from './people';
import { RESIDENTS } from './residents';
import { int, next, pick } from './rng';
import { clearings, valley } from './valley';
import { beside } from './upkeep';

const SIZE = 96;
const START_COINS = 100;
const START_TREASURY = 200;

/** Whom a town of eleven adds to the ten trades it cannot do without. */
const HUNTER = 21;
const MORE_JOBS = [
  'farmer', 'fisher', 'woodcutter', 'miner', 'farmer', 'forager', 'fisher', 'farmer', 'woodcutter', 'miner',
  'farmer', 'hunter', 'forager', 'woodcutter', 'miner',
];
const HAIR = ['#5b3a29', '#e0b04c', '#2e2a33', '#a34e2b', '#8a8f98', '#7a4b8c', '#d98c5f'];
const SHIRT = ['#d2574a', '#4d7fc4', '#5a9e57', '#9560b0', '#dd9a3c', '#3f9a9a', '#c45d8a', '#6b6f7d'];

type Spot = readonly [x: number, y: number];
/** The green, where the roads meet. */
const HEART = { x: 48, y: 46, across: 8, down: 5 };
/** Roads wind from the green to where the work is: hills, woods, lake, fields, and round the village. */
const ROADS: Spot[][] = [
  [[48, 44], [46, 38], [49, 32], [47, 26], [49, 18]],
  [[42, 46], [37, 44], [32, 47], [24, 46]],
  [[54, 46], [60, 48], [66, 46], [74, 49]],
  [[48, 48], [50, 54], [46, 60], [48, 67], [48, 85]],
  [[47, 35], [40, 34], [34, 36], [32, 41], [32, 47], [34, 54], [40, 58], [46, 60]],
  [[48, 32], [54, 32], [61, 32], [66, 30], [71, 33]],
  [[66, 46], [67, 53], [62, 58], [54, 59], [47, 60]],
];
/** A stream from the hills to the lake, and a pond. */
const STREAM: Spot[] = [[56, 19], [58, 25], [57, 30], [57, 36], [67, 38], [73, 41], [84, 41]];
const POND = { x: 39, y: 54, across: 3.4, down: 2.2 };
/** Homes stand near the work of whoever lives there. The first of each trade is the one closest to the green. */
const HOMES: Record<string, Spot[]> = {
  farmer: [[42, 62], [52, 62], [35, 61], [59, 62], [28, 63]], fisher: [[70, 43], [70, 52], [70, 58]], hunter: [[71, 27]],
  woodcutter: [[27, 41], [27, 50], [26, 35], [27, 56]], miner: [[51, 25], [41, 25], [61, 26], [35, 24]], forager: [[36, 38], [29, 28], [64, 63]],
  miller: [[53, 37]], baker: [[41, 30]], carpenter: [[61, 51]], cook: [[53, 55]], healer: [[35, 30]],
};
const WORKPLACES: [kind: string, at: Spot, ownerJob: string | null][] = [
  ['market', [50, 42], null], ['inn', [40, 39], null], ['healer', [37, 47], 'healer'], ['mill', [61, 41], 'miller'],
  ['bakery', [43, 51], 'baker'], ['workshop', [56, 51], 'carpenter'], ['well', [47, 47], null],
];

/** `settled` begins with a whole town; `wild` with open land, where each has a hut and a plot and must build the rest. */
export function createWorld(seed: number, residents: 10 | 11 | 25, start: 'settled' | 'wild' = 'settled', layout?: 'riverside'): WorldState {
  const s: WorldState = {
    schema: 1, travel: true, tick: 6 * TICKS_PER_HOUR, rng: { s: seed | 0 }, nextId: 1, width: SIZE, height: SIZE,
    terrain: Array.from({ length: SIZE * SIZE }, (): Terrain => 'grass'),
    characters: {}, buildings: {}, nodes: {}, creatures: {}, piles: {}, offers: {}, proposals: {}, laws: {}, sales: [],
    treasury: START_TREASURY, ledger: { coins: START_TREASURY + residents * START_COINS, items: {} },
    rules: defaultRules(), ruleVersion: 1, weather: { kind: 'clear', untilTick: 0 }, season: 'summer', disasters: {}, lastDisaster: null,
  };
  if (start === 'wild') { s.wits = true; s.selves = true; s.sharper = true; s.surer = true; s.roomier = true; if (start === 'wild') s.homesGrow = true; s.eitherSide = true; s.ownParts = true; s.homeFires = true; s.sureTrips = true; s.byDaylight = true; s.roomFirst = true; s.leaveBare = true; s.ownGardens = true; s.dryWait = true; s.dryHomes = true; s.bedsClear = true; s.music = true; s.lingers = true; s.minds = true; s.games = true; s.attends = true; s.quarries = true; s.lanes = true; s.smallLots = true; s.forLater = true; s.trueCounts = true; s.logByLog = true; s.offBeds = true; s.soundPlans = true; s.clearDoors = true; s.elbowRoom = true; s.trueTerms = true; s.posies = true; s.trueLots = true; s.outings = true; s.clearOut = true; s.snowmen = true; s.fullCost = true; s.findFriends = true; s.fairGames = true; openLand(s, seed, residents); } else shapeLand(s, seed);
  const all = [...JOBS.filter(j => j !== 'hunter'), ...MORE_JOBS], who = residents === 11 ? [...all.slice(0, 10).keys(), HUNTER] : [...all.slice(0, residents).keys()], jobs = who.map(i => all[i]!);
  if (start === 'wild') {
    homestead(s, jobs, who, seed);
    if (layout === 'riverside') {
      // Newcomers arrive on the first path until an inn or healer opens.
      // Give a local player a doorstep in the clearing, away from the cliffs.
      const first = footprint(s.rules, Object.values(s.buildings)[0]!);
      const x = first.x + Math.floor(first.w / 2), y = first.y + first.h;
      for (const row of [y, y + 1]) if (at(s, x, row) === 'grass' && isWalkable(s, { x, y: row })) set(s, x, row, 'path');
    }
    founders(s, seed);
    return s;
  }
  // Families pick from different plots near the place where they work.
  const plots = new Map<string, Spot[]>(), rng = { s: seed ^ 0x725 };
  const homes = jobs.map(job => {
    const open = plots.get(job) ?? [...HOMES[job]!];
    plots.set(job, open);
    return build(s, 'house', open.splice(seed === 1 ? 0 : int(rng, 0, open.length - 1), 1)[0]!);
  });
  const people = jobs.map((job, i) => settle(s, job, who[i]!, homes[i]!));
  const has = (job: string | null): Id | null => people.find(p => p.job === job)?.id ?? null;
  for (const [kind, spot, job] of WORKPLACES) s.buildings[build(s, kind, spot)]!.ownerId = has(job);
  const byWater = layout === 'riverside' && residents === 11;
  if (byWater) riverside(s);
  founders(s, seed);
  lanes(s);
  plant(s, people.filter(p => p.job === 'farmer').map(p => p.id), byWater);
  // Placed last, so nobody starts inside something that was built later.
  for (const p of people) p.pos = beside(s, footprint(s.rules, s.buildings[p.homeId!]!))!;
  for (const species of Object.keys(s.rules.species)) for (let i = 0; i < 4; i++) release(s, species);
  return s;
}

/** Seed for their first plot, and a little to eat until it grows. */
const SEED = 3;
function openLand(s: WorldState, seed: number, residents: number): void {
  area(s, 78, 74, 91, 91, 'tall_grass', 5);
  area(s, 4, 4, 25, 18, 'tall_grass', 5);
  valley(s, seed, true);
  if (residents < 25) {
    const rng = { s: seed ^ 8234 }, spring = int(rng, 32, 56), bend = int(rng, 58, 71);
    trail(s, [[spring, 12], [spring + 3, 17], [bend, 20], [77, 17], [84, 24], [87, 34]], 'water', t => t !== 'wall');
    oval(s, { x: bend, y: 19, across: 4, down: 3 }, 'water');
    oval(s, { x: int(rng, 0, 1) ? 32 : 64, y: int(rng, 40, 52), across: 3.6, down: 2.8 }, 'water');
  }
  for (let i = 0; i < SIZE; i++) for (const e of [0, 1, SIZE - 2, SIZE - 1]) { set(s, i, e, 'wall'); set(s, e, i, 'wall'); }
}
/** A hut and a plot of grass for each. The middle stays free for whatever they decide to build there. */
function homestead(s: WorldState, jobs: string[], who: number[], seed: number): void {
  // Only these towns know huts: in the others nobody has a use for the straw.
  s.rules.buildings.hut = { name: 'Hut', w: 4, h: 3, cost: { wood: 5, grain: 2 }, decayPerDay: 6 };
  // Whoever builds here has the room for it: a house one can move about in, and workplaces that are larger than any house.
  for (const [kind, { now: [w, h] }] of Object.entries(ROOMS)) Object.assign(s.rules.buildings[kind]!, { w, h }); Object.assign(s.rules.buildings.house!, { w: HOUSE[0], h: HOUSE[1] });
  // What can be done with one's own hands and a fire, slowly, before there is a workshop, a mill or an oven.
  Object.assign(s.rules.recipes, {
    plank_by_hand: { in: { wood: 2 }, out: 'plank', qty: 1, building: null, ticks: 400, skill: 'handwork' },
    bread_by_hand: { in: { grain: 2 }, out: 'bread', qty: 1, building: null, ticks: 500, skill: 'handwork' },
    tool_by_hand: { in: { wood: 1, stone: 1 }, out: 'tool', qty: 1, building: null, ticks: 1200, skill: 'handwork' },
  });
  const spots = clearings(s, jobs.length, seed);
  const people = jobs.map((job, i) => {
    const [x, y] = spots[i]!;
    const p = settle(s, job, who[i]!, build(s, 'hut', [x, y]));
    for (const dy of [5, 7]) { const id = newId(s, 'n'); s.nodes[id] = { id, kind: 'field', pos: { x: x + 2, y: y + dy }, amount: 0, ownerId: p.id, tilled: 'grass' }; }
    createItem(s, { kind: 'character', id: p.id }, 'grain', SEED);
    return p;
  });
  wilds(s); orchard(s, 60);
  for (const p of people) p.pos = beside(s, footprint(s.rules, s.buildings[p.homeId!]!))!;
  for (const species of Object.keys(s.rules.species)) for (let i = 0; i < 4; i++) release(s, species);
}

const set = (s: WorldState, x: number, y: number, t: Terrain): void => { s.terrain[y * s.width + x] = t; };
const at = (s: WorldState, x: number, y: number): Terrain => s.terrain[y * s.width + x]!;

/** Fills a rectangle whose edges wander by up to `rough` tiles, a step at a time. A rough one has rounded corners as well. */
export function area(s: WorldState, x0: number, y0: number, x1: number, y1: number, t: Terrain, rough: number): void {
  let l = int(s.rng, 0, rough), r = int(s.rng, 0, rough);
  const stray = (n: number): number => Math.max(0, Math.min(rough, n + int(s.rng, -1, 1)));
  for (let y = y0; y <= y1; y++) {
    l = stray(l); r = stray(r);
    const round = rough < 5 ? 0 : Math.max(0, 4 - Math.min(y - y0, y1 - y)) ** 2 >> 1, a = x0 + l + round, b = x1 - r - round;
    for (let x = a; x <= b; x++) set(s, x, y, t);
  }
}

/** Lays ground along a line that bends through these points, two tiles wide. */
function trail(s: WorldState, points: Spot[], t: Terrain, over: (now: Terrain) => boolean): void {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!, [bx, by] = points[i]!, n = 3 * (Math.abs(bx - ax) + Math.abs(by - ay));
    for (let k = 0; k <= n; k++) {
      // Slow at both ends of each stretch in one direction only, which makes it curve.
      const u = k / n, bend = u * u * (3 - 2 * u), steep = Math.abs(by - ay) > Math.abs(bx - ax);
      const x = Math.round(ax + (bx - ax) * (steep ? bend : u)), y = Math.round(ay + (by - ay) * (steep ? u : bend));
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) if (over(at(s, x + dx, y + dy))) set(s, x + dx, y + dy, t);
    }
  }
}
function oval(s: WorldState, o: { x: number; y: number; across: number; down: number }, t: Terrain): void {
  for (let y = Math.ceil(o.y - o.down); y <= o.y + o.down; y++) for (let x = Math.ceil(o.x - o.across); x <= o.x + o.across; x++)
    if (((x - o.x) / o.across) ** 2 + ((y - o.y) / o.down) ** 2 <= 1) set(s, x, y, t);
}

function shapeLand(s: WorldState, seed: number): void {
  area(s, 30, 69, 46, 86, 'soil', 1);
  area(s, 51, 69, 67, 86, 'soil', 1);
  area(s, 69, 72, 91, 91, 'tall_grass', 6);
  area(s, 4, 4, 25, 18, 'tall_grass', 5);
  valley(s, seed, false);
  trail(s, STREAM, 'water', () => true);
  oval(s, POND, 'water');
  oval(s, HEART, 'path');
  // Where a road meets the stream it goes over it.
  for (const r of ROADS) trail(s, r, 'path', () => true);
  for (let i = 0; i < SIZE; i++) for (const e of [0, 1, SIZE - 2, SIZE - 1]) { set(s, i, e, 'wall'); set(s, e, i, 'wall'); }
}

/** A trodden way from each door to the nearest road. */
function lanes(s: WorldState): void {
  for (const b of Object.values(s.buildings)) {
    const f = footprint(s.rules, b), door = { x: b.pos.x + Math.floor(f.w / 2), y: b.pos.y + f.h };
    let best: Pos | null = null, far = Infinity;
    for (let y = door.y - 12; y <= door.y + 12; y++) for (let x = door.x - 12; x <= door.x + 12; x++) {
      const d = Math.abs(x - door.x) + Math.abs(y - door.y) * 0.9;
      if (at(s, x, y) === 'path' && d < far) { far = d; best = { x, y }; }
    }
    if (!best) continue;
    for (const p of [door, ...(findPath(s, door, best, false) ?? [])]) if (at(s, p.x, p.y) !== 'water') set(s, p.x, p.y, 'path');
  }
}

function build(s: WorldState, kind: string, [x, y]: Spot): Id {
  const id = newId(s, 'b');
  s.buildings[id] = { id, kind, pos: { x, y }, ownerId: null, condition: 100 };
  return id;
}

function settle(s: WorldState, job: string, i: number, homeId: Id): Character {
  const id = newId(s, 'c');
  const p: Character = {
    id, name: RESIDENTS[i]!.name, look: { hair: pick(s.rng, HAIR), shirt: SHIRT[i % SHIRT.length]! }, personality: RESIDENTS[i]!.personality, goals: [...(isNewLand(s) && RESIDENTS[i]!.begins || RESIDENTS[i]!.goals)], thought: '', job, homeId,
    pos: { x: 47, y: 42 }, facing: 'down', needs: { fed: int(s.rng, 65, 95), energy: 100, health: 100 }, items: [],
    coins: START_COINS, asking: {}, skills: {}, relationships: {}, status: 'awake', driver: 'routine', plan: [], current: null, lastError: null, avoid: {}, lodged: false, joined: false,
  };
  s.characters[id] = p;
  s.buildings[homeId]!.ownerId = id;
  createItem(s, { kind: 'character', id }, 'bread', 2);
  if (job === 'woodcutter' || job === 'miner' || job === 'hunter') createItem(s, { kind: 'character', id }, 'tool', 1);
  return p;
}

function node(s: WorldState, kind: string, pos: Pos, ownerId: Id | null = null): void {
  const id = newId(s, 'n');
  s.nodes[id] = { id, kind, pos, amount: s.rules.nodes[kind]!.max, ownerId };
}

/** Tries a spot every `gap` tiles, each row a little to one side so that they do not line up. With a gap of 3, solid nodes have open ground on all sides, so none can seal off another. */
export function spread(s: WorldState, x0: number, y0: number, x1: number, y1: number, gap: number, on: Terrain, choose: () => string | null): void {
  for (let y = y0; y <= y1; y += gap) for (let x = x0 + int(s.rng, 0, Math.min(gap - 1, x1 - x0)); x <= x1; x += gap) {
    const kind = choose();
    if (kind && at(s, x, y) === on) node(s, kind, { x, y });
  }
}
export const chance = (s: WorldState, odds: [string, number][]) => (): string | null => {
  let r = next(s.rng);
  for (const [kind, p] of odds) if ((r -= p) < 0) return kind;
  return null;
};

function plant(s: WorldState, farmers: Id[], byWater: boolean): void {
  wilds(s);
  // Five strips of six fields, three on each side of the road; strips without a farmer are common land.
  for (let i = 0; i < 5; i++) for (let k = 0; k < 6; k++)
    node(s, 'field', byWater && i === 0 && k === 0 ? { ...millField } : { x: k < 3 ? 33 + k * 5 : 39 + k * 5, y: 71 + i * 3 + (k < 3 ? 0 : 1) }, farmers[i] ?? null);
  orchard(s, 34);
}
/** What grows by itself. */
function wilds(s: WorldState): void {
  spread(s, 6, 24, 23, 74, 3, 'forest', chance(s, [['tree', 0.65], ['berry_bush', 0.2]]));
  spread(s, 31, 5, 69, 19, 3, 'hill', chance(s, [['rock', 0.25], ['ore_vein', 0.2], ['herb_patch', 0.2]]));
  spread(s, 70, 74, 88, 88, 3, 'tall_grass', chance(s, [['berry_bush', 0.3], ['herb_patch', 0.2]]));
  spread(s, 8, 7, 21, 16, 3, 'tall_grass', chance(s, [['berry_bush', 0.3], ['herb_patch', 0.2]]));
  hedges(s, 84);
  for (let y = 30; y <= 64; y += 3) {
    let x = 74;
    while (x < SIZE && at(s, x, y) !== 'water') x++;
    // Not in the mouth of the stream, which has no shore to stand on.
    if (x < SIZE && !['water', 'wall'].includes(at(s, x - 1, y))) node(s, 'fishing_spot', { x, y });
  }
}

/** Open grass away from doors, streets and whatever grows already. */
function meadow(s: WorldState, step: number, apart: number): Pos[] {
  const open: Pos[] = [], taken = Object.values(s.nodes).map(n => n.pos), homes = Object.values(s.buildings).map(b => footprint(s.rules, b));
  for (let y = 4; y < SIZE - 5; y += step) for (let x = 4; x < SIZE - 5; x += step) {
    const p = { x: x + int(s.rng, 0, 1), y: y + int(s.rng, 0, 1) };
    const near = [-1, 0, 1].some(d => at(s, p.x + d, p.y) !== 'grass' || at(s, p.x, p.y + d) !== 'grass');
    if (!near && homes.every(r => distance(p, r) > 2) && [...taken, ...open].every(q => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) > apart)) open.push(p);
  }
  return open;
}
const evenly = (open: Pos[], count: number): Pos[] => Array.from({ length: Math.min(count, open.length) }, (_, i) => open[Math.floor((i * open.length) / Math.min(count, open.length))]!);

/** Berry bushes on the open grass, evenly over all of it, so that a town with many guests need not starve. */
function hedges(s: WorldState, count: number): void { for (const p of evenly(meadow(s, 4, 2), count)) node(s, 'berry_bush', p); }
/** Trees between the houses, so that the village is not all lawn. */
function orchard(s: WorldState, count: number): void { for (const p of evenly(meadow(s, 3, 3), count)) node(s, 'tree', p); }
