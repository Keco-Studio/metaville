import { own, type Building, type Pos, type RuleSet, type Terrain, type WorldState } from '@metaville/shared';

/** A block of tiles: a building's footprint, or a single tile. */
export type Rect = { x: number; y: number; w: number; h: number };

export const tile = (p: Pos): Rect => ({ x: p.x, y: p.y, w: 1, h: 1 });
export function footprint(r: RuleSet, b: Pick<Building, 'kind' | 'pos'>): Rect {
  const d = own(r.buildings, b.kind);
  return { x: b.pos.x, y: b.pos.y, w: d?.w ?? 1, h: d?.h ?? 1 };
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

/** A* to the nearest tile within `range` of a block. Null when none can be reached. */
export function pathTo(s: WorldState, from: Pos, goal: Rect, range: number): Pos[] | null {
  if (!inside(s, from.x, from.y) || !inside(s, goal.x, goal.y)) return null;
  const { width: w } = s, blocked = obstacles(s);
  const start = from.y * w + from.x;
  const cost = new Int32Array(w * s.height).fill(-1), came = new Int32Array(w * s.height).fill(-1);
  const left = (i: number): number => Math.max(0, distance({ x: i % w, y: Math.floor(i / w) }, goal) - range);
  // Every step costs 1 and the estimate is exact on open ground, so buckets by total cost beat a heap.
  const buckets: number[][] = [];
  const push = (i: number): void => { (buckets[cost[i]! + left(i)] ??= []).push(i); };
  cost[start] = 0; push(start);
  const done = new Uint8Array(w * s.height);
  for (let f = 0; f < buckets.length; f++) {
    const bucket = buckets[f];
    while (bucket?.length) {
      const i = bucket.pop()!;
      if (done[i]) continue;
      done[i] = 1;
      if (left(i) === 0) {
        const path: Pos[] = [];
        for (let j = i; j !== start; j = came[j]!) path.push({ x: j % w, y: Math.floor(j / w) });
        return path.reverse();
      }
      const x = i % w, y = Math.floor(i / w);
      for (const [dx, dy] of STEPS) {
        if (!inside(s, x + dx, y + dy)) continue;
        const j = i + dy * w + dx;
        if (blocked[j] || solid(s.terrain[j]!)) continue;
        const next = cost[i]! + 1;
        if (cost[j] === -1 || next < cost[j]!) { cost[j] = next; came[j] = i; push(j); }
      }
    }
  }
  return null;
}

/** `adjacent` stops next to the target, or next to the building standing there. */
export function findPath(s: WorldState, from: Pos, to: Pos, adjacent: boolean): Pos[] | null {
  if (!adjacent) return isWalkable(s, to) ? pathTo(s, from, tile(to), 0) : null;
  const b = Object.values(s.buildings).find(x => distance(to, footprint(s.rules, x)) === 0);
  return pathTo(s, from, b ? footprint(s.rules, b) : tile(to), 1);
}
