import type { Terrain, WorldState } from '@metaville/shared';
import { int, next } from './rng';

type Spot = readonly [number, number];

/** The catchment changes with the seed, independently of the residents' random choices.
 * Leave a two-tile rim for opening new regions and clear ground for each approach. */
export function valley(s: WorldState, seed: number, wild: boolean): void {
  const rng = { s: seed ^ 0x35f5a }, a = next(rng) * 6, b = next(rng) * 6;
  const wave = (i: number): number => Math.sin(i * 0.17 + a) + 0.5 * Math.sin(i * 0.48 + b);
  const shore = wild ? 83 : 79, lastX = s.width - 1, lastY = s.height - 1;
  for (let y = 2; y < s.height - 2; y++) for (let x = 2; x < s.width - 2; x++) {
    const i = y * s.width + x;
    const set = (to: Terrain): void => { s.terrain[i] = to; };
    const rough = next(rng) - 0.5;
    // A broken ridgeline, the woods running down its western flank.
    if (x < 21 + 3 * wave(y) + rough && y > 19 + 4 * wave(x) && y < 78 + 5 * wave(40 + x)) set('forest');
    if (y < 15 + 3.1 * wave(x + 9) + rough && x > 25 + 4 * wave(10 + y) && x < 74 + 6 * wave(y)) set('hill');
    if (y > 90 + 2 * wave(x) + rough || (x < 14 && y > 74 + 4 * wave(x))) set('tall_grass');
    // The lake opens out to the east. Never leave a strip of dry land behind it.
    const cape = Math.max(0, Math.abs(y - 47) - 17);
    if (x >= shore + 3 * wave(y + 11) + cape * cape / 10 + rough) set('water');
    // Bluffs, not a fence around a square. Leave room behind the farm strips.
    const west = 4 + 1.6 * wave(y), north = 5 + 2 * wave(x + 20);
    const south = 3.6 + 1.2 * wave(x + 10), east = 5 + 2 * wave(y + 7);
    // Passes for travellers and the roads into newly opened regions.
    if ((x >= 86 && Math.abs(y - (14 + Math.round(a))) < 2) ||
        (y >= 87 && Math.abs(x - (40 + Math.round(b * 3))) < 2) ||
        (x < 10 && Math.abs(y - 47) < 2)) continue;
    const corner = Math.max(0, 15 - Math.min(x, lastX - x) - Math.min(y, lastY - y));
    if (Math.min(x - west, y - north, lastX - x - east, lastY - y - south) + rough < corner * 0.65 && s.terrain[i] !== 'water') set('wall');
  }
}

/** Choose actual clearings, leaving room for the two plots, a way around them and a shared green.
 * At full population keep a reserve of staggered clearings so a bad draw can never exhaust them. */
export function clearings(s: WorldState, count: number, seed: number): Spot[] {
  const rng = { s: seed ^ 0x1d7c9 }, spots: Spot[] = [];
  const free = (x: number, y: number): boolean => {
    if (x <= 56 && x + 4 >= 40 && y <= 54 && y + 8 >= 40) return false;
    if (spots.some(([u, v]) => Math.abs(u - x) < 9 && Math.abs(v - y) < 11)) return false;
    for (let j = y - 1; j <= y + 9; j++) for (let i = x - 1; i <= x + 5; i++)
      if (s.terrain[j * s.width + i] !== 'grass') return false;
    return true;
  };
  if (count <= 11) {
    for (let i = 0; i < 800 && spots.length < count; i++) {
      const x = int(rng, 26, 71), y = int(rng, 24, i < 250 ? 62 : 72);
      if (free(x, y)) spots.push([x, y]);
    }
    if (spots.length === count) return spots;
    spots.length = 0;
  }
  for (let row = 0; row < 6; row++) {
    const offset = int(rng, 0, 2);
    for (let col = 0; col < 5; col++) {
      if (row === 2 && col > 0 && col < 4) continue;
      const x = 26 + offset + 11 * col + int(rng, 0, 1), y = 21 + 12 * row + int(rng, -1, 0);
      if (count <= 11 && !free(x, y)) continue;
      spots.push([x, y]);
    }
  }
  return spots.sort(([x, y], [u, v]) => Math.hypot(x - 48, y - 45) - Math.hypot(u - 48, v - 45));
}
