import { tipOf, type Tool } from './people';
import { own } from '@metaville/shared';
import { BROAD, EDGE, barrel, beam, hasUpstairs, insideOf, masonry, noting, place, slab, takes, type Taken, type To } from './buildings';
import { FLIGHT, TWO_HIGH, UPSTAIRS, barrow, bed, bookcase, chest, counter, dresser, feast, gallery, grinder, picture, pot, rack, rail, scales, stairs, stick, tradeThings, tub } from './fittings';
import { FALL, RISE } from './angle';
import { hut } from './sites';
import { Floor } from '../indoors';
import { P, Sprite, at, cl, fl, foliage, hash, noise, type Ramp } from './pixels';

/** Places for goods of these kinds, one for each piece. */
export type Store = { items: readonly string[]; at: [number, number][] };
/**
 * A building with its roof and its two near walls taken away. `base` is the same point of the ground as in the picture of
 * the building, so that one can take the place of the other. All points are places in the picture.
 */
export type Room = {
  sprite: Sprite; base: [number, number];
  /** Where people stand. The first is at the work table, and looks at it. */
  spots: [number, number][];
  /** Where guests sit, each on a stool of their own, and whether they look to the left from it. */
  seats?: [number, number][]; looks?: boolean[];
  /** The seat for whoever only rests here, and whether they look to the left from it. */
  sit?: { at: [number, number]; flip: boolean };
  /** Every bed: where a sleeper lays their head. */
  beds?: [number, number][];
  /** Where whoever finds no bed left lies on a bedroll on the floor: the place of their head. */
  rolls?: [number, number][]; /** Where one lies down on each of them from. */ besides?: [number, number][]; /** The floor under each of them, which nobody treads on while somebody lies there, and which of the places to stand are on it. */ mats?: Taken[]; covers?: number[][];
  /** The way up to the beds, from the foot of the stairs. */
  climb?: [number, number][];
  /** Where one gets into each of the beds: from the way along the upper floor, or at its foot. */
  aisles?: [number, number][];
  /** Where the cat lies when it comes in. */
  mat?: [number, number];
  /** Where somebody stands who works there with this tool, turned to the left: at the end of the table, so that the tool meets the work. */
  maker(): [number, number];
  /** Where whoever bakes stands to reach into the oven, and where the loaves are then. */
  oven?: { at: [number, number]; work: [number, number] };
  /** How large the floor is, and what of it is taken up by what stands there. */
  floor?: { W: number; D: number; taken: Taken[]; /** The way in is at the left end, not in the front. */ end?: true };
  /** Places for goods, on shelves, on the floor or in crates. They are empty: what the house really has is laid there as it comes and goes. */
  stores: Store[];
  /** What is being made lies here. */
  work: [number, number];
  /** Where fire burns, where steam or dust rises, where the millstone turns, and where a sleeper's feet and head go. */
  fire?: [number, number]; steam?: [number, number]; stone?: [number, number]; bed?: [number, number];
};
const HIGH = 72;
/** How far along the work is: things laid out, under way, or done. */
export type Part = 0 | 1 | 2;

type Walls = { paint: Ramp; low: Ramp; floor: Ramp; tiled?: boolean; /** What is painted on the walls. */ print?: 'dots' | 'stripes' | 'sprigs' };
const WALLS: Record<string, Walls> = {
  inn: { paint: P.plaster, low: P.red, floor: P.wood }, bakery: { paint: P.gold, low: P.wood, floor: P.stone, tiled: true, print: 'dots' },
  healer: { paint: P.green, low: P.plaster, floor: P.wood, print: 'sprigs' }, workshop: { paint: P.wood, low: P.wood, floor: P.dirt }, mill: { paint: P.stone, low: P.stone, floor: P.wood },
};
const HOME: Walls[] = [
  { paint: P.plaster, low: P.blue, floor: P.wood }, { paint: P.pink, low: P.plaster, floor: P.wood, print: 'dots' }, { paint: P.hay, low: P.green, floor: P.wood }, { paint: P.teal, low: P.wood, floor: P.wood, print: 'stripes' },
  { paint: P.green, low: P.plaster, floor: P.wood, print: 'dots' }, { paint: P.plaster, low: P.red, floor: P.wood, print: 'stripes' }, { paint: P.blue, low: P.plaster, floor: P.wood, print: 'stripes' }, { paint: P.violet, low: P.wood, floor: P.wood, print: 'dots' },
];

/** A twig with two leaves, over and over: for a wall. */
const sprig = (x: number, y: number): number => { const u = (x + (fl(y / 12) & 1) * 8) % 16, v = y % 12; return (u === 5 && v > 2 && v < 8) || (v === 4 && (u === 3 || u === 7)) || (v === 3 && (u === 2 || u === 8)) ? -0.24 : -0.04; };
/** One wall seen from inside, flat: paint above, panels below, and a window. */
function inner(kind: string, w: number, k: Walls, windows: number[], seed: number, night: boolean, two = false): Sprite {
  if (two) {
    // The upper floor has walls of its own on top of those below.
    const all = new Sprite(w, TWO_HIGH), low = inner(kind, w, k, windows, seed, night), up = inner(kind, w, { ...k, low: k.paint }, windows.map(x => x + (w > 90 ? fl(w * 0.4) : 0)).filter(x => x + 24 < w), seed + 9, night);
    for (let y = 0; y < TWO_HIGH; y++) for (let x = 0; x < w; x++) { const from = y < TWO_HIGH - UPSTAIRS ? up : low, j = y < TWO_HIGH - UPSTAIRS ? y : y - (TWO_HIGH - UPSTAIRS); if (from.on(x, j)) all.px(x, y, from.color(x, j)); }
    return all;
  }
  const s = new Sprite(w, HIGH);
  if (kind === 'mill') masonry(s, 0, 0, w, HIGH, seed, 12);
  else for (let y = 0; y < HIGH; y++) for (let x = 0; x < w; x++) {
    const low = y > HIGH - 24, t = low ? 0.62 - (x % 8 === 0 ? 0.26 : 0) + (y === HIGH - 23 ? 0.24 : 0) : kind === 'workshop' ? 0.52 - (y % 9 === 0 ? 0.24 : 0) + (noise(x / 9, fl(y / 9), seed) - 0.5) * 0.2 : 0.82 + (k.print === 'stripes' ? (x % 12 < 6 ? 0.08 : -0.09) : k.print === 'dots' ? ((x + (fl(y / 9) & 1) * 6) % 12 < 2 && y % 9 < 2 ? 0.17 : -0.02) : k.print === 'sprigs' ? sprig(x, y) : hash(x, y, seed) > 0.985 ? -0.1 : -0.04) - (kind !== 'house' ? 0 : fl(x / 6) & 1 ? 0.12 : 0);
    s.px(x, y, at(low ? k.low : k.paint, cl(t)));
  }
  beam(s, 0, 0, w, 5); beam(s, 0, HIGH - 3, w, 3);
  for (const x of windows) {
    s.rect(x - 2, 12, 22, 24, P.wood[1]!); s.rect(x - 2, 12, 22, 1, P.wood[4]!);
    for (let j = 0; j < 20; j++) for (let i = 0; i < 18; i++) s.px(x + i, 14 + j, night ? (hash(i, j, x) > 0.985 && j < 12 ? P.plaster[4]! : j > 13 ? P.leaf[0]! : P.blue[0]!) : j > 13 ? P.leaf[(i + j) % 5 < 2 ? 4 : 3]! : P.water[j < 7 ? 5 : 4]!);
    s.rect(x + 8, 14, 2, 20, P.wood[3]!); s.rect(x, 23, 18, 1, P.wood[3]!);
    for (const [a, r] of [[-3, k.low], [15, k.low]] as const) for (let j = 0; j < 20 - (a > 0 ? 0 : 1); j++) for (let i = 0; i < 6; i++) s.px(x + a + i, 12 + j, at(r === P.plaster ? P.red : r, cl(0.76 - (i % 3) * 0.12)));
  }
  return s;
}

