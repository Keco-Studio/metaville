import { at, cell, seeded, TILE, type Point, type World } from './space';

/** The rock of the ridge on this tile. It reaches well over its edges. */
export function crag(x: number, y: number, w: number, h: number) {
  const r = seeded(x * 1371 + y * 181 + 32253);
  // Keep the foot of the ridge outside the last walkable tiles.
  const rim = (i: number, n: number) => (i + 0.5) * TILE + (i < 2 ? -0.76 : i >= n - 2 ? 0.76 : 0);
  const px = rim(x, w),
    pz = rim(y, h);
  const d = Math.min(x, y, w - x - 1, h - y - 1);
  const rise = Math.max(0.3, 3.8 - d * 0.85) + r() * 0.94 + 1.7 * Math.sin(px * 0.22) ** 2;
  const tone = r(),
    turn = r() * Math.PI;
  return { x: px, z: pz, w: 3.88, d: 3.52, rise, tone, turn, r };
}

/** How far the corners of a stone with twelve faces are from its middle, along each side. */
const CORNER = 0.467;
/** Is this in one of the rocks of the ridge, or closer to it than this? Seen from above they have six corners. */
export function inCrag(p: Point, gap: number, { terrain, width, height }: World) {
  const c = cell(p);
  for (let y = Math.max(0, c.y - 2); y <= Math.min(height - 1, c.y + 2); y++)
    for (let x = Math.max(0, c.x - 2); x <= Math.min(width - 1, c.x + 2); x++) {
      if (terrain[y * width + x] !== 'wall') continue;
      const o = crag(x, y, width, height),
        q = at(p.x - o.x, p.z - o.z),
        cos = Math.cos(o.turn),
        sin = Math.sin(o.turn);
      const u = Math.abs(q.x * cos - q.z * sin) / o.w,
        v = Math.abs(q.x * sin + q.z * cos) / o.d;
      if (u < CORNER + gap / o.w && v + 0.618 * u < CORNER + (1.176 * gap) / o.d) return true;
    }
  return false;
}
