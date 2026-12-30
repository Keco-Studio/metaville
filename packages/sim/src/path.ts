import { num } from './expr';
import { walkFactor } from './nature';
import { own, sizeOf, type Building, type Pos, type RuleSet, type Terrain, type WorldState } from '@metaville/shared';

/** A block of tiles: a building's footprint, or a single tile. */
export type Rect = { x: number; y: number; w: number; h: number };

export const tile = (p: Pos): Rect => ({ x: p.x, y: p.y, w: 1, h: 1 });
export function footprint(r: RuleSet, b: Pick<Building, 'kind' | 'pos' | 'size'>): Rect {
  const z = b.size ?? own(r.buildings, b.kind); return { x: b.pos.x, y: b.pos.y, w: z?.w ?? 1, h: z?.h ?? 1 };
}
/** Steps between a tile and the nearest tile of a block; 0 inside it. */
export const distance = (p: Pos, r: Rect): number =>
  Math.max(r.x - p.x, 0, p.x - (r.x + r.w - 1)) + Math.max(r.y - p.y, 0, p.y - (r.y + r.h - 1));

const inside = (s: WorldState, x: number, y: number): boolean =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < s.width && y < s.height;
const solid = (t: Terrain): boolean => t === 'water' || t === 'wall';

// Which tiles hold a building or a solid node. Kept outside the state because it can always be worked
// out from it. Anything added takes a new id, so an unchanged nextId means an unchanged map.
// A world loaded over this one brings new tables, and new land a new size.
type Grid = Pick<WorldState, 'nextId' | 'ruleVersion' | 'buildings' | 'nodes'> & { blocked: Uint8Array };
const grids = new WeakMap<WorldState, Grid>();

/** To be called when a building has moved without anything being added. */
export const surveyAgain = (s: WorldState): void => void grids.delete(s);
function obstacles(s: WorldState): Uint8Array {
  const hit = grids.get(s);
  if (hit && hit.nextId === s.nextId && hit.ruleVersion === s.ruleVersion && hit.buildings === s.buildings && hit.nodes === s.nodes && hit.blocked.length === s.width * s.height) return hit.blocked;
  const blocked = new Uint8Array(s.width * s.height);
  for (const b of Object.values(s.buildings)) {
    const r = footprint(s.rules, b);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (inside(s, x, y)) blocked[y * s.width + x] = 1;
  }
  // Nodes worked with a tool (trees, rocks, ore) are solid; fields and bushes can be walked over.
  for (const n of Object.values(s.nodes)) if (own(s.rules.nodes, n.kind)?.tool) blocked[n.pos.y * s.width + n.pos.x] = 1;
  grids.set(s, { nextId: s.nextId, ruleVersion: s.ruleVersion, buildings: s.buildings, nodes: s.nodes, blocked });
  return blocked;
}

export const isWalkable = (s: WorldState, p: Pos): boolean =>
  inside(s, p.x, p.y) && !solid(s.terrain[p.y * s.width + p.x]!) && obstacles(s)[p.y * s.width + p.x] === 0;

const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/** In towns that begin with huts the only soil is what somebody dug and sowed. In the others whole stretches are soil, and people walk there. */
const minded = (s: WorldState): boolean => own(s.rules.buildings, 'hut') !== undefined;
export const inField = (s: WorldState, p: Pos): boolean => s.terrain[p.y * s.width + p.x] === 'soil' && minded(s);
/** A step over somebody's crop counts as this many more: enough to go round a field, not to go far out of the way. */
const CROP = 4;
/** Whether the way people take may be longer than the direct one. */
export const mayDetour = (s: WorldState): boolean => minded(s) || paved(s) !== null;
/** The nearest spot beside the field that somebody stands in. */
export function besideField(s: WorldState, from: Pos): Pos | null {
  const next = [from], seen = new Set([from.y * s.width + from.x]);
  for (const p of next) { if (!inField(s, p)) return p; for (const [dx, dy] of STEPS) { const q = { x: p.x + dx, y: p.y + dy }, i = q.y * s.width + q.x; if (isWalkable(s, q) && !seen.has(i)) { seen.add(i); next.push(q); } } }
  return null;
}

/** Marks every tile that can be reached on foot from here. */
export function flood(s: WorldState, from: Pos): Uint8Array {
  const seen = new Uint8Array(s.width * s.height), next = [from];
  seen[from.y * s.width + from.x] = 1;
  for (let p = next.pop(); p; p = next.pop()) for (const [dx, dy] of STEPS) {
    const q = { x: p.x + dx, y: p.y + dy };
    if (!isWalkable(s, q) || seen[q.y * s.width + q.x]) continue;
    seen[q.y * s.width + q.x] = 1; next.push(q);
  }
  return seen;
}