/** A shelf on the back wall with things on it. */
function shelf(s: Sprite, to: To, x: number, z: number, w: number, things: (s: Sprite, x: number, y: number, n: number) => void, each = 9): void {
  slab(s, to, x, 0, z, w, 7, 2, P.wood);
  for (let n = Math.floor((w - 6) / each); n >= 0; n--) { const [X, Y] = to(x + 5 + n * each, 4, z + 3); things(s, X, Y, n); }
}
const bottle = (s: Sprite, x: number, y: number, n: number): void => { const r = [P.green, P.violet, P.red, P.teal, P.gold][n % 5]!, tall = 6 + (n * 7) % 4; s.rect(x - 2, y - tall, 5, tall, r[2]!); s.rect(x - 1, y - tall + 1, 1, tall - 2, r[5] ?? r[4]!); s.rect(x - 1, y - tall - 3, 3, 3, P.plaster[3]!); };
const jar = (s: Sprite, x: number, y: number, n: number): void => { s.ball(x, y - 4, 3.6, 4, [P.wood, P.blue, P.plaster][n % 3]!, 0.7); s.rect(x - 2, y - 9, 5, 2, P.red[2]!); };
const loaf = (s: Sprite, x: number, y: number): void => { s.ball(x, y - 3, 5, 3.4, P.gold, 0.56); for (const i of [-2, 1]) s.rect(x + i, y - 5, 1, 3, P.gold[5]!); };
/** A pie in its dish: a crust with a wavy edge, and berries showing through. */
const pie = (s: Sprite, x: number, y: number, r: number): void => { s.ball(x, y - 2, r, r * 0.45, P.plaster, 0.7); s.ball(x, y - 3, r - 0.5, r * 0.42, P.gold, 0.6); for (let i = -r + 2; i < r - 1; i += 3) { s.px(x + i, y - 2, P.gold[5]!); s.rect(x + i, y - 4, 2, 1, P.red[3]!); } };
const plate = (s: Sprite, x: number, y: number, n: number): void => { s.ball(x, y - 4, 4, 4.4, P.plaster, 0.86); s.ball(x, y - 4, 2.2, 2.6, n & 1 ? P.blue : P.red, 0.8); };
function sackOf(s: Sprite, to: To, x: number, y: number, fill: Ramp): void {
  takes(x - 6, y - 4, 12, 8); const [X, Y] = to(x, y, 0); s.ball(X, Y - 7, 8, 8, P.plaster, 0.62); s.rect(X - 5, Y - 16, 10, 4, P.plaster[2]!); s.ball(X, Y - 16, 5, 2.4, fill, 0.8);
}
/** A table: a top on four legs, so that the floor shows beneath. */
function table(s: Sprite, to: To, x: number, y: number, w: number, d: number, high: number, r: Ramp = P.wood): void {
  for (const [a, b] of [[1, 1], [w - 3, 1], [1, d - 1], [w - 3, d - 1]] as const) for (let z = 0; z < high; z++) { const [X, Y] = to(x + a, y + b, z); s.rect(X, Y, 3, 1, r[2]!); s.px(X, Y, r[4]!); }
  slab(s, to, x, y, high - 3, w, d, 3, r);
}
function rug(s: Sprite, to: To, x: number, y: number, w: number, d: number, r: Ramp): void {
  for (let j = 0; j < d; j += 0.5) for (let i = 0; i < w; i += 0.5) { const edge = Math.min(i, j, w - i, d - j), [X, Y] = to(x + i, y + j, 0); s.px(X, Y, edge < 2 ? P.plaster[4]! : edge < 4 ? r[1]! : at(r, (fl(i / 6) + fl(j / 6)) & 1 ? 0.55 : 0.7)); }
}
/** A mouth of fire in the front of a stove, an oven or a hearth. */
function mouth(s: Sprite, to: To, x: number, y: number, z: number, w: number, h: number, lit = true): [number, number] {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const arch = Math.hypot(i + 0.5 - w / 2, Math.max(0, j - h + w / 2)); if (arch > w / 2) continue; const [X, Y] = to(x + i, y, z + j); s.px(X, Y, arch > w / 2 - 1.5 ? P.slate[0]! : lit ? at(P.gold, cl(0.62 - (j / h) * 0.6)) : at(P.slate, cl(0.24 - (j / h) * 0.2))); }
  return to(x + w / 2, y, z).map(fl) as [number, number];
}

