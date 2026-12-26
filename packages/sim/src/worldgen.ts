import { TICKS_PER_HOUR, type Character, type Id, type Pos, type Terrain, type WorldState } from '@metaville/shared';
import { defaultRules } from './defaultRules';
import { createItem, newId } from './inventory';
import { distance, footprint, isWalkable } from './path';
import { RESIDENTS } from './residents';
import { int, next, pick } from './rng';
import { beside } from './upkeep';

const SIZE = 96;
const START_COINS = 100;
const START_TREASURY = 200;

const JOBS = ['farmer', 'miller', 'baker', 'fisher', 'woodcutter', 'miner', 'carpenter', 'cook', 'healer', 'forager'];
const MORE_JOBS = [
  'farmer', 'fisher', 'woodcutter', 'miner', 'farmer', 'forager', 'fisher', 'farmer', 'woodcutter', 'miner',
  'farmer', 'fisher', 'forager', 'woodcutter', 'miner',
];
const HAIR = ['#5b3a29', '#e0b04c', '#2e2a33', '#a34e2b', '#8a8f98', '#7a4b8c', '#d98c5f'];
const SHIRT = ['#d2574a', '#4d7fc4', '#5a9e57', '#9560b0', '#dd9a3c', '#3f9a9a', '#c45d8a', '#6b6f7d'];

/** Streets run along y 42 and 50 and down x 47 and 48; buildings sit on a grid 6 tiles apart around them. */
const COLUMNS = [31, 37, 43, 49, 55, 61, 67];
const HOUSE_ROWS = [37, 52, 31, 57];
const WORKPLACES: [kind: string, x: number, ownerJob: string | null][] = [
  ['market', 31, null], ['inn', 37, null], ['healer', 43, 'healer'], ['mill', 49, 'miller'],
  ['bakery', 55, 'baker'], ['workshop', 61, 'carpenter'], ['well', 68, null],
];
const WORK_ROW = 45;

export function createWorld(seed: number, residents: 10 | 25): WorldState {
  const s: WorldState = {
    schema: 1, tick: 6 * TICKS_PER_HOUR, rng: { s: seed | 0 }, nextId: 1, width: SIZE, height: SIZE,
    terrain: Array.from({ length: SIZE * SIZE }, (): Terrain => 'grass'),
    characters: {}, buildings: {}, nodes: {}, creatures: {}, piles: {}, offers: {}, proposals: {}, laws: {}, sales: [],
    treasury: START_TREASURY, ledger: { coins: START_TREASURY + residents * START_COINS, items: {} },
    rules: defaultRules(), ruleVersion: 1, weather: { kind: 'clear', untilTick: 0 }, season: 'summer', disasters: {}, lastDisaster: null,
  };
  shapeLand(s);
  const jobs = [...JOBS, ...MORE_JOBS].slice(0, residents);
  const homes = jobs.map((_, i) => build(s, 'house', COLUMNS[i % 7]!, HOUSE_ROWS[Math.floor(i / 7)]!));
  const people = jobs.map((job, i) => settle(s, job, i, homes[i]!));
  const has = (job: string | null): Id | null => people.find(p => p.job === job)?.id ?? null;
  for (const [kind, x, job] of WORKPLACES) s.buildings[build(s, kind, x, WORK_ROW)]!.ownerId = has(job);
  plant(s, people.filter(p => p.job === 'farmer').map(p => p.id));
  // Placed last, so nobody starts inside something that was built later.
  for (const p of people) p.pos = beside(s, footprint(s.rules, s.buildings[p.homeId!]!))!;
  for (const species of Object.keys(s.rules.species)) for (let i = 0; i < 4; i++) release(s, species);
  return s;
}

const set = (s: WorldState, x: number, y: number, t: Terrain): void => { s.terrain[y * s.width + x] = t; };
const at = (s: WorldState, x: number, y: number): Terrain => s.terrain[y * s.width + x]!;

/** Fills a rectangle whose edges wander by up to `rough` tiles. */
export function area(s: WorldState, x0: number, y0: number, x1: number, y1: number, t: Terrain, rough: number): void {
  for (let y = y0; y <= y1; y++) {
    const a = x0 + int(s.rng, 0, rough), b = x1 - int(s.rng, 0, rough);
    for (let x = a; x <= b; x++) set(s, x, y, t);
  }
}

function shapeLand(s: WorldState): void {
  area(s, 3, 22, 25, 76, 'forest', 2);
  area(s, 28, 3, 72, 21, 'hill', 3);
  area(s, 76, 26, 92, 68, 'water', 3);
  area(s, 32, 68, 64, 86, 'soil', 0);
  area(s, 68, 72, 91, 90, 'tall_grass', 3);
  area(s, 5, 5, 24, 18, 'tall_grass', 3);
  for (const y of [42, 50]) for (let x = 24; x <= 74; x++) set(s, x, y, 'path');
  for (let y = 18; y <= 68; y++) for (const x of [47, 48]) set(s, x, y, 'path');
  for (let i = 0; i < SIZE; i++) for (const e of [0, 1, SIZE - 2, SIZE - 1]) { set(s, i, e, 'wall'); set(s, e, i, 'wall'); }
}