/** Whether something put here would cut one part of the land off from another that can be reached now. */
export function cutsOff(s: WorldState, r: Rect): boolean {
  // Once round the outside. Where every free stretch is joined up there, nobody has to go far to get past.
  const ring: Pos[] = [];
  for (let x = r.x - 1; x <= r.x + r.w; x++) ring.push({ x, y: r.y - 1 });
  for (let y = r.y; y <= r.y + r.h; y++) ring.push({ x: r.x + r.w, y });
  for (let x = r.x + r.w - 1; x >= r.x - 1; x--) ring.push({ x, y: r.y + r.h });
  for (let y = r.y + r.h - 1; y >= r.y; y--) ring.push({ x: r.x - 1, y });
  const free = ring.map(p => isWalkable(s, p)), starts = ring.filter((_, i) => free[i] && !free[(i + ring.length - 1) % ring.length]);
  if (starts.length < 2) return false;
  const now = flood(s, starts[0]!), then: WorldState = { ...s, terrain: s.terrain.slice() };
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) then.terrain[y * s.width + x] = 'wall';
  const after = flood(then, starts[0]!), at = (p: Pos): number => p.y * s.width + p.x;
  return starts.some(p => now[at(p)] && !after[at(p)]);
}

// Kept from one search to the next, since most look at a small part of the map. A tile counts only if marked by this search.
let marks = { cost: new Int32Array(0), came: new Int32Array(0), seen: new Uint32Array(0), done: new Uint32Array(0), turn: 0 };
function scratch(size: number): typeof marks {
  if (marks.cost.length !== size || marks.turn >= 0xfffffffe) marks = { cost: new Int32Array(size), came: new Int32Array(size), seen: new Uint32Array(size), done: new Uint32Array(size), turn: 0 };
  marks.turn++;
  return marks;
}

const whole = (x: number): number => Math.max(1, Math.round(x));
/** How long a step takes on stones that people laid, and off them. Walking, the search for a way and the plans for roads all go by this. */
export function stepTicks(s: WorldState, slower = walkFactor(s)): { on: number; off: number } {
  const n = num(s.rules, 'move.ticks_per_tile') * slower;
  return { on: whole(n / 2), off: whole(n) };
}
/** Of two ways that take as long, the one with fewer steps: each may cost something. A step weighs this much less than a tick. */
const TICK = 128;

const maps = new WeakMap<number[], { n: number; on: Uint8Array }>();
/** Which tiles people have paved, or null if there are none. */
export function paved(s: WorldState): Uint8Array | null {
  const laid = s.roads?.laid; if (!laid?.length) return null;
  let hit = maps.get(laid);
  if (hit?.n !== laid.length) { hit = { n: laid.length, on: new Uint8Array(s.width * s.height) }; for (const i of laid) hit.on[i] = 1; maps.set(laid, hit); }
  return hit.on;
}

/** A way that is kept free: an old path, or stones that people laid. */
export const isRoad = (s: WorldState, i: number): boolean => s.terrain[i] === 'path' || paved(s)?.[i] === 1;

/** What is looked at next: the least cost first. */
interface Queue { push(key: number, i: number): void; /** -1 when there is nothing left. */ pop(): number }
/** Where every step costs 1, a shelf for each cost beats a heap. Of the same cost, the last one in comes first. */
function shelves(): Queue {
  const all: number[][] = []; let f = 0;
  return { push: (key, i) => { (all[key] ??= []).push(i); }, pop: () => { for (; f < all.length; f++) if (all[f]?.length) return all[f]!.pop()!; return -1; } };
}
/** Where steps cost what they take, the costs may lie far apart. */
function heap(): Queue {
  const keys: number[] = [], ids: number[] = [];
  const swap = (a: number, b: number): void => { const k = keys[a]!, i = ids[a]!; keys[a] = keys[b]!; ids[a] = ids[b]!; keys[b] = k; ids[b] = i; };
  return {
    push: (key, i) => { let n = keys.push(key) - 1; ids.push(i); while (n > 0) { const up = (n - 1) >> 1; if (keys[up]! <= keys[n]!) break; swap(up, n); n = up; } },
    pop: () => {
      if (ids.length === 0) return -1;
      swap(0, ids.length - 1); const out = ids.pop()!; keys.pop();
      for (let n = 0; ;) { const l = 2 * n + 1, r = l + 1; let least = n; if (l < keys.length && keys[l]! < keys[least]!) least = l; if (r < keys.length && keys[r]! < keys[least]!) least = r; if (least === n) break; swap(n, least); n = least; }
      return out;
    },
  };
}