const MEALS = ['meal'], LARDER = ['fish', 'meat', 'berries', 'herbs'], BREAD = ['bread', 'pie'], FLOUR = ['flour', 'grain', 'berries'], GRAIN = ['grain'], PLANKS = ['plank'], TOOLS = ['tool'], ORE = ['ore'], LOGS = ['wood'], MEDICINE = ['medicine'], HERBS = ['herbs'];
/** The inside of a building. Kinds invented later get a room with a plain work table. */
export function room(kind: string, w: number, h: number, seed: number, trade?: string, invented = false, night = false, /** How many pieces of furniture stand there besides the plainest, or which ones. */ comfort: number | readonly number[] = 0, lit = true, floors?: 1 | 2): Room {
  const got = (i: number): boolean => (typeof comfort === 'number' ? i < comfort : comfort.includes(i));
  if (kind === 'hut') { const { sprite, base, bed, floor, smoke, plan } = hut(w, h, seed, false, true, lit); return { sprite, base, bed, floor: plan, beds: bed ? [bed] : [], fire: [Math.round(smoke![0]), Math.round(smoke![1]) + 11], spots: floor, work: floor[0]!, stores: [], maker: () => floor[0]! }; }
  const { W, D } = insideOf(kind, w, h, seed, trade, invented), home = kind === 'house', look = own(WALLS, kind) ?? (home ? HOME[(seed + [...(trade ?? '')].reduce((n, c) => n + c.charCodeAt(0), 0)) % HOME.length]! : { paint: P.plaster, low: P.wood, floor: P.wood });
  const roomy = W >= 100 && D >= 60, two = roomy && hasUpstairs(kind, seed, trade, invented, floors), tall_ = two ? TWO_HIGH : HIGH;
  const cx = D + EDGE, cy = Math.ceil(W * RISE + D * FALL + tall_ + 12), s = new Sprite(W + D + EDGE * 2, cy + 16), to = place(cx, cy, D);
  const foot = (x: number, y: number): [number, number] => to(x, y, 0).map(Math.round) as [number, number];
  const spotAt = (x: number, y: number): [number, number] => to(cl(x, 10, W - 8), cl(y, 8, D - 6), 0).map(Math.round) as [number, number];
  for (let y = 0; y < D; y += 0.5) for (let x = 0; x < W; x += 0.5) {
    const [X, Y] = to(x, y, 0), row = fl(y / 8), id = hash(fl((x + row * 23) / 40), row, seed), shade = (y < 8 ? 0.16 : 0) + (x > W - 7 ? 0.12 : 0);
    s.px(X, Y, look.tiled ? at(look.floor, cl(((fl(x / 11) + fl(y / 11)) & 1 ? 0.86 : 0.62) - shade)) : at(look.floor, cl(0.62 + (id - 0.5) * 0.2 - (y % 8 < 0.8 ? 0.26 : 0) - ((x + row * 23) % 40 < 0.8 ? 0.2 : 0) + (noise(x / 8, y, seed) - 0.5) * 0.14 - shade)));
  }
  /** Hardly more than a chamber: a bed by the end wall and a small hearth. */ const chamber = !roomy && (home || kind === 'healer' || kind === 'inn') && W >= 60 && D >= 50;
  const [bx, by] = to(0, 0, 0), [ex, ey] = to(W, 0, 0), left = Math.max(6, W * 0.12);
  s.slant(inner(kind, W, look, chamber ? [] : kind === 'mill' ? [left] : [fl(kind === 'inn' ? W * 0.38 : left)], seed, night, two), fl(bx), fl(by) - tall_, -RISE);
  s.slant(inner(kind, D, look, D > 60 ? [fl(D * (/* Not behind the tall shelf. */ D > 95 && ['bakery', 'workshop', 'healer'].includes(kind) ? 0.26 : 0.5))] : [], seed + 3, night, two), fl(ex), fl(ey) - tall_, FALL, 0.16);

  const out: Room = { sprite: s, base: to(W / 2, D / 2, 0), spots: [spotAt(W - 92, D * 0.52), home && roomy ? spotAt(W * 0.6, D * 0.86) : spotAt(W - 122, D * 0.86), spotAt(W - 46, D * 0.94)], work: [0, 0], stores: [], maker: () => stand };
  /** One place for all that is done at a table, clear of it, however long the tool is: nobody jumps when they change it. */ let stand: [number, number] = [0, 0];
  const table_ = (right: number, front: number, high: number): void => { out.work = to(right - 12, front - 6, high); stand = to(right + 4, front - 6 + BY_TABLE, 0).map(Math.round) as [number, number]; };
  /** Room for goods in a row, on a shelf or on the floor. */
  const keep = (items: readonly string[], n: number, x: number, y: number, z: number, dx: number, dy = 0): void => { const at = Array.from({ length: Math.max(0, fl(n)) }, (_, i) => to(x + i * dx, y + i * dy, z).map(Math.round) as [number, number]), had = out.stores.find(o => o.items === items); if (had) had.at.push(...at); else out.stores.push({ items, at }); };
  /** A shelf along the back wall, and one that stands by the end wall. */
  const board = (items: readonly string[], x: number, z: number, long: number, each = 11): void => { shelf(s, to, x, z, long, () => {}); keep(items, (long - 4) / each, x + 6, 4, z + 2, each); };
  const stand_ = (items: readonly string[], y: number, long: number): void => { rack(s, to, W, y, long, () => {}); for (const z of [21, 3, 39]) keep(items, (long - 4) / 12, W - 6, y + 7, z, 0, 12); };
  /** Low boards on the floor, so that sacks and logs do not lie in the wet. */
  const pallet = (x: number, y: number, w_: number, d_: number): void => { for (const j of [0, d_ - 4]) slab(s, to, x, y + j, 0, w_, 4, 2, P.wood); for (let i = 0; i < w_; i += 7) slab(s, to, x + i, y, 2, 5, d_, 1, P.wood); };
  const taken: Taken[] = []; noting(taken); out.floor = { W, D, taken };
  // In a shallow room the table stands further forward, clear of the fire at the back wall.
  const vast = D > 130 && W > 150, tx = kind === 'workshop' && D > 95 ? W - 88 : /* Clear of whoever stands at the oven. */ kind === 'bakery' && D > 95 ? W - 96 : W - 66, ty = D < 95 ? D - 30 : Math.min(D * 0.5, 60), wide = 40, deep = 17, tall = 21;
  if (two) { stairs(s, to); out.climb = ([[7, 24, 0], [6, 10, 8], [FLIGHT, 10, UPSTAIRS], kind === 'inn' ? [FLIGHT + 11, 47, UPSTAIRS] : [FLIGHT + 14, 30, UPSTAIRS]] as const).map(([x, y, z]) => to(x, y, z).map(Math.round) as [number, number]); }
  if (home && roomy) {
    rug(s, to, W * 0.42, D * 0.42, W * 0.4, D * 0.4, [P.red, P.teal, P.violet, P.blue][seed % 4]!);
    // The hearth, then the bed along the far end wall, then the table by the door.
    slab(s, to, W * 0.42, 0, 0, 26, 12, 34, P.stone); slab(s, to, W * 0.42 - 2, 0, 34, 30, 14, 3, P.wood); out.fire = mouth(s, to, W * 0.42 + 6, 12, 2, 14, 18, lit);
    jar(s, ...to(W * 0.42 + 6, 7, 37), seed); plate(s, ...to(W * 0.42 + 18, 7, 37), seed);
    const cover = [P.blue, P.red, P.green, P.violet][(seed >> 2) % 4]!;
    if (two) dresser(s, to, W - 32, 3, seed);
    else {
      out.bed = bed(s, to, W - 33, 5, 0, 30, 54, cover); out.aisles = [foot(W - 18, 63)];
    }
    if (!two) shelf(s, to, W * 0.68, 46, 30, [jar, plate, bottle][seed % 3]!);
    table(s, to, W * 0.12, D * 0.34, 26, 17, 18); loaf(s, ...to(W * 0.12 + 9, D * 0.34 + 8, 19)); jar(s, ...to(W * 0.12 + 19, D * 0.34 + 7, 19), 1);
    if (!two) { const [X, Y] = to(7, D * 0.22, 0); barrel(s, X, Y, true, seed); }
    {
      // A stool at the table, or a chair once there is some comfort, looking across the table.
      const cx0 = W * 0.12 + 31, cy0 = D * 0.34 + 2; for (const [a, b] of [[0, 0], [11, 0], [0, 11], [11, 11]] as const) for (let z = 0; z < 9; z++) { const [X, Y] = to(cx0 + a, cy0 + b, z); s.rect(X, Y, 2, 1, P.wood[2]!); }
      slab(s, to, cx0, cy0, 8, 13, 12, 2, P.wood); if (got(0)) { slab(s, to, cx0 + 11, cy0, 10, 2, 13, 14, P.wood); slab(s, to, cx0 + 1, cy0 + 1, 10, 10, 10, 2, P.red); }
      out.sit = { at: spotAt(cx0 + 5, cy0 + 7), flip: true }; out.mat = spotAt(W * 0.5, D * 0.74);
    }
    if (got(1)) {
      // Drawers at the foot of the bed, with a lamp.
      const dx = W - 21, dy = 67, long = Math.min(26, D - dy - 5); slab(s, to, dx, dy, 0, 19, long, 20, P.wood);
      for (const z of [6, 13]) for (let i = 2; i < long - 1; i++) { const [X, Y] = to(dx, dy + i, z); s.px(X, Y, P.wood[0]!); } for (const z of [3, 9, 16]) { const [X, Y] = to(dx, dy + long / 2, z); s.rect(X - 1, Y, 2, 2, P.gold[4]!); }
      { const [X, Y] = to(dx + 10, dy + long / 2, 20); s.rect(X - 1, Y - 6, 2, 6, P.gold[2]!); s.ball(X, Y - 9, 5, 4, P.gold, 0.95); }
    }
    if (got(2)) {
      // Books over the bed.
      slab(s, to, W - 8, 6, 38, 7, 30, 2, P.wood);
      for (let n = 0; n < 9; n++) { const high = 9 + (n * 5) % 4; slab(s, to, W - 7, 7 + n * 3, 40, 5, 2, high, [P.red, P.blue, P.gold, P.green, P.violet][(n * 3) % 5]!); }
    }
    if (got(3)) {
      // A painting over the hearth: hills, a sun and the water, in a gold frame.
      const px = W * 0.42 + 1, pz = 44; slab(s, to, px, 0, pz, 25, 1, 17, P.gold);
      for (let i = 2; i < 23; i++) for (let z = 2; z < 15; z++) { const [X, Y] = to(px + i, 1, pz + z), hill = 6 + Math.sin(i / 3.4 + seed) * 2.4; s.px(X, Y, z < 4 ? P.blue[3]! : z < hill ? P.green[2 + ((i + z) & 1)]! : (i - 17) ** 2 + (z - 11) ** 2 < 5 ? P.gold[4]! : P.teal[4]!); }
    }
    if (got(4)) {
      // A tall clock: between the window and the hearth, or with stairs there by the end wall, where the upper floor ends.
      const [kx, ky] = two ? [W - 14, 46] : [W * 0.42 - 16, 0]; slab(s, to, kx, ky, 0, 13, 8, 5, P.wood); slab(s, to, kx + 1, ky, 5, 11, 7, 24, P.wood); slab(s, to, kx, ky, 29, 13, 8, 13, P.wood);
      const [X, Y] = to(kx + 6, ky + 8, 36); s.ball(X, Y, 4, 5, P.plaster, 0.95); s.rect(X, Y - 3, 1, 4, P.iron[0]!); s.rect(X, Y, 3, 1, P.iron[0]!); for (let z = 9; z < 26; z++) { const [a, b] = to(kx + 6, ky + 7, z); s.px(a, b, z < 13 ? P.gold[4]! : P.gold[2]!); }
    }
    if (got(5)) {
      // A little tree in a pot, by the side wall.
      const [X, Y] = to(9, D * 0.8, 0); s.rect(X - 1, Y - 20, 2, 12, P.wood[2]!); s.ball(X, Y - 5, 7, 6, P.red, 0.6); s.rect(X - 7, Y - 10, 14, 3, P.red[3]!); s.ball(X, Y - 26, 10, 9, P.green, 0.8); s.ball(X - 4, Y - 33, 6, 6, P.green, 0.9); for (const [a, b] of [[-6, -24], [3, -29], [6, -23], [-2, -35]] as const) s.rect(X + a, Y + b, 2, 2, P.gold[4]!);
    }
    tradeThings(s, to, W, D, trade, seed);
    if (vast) { { /* Beyond the drawers. */ const y = Math.max(D - 52, 96); if (D - y > 34) bookcase(s, to, W - 13, y, Math.min(30, D - 20 - y), seed); } chest(s, to, W * 0.42 + 32, two ? 40 : 3, 24, seed); tub(s, to, 13, 62, 0); }
    // A larger house has a second chair by the fire and something green.
    if (D > 95) { pot(s, to, W - 12, D - 12, 0, seed); slab(s, to, W * 0.42 + 2, 34, 0, 20, 8, 8, P.wood); }
    if (two) { gallery(s, to, W); out.bed = bed(s, to, W - 32, 3, UPSTAIRS, 27, 36, cover); /* Along the gallery to the side of the bed, near its foot. */ out.aisles = [to(Math.max(FLIGHT + 14, W - 38), 32, UPSTAIRS).map(Math.round) as [number, number]]; if (W - FLIGHT > 60) { slab(s, to, FLIGHT + 8, 3, UPSTAIRS, 18, 11, 12, P.wood); pot(s, to, FLIGHT + 17, 9, UPSTAIRS + 12, seed + 5); } rail(s, to, W); }
    table_(W * 0.12 + 26, D * 0.34 + 17, 18);
  } else if (roomy) {
    if (kind === 'inn') {
      // Under the upper floor: what is ready on a sideboard, what is to be cooked in crates, and in the corner the hearth, whose flue goes up in the wall.
      const small = D < 120, narrow = W < 206, hx = W - 48, side_ = small || narrow ? Math.max(14, Math.min(34, hx - 62)) : 60; slab(s, to, 56, 3, 0, side_, 13, 18, P.wood); slab(s, to, 55, 2, 18, side_ + 2, 15, 2, P.hay); keep(MEALS, side_ / 12, 61, 10, 20, 12);
      if (!small && !narrow) { slab(s, to, 122, 3, 0, 15, 14, 8, P.wood); slab(s, to, 140, 3, 0, 15, 14, 8, P.wood); keep(LARDER, 2, 129, 7, 9, 18); keep(LARDER, 2, 127, 13, 9, 18); if (W > 230) { const [X, Y] = to(166, 11, 0); barrel(s, X, Y, false, seed); } }
      slab(s, to, hx, 0, 0, 38, 14, 40, P.stone); slab(s, to, hx, 14, 0, 38, 12, 2, P.stone); slab(s, to, hx - 1, 0, 40, 40, 16, 3, P.wood);
      out.fire = mouth(s, to, hx + 7, 14, 3, 24, 24, lit); { const [X, Y] = to(hx + 19, 17, 16); s.ball(X, Y - 3, 8, 6, P.slate, 0.62); s.ball(X, Y - 8, 7, 2.2, P.gold, 0.5); s.rect(X, Y - 14, 1, 6, P.iron[3]!); out.steam = [X, Y - 10]; }
      // The cook's table stands right beside it.
      table(s, to, hx - 44, 27, 38, 16, 21); table_(hx - 6, 43, 21);
      // Upstairs a way runs along the foot of the beds, from the landing at the head of the stairs. Each guest has a stand for a candle.
      gallery(s, to, W, BROAD); const from = FLIGHT + 18, each_ = small ? 31 : 37, n = Math.max(1, fl((W - from) / each_)); out.beds = []; out.aisles = [];
      for (let i = 0; i < n; i++) {
        const x = from + (i * (W - from)) / n; out.beds.push(bed(s, to, x, 3, UPSTAIRS, 24, 36, [P.blue, P.red, P.green, P.violet, P.teal][i % 5]!)); out.aisles.push(to(x + 12, 47, UPSTAIRS).map(Math.round) as [number, number]);
        if (!small) { slab(s, to, x + 26, 2, UPSTAIRS, 9, 9, 11, P.wood); const [X, Y] = to(x + 30, 7, UPSTAIRS + 11); s.rect(X - 1, Y - 6, 3, 6, P.plaster[4]!); s.rect(X, Y - 9, 1, 3, P.gold[4]!); s.light(X - 1, Y - 9, 3, 5, '#ffd27a'); }
      }
      rail(s, to, W, BROAD);
      // The guests' tables, with a stool at either end. The way from the door to the stairs stays free.
      if (!small) rug(s, to, W / 2 - 24, D - 27, 48, 24, P.red); out.seats = []; out.looks = [];
      const tables: [number, number][] = narrow && !small ? [[20, 54], [20, D - 30]] : /* A second one would leave no floor to stand or lie on. */ small ? [[20, 48]] : [[26, 74], [W - 62, 72], [26, D - 30], [W - 62, D - 30]]; /* The middle of a large one stays open: for whoever stands about, and at night for bedrolls. */
      for (const [i, [a, b]] of tables.entries()) { feast(s, to, a, b, seed + i, !small || i === 0); if (!small || i === 0) { out.seats.push(spotAt(a + 37, b + 11)); out.looks.push(true); } out.seats.push(spotAt(a - 11, b + 11)); out.looks.push(false); }
      out.sit = { at: out.seats.shift()!, flip: out.looks.shift()! };
      // Where there is no room for crates, what is to be cooked goes on a rack by the end wall, clear of the post.
      if (small || narrow) stand_(LARDER, 58, Math.min(34, D - 61));
      if (!small) { if (!narrow) picture(s, to, W, D * 0.5 + 28, 28, seed); pot(s, to, W - 9, 100, 0, seed); pot(s, to, 9, 54, 0, seed + 1); }
      out.spots = [spotAt(W * 0.5, D - 40), spotAt(W * 0.62, small ? D - 10 : 62)];
    } else if (kind === 'bakery') {
      board(BREAD, W * 0.24, 48, Math.min(76, W * 0.76 - 66)); slab(s, to, W - 62, 0, 0, 44, 24, 30, P.red);
      for (let i = 0; i < 44; i++) for (let z = 0; z < 30; z++) if (z % 6 === 0 || (i + (fl(z / 6) & 1) * 5) % 10 === 0) { const [X, Y] = to(W - 62 + i, 24, z); s.px(X, Y, P.plaster[1]!); }
      { const [X, Y] = to(W - 40, 13, 30); s.ball(X, Y, 23, 13, P.red, 0.66); } /* As high as the peel is held, and the baker stands where its blade comes to lie in it. */ out.fire = mouth(s, to, W - 52, 24, 13, 24, 16); out.steam = to(W - 40, 12, 44); out.oven = { at: to(W - 28.8, 41.3, 0).map(Math.round) as [number, number], work: to(W - 40, 25, 14).map(Math.round) as [number, number] };
      for (let i = 0; i < 26; i++) for (let z = 36; z < HIGH - 2; z++) { const [X, Y] = to(W - 53 + i, 3, z); s.px(X, Y, z % 6 === 0 || (i + (fl(z / 6) & 1) * 5) % 10 === 0 ? P.plaster[1]! : at(P.red, 0.5)); } { const [X, Y] = to(W - 40, 13, 30); s.ball(X, Y, 23, 13, P.red, 0.66); }
      pallet(6, 6, vast ? 62 : 36, 26); keep(FLOUR, vast ? 5 : 3, 13, 14, 3, 11); keep(FLOUR, vast ? 5 : 3, 13, 26, 3, 11);
      // What is sold stands by the door.
      const long = Math.min(vast ? 72 : 46, W * 0.36); counter(s, to, 6, D - 24, long, 12, P.red, () => {}); keep(BREAD, long / 12, 12, D - 17, 20, 12);
      if (D > 95) stand_(BREAD, D - 48, 40);
      if (vast) {
        // A trough for the dough, water beside it, and a bench for those who wait.
        slab(s, to, 74, 58, 0, 40, 17, 13, P.wood); for (let j = 0; j < 12; j += 0.5) for (let i = 0; i < 35; i += 0.5) { const [X, Y] = to(76.5 + i, 60.5 + j, 13); s.px(X, Y, at(P.plaster, cl(0.72 + Math.sin(i / 5) * 0.1 + (j / 12) * 0.12))); }
        tub(s, to, 54, 66, 1); slab(s, to, 5, 52, 0, 10, 38, 9, P.wood); rug(s, to, W / 2 - 22, D - 27, 44, 24, P.gold); pot(s, to, W * 0.62, D - 10, 0, seed);
      }
      out.spots[1] = spotAt(24, D - 6);
    } else if (kind === 'mill') {
      pallet(5, 6, 38, D > 95 ? 52 : 30); for (let k = 0; k < (D > 95 ? 4 : 2); k++) keep(GRAIN, 3, 12, 14 + k * 13, 3, 12);
      slab(s, to, W - 64, 4, 0, 42, 30, 15, P.wood);
      { const [X, Y] = to(W - 43, 19, 15); s.ball(X, Y, 22, 11, P.stone, 0.5); for (let z = 0; z < 7; z++) s.ball(X, Y - z, 20, 10, P.stone, 0.45); out.stone = [fl(X), fl(Y) - 8]; for (let z = 0; z < 42; z++) s.rect(X - 2, Y - 14 - z, 5, 1, z % 9 === 0 ? P.iron[3]! : P.wood[3]!); s.rect(X - 12, Y - 34, 25, 3, P.wood[2]!); }
      out.steam = to(W - 58, 30, 18);
      if (D > 95) { pallet(6, D - 42, 50, 34); for (let k = 0; k < 3; k++) keep(FLOUR, 4, 13, D - 34 + k * 11, 3, 12); } else keep(FLOUR, 2, 12, D - 12, 0, 12);
      if (vast) {
        // A ladder up to the stones, scales to weigh what is brought, and a barrow.
        for (const k of [0, 9]) stick(s, to, [W - 84 + k, 6, 0], [W - 84 + k, 1, 60], P.wood, 2); for (let z = 6; z < 58; z += 8) stick(s, to, [W - 84, 5.5 - z / 13, z], [W - 75, 5.5 - z / 13, z], P.wood, 2);
        scales(s, to, W - 16, D - 84); barrow(s, to, W - 44, D - 32);
      }
      out.spots[1] = spotAt(Math.max(W * 0.42, D > 95 ? 72 : 0), D - 22); out.spots[2] = spotAt(W - 54, D - 10);
    } else if (kind === 'workshop') {
      // Tools on the wall, and a forge.
      for (const [i, n] of ([[0, 0], [11, 1], [22, 2], [33, 1]] as const).filter(([i]) => W * 0.32 + i < W - 62)) { const [X, Y] = to(W * 0.32 + i, 1, 62); s.rect(X, Y, 2, 15, P.wood[5]!); if (n === 0) s.rect(X - 4, Y, 10, 4, P.iron[4]!); else if (n === 1) for (let j = 0; j < 7; j++) s.rect(X + 2, Y + j, 6 - j, 1, P.iron[4]!); else s.ball(X + 1, Y + 1, 4, 3, P.iron, 0.8); }
      slab(s, to, W - 54, 0, 0, 34, 20, 22, P.stone); slab(s, to, W - 50, 2, 22, 26, 6, 34, P.stone); out.fire = to(W - 37, 13, 22).map(fl) as [number, number]; { const [X, Y] = to(W - 37, 13, 22); s.ball(X, Y, 11, 5, P.red, 0.5); }
      pallet(6, 6, 42, 26); for (let k = 0; k < 4; k++) keep(PLANKS, 2, 15, 26 - (k & 1) * 11, 3 + (k >> 1) * 9, 20);
      { const x = W * 0.32 - 6; board(TOOLS, x, 27, Math.min(vast ? 84 : 52, W - 58 - x)); }
      { const [X, Y] = to(W * 0.36, D * 0.62, 0); s.ball(X, Y - 2, 9, 3, P.hay, 0.7); s.ball(X + 6, Y + 1, 6, 2, P.hay, 0.8); }
      if (D > 95) {
        tradeThings(s, to, W, D, 'carpenter', seed); stand_(TOOLS, D * 0.58, 40);
        // Water to cool the iron in, the bellows of the forge, and the ore and the logs that wait their turn.
        tub(s, to, W - 66, 12, 1); slab(s, to, W - 17, 4, 0, 12, 18, 9, P.wood); slab(s, to, W - 16, 5, 9, 10, 16, 5, P.red);
        slab(s, to, W - 15, 32, 0, 11, 24, 8, P.wood); keep(ORE, 2, W - 9, 38, 9, 0, 11);
        pallet(5, 40, 24, 34); for (let k = 0; k < 3; k++) keep(LOGS, 2, 11, 46 + k * 11, 3, 11);
      } else { keep(LOGS, 2, 11, D - 26, 0, 0, 11); }
      if (vast) {
        // A second bench with a vice for fine work, and a grindstone.
        slab(s, to, 78, 48, 0, 46, 15, 17, P.wood); slab(s, to, 76, 46, 17, 50, 19, 3, P.wood); slab(s, to, 112, 60, 20, 7, 6, 6, P.iron); { const [X, Y] = to(92, 56, 20); s.rect(X - 7, Y - 3, 14, 3, P.wood[5]!); s.rect(X + 9, Y - 4, 5, 4, P.iron[4]!); }
        grinder(s, to, 62, 62);
      }
    } else if (kind === 'healer') {
      // Beds for the sick, their heads to the wall.
      const wide_ = D > 95, n = vast ? 3 : wide_ && W > 150 ? 2 : 1; out.beds = []; for (let i = 0; i < n; i++) out.beds.push(bed(s, to, 6 + i * 34, 5, 0, 25, 40, [P.teal, P.violet, P.blue][i]!)); out.bed = out.beds[0]!; out.aisles = out.beds.map((_, i) => foot(18 + i * 34, 50));
      for (let i = 1; i < n; i++) { slab(s, to, i * 34 - 1, 4, 0, 5, 9, 16, P.wood); const [X, Y] = to(i * 34 + 1, 9, 16); s.rect(X - 1, Y - 5, 3, 5, P.plaster[4]!); s.rect(X, Y - 8, 1, 3, P.gold[4]!); }
      // The hearth: stone on the floor and up the wall, and the cauldron hangs over the fire.
      const hx = W - 47; slab(s, to, hx, 0, 0, 39, 9, HIGH - 1, P.stone); slab(s, to, hx, 9, 0, 39, 19, 3, P.stone);
      for (let z = 8; z < HIGH - 7; z += 7) for (let i = 1; i < 38; i++) { const [X, Y] = to(hx + i, 9, z); s.px(X, Y, P.stone[2]!); if ((i + (z % 2) * 6) % 13 === 0) for (let k = 1; k < 7; k++) s.px(X, Y - k, P.stone[2]!); }
      slab(s, to, hx - 1, 8, 42, 41, 6, 3, P.wood); jar(s, ...to(hx + 9, 12, 45), seed); jar(s, ...to(hx + 30, 12, 45), seed + 1);
      { const [X, Y] = to(hx + 20, 19, 3); for (let k = 0; k < 30; k++) { s.px(X - 14, Y - k, P.iron[2]!); s.px(X - 13, Y - k, P.iron[4]!); s.px(X + 13, Y - k, P.iron[1]!); s.px(X + 14, Y - k, P.iron[3]!); } s.rect(X - 15, Y - 31, 31, 2, P.iron[3]!); s.rect(X, Y - 29, 1, 5, P.iron[4]!);
        for (const [a, b] of [[-7, 0], [0, 1], [6, 0]] as const) s.ball(X + a, Y - 1 + b, 5, 2, P.bark, 0.5); s.ball(X, Y - 17, 10, 7.5, P.slate, 0.6); s.rect(X - 10, Y - 24, 21, 2, P.slate[4]!); s.ball(X, Y - 24, 9, 2.4, P.green, 0.75); out.fire = [fl(X), fl(Y)]; out.steam = [X, Y - 26]; }
      // The work table stands right beside it, with the herbs and what is ready above.
      const right = hx - 11, left_ = Math.max(wide_ ? right - 40 : 34, 3 + n * 34); table(s, to, left_, 24, right - left_, 17, 21); table_(right, 41, 21);
      board(MEDICINE, left_ - 2, 33, right - left_ + 4, 9);
      // Herbs hang in bunches from a rod to dry, as many as there are.
      stick(s, to, [left_, 3, 71], [right + 2, 3, 71], P.wood, 2); keep(HERBS, (right - left_) / 9, left_ + 5, 3, 53, 9);
      pot(s, to, 9, D - 9, 0, seed); out.spots[1] = spotAt(38, D - 14);
      rug(s, to, W / 2 - 22, D - 27, 44, 24, P.teal);
      if (wide_) {
        // Those who wait have a bench along the near wall, and the stores stand by the end wall.
        const by = Math.max(D * 0.52, 74); slab(s, to, 5, by, 0, 11, 36, 9, P.wood); slab(s, to, 6, by + 1, 9, 9, 34, 2, P.violet); stand_(MEDICINE, D * 0.58, 40);
        for (const [i, [a, b]] of ([[left_ - 10, 24], [W - 18, 40]] as const).entries()) { /* Not where the work table stands. */ if (i === 0 && a < n * 34 + 6) continue; slab(s, to, a - 7, b - 5, 0, 15, 11, 6, P.hay); keep(HERBS, 2, a - 3 + i, b + 1, 7, 7); }
      }
      if (vast) {
        // A desk with the book of those who came, a basin to wash in, and a case of books.
        slab(s, to, W * 0.42, 84, 0, 36, 16, 17, P.wood); slab(s, to, W * 0.42 - 1, 83, 17, 38, 18, 2, P.wood); { const [X, Y] = to(W * 0.42 + 16, 92, 19); s.rect(X - 8, Y - 3, 8, 5, P.plaster[4]!); s.rect(X + 1, Y - 5, 8, 5, P.plaster[4]!); for (const k of [0, 2]) { s.rect(X - 7, Y - 2 + k, 5, 1, P.slate[3]!); s.rect(X + 3, Y - 4 + k, 5, 1, P.slate[3]!); } }
        slab(s, to, W * 0.42 + 12, 106, 0, 13, 11, 10, P.wood); tub(s, to, W - 16, 66, 1); bookcase(s, to, W - 13, D - 26, 22, seed);
      }
    } else { shelf(s, to, W * 0.5, 42, 40, jar); { const [X, Y] = to(16, 14, 0); barrel(s, X, Y, false, seed); } rug(s, to, W / 2 - 22, D - 25, 44, 22, P.blue); if (D > 95) { slab(s, to, 40, 2, 0, 44, 8, 10, P.wood); pot(s, to, W - 10, 14, 0, seed); } }
    if (kind !== 'inn' && kind !== 'healer') { /* An anvil needs a bench that is solid down to the ground. */ if (kind === 'workshop') { slab(s, to, tx + 2, ty + 1, 0, wide - 4, deep - 2, tall - 4, P.wood); slab(s, to, tx, ty, tall - 4, wide, deep, 4, P.wood); } else table(s, to, tx, ty, wide, deep, tall, P.wood); table_(tx + wide, ty + deep, tall); }
  } else if (chamber) {
    // In the narrowest the hearth goes into the corner, so that there is room between it and the bed.
    const hx = W < 80 ? 1 : 6; slab(s, to, hx, 0, 0, 24, 11, 32, P.stone); slab(s, to, hx - 1, 0, 32, 26, 13, 3, P.wood); out.fire = mouth(s, to, hx + 5, 11, 2, 14, 17, lit);
    // What there is stands on the mantel and on a shelf over the bed.
    if (!home) { const [ready, raw] = kind === 'inn' ? [MEALS, LARDER] : [MEDICINE, HERBS]; keep(ready, 2, hx + 6, 6, 35, 12); board(raw, hx + 30, 42, W - hx - 34, 11); }
    out.bed = bed(s, to, W - 28, 4, 0, 25, 44, [P.blue, P.red, P.green, P.violet][seed % 4]!); out.aisles = [foot(W - 15, 52)];
    out.work = to(hx + 12, 13, 14); stand = to(W < 80 ? 29 : 32, W < 80 ? 24 : 20, 0).map(Math.round) as [number, number]; out.spots = [stand, spotAt(W * 0.4, D - 14), spotAt(14, D - 10)];
  } else { out.work = to(W / 2, D / 2, 0); stand = to(W / 2 + 14, D / 2 + 4, 0).map(Math.round) as [number, number]; }
  out.work = out.work.map(Math.round) as [number, number];
  noting(null);
  // In a room of unusual size a place may be where something else came to stand: then beside it.
  const free = (x: number, y: number): boolean => x > 5 && x < W - 5 && y > 5 && y < D - 3 && !taken.some(([a, b, w_, d]) => x > a - 3 && x < a + w_ + 3 && y > b - 1 && y < b + d + 1);
  const clear = (p: [number, number]): [number, number] => {
    const dx = p[0] - out.base[0], dy = p[1] - out.base[1], v = (dy + dx * RISE) / (RISE + FALL), x = dx - v + W / 2, y = v + D / 2; if (!taken.some(([a, b, w_, d]) => x > a && x < a + w_ && y > b && y < b + d)) return p;
    for (let r = 2; r < 60; r += 2) for (let k = 0; k < 24; k++) { const u = x + Math.cos(k * Math.PI / 12) * r, q = y + Math.sin(k * Math.PI / 12) * r; if (free(u, q)) return to(u, q, 0).map(Math.round) as [number, number]; } return p;
  };
  if (kind === 'inn' && out.seats) {
    // On a full evening some stand about with their plates, and at night whoever came too late for a bed lies on a bedroll: all where nothing else is.
    const flat = (p: readonly [number, number]): [number, number] => { const dx = p[0] - out.base[0], dy = p[1] - out.base[1], v = (dy + dx * RISE) / (RISE + FALL); return [dx - v + W / 2, v + D / 2]; };
    const open = (x: number, y: number, w_: number, d: number): boolean => x > 5 && y > 5 && x + w_ < W - 4 && y + d < D - 4 && !(x < FLIGHT && y < 40) && !(x < W / 2 + 14 && x + w_ > W / 2 - 14 && y + d > D - 26) && !taken.some(([a, b, tw, td]) => x < a + tw + 3 && x + w_ > a - 3 && y < b + td + 2 && y + d > b - 1);
    const sat = [stand, out.sit!.at, ...out.seats], any = out.spots[0]!; out.spots = out.spots.filter((p, i) => [...sat, ...out.spots.slice(0, i)].every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) > 24));
    const busy = [...sat, ...out.spots]; for (let y = D - 12; y > 48 && out.spots.length < 9; y -= 6) for (let x = 14; x < W - 12 && out.spots.length < 9; x += 6) { const p = spotAt(x, y); if (open(x - 7, y - 3, 14, 12) && busy.every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) > 27)) { busy.push(p); out.spots.push(p); } }
    // In the smallest there is no such place, and then one stands close to somebody.
    if (out.spots.length === 0) out.spots.push(any);
  }
  out.spots = out.spots.map(clear); if (out.seats) out.seats = out.seats.map(clear);
  if ((kind === 'inn' || kind === 'healer') && (roomy || chamber)) {
    // Bedrolls go wherever nothing else is, lengthwise or across, as many as there is room for. With all of them taken one still gets from the door to each of them, to the stairs and to the work.
    const map = new Floor({ base: out.base, floor: { W, D, taken } }), mats: Taken[] = [], sides: [number, number][] = [], [sx, sy] = map.on(stand), way = [stand, ...(out.climb ? [out.climb[0]!] : out.aisles ?? [])];
    // What stands on the floor hides some of what is behind it: a table more than a stool. A bedroll there would seem to lie on top.
    const hidden = (x: number, y: number, w_: number, d: number): boolean => taken.some(([a, b, tw, td]) => { const far = tw >= 20 ? 21 : 12; for (let k = 3; k <= far; k += 3) if (x < a + tw + k && x + w_ > a + k && y < b + td - k && y + d > b - k) return true; return false; });
    const open = (x: number, y: number, w_: number, d: number): boolean => x > 6 && y > (two ? 46 : 12) && x + w_ < W - 4 && y + d < D - 8 && !(two && x < FLIGHT && y < 40) && !(x < W / 2 + 13 && x + w_ > W / 2 - 13 && y + d > D - 20) && ![...taken, ...mats].some(([a, b, tw, td]) => x < a + tw + 2 && x + w_ > a - 2 && y < b + td + 2 && y + d > b - 1) && !hidden(x, y, w_, d) && !(x < sx + 9 && x + w_ > sx - 9 && y < sy + 7 && y + d > sy - 7);
    const on = ([x, y, w_, d]: Taken): number[] => out.spots.flatMap((p, i) => { const [a, b] = map.on(p); return a > x - 6 && a < x + w_ + 6 && b > y - 3 && b < y + d + 4 ? [i] : []; });
    for (const [w_, d] of [[22, 38], [38, 22]] as const) for (let y = 12; y + d < D - 8 && mats.length < 10; y += 3) for (let x = 5; x + w_ < W - 4 && mats.length < 10; x += 3) {
      if (!open(x, y, w_, d)) continue; const mat: Taken = [x, y, w_, d];
      // Somebody may have to stand there all the same: one place for that stays free.
      if (new Set([...mats, mat].flatMap(on)).size >= out.spots.length) continue;
      map.lie([...mats, mat]);
      const by = (d > w_ ? [[x + 11, y + d + 4], [x - 5, y + 28], [x + w_ + 5, y + 28]] : [[x - 5, y + 11], [x + 10, y + d + 4], [x + 10, y - 4]]) as [number, number][], side = by.find(([a, b]) => map.isFree(a, b)); if (!side) continue;
      if ([...way, ...[...sides, side].map(([a, b]) => foot(a, b))].every(p => map.reaches(map.outside, p)) && sides.every(([a, b]) => map.isFree(a, b))) { mats.push(mat); sides.push(side); }
    }
    out.mats = mats; out.besides = sides.map(([a, b]) => foot(a, b)); out.rolls = mats.map(([x, y, w_, d]) => (d > w_ ? to(x + w_ / 2, y + 10, 5) : to(x + w_ - 10, y + d / 2, 5)).map(Math.round) as [number, number]);
    out.covers = mats.map(on);
  }
  // What is left of the near walls, with a gap for the door.
  const cut = home ? P.plaster : kind === 'mill' ? P.stone : P.wood, gap = fl(W / 2) - 15;
  slab(s, to, -3, 0, 0, 3, D, 6, cut); slab(s, to, gap + 30, D, 0, W - gap - 30, 3, 6, cut); slab(s, to, gap + 1, D, 0, 28, 5, 1, P.stone); slab(s, to, -3, D, 0, gap + 3, 3, 6, cut);
  s.outline(0.4);
  if (out.bed) out.beds ??= [out.bed];
  return out;
}