function build(s: WorldState, kind: string, x: number, y: number): Id {
  const id = newId(s, 'b');
  s.buildings[id] = { id, kind, pos: { x, y }, ownerId: null, condition: 100 };
  return id;
}

function settle(s: WorldState, job: string, i: number, homeId: Id): Character {
  const id = newId(s, 'c');
  const p: Character = {
    id, name: RESIDENTS[i]!.name, look: { hair: pick(s.rng, HAIR), shirt: SHIRT[i % SHIRT.length]! }, personality: RESIDENTS[i]!.personality, goals: [...RESIDENTS[i]!.goals], thought: '', job, homeId,
    pos: { x: 47, y: 42 }, facing: 'down', needs: { fed: int(s.rng, 65, 95), energy: 100, health: 100 }, items: [],
    coins: START_COINS, asking: {}, skills: {}, relationships: {}, status: 'awake', driver: 'routine', plan: [], current: null, lastError: null, avoid: {}, lodged: false, joined: false,
  };
  s.characters[id] = p;
  s.buildings[homeId]!.ownerId = id;
  createItem(s, { kind: 'character', id }, 'bread', 5);
  if (job === 'woodcutter' || job === 'miner') createItem(s, { kind: 'character', id }, 'tool', 1);
  return p;
}

function node(s: WorldState, kind: string, pos: Pos, ownerId: Id | null = null): void {
  const id = newId(s, 'n');
  s.nodes[id] = { id, kind, pos, amount: s.rules.nodes[kind]!.max, ownerId };
}

/** Tries a spot every `gap` tiles. With a gap of 3, solid nodes have open ground on all sides, so none can seal off another. */
export function spread(s: WorldState, x0: number, y0: number, x1: number, y1: number, gap: number, on: Terrain, choose: () => string | null): void {
  for (let y = y0; y <= y1; y += gap) for (let x = x0; x <= x1; x += gap) {
    const kind = choose();
    if (kind && at(s, x, y) === on) node(s, kind, { x, y });
  }
}
export const chance = (s: WorldState, odds: [string, number][]) => (): string | null => {
  let r = next(s.rng);
  for (const [kind, p] of odds) if ((r -= p) < 0) return kind;
  return null;
};

function plant(s: WorldState, farmers: Id[]): void {
  spread(s, 6, 24, 23, 74, 3, 'forest', chance(s, [['tree', 0.65], ['berry_bush', 0.2]]));
  spread(s, 31, 5, 69, 19, 3, 'hill', chance(s, [['rock', 0.25], ['ore_vein', 0.2], ['herb_patch', 0.2]]));
  spread(s, 70, 74, 88, 88, 3, 'tall_grass', chance(s, [['berry_bush', 0.3], ['herb_patch', 0.2]]));
  spread(s, 8, 7, 21, 16, 3, 'tall_grass', chance(s, [['berry_bush', 0.3], ['herb_patch', 0.2]]));
  hedges(s, 60);
  for (let y = 30; y <= 64; y += 3) {
    let x = 70;
    while (at(s, x, y) !== 'water') x++;
    node(s, 'fishing_spot', { x, y });
  }
  // Five strips of six fields; strips without a farmer are common land.
  for (let i = 0; i < 5; i++) for (let k = 0; k < 6; k++)
    node(s, 'field', { x: 34 + k * 5, y: 70 + i * 3 }, farmers[i] ?? null);
}

/** Berry bushes on the open grass, evenly over all of it, so that a town with many guests need not starve. Away from doors and streets. */
function hedges(s: WorldState, count: number): void {
  const open: Pos[] = [], taken = Object.values(s.nodes).map(n => n.pos), homes = Object.values(s.buildings).map(b => footprint(s.rules, b));
  for (let y = 4; y < SIZE - 4; y += 4) for (let x = 4; x < SIZE - 4; x += 4) {
    const near = [-2, -1, 0, 1, 2].some(d => at(s, x + d, y) === 'path' || at(s, x, y + d) === 'path');
    if (at(s, x, y) === 'grass' && !near && homes.every(r => distance({ x, y }, r) > 2) && taken.every(p => Math.abs(p.x - x) + Math.abs(p.y - y) > 2)) open.push({ x, y });
  }
  for (let i = 0; i < Math.min(count, open.length); i++) node(s, 'berry_bush', open[Math.floor((i * open.length) / count)]!);
}

function release(s: WorldState, species: string): void {
  const habitat = s.rules.species[species]!.habitat, open: Pos[] = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (at(s, x, y) === habitat && isWalkable(s, { x, y })) open.push({ x, y });
  const id = newId(s, 'a');
  s.creatures[id] = { id, species, pos: pick(s.rng, open), ownerId: null };
}
