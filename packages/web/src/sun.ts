// Where the light comes from, and what shape of shade it makes. Nothing here knows of the page, so it can be tried alone.

export type Point = [x: number, y: number];
/** Where the shade of a point falls that is one pixel up, how dark shade is, and whether the moon makes it. */
export type Sun = { x: number; y: number; strength: number; moon: boolean };
const RISE = 5.3, SET = 20.2;
const ease = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** The sun goes from the right in the morning over to the left in the evening, and after it the moon does the same. */
export function sunAt(hour: number): Sun {
  const h = ((hour % 24) + 24) % 24, moon = h < RISE || h >= SET, t = moon ? ((h - SET + 24) % 24) / (24 - SET + RISE) : (h - RISE) / (SET - RISE);
  const high = Math.sin(Math.PI * t), long = Math.min(moon ? 1.1 : 1.9, 0.5 / (0.12 + high));
  return { x: -Math.cos(Math.PI * t) * long, y: 0.26 + 0.14 * high, strength: (moon ? 0.5 : 0.36 + 0.1 * high) * ease(Math.min(t, 1 - t) * (moon ? 9 : 16)), moon };
}

/** Takes a flat sheared picture apart into what a sprite can do: turn, stretch, turn again. */
export function lay(ax: number, ay: number, bx: number, by: number): { turn: number; w: number; h: number; first: number } {
  const e = (ax + by) / 2, f = (ax - by) / 2, g = (ay + bx) / 2, i = (ay - bx) / 2, q = Math.hypot(e, i), r = Math.hypot(f, g), a = Math.atan2(g, f), b = Math.atan2(i, e);
  return { turn: (b + a) / 2, w: q + r, h: q - r, first: (b - a) / 2 };
}

/** The line round a set of points. */
export function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o: Point, a: Point, b: Point): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (all: Point[]): Point[] => { const out: Point[] = []; for (const q of all) { while (out.length > 1 && cross(out.at(-2)!, out.at(-1)!, q) <= 0) out.pop(); out.push(q); } out.pop(); return out; };
  return [...half(p), ...half([...p].reverse())];
}
export function within(shape: Point[], x: number, y: number): boolean {
  let side = 0; for (let i = 0; i < shape.length; i++) { const a = shape[i]!, b = shape[(i + 1) % shape.length]!, c = Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])); if (c !== 0) { if (side !== 0 && c !== side) return false; side = c; } }
  return shape.length > 2;
}

/** A block with a roof on it: how long its front is, how deep it goes, how high its walls and its roof are, and how far the roof stands out. `floor`: it is only a roof on posts, open up to there. */
/** What rises through the roof: where it stands, how high its walls go and how high its own roof is on top of them. */
export type Crown = { x: number; y: number; w: number; d: number; top: number; peak: number };
export type Solid = { W: number; D: number; tall: number; ridge: number; over: number; floor?: number; chimney?: { x: number; y: number; w: number; d: number; top: number }; crown?: Crown; /** How high up the front wall still shows under the edge of the roof. */ hem?: number };
/** A place on such a block, from the middle of its ground. */
export const on = (s: Solid, x: number, y: number, z: number, rise: number, fall: number): Point => [x - s.W / 2 + (y - s.D / 2), -(x - s.W / 2) * rise + (y - s.D / 2) * fall - z];

/** The shade it throws on the ground, in one or more shapes, from the middle of its ground. */
export function shadeOf(s: Solid, sun: Sun, rise: number, fall: number): Point[][] {
  const at = (x: number, y: number, z: number): Point => { const [X, Y] = on(s, x, y, 0, rise, fall); return [X + z * sun.x, Y + z * sun.y]; }, o = s.over, low = s.floor ?? s.tall;
  const roof = [[-o, -o], [s.W + o, -o], [-o, s.D + o], [s.W + o, s.D + o]].map(([x, y]) => at(x!, y!, low)), top = [at(-o, s.D / 2, s.tall + s.ridge), at(s.W + o, s.D / 2, s.tall + s.ridge)];
  const out = [hull(s.floor === undefined ? [at(0, 0, 0), at(s.W, 0, 0), at(0, s.D, 0), at(s.W, s.D, 0), ...roof, ...top] : [...roof, ...top])];
  if (s.floor !== undefined) for (const [x, y] of [[0, 0], [s.W, 0], [0, s.D], [s.W, s.D]] as const) out.push(hull([at(x - 2, y, 0), at(x + 2, y, 0), at(x - 2, y, low), at(x + 2, y, low)]));
  const c = s.chimney; if (c) out.push(hull([s.tall, c.top].flatMap(z => [at(c.x, c.y, z), at(c.x + c.w, c.y, z), at(c.x, c.y + c.d, z), at(c.x + c.w, c.y + c.d, z)])));
  const t = s.crown; if (t) out.push(hull([...[s.tall, t.top].flatMap(z => [at(t.x, t.y, z), at(t.x + t.w, t.y, z), at(t.x, t.y + t.d, z), at(t.x + t.w, t.y + t.d, z)]), at(t.x + t.w / 2, t.y + t.d / 2, t.top + t.peak)]));
  return out;
}
/** How the light falls on the end wall to the left, the long front and the near slope: below 0 they lie in shade, above it they are lit from low down. */
export function facesOf(sun: Sun): { end: number; front: number; roof: number } {
  const side = Math.max(-1, Math.min(1, sun.x / 1.4));
  return { end: side, front: 0.15 - Math.abs(side) * 0.55, roof: 0.2 - Math.abs(side) * 0.45 };
}