/** What lies on the table while `item` is being made. */
export function wares(item: string, part: Part): Sprite {
  const s = new Sprite(36, 26), B = 23, board = (): void => { s.rect(5, B - 2, 24, 3, P.wood[5]!); s.rect(5, B + 1, 24, 1, P.wood[2]!); };
  const fish = (x: number, y: number): void => { s.ball(x, y, 6, 2.8, P.blue, 0.78); s.rect(x + 5, y - 3, 3, 6, P.blue[2]!); s.px(x - 4, y - 1, P.iron[0]!); };
  const berries = (x: number, y: number): void => { for (const [a, b] of [[0, 0], [4, 0], [2, -3], [6, -2]] as const) s.ball(x + a, y + b, 2.2, 2.2, P.red, 0.74); };
  switch (item) {
    case 'meal':
      // Fish or meat goes into it, and that is not told: so it is a stew, cut up, stirred in the pot and served.
      if (part === 0) { board(); for (const [x, r] of [[9, P.gold], [14, P.red], [19, P.gold]] as const) s.ball(x, B - 4, 2.8, 2.4, r, 0.7); foliage(s, [[25, B - 5, 3.4]], P.leaf, 3, 3); }
      else if (part === 1) { s.ball(18, B - 5, 10, 7, P.slate, 0.62); s.rect(8, B - 12, 21, 4, P.slate[3]!); s.ball(18, B - 11, 9, 2.6, P.gold, 0.5); for (const [x, r] of [[13, P.red], [18, P.leaf], [23, P.red]] as const) s.rect(x, B - 12, 2, 1, r[3]!); }
      else for (const x of [10, 25]) { s.ball(x, B - 4, 7, 4.6, P.plaster, 0.86); s.ball(x, B - 7, 5.6, 2, P.gold, 0.6); s.rect(x - 2, B - 8, 2, 1, P.red[3]!); s.rect(x + 1, B - 7, 2, 1, P.leaf[3]!); }
      break;
    case 'bread':
      if (part === 0) { board(); s.ball(17, B - 6, 9, 5, P.plaster, 0.86); s.rect(3, B, 3, 1, P.plaster[4]!); s.rect(28, B - 1, 4, 1, P.plaster[4]!); }
      else if (part === 1) { board(); for (const x of [8, 24]) s.ball(x, B - 1, 4, 1.4, P.plaster, 0.95); }
      else { board(); loaf(s, 10, B - 2); loaf(s, 23, B - 2); loaf(s, 17, B - 7); }
      break;
    case 'pie':
      if (part === 0) { board(); s.ball(13, B - 5, 8, 4, P.plaster, 0.86); berries(24, B - 4); }
      else if (part === 1) { board(); s.ball(17, B - 3, 12, 4, P.plaster, 0.86); berries(13, B - 5); berries(20, B - 5); }
      else { board(); pie(s, 17, B - 2, 12); }
      break;
    case 'flour':
      if (part === 0) { s.ball(17, B - 3, 13, 6, P.hay, 0.66); for (let i = 0; i < 9; i++) s.px(8 + i * 2, B - 4 - (i % 3), P.hay[1]!); }
      else if (part === 1) { s.ball(12, B - 2, 8, 4, P.hay, 0.66); s.ball(24, B - 2, 7, 4, P.plaster, 0.95); }
      else { s.ball(17, B - 7, 9, 8.5, P.plaster, 0.76); s.rect(12, B - 17, 10, 4, P.plaster[2]!); s.ball(17, B - 17, 5, 2.4, P.plaster, 1); }
      break;
    case 'plank':
      if (part === 0) { s.rect(3, B - 8, 27, 8, P.wood[2]!); s.rect(3, B - 8, 27, 2, P.wood[3]!); s.ball(30, B - 4, 4, 4.2, P.wood, 0.96); s.ball(30, B - 4, 2, 2, P.wood, 0.6); }
      // The same log, with a cut that runs in from the end where whoever saws it stands, and dust below.
      else if (part === 1) { s.rect(3, B - 8, 27, 8, P.wood[2]!); s.rect(3, B - 8, 27, 2, P.wood[3]!); s.rect(15, B - 8, 15, 3, P.wood[4]!); s.ball(30, B - 4, 4, 4.2, P.wood, 0.96); s.rect(15, B - 5, 19, 1, P.wood[0]!); for (let i = 0; i < 7; i++) s.px(14 + i * 2, B - 1 + (i & 1), P.hay[4]!); }
      else for (let k = 0; k < 4; k++) { s.rect(3 + k, B - 2 - k * 3, 27, 3, P.wood[5]!); s.rect(3 + k, B - k * 3, 27, 1, P.wood[2]!); }
      break;
    case 'tool':
      // An anvil, with the iron on it.
      s.rect(12, B - 3, 17, 3, P.iron[1]!); s.rect(16, B - 7, 9, 4, P.iron[1]!); s.rect(9, B - 12, 23, 5, P.iron[2]!); s.rect(9, B - 12, 23, 1, P.iron[4]!);
      if (part === 0) s.ball(20, B - 15, 6, 3.6, P.stone, 0.6); else if (part === 1) { s.rect(13, B - 14, 14, 2, P.gold[4]!); s.rect(17, B - 14, 6, 2, P.red[4]!); }
      else { s.rect(10, B - 15, 18, 2, P.wood[4]!); s.rect(25, B - 19, 4, 8, P.iron[4]!); s.rect(25, B - 19, 1, 8, P.iron[5]!); }
      break;
    case 'medicine':
      if (part === 0) { foliage(s, [[11, B - 5, 5], [18, B - 6, 5], [24, B - 4, 4]], P.leaf, 3, 3.5); s.rect(12, B - 9, 2, 2, P.violet[4]!); s.rect(20, B - 10, 2, 2, P.violet[4]!); }
      else if (part === 1) { for (let y = 0; y < 9; y++) s.rect(10 + fl(y / 3), B - 9 + y, 16 - 2 * fl(y / 3), 1, P.stone[y < 1 ? 5 : 3]!); s.ball(18, B - 9, 7, 2, P.green, 0.7); for (let i = 0; i < 9; i++) s.rect(20 + fl(i / 2), B - 10 - i, 2, 1, P.plaster[4]!); }
      else for (const [x, r] of [[10, P.red], [18, P.violet], [26, P.green]] as const) { s.ball(x, B - 4, 4, 4.4, r, 0.74); s.rect(x - 1, B - 11, 3, 4, P.water[5]!); s.rect(x - 1, B - 12, 3, 2, P.wood[4]!); }
      break;
    default:
      if (part < 2) { board(); s.ball(13, B - 5, 5, 4, P.stone, 0.7); s.ball(22, B - 4, 4, 3, P.wood, 0.7); }
      else { s.rect(8, B - 13, 19, 13, P.wood[3]!); s.rect(8, B - 13, 19, 2, P.wood[5]!); s.rect(16, B - 13, 3, 13, P.red[3]!); }
  }
  return s.outline(0.4);
}

