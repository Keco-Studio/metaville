import type { Building, ResourceNode, Terrain } from '@metaville/shared';
import { cl, fl, hash, noise } from './pixels';

type Village = { buildings: Building[]; nodes: ResourceNode[]; sizes: Record<string, { w: number; h: number }> };
const SCALE = 8;

/** Soft patches of trampled grass between the original huts. No paved tiles, movement
 * bonuses or new building restrictions. Keep a low resolution mask, shared by chunks. */
export class Footways {
  private readonly mask: Uint8Array;
  private readonly stride: number;
  constructor(terrain: Terrain[], width: number, height: number, village: Village) {
    this.stride = width * SCALE;
    this.mask = new Uint8Array(this.stride * height * SCALE);
    const huts = village.buildings.filter(b => b.kind === 'hut' && !b.site);
    if (!huts.length) return;
    const cost = Uint8Array.from(terrain, (t, i) => t === 'water' || t === 'wall' || t === 'soil' ? 0 :
      t === 'path' ? 2 : 5 + fl(noise(i % width / 4, fl(i / width) / 4, 82) * 14));
    for (const b of village.buildings) {
      const size = village.sizes[b.kind] ?? { w: 1, h: 1 };
      for (let j = 0; j < size.h; j++) for (let i = 0; i < size.w; i++) cost[(b.pos.y + j) * width + b.pos.x + i] = 0;
    }
    for (const n of village.nodes) {
      const k = n.pos.y * width + n.pos.x;
      if (n.kind === 'field') for (let j = 0; j < 2; j++) cost.fill(0, k + j * width - 2, k + j * width + 3);
      else cost[k] = 0;
    }
    // The low point of the green, or the nearest clear patch, is the common destination.
    const cx = huts.reduce((n, b) => n + b.pos.x + 2, 0) / huts.length;
    const cy = huts.reduce((n, b) => n + b.pos.y + 3, 0) / huts.length;
    let nearest = Infinity, root = -1;
    for (let k = 0; k < cost.length; k++) if (cost[k]) {
      const d = Math.hypot(k % width - cx, fl(k / width) - cy);
      if (d < nearest) { nearest = d; root = k; }
    }
    if (root < 0) return;
    // Grow from the green, connecting each door to the nearest branch already worn.
    const joined = new Set([root]);
    const doors = huts.map(({ pos: { x, y } }) => {
      this.dab(x + 1.7, y + 2.4, 2.55, 2, 0.98);
      return (y + 3) * width + x + 1;
    });
    const far = (k: number): number => Math.hypot(k % width - cx, fl(k / width) - cy);
    for (const door of doors.sort((a, b) => far(a) - far(b))) {
      const route = branch(cost, width, door, joined);
      for (const k of route) joined.add(k);
      for (let i = 0; i < route.length; i++) {
        const k = route[i]!, prev = route[i - 1] ?? k, next = route[i + 1] ?? k;
        const radius = 0.77 + hash(k, 2, 75) * 0.26;
        // Smooth the bends between successive tiles.
        for (let t = 0; t < 1; t += 0.16) {
          const a = (1 - t) ** 2 / 2, b = t * t / 2, c = 1 - a - b;
          const x = a * (prev % width) + c * (k % width) + b * (next % width);
          const y = a * fl(prev / width) + c * fl(k / width) + b * fl(next / width);
          this.dab(x + 0.5, y + 0.5, radius, radius, 0.9);
        }
      }
    }
  }

  private dab(x: number, y: number, rx: number, ry: number, power: number): void {
    for (let j = fl((y - ry) * SCALE); j <= (y + ry) * SCALE; j++) for (let i = fl((x - rx) * SCALE); i <= (x + rx) * SCALE; i++) {
      if (i < 0 || i >= this.stride) continue;
      const k = j * this.stride + i, d = ((i / SCALE - x) / rx) ** 2 + ((j / SCALE - y) / ry) ** 2;
      if (k >= 0 && k < this.mask.length) this.mask[k] = Math.max(this.mask[k]!, cl(1.15 - d * 1.2) * power * 255);
    }
  }

  at(x: number, y: number): number {
    const u = x * SCALE, v = y * SCALE, i = fl(u), j = fl(v), k = j * this.stride + i;
    if (i < 0 || i >= this.stride - 1 || k < 0 || k + this.stride + 1 >= this.mask.length) return 0;
    const row = (a: number): number => this.mask[a]! * (1 - u + i) + this.mask[a + 1]! * (u - i);
    return (row(k) * (1 - v + j) + row(k + this.stride) * (v - j)) / 255;
  }
}

/** On blocked rim tiles continue the adjacent coastline or hillside to the edge of the view. */
export function rim(terrain: Terrain[], width: number, height: number, x: number, y: number): Terrain {
  const tx = cl(x, 2, width - 3), ty = cl(y, 2, height - 3);
  if (terrain[ty * width + tx] === 'water') return 'water';
  const n = noise(x / 6, y / 5, 98);
  if ((y < 12 && x > 18 && x < 78) || n < 0.26) return 'hill';
  // The southern meadows run out of sight beyond the fields.
  if (y >= height - 8 && x > 17 && x < width - 12) return 'tall_grass';
  return n > 0.6 ? 'tall_grass' : 'forest';
}

// Integer costs allow a bucket queue. A diagonal can only cross an open corner.
function branch(cost: Uint8Array, width: number, door: number, joined: Set<number>): number[] {
  const dist = new Float64Array(cost.length).fill(Infinity), back = new Int32Array(cost.length).fill(-1);
  const queue: number[][] = [[door]];
  if (!cost[door]) return [];
  dist[door] = 0;
  for (let d = 0; d < queue.length; d++) for (const k of queue[d] ?? []) {
    if (dist[k] !== d) continue;
    if (joined.has(k)) {
      const route = [];
      for (let p = k; p !== -1; p = back[p]!) route.push(p);
      return route;
    }
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = k + j * width + i;
      if (!cost[p] || Math.abs(p % width - k % width) > 1 || (i && j && (!cost[k + i] || !cost[k + j * width]))) continue;
      const length = d + cost[p]! + (i && j ? 4 : 0);
      if (length >= dist[p]!) continue;
      dist[p] = length; back[p] = k; (queue[length] ??= []).push(p);
    }
  }
  return [];
}
