import type { Building, ResourceNode, Terrain } from '@metaville/shared';
import { hash, noise } from './art/pixels';

export type Decor = { kind: string; v: number; x: number; y: number; flat?: boolean };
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
  for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
    const t = at(x, y)!, r = hash(x, y, 101), v = Math.floor(hash(x, y, 102) * 12), near = (k: Terrain): boolean => at(x - 1, y) === k || at(x + 1, y) === k || at(x, y - 1) === k || at(x, y + 1) === k;
    const put = (kind: string, n = v, flat = false): void => { out.push({ kind, v: n, x: x + 0.5 + (hash(x, y, 103) - 0.5) * 0.5, y: y + 0.8 + hash(x, y, 104) * 0.2, flat }); };
    if (t === 'wall') { if ((x + y) % 2 === 0 && r < 0.8) put('edge'); continue; }
    if (taken.has(key(x, y))) continue;
    if (t === 'water') { if (near('grass') || near('tall_grass') || near('forest')) { if (r < 0.42) put('shore'); } else if (r < 0.05) put('lily', v, true); continue; }
    if (t === 'path') continue;
    if (near('water')) { if (r < 0.5) put('reeds', v % 4); continue; }
    if (near('path')) { if (t === 'grass' && x % 8 === 3 && at(x, y + 1) === 'path') out.push({ kind: 'lamp', v: 0, x: x + 0.5, y: y + 0.7 }); else if (r < 0.2) put('flowers', v % 6); continue; }
    if (near('soil') && t === 'grass') { if (r < 0.3) put('sunflowers', v % 3); continue; }
    if (t === 'soil') continue;
    if (r < (t === 'grass' ? (noise(x / 4.2, y / 3.6, 71) > 0.54 ? 0.3 : 0.05) : 0.09)) put('flowers', v % 6);
  }
  // Woods beyond the edge of the map, so that the town does not end in the middle of nowhere.
  const ring = 6;
  for (let y = -ring; y < w.height + ring; y++) for (let x = -ring; x < w.width + ring; x++) if ((x < 0 || y < 0 || x >= w.width || y >= w.height) && hash(x, y, 105) < 0.3) out.push({ kind: 'edge', v: Math.floor(hash(x, y, 106) * 12), x: x + hash(x, y, 107), y: y + hash(x, y, 108) });
  return out;
}