/** Food small enough to hold, by the last word of its name. */
export function bite(food: string): Sprite {
  const s = new Sprite(16, 14);
  if (food === 'meal') { s.ball(8, 9, 6.5, 4, P.plaster, 0.8); s.ball(8, 7, 5.5, 2, P.gold, 0.6); s.rect(6, 5, 2, 2, P.red[3]!); }
  else if (food === 'flute') { s.rect(1, 6, 14, 3, P.bark[1]!); s.rect(2, 6, 12, 2, P.wood[4]!); for (const x of [5, 8, 11]) s.px(x, 7, P.bark[0]!); }
  else if (food === 'bread') loaf(s, 8, 12);
  else if (food === 'pie') pie(s, 8, 12, 6);
  else if (food === 'fish') { s.ball(7, 8, 5, 2.6, P.blue, 0.78); s.rect(11, 5, 3, 6, P.blue[2]!); s.px(4, 7, P.iron[0]!); }
  else if (food === 'medicine') { s.ball(8, 9, 3.6, 3.8, P.violet, 0.74); s.rect(7, 2, 3, 4, P.water[5]!); s.rect(7, 1, 3, 2, P.wood[4]!); }
  else if (food === 'meat') { s.ball(6, 8, 5, 3.8, P.red, 0.5); s.ball(5, 7, 2, 1.4, P.red, 0.8); s.rect(11, 7, 4, 2, P.plaster[4]!); }
  else for (const [a, b] of [[5, 9], [10, 9], [7, 6]] as const) s.ball(a, b, 2.6, 2.6, food === 'berries' ? P.red : P.gold, 0.74);
  return s.outline(0.4);
}

