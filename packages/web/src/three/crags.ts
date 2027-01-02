import { at, dist, seeded, TILE, type Point, type World } from './space';

/** A rock of the ridge. Seen from above it has six corners. */
export type Crag = Point & { w: number; d: number; rise: number; tone: number; turn: number };
/** The large rock on each tile of the ridge, with what is left of its random numbers for the tree on it, and smaller
 * stones at its foot. */
export type Ridge = { crags: (Crag & { r: () => number })[]; stones: Crag[] };

/** How far the corners of a stone with twenty faces are from its middle, along each side. */
const CORNER = 0.4254;
const HEXAGON = [0, 1, 1, 0, -1, -1].map((u, i) => at(u * CORNER, [1, 0.618, -0.618, -1, -0.618, 0.618][i] * CORNER));
/** Between a rock and the next tile where somebody can be. */
const GAP = 0.03;

const corners = ({ x, z, w, d, turn }: Crag) => {
  const cos = Math.cos(turn),
    sin = Math.sin(turn);
  return HEXAGON.map((p) => at(x + p.x * w * cos + p.z * d * sin, z - p.x * w * sin + p.z * d * cos));
};
/** The shortest way out of this tile for a rock that reaches over it. */
function push(rock: Point[], x: number, y: number): Point | undefined {
  const half = TILE / 2 + GAP,
    mid = at((x + 0.5) * TILE, (y + 0.5) * TILE);
  let least = Infinity,
    way: Point | undefined;
  for (let i = 0; i < 5; i++) {
    // Along both sides of the tile, and across three sides of the rock. The other three are opposite to those.
    const a = rock[i - 2],
      b = rock[i - 1],
      n = i < 2 ? at(1 - i, i) : at((b.z - a.z) / dist(a, b), (a.x - b.x) / dist(a, b));
    const on = rock.map((p) => (p.x - mid.x) * n.x + (p.z - mid.z) * n.z),
      reach = half * (Math.abs(n.x) + Math.abs(n.z)),
      up = reach - Math.min(...on),
      down = Math.max(...on) + reach;
    if (up <= 0 || down <= 0) return undefined;
    const far = Math.min(up, down),
      sign = up < down ? 1 : -1;
    if (far < least) {
      least = far;
      way = at(n.x * sign * far, n.z * sign * far);
    }
  }
  return way;
}
const covers = (rock: Point[], p: Point) =>
  rock.every((a, i) => {
    const b = rock[(i + 1) % 6];
    return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x) <= 0;
  });

/** The rocks at the edge of the land. None reaches over a tile where somebody can walk: it stands further back, and is
 * smaller only where the ridge is too narrow for it. */
export function ridge({ terrain, width, height }: Pick<World, 'terrain' | 'width' | 'height'>): Ridge {
  const kind = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? undefined : terrain[y * width + x];
  const walked = (x: number, y: number) => {
    const k = kind(x, y);
    return !!k && k !== 'wall' && k !== 'water';
  };
  const around = (p: Point, far: number, found: (x: number, y: number) => void) => {
    const x = Math.floor(p.x / TILE),
      y = Math.floor(p.z / TILE);
    for (let j = y - far; j <= y + far; j++) for (let i = x - far; i <= x + far; i++) found(i, j);
  };
  /** Move it out of the tiles around it, if that takes no more than a few steps. */
  const fit = (rock: Crag, far: number): Crag | undefined => {
    let c = rock;
    for (let step = 0; step < 14; step++) {
      const shape = corners(c);
      let way: Point | undefined;
      around(c, 2, (x, y) => {
        const p = walked(x, y) ? push(shape, x, y) : undefined;
        if (p && (!way || Math.hypot(p.x, p.z) > Math.hypot(way.x, way.z))) way = p;
      });
      if (!way) return c;
      c = { ...c, x: c.x + way.x * 1.01, z: c.z + way.z * 1.01 };
      if (dist(c, rock) > far) return undefined;
    }
    return undefined;
  };
  const crags: Ridge['crags'] = [],
    stones: Crag[] = [],
    shapes = new Map<number, Point[][]>();
  const keep = (c: Crag) => {
    const k = Math.floor(c.x / TILE) + Math.floor(c.z / TILE) * (width + 8);
    shapes.set(k, [...(shapes.get(k) ?? []), corners(c)]);
  };
  const edge: [number, number][] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (kind(x, y) !== 'wall') continue;
      const r = seeded(x * 1371 + y * 181 + 32253);
      // Keep the foot of the ridge outside the last walkable tiles.
      const rim = (i: number, n: number) => (i + 0.5) * TILE + (i < 2 ? -0.76 : i >= n - 2 ? 0.76 : 0);
      const px = rim(x, width);
      const d = Math.min(x, y, width - x - 1, height - y - 1);
      const rise = Math.max(0.3, 3.8 - d * 0.85) + r() * 0.94 + 1.7 * Math.sin(px * 0.22) ** 2;
      const whole = { x: px, z: rim(y, height), w: 3.88, d: 3.52, rise, tone: r(), turn: r() * Math.PI };
      let c: Crag | undefined;
      for (let size = 1; !c && size > 0.2; size -= 0.1)
        c = fit({ ...whole, w: whole.w * size, d: whole.d * size, rise: rise * (0.15 + 0.85 * size) }, 1.5);
      if (c) {
        crags.push({ ...c, r });
        keep(c);
      }
      let near = false;
      around(whole, 1, (i, j) => (near ||= walked(i, j)));
      if (near) edge.push([x, y]);
    }
  // What the large rocks leave bare at the edge is covered with smaller ones.
  for (const [x, y] of edge) {
    const r = seeded(x * 911 + y * 3571 + 77);
    for (let n = 0; n < 4; n++) {
      const near: Point[][] = [];
      around(at((x + 0.5) * TILE, (y + 0.5) * TILE), 3, (i, j) =>
        near.push(...(shapes.get(i + j * (width + 8)) ?? []))
      );
      const bare: Point[] = [];
      for (let j = 0; j < 6; j++)
        for (let i = 0; i < 6; i++) {
          const p = at((x + (i + 0.5) / 6) * TILE, (y + (j + 0.5) / 6) * TILE);
          if (!near.some((s) => covers(s, p))) bare.push(p);
        }
      if (bare.length < 4) break;
      const p = bare[Math.floor(r() * bare.length)],
        tone = r(),
        turn = r() * Math.PI,
        high = 0.45 + 0.55 * r();
      for (const size of [1.9, 1.5, 1.1, 0.8]) {
        const c = fit({ ...p, w: size, d: size * 0.87, rise: size * high, tone, turn }, size * 0.6);
        if (!c) continue;
        stones.push(c);
        keep(c);
        break;
      }
    }
  }
  return { crags, stones };
}