/** A* to the nearest tile within `range` of a block. Null when none can be reached. `direct` is the way with the fewest steps, whatever is paved or sown. */
export function pathTo(s: WorldState, from: Pos, goal: Rect, range: number, direct = false): Pos[] | null {
  if (!inside(s, from.x, from.y) || !inside(s, goal.x, goal.y)) return null;
  const { width: w, height: h, terrain } = s, blocked = obstacles(s), right = goal.x + goal.w - 1, bottom = goal.y + goal.h - 1;
  const start = from.y * w + from.x;
  const { cost, came, seen, done, turn } = scratch(w * h);
  const left = (x: number, y: number): number => Math.max(0, Math.max(goal.x - x, 0, x - right) + Math.max(goal.y - y, 0, y - bottom) - range);
  // Every step costs 1, and the estimate is exact on open ground. Once there are roads a step costs what it takes, unless a road saves nothing just now.
  const pace = stepTicks(s), quick = !direct && pace.on < pace.off ? paved(s) : null, on = quick ? pace.on * TICK + 1 : 1, off = quick ? pace.off * TICK + 1 : 1;
  const next = quick ? heap() : shelves(), crops = !direct && minded(s);
  const push = (i: number, x: number, y: number): void => { next.push(cost[i]! + left(x, y) * on, i); };
  cost[start] = 0; seen[start] = turn; push(start, from.x, from.y);
  for (let i = next.pop(); i >= 0; i = next.pop()) {
    if (done[i] === turn) continue;
    done[i] = turn;
    const x = i % w, y = (i - x) / w;
    if (left(x, y) === 0) {
      const path: Pos[] = [];
      for (let j = i; j !== start; j = came[j]!) path.push({ x: j % w, y: Math.floor(j / w) });
      return path.reverse();
    }
    for (let k = 0; k < STEPS.length; k++) {
      const nx = x + STEPS[k]![0], ny = y + STEPS[k]![1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (blocked[j] || solid(terrain[j]!)) continue;
      const sum = cost[i]! + (quick?.[j] ? on : crops && terrain[j] === 'soil' ? off * (1 + CROP) : off);
      if (seen[j] !== turn || sum < cost[j]!) { seen[j] = turn; cost[j] = sum; came[j] = i; push(j, nx, ny); }
    }
  }
  return null;
}

/** The shortest way off a piece of ground that somebody stands on, to right beside it on any side. Null if there is none. */
export function wayOff(s: WorldState, from: Pos, r: Rect): Pos[] | null {
  const came = new Map<number, number>([[from.y * s.width + from.x, -1]]), next = [from];
  for (const p of next) {
    if (distance(p, r) === 1) { const path: Pos[] = []; for (let i = p.y * s.width + p.x; came.get(i)! >= 0; i = came.get(i)!) path.push({ x: i % s.width, y: Math.floor(i / s.width) }); return path.reverse(); }
    for (const [dx, dy] of STEPS) { const q = { x: p.x + dx, y: p.y + dy }, i = q.y * s.width + q.x; if (isWalkable(s, q) && !came.has(i)) { came.set(i, p.y * s.width + p.x); next.push(q); } }
  }
  return null;
}

/** `adjacent` stops next to the target, or next to the building standing there. */
export function findPath(s: WorldState, from: Pos, to: Pos, adjacent: boolean): Pos[] | null {
  if (!adjacent) return isWalkable(s, to) ? pathTo(s, from, tile(to), 0) : null;
  const b = Object.values(s.buildings).find(x => distance(to, footprint(s.rules, x)) === 0);
  return pathTo(s, from, b ? footprint(s.rules, b) : tile(to), 1);
}

/** Behind a building nobody can be seen or met, and against the side of one they would stand under its eaves. */
const HIDDEN = 3;
export function isTucked(s: WorldState, p: Pos): boolean {
  for (const id in s.buildings) {
    const b = s.buildings[id]!, down = p.y - b.pos.y;
    if (Math.abs(b.pos.x - p.x) >= 16 || down < -HIDDEN || down >= 16) continue;
    const r = footprint(s.rules, b);
    if (r.h > 1 && down < r.h && p.x >= r.x - (down < 0 ? 0 : 1) && p.x < r.x + r.w + (down < 0 ? 0 : 1)) return true;
  }
  return false;
}
/** A free tile next to a building, below it if possible. */
export function beside(s: WorldState, r: Rect): Pos | undefined {
  for (let y = r.y + r.h; y >= r.y - 1; y--) for (let x = r.x + r.w; x >= r.x - 1; x--)
    if (distance({ x, y }, r) === 1 && isWalkable(s, { x, y })) return { x, y };
  return undefined;
}