/** Which goods lie where: one in each place for each piece there is, as long as there is room. Where several kinds share a shelf each has its part, and what one leaves free the others fill. */
export function laidOut(stock: readonly { item: string; qty: number }[], stores: readonly Store[]): { item: string; at: [number, number] }[] {
  const left = new Map(stock.map(g => [g.item, g.qty])), out: { item: string; at: [number, number] }[] = [];
  const free: [number, number][] = [];
  for (const store of stores) {
    // One of each kind first, then in turn as long as there is room and there are any.
    const here = store.items.filter(i => (left.get(i) ?? 0) > 0), n = here.map(() => 0); let used = 0;
    for (let more = true; more;) { more = false; for (const [k, i] of here.entries()) if (used < store.at.length && n[k]! < left.get(i)!) { n[k]!++; used++; more = true; } }
    let at = 0; for (const [k, i] of here.entries()) { left.set(i, left.get(i)! - n[k]!); for (let c = 0; c < n[k]!; c++) out.push({ item: i, at: store.at[at++]! }); } free.push(...store.at.slice(at));
  }
  // What has no place of its own here lies where there is room, or takes one place from whatever there is most of: nothing that is there is out of sight.
  for (const { item, qty } of stock) {
    if (qty <= 0 || out.some(o => o.item === item)) continue;
    if (free.length > 0) { for (let c = 0; c < qty && free.length > 0 && c < 3; c++) out.push({ item, at: free.pop()! }); continue; }
    const many = (i: string): number => out.filter(o => o.item === i).length, most = [...out].reverse().sort((a, b) => many(b.item) - many(a.item))[0]; if (most && many(most.item) > 1) most.item = item;
  }
  return out;
}
/** A bedroll on the floor, and where in the picture the head goes. */
export function bedroll(n: number, across = false): { sprite: Sprite; head: [number, number] } {
  const [w, d] = across ? [38, 22] : [22, 38], s = new Sprite(w + d + 10, Math.ceil(w * RISE + d * FALL) + 18), to = place(d + 5, s.h - 5, d), cover = [P.green, P.red, P.teal, P.violet, P.blue, P.hay][n % 6]!;
  slab(s, to, 0, 0, 0, w, d, 3, P.hay); if (across) slab(s, to, w - 11, 3, 3, 9, d - 6, 3, P.plaster); else slab(s, to, 3, 2, 3, w - 6, 9, 3, P.plaster);
  // Along it from the shoulders to the feet, and from side to side.
  for (let j = 0; j < 25; j += 0.5) for (let i = 0; i < 21; i += 0.5) { const u = (i / 21) * 2 - 1, v = (j / 25) * 2 - 1, up = 6 * Math.sqrt(Math.max(0, 1 - u * u)) * Math.min(1, (1 - Math.abs(v) ** 5) * 1.2), [X, Y] = across ? to(w - 12.5 - j, 0.5 + i, 3 + up) : to(0.5 + i, 12 + j, 3 + up); s.px(X, Y, at(cover, cl(0.42 + up / 14 - u * 0.12))); }
  return { sprite: s.outline(0.4), head: (across ? to(w - 10, d / 2, 5) : to(w / 2, 10, 5)).map(Math.round) as [number, number] };
}
/** One of the finished goods as it stands on a shelf, on its lower edge. */
export function good(item: string): Sprite {
  const s = new Sprite(18, 18), B = 16;
  if (item === 'meal') { s.ball(9, B - 4, 5, 4.6, P.plaster, 0.86); s.ball(9, B - 5, 3.4, 2.6, P.gold, 0.6); }
  else if (item === 'bread') loaf(s, 9, B);
  else if (item === 'pie') pie(s, 9, B, 7);
  else if (item === 'flour') { s.ball(9, B - 5, 6, 6, P.plaster, 0.66); s.rect(6, B - 12, 6, 3, P.plaster[2]!); s.ball(9, B - 12, 3.4, 1.6, P.plaster, 1); }
  else if (item === 'plank') for (let k = 0; k < 3; k++) { s.rect(1 + k, B - 3 - k * 3, 13, 3, P.wood[5]!); s.rect(1 + k, B - 1 - k * 3, 13, 1, P.wood[2]!); }
  else if (item === 'tool') { s.rect(8, B - 12, 2, 12, P.wood[4]!); s.rect(5, B - 14, 9, 4, P.iron[4]!); s.rect(5, B - 11, 9, 1, P.iron[2]!); }
  else if (item === 'medicine') bottle(s, 9, B, 1);
  else { s.rect(4, B - 9, 10, 9, P.wood[3]!); s.rect(4, B - 9, 10, 1, P.wood[5]!); }
  return s.outline(0.4);
}
/** What passes from hand to hand when people trade: goods, or a coin. Things nobody has drawn go in a crate. */
export function parcel(item: string): Sprite {
  if (['meal', 'bread', 'pie', 'fish', 'medicine', 'meat', 'berries'].includes(item)) return bite(item);
  const s = new Sprite(18, 18), B = 16;
  if (item === 'coin') { s.ball(9, 9, 5.5, 5.5, P.gold, 0.8); s.rect(8, 6, 2, 6, P.gold[2]!); s.px(6, 6, P.gold[5]!); }
  else if (item === 'grain') { for (let k = 0; k < 5; k++) { s.rect(5 + k * 2, B - 12 + Math.abs(k - 2), 1, 12 - Math.abs(k - 2), P.gold[3]!); s.rect(4 + k * 2, B - 13 + Math.abs(k - 2), 2, 5, P.gold[4]!); } s.rect(5, B - 5, 9, 2, P.red[2]!); }
  else if (item === 'herbs') { foliage(s, [[6, B - 9, 4], [11, B - 10, 4]], P.leaf, 3, 3.5); s.rect(8, B - 6, 2, 6, P.leaf[2]!); s.rect(11, B - 12, 2, 2, P.violet[4]!); }
  else if (item === 'wood') for (const [x, y] of [[2, 4], [5, 8]] as const) { s.rect(x, B - y, 11, 4, P.bark[3]!); s.rect(x, B - y, 11, 1, P.bark[4]!); s.rect(x + 9, B - y, 2, 4, P.wood[5]!); }
  else if (item === 'stone') { s.ball(6, B - 4, 4.5, 4, P.stone, 0.8); s.ball(12, B - 3, 3.5, 3, P.stone, 0.62); }
  else if (item === 'ore') { s.ball(9, B - 5, 6, 5, P.stone, 0.5); s.rect(6, B - 8, 2, 2, P.gold[4]!); s.rect(11, B - 6, 2, 2, P.gold[3]!); s.rect(8, B - 4, 2, 1, P.gold[5]!); }
  else return good(item);
  return s.outline(0.4);
}
/** Flames, on their lower edge. `f` runs from 0 to 3. */
export function flames(f: number): Sprite {
  const s = new Sprite(18, 18);
  for (const [x, tall, n] of [[4, 8, 0], [9, 13, 1], [14, 9, 2]] as const) {
    const top = tall + ((f + n) % 4 < 2 ? 2 : -1);
    for (let y = 0; y < top; y++) { const half = (1 - y / top) * 4 + 0.4, sway = Math.sin(y / 3 + f * 1.6 + n) * (y / top) * 2; for (let i = -half; i <= half; i++) s.px(x + i + sway, 17 - y, Math.abs(i) < half * 0.45 && y < top * 0.6 ? P.hay[5]! : y < top * 0.7 ? P.gold[4]! : P.red[3]!); }
  }
  return s;
}
/** The upper millstone, at one of 8 points of its turn. */
export function millstone(f: number): Sprite {
  const s = new Sprite(44, 28);
  for (let z = 5; z >= 0; z--) s.ball(22, 13 + z, 19, 9.5, P.stone, z ? 0.42 : 0.82);
  for (let k = 0; k < 6; k++) { const a = ((k + f / 8) * Math.PI) / 3; for (let r = 5; r < 17; r++) s.px(22 + Math.cos(a) * r, 13 + Math.sin(a) * r * 0.5, P.stone[2]!); }
  s.ball(22, 13, 3.4, 2, P.wood, 0.5);
  return s.outline(0.4);
}

