import { rim } from './art/footways';
import type { Building, ResourceNode, Terrain } from '@metaville/shared';
import { hash, noise } from './art/pixels';

export type Decor = { kind: string; v: number; /** Which sides are open: up, right, down, left. */ sides?: boolean[]; x: number; y: number; flat?: boolean };
type Map_ = { width: number; height: number; terrain: Terrain[]; buildings: Building[]; nodes: ResourceNode[]; sizes: Record<string, { w: number; h: number }> };

/**
 * Trees round the edge, rocks along the shore, lamps and flowers. Only for looks: nothing here is in the
 * world itself, so anything solid stands only where nobody can walk. Always the same for the same map.
 */
export function decorate(w: Map_): Decor[] {
  const out: Decor[] = [], at = (x: number, y: number): Terrain | undefined => (x < 0 || y < 0 || x >= w.width || y >= w.height ? undefined : w.terrain[y * w.width + x]);
  const taken = new Set<string>(), key = (x: number, y: number): string => `${x},${y}`;
  for (const n of w.nodes) for (let j = -1; j < 2; j++) for (let i = -2; i < 3; i++) taken.add(key(n.pos.x + i, n.pos.y + j));
  for (const b of w.buildings) { const d = w.sizes[b.kind] ?? { w: 1, h: 1 }; for (let j = -2; j <= d.h; j++) for (let i = -1; i <= d.w; i++) taken.add(key(b.pos.x + i, b.pos.y + j)); }
  // Where people begin with a hut they dig their gardens themselves, and nothing wild grows in them.
  for (const { garden: g } of w.buildings) if (g) for (let j = -1; j < 3; j++) for (let i = -1; i < 4; i++) taken.add(key(g.at.x + i, g.at.y + j));
  // Elsewhere there is one beside some of the houses, where there is room for it.
  if (!w.sizes.hut) for (const b of w.buildings) if (b.kind === 'house' && hash(b.pos.x, b.pos.y, 109) < 0.75) {
    const d = w.sizes.house ?? { w: 4, h: 3 }, spots = [[b.pos.x + d.w + 1, b.pos.y + 1], [b.pos.x - 4, b.pos.y + 1], [b.pos.x + 1, b.pos.y + d.h + 2]] as const;
    const free = spots.find(([X, Y]) => [0, 1].every(j => [0, 1, 2].every(i => at(X + i, Y + j) === 'grass' && !taken.has(key(X + i, Y + j)))));
    if (!free) continue;
    for (let j = -1; j < 3; j++) for (let i = -1; i < 4; i++) taken.add(key(free[0] + i, free[1] + j));
    out.push({ kind: 'garden', v: Math.floor(hash(b.pos.x, b.pos.y, 110) * 4), x: free[0] + 1.5, y: free[1] + 1, flat: true });
  }
  const road = (x: number, y: number): boolean => at(x, y) === 'path';
  /** The first ground that is no road, going one way from here. */
  const past = (x: number, y: number, dx: number, dy: number): Terrain | undefined => { for (let n = 1; n < 7; n++) if (!road(x + dx * n, y + dy * n)) return at(x + dx * n, y + dy * n); return undefined; };
  /** On a wide open place, not just a road. */
  const wide = (x: number, y: number): boolean => { let n = 0; for (let j = -3; j < 4; j++) for (let i = -3; i < 4; i++) if (road(x + i, y + j)) n++; return road(x, y) && n >= 41; };
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
    if (road(x, y)) {
      const over = past(x, y, 0, -1) === 'water' && past(x, y, 0, 1) === 'water', down = !over && past(x, y, -1, 0) === 'water' && past(x, y, 1, 0) === 'water';
      if (over || down) out.push({ kind: over ? 'bridge-along' : 'bridge-down', v: (x * 3 + y) % 4, x: x + 0.5, y: y + 0.28, flat: true, sides: over ? [!road(x, y - 1), !road(x, y + 1)] : [!road(x - 1, y), !road(x + 1, y)] });
      else if (wide(x, y)) out.push({ kind: 'cobbles', v: (x * 5 + y * 3) % 7, x: x + 0.5, y: y + 0.5, flat: true, sides: [!wide(x, y - 1), !wide(x + 1, y), !wide(x, y + 1), !wide(x - 1, y)] });
    }
    const t = at(x, y)!, r = hash(x, y, 101), v = Math.floor(hash(x, y, 102) * 12), near = (k: Terrain): boolean => at(x - 1, y) === k || at(x + 1, y) === k || at(x, y - 1) === k || at(x, y + 1) === k;
    const put = (kind: string, n = v, flat = false): void => { out.push({ kind, v: n, x: x + 0.5 + (hash(x, y, 103) - 0.5) * 0.5, y: y + 0.8 + hash(x, y, 104) * 0.2, flat }); };
    if (t === 'wall') {
      const ground = rim(w.terrain, w.width, w.height, x, y);
      if (ground === 'forest' && r < 0.44) put('edge');
      if (ground === 'hill' && r < 0.38) put('shore');
      if (ground === 'tall_grass' && r < 0.18) put('flowers', v % 6);
      continue;
    }
    if (taken.has(key(x, y))) continue;
    if (t === 'water') { if (near('grass') || near('tall_grass') || near('forest')) { if (r < 0.42) put('shore'); } else if (r < 0.05) put('lily', v, true); continue; }
    if (t === 'path') continue;
    if (near('water')) { if (r < 0.5) put('reeds', v % 4); continue; }
    if (near('path')) { if (t === 'grass' && x % 8 === 3 && at(x, y + 1) === 'path') out.push({ kind: 'lamp', v: 0, x: x + 0.5, y: y + 0.7 }); else if (r < 0.2) put('flowers', v % 6); continue; }
    if (near('soil') && t === 'grass') { if (r < 0.3) put('sunflowers', v % 3); continue; }
    if (t === 'soil') continue;
    if (r < (t === 'grass' ? (noise(x / 4.2, y / 3.6, 71) > 0.54 ? 0.3 : 0.05) : 0.09)) put('flowers', v % 6);
  }
  return out;
}