/** How much nearer to the viewer than their work somebody stands, so that their hands come down on it. */
const BY_TABLE = 4;
/** What somebody makes out of doors, where there is no bench and no hearth: wood, or something to eat over a few twigs. Null if they do nothing of the kind. */
export const workpiece = (v: { status: string; indoors?: string | undefined; making?: { item: string } | undefined }): string | null => {
  const item = v.status === 'awake' && !v.indoors ? v.making?.item : undefined; return item && ['plank', 'tool', 'bread', 'pie', 'meal'].includes(item) ? item : null;
};
/** What is made out of doors stands on a stump, as high as a table is. Wood to be sawn lies across two trestles. */
export function onStump(item: string, part: Part): Sprite {
  const s = new Sprite(36, 44);
  if (item === 'plank') {
    for (const x of [7, 25]) { for (let y = 24; y < 42; y++) { const k = (y - 24) * 0.2; s.rect(x - 1 - k, y, 2, 1, P.wood[3]!); s.rect(x + 1 + k, y, 2, 1, P.wood[2]!); } s.rect(x - 3, 34, 8, 2, P.wood[3]!); s.rect(x - 3, 23, 8, 2, P.wood[4]!); }
    s.outline(0.4); s.stamp(wares(item, part), 0, 0); return s;
  }
  for (let y = 23; y < 42; y++) { const hw = 11 + Math.max(0, y - 37); for (let x = -hw; x < hw; x++) s.px(17 + x, y, at(P.bark, cl(0.6 - (x / hw) * 0.35 + (hash(x, 1, 4) - 0.5) * 0.3))); }
  s.ball(17, 23, 11, 4.5, P.wood, 0.85); s.outline(0.4); s.stamp(wares(item, part), 0, 0);
  return s;
}
