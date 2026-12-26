import { own, type Look, type Season } from '@metaville/shared';
import { FALL, RISE, plan } from './angle';
import { P, Sprite, at, cells, cl, fbm, fl, foliage, hash, noise, rgb, tones, type Ramp } from './pixels';
import { seasoned, snowed } from './season';
import { blossom } from './nature';

/** Room around the edge of a picture for eaves and plants. */
const EDGE = 24;
const FLOWERS = [['#fbb0c0', '#fff1c0'], ['#fffaf0', '#f7bd3e'], ['#f2787a', '#ffe08a']];

type Style = { roof: Ramp; paint: Ramp; stone?: boolean; storeys?: 1 | 2; sign?: 'bread' | 'cross' | 'bed' | 'hammer' | 'wheat'; vines?: Ramp; open?: boolean; snow?: boolean };

const STYLES: Record<string, Style> = {
  bakery: { roof: P.gold.slice(0, 5), paint: P.red, sign: 'bread', open: true, vines: P.leaf },
  workshop: { roof: P.slate, paint: P.blue, sign: 'hammer', open: true },
  inn: { roof: P.blue, paint: P.red, storeys: 2, sign: 'bed', open: true, vines: P.leaf },
  healer: { roof: P.green, paint: P.violet, sign: 'cross', open: true, vines: P.pink },
  mill: { roof: P.red, paint: P.teal, stone: true, sign: 'wheat', open: true },
};
const HOUSES: Style[] = [
  { roof: P.red, paint: P.teal, vines: P.leaf, open: true }, { roof: P.red, paint: P.blue, open: true }, { roof: P.teal, paint: P.red, vines: P.leaf, open: true },
  { roof: P.violet, paint: P.green, open: true }, { roof: P.red, paint: P.green, vines: P.pink, open: true },
];

/** A place on a building: along the front wall, forward from the back wall, and up. */
type To = (x: number, y: number, z: number) => [number, number];
/**
 * A building seen from above, turned so that its long front wall faces down and one end wall faces left. `base` is where
 * the middle of its ground lies in the picture, `shadow` lines up with the picture, and `door` is the foot of the door.
 */
export type Painted = { sprite: Sprite; base: [number, number]; shadow: Sprite; smoke?: [number, number]; sails?: [number, number]; door?: [number, number] };

/** How a building invented later is built, from its shape and its two colours. */
function styled({ shape: s, colour, accent }: Look): Style {
  const o: Style = { roof: tones(colour), paint: tones(accent), open: true };
  return s === 'tower' ? { ...o, storeys: 2, stone: true } : s === 'hall' ? { ...o, stone: true } : { ...o, vines: P.leaf };
}
/** Any kind at any size: kinds invented later get a plain cottage. */
export function building(kind: string, w: number, h: number, seed: number, look?: Look, season: Season = 'summer'): Painted {
  const made = raise(kind, w, h, seed, look, season === 'winter');
  // What climbs the walls and stands in tubs turns with the season too.
  seasoned(made.sprite, season, seed);
  return made;
}
function raise(kind: string, w: number, h: number, seed: number, look: Look | undefined, snow: boolean): Painted {
  const roofed = (o: Style): Style => (snow ? { ...o, roof: snowed(o.roof), snow } : o);
  const { front, side } = plan(w, h);
  if (kind === 'well') { const sprite = well(snow), at = place(24 - front / 2 + side / 2, sprite.h - 10 + (front * RISE + side * FALL) / 2, side); return { sprite, base: [24, sprite.h - 10], shadow: cast(sprite, at, front, side, 34, 0) }; }
  if (kind === 'market') return market(front, side, undefined, snow);
  if (look?.shape === 'stall') return market(front, side, [tones(look.colour), tones(look.accent)], snow);
  if (look) return cottage(roofed(styled(look)), kind, h, front, side, seed);
  return cottage(roofed(own(STYLES, kind) ?? HOUSES[seed % HOUSES.length]!), kind, h, front, side, seed);
}
/** Lays a building out with its nearest corner at cx, cy. */
const place = (cx: number, cy: number, D: number): To => (x, y, z) => [cx + x - (D - y), cy - x * RISE - (D - y) * FALL - z];

/** The shade a block throws on the ground, away from a sun high on the left. */
function cast(of: Sprite, to: To, W: number, D: number, tall: number, ridge: number): Sprite {
  const s = new Sprite(of.w + 80, of.h + 30), c = rgb('#33148a'), [cx, cy] = to(0, D, 0);
  for (let z = 0; z <= tall + ridge; z += 2) {
    // Above the eaves only the ridge is left, so the block narrows toward its middle line.
    const thin = z > tall ? ((z - tall) / ridge) * (D / 2) : 0;
    for (let y = 0; y < W * RISE + D * FALL; y++) for (let x = -D; x < W; x++) { const back = (y - x * RISE) / (RISE + FALL), along = x + back; if (along >= 0 && along < W && back >= thin && back < D - thin) s.px(cx + x + z * 0.5, cy - y + z * 0.1, c); }
  }
  return s;
}

function window_(s: Sprite, x: number, y: number, w: number, h: number, shut: Ramp | null, box: boolean, seed: number): void {
  if (shut) for (const sx of [x - 8, x + w + 2]) {
    s.rect(sx, y - 2, 6, h + 4, shut[2]); s.rect(sx, y - 2, 1, h + 4, shut[4]); s.rect(sx + 5, y - 2, 1, h + 4, shut[1]);
    for (let j = 0; j < h + 1; j += 3) { s.rect(sx + 1, y + j - 1, 4, 1, shut[4]); s.rect(sx + 1, y + j, 4, 1, shut[1]); }
  }
  s.rect(x - 2, y - 2, w + 4, h + 4, P.wood[1]); s.rect(x - 2, y - 2, w + 4, 1, P.wood[4]); s.rect(x - 2, y - 2, 1, h + 4, P.wood[3]);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.px(x + i, y + j, (i + j) % 11 < 2 ? rgb('#e4f6ee') : j < h / 2 ? P.blue[4] : P.blue[3]);
  s.rect(x + (w >> 1), y, 1, h, P.wood[2]); s.rect(x, y + (h >> 1), w, 1, P.wood[2]); s.shade(x, y, w, 2, 0.35);
  s.light(x, y, w, h, '#ffd27a');
  if (!box) return;
  s.rect(x - 5, y + h + 3, w + 10, 6, P.wood[3]); s.rect(x - 5, y + h + 3, w + 10, 1, P.wood[5]); s.rect(x - 5, y + h + 8, w + 10, 1, P.wood[1]);
  foliage(s, Array.from({ length: 5 }, (_, i) => [x - 3 + (i * (w + 6)) / 4, y + h + 2, 3.4]), P.leaf, seed, 3.5);
  for (let i = 0; i < 6; i++) blossom(s, x - 4 + fl((i * (w + 8)) / 5), y + h - 1 + fl(hash(i, x, seed) * 4), FLOWERS[(seed + (i & 1)) % 3]);
}

function beam(s: Sprite, x: number, y: number, w: number, h: number): void {
  const up = h > w;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.px(x + i, y + j, at(P.wood, cl(0.6 - (up ? i / w : j / h) * 0.4 + (noise(up ? i : i / 8, up ? j / 8 : j, x) - 0.5) * 0.36)));
}
function brace(s: Sprite, x0: number, y0: number, x1: number, y1: number): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; s.rect(x, y, 2, 1, P.wood[3]); s.px(x + 2, y, P.wood[1]); s.px(x, y - 1, P.wood[4]); }
}

function masonry(s: Sprite, x0: number, y0: number, w: number, h: number, seed: number, size = 11): void {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = cells(x, y, size, seed, size * 0.68);
    s.px(x0 + x, y0 + y, c.edge < 1.4 ? P.stone[1] : at(P.stone, cl(0.72 - (c.dx + c.dy) * 0.44 + (c.id - 0.5) * 0.3 - (x / w) * 0.12)));
  }
}

const DOOR = { w: 30, h: 58, leaf: 13 };
/** A wide arched doorway. Open, it shows a warm room with the table laid. */
function door(s: Sprite, x: number, base: number, paint: Ramp, open: boolean): void {
  const { w, h } = DOOR, top = base - h, mid = w / 2;
  for (let y = -4; y < h; y++) for (let i = -4; i < w + 4; i++) {
    const arch = y < 14 ? Math.hypot(i + 0.5 - mid, 14 - y) : 0;
    if (arch > mid + 3) continue;
    if (!(i >= 0 && i < w && arch < mid)) { s.px(x + i, top + y, (y + 4) % 7 === 0 ? P.stone[1] : P.stone[(fl((y + 4) / 7) + (i < 0 ? 0 : 1)) & 1 ? 4 : 3]); continue; }
    if (!open) s.px(x + i, top + y, i % 6 === 0 ? paint[0] : at(paint, cl(0.62 - (i % 6) * 0.04 + (noise(i, y / 7, 5) - 0.5) * 0.35)));
    else s.px(x + i, top + y, y > 46 ? P.red[(i + y) % 5 ? 3 : 4] : y > 43 ? P.wood[2] : at(P.hay, cl(0.2 + (1 - Math.hypot(i - mid, y - 22) / 27) * 0.62)));
  }
  if (open) {
    s.rect(x + 4, top + 17, 22, 1, P.wood[1]); for (const [i, r] of [[6, P.red], [11, P.teal], [17, P.violet], [22, P.green]] as const) s.rect(x + i, top + 13, 3, 4, r[3]);
    s.rect(x + 6, top + 33, 18, 3, P.wood[4]); s.rect(x + 6, top + 35, 18, 1, P.wood[2]); s.rect(x + 8, top + 36, 2, 8, P.wood[2]); s.rect(x + 20, top + 36, 2, 8, P.wood[2]);
    s.ball(x + 12, top + 31, 3.5, 2.5, P.gold, 0.7); s.rect(x + 18, top + 27, 2, 6, P.plaster[4]); s.rect(x + 18, top + 25, 2, 2, P.gold[4]);
    s.light(x + 1, top + 4, w - 2, h - 8, '#ffbe62');
    for (let y = 0; y < h - 1; y++) for (let i = 0; i < DOOR.leaf; i++) if (y > 9 - i * 0.7) s.px(x + w + 1 + i, top + y + fl(i / 4), i % 4 === 0 ? paint[1] : paint[i < 2 ? 4 : 3]);
    s.rect(x + w + 1, top + 17, DOOR.leaf, 2, paint[0]); s.rect(x + w + 1, top + 43, DOOR.leaf, 2, paint[0]); s.rect(x + w + 10, top + 31, 2, 4, P.gold[4]);
  } else {
    s.rect(x, top + 18, w, 2, P.stone[1]); s.rect(x, top + 45, w, 2, P.stone[1]); s.rect(x + 23, top + 31, 3, 4, P.gold[4]);
    s.rect(x + 8, top + 22, 14, 11, P.blue[4]); s.rect(x + 14, top + 22, 1, 11, paint[1]); s.light(x + 8, top + 22, 14, 11, '#ffd27a');
  }
}

/** Rows of curved tiles, each with its own shade, going mossy in places. */
function tiles(r: Ramp, seed: number, w: number, h: number, dim: number, snow = false): Sprite {
  const s = new Sprite(Math.max(1, fl(w)), Math.max(1, fl(h)));
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const row = fl(y / 8), k = y % 8, q = x + (row & 1) * 4 + 400, u = q % 8, id = hash(fl(q / 8), row, seed);
    let t = 0.74 - dim + (id - 0.5) * 0.24 - Math.abs(u - 2.6) * 0.04 - (y / s.h) * 0.1 + (noise(x / 14, y / 10, seed) - 0.5) * 0.16;
    if (k === 0) t -= 0.22; if (k === 6) t += 0.1; if (k === 7) t -= 0.3; if (u === 7) t -= 0.12;
    const c = at(r, cl(t));
    s.px(x, y, !snow && fbm(x / 17, y / 12, seed + 40) > 0.7 && id > 0.3 ? at(P.leaf, cl(t)).map((v, n) => v * 0.6 + c[n] * 0.4) : c);
  }
  return s;
}

function barrel(s: Sprite, x: number, base: number, plants: boolean, seed: number): void {
  for (let y = 0; y < 17; y++) { const hw = 7 + Math.sin((y / 16) * 3.14) * 1.4; for (let i = -hw; i < hw; i++) s.px(x + i, base - 17 + y, y === 3 || y === 13 ? P.iron[i < -2 ? 4 : 2] : fl(i + 20) % 4 === 0 ? P.wood[1] : at(P.wood, cl(0.66 - (i / hw) * 0.34))); }
  if (!plants) { s.ball(x, base - 17, 7, 2.4, P.wood, 0.8); return; }
  foliage(s, [[x - 5, base - 19, 4], [x + 5, base - 19, 4], [x, base - 21, 5]], P.leaf, seed, 4);
  for (let i = 0; i < 4; i++) { const X = x - 6 + i * 4, tall = 7 + fl(hash(i, 1, seed) * 6), r = seed & 1 ? P.violet : P.pink; for (let j = 0; j < tall; j++) for (let k = -1; k < (j > tall - 3 ? 0 : 2); k++) s.px(X + k, base - 21 - j, at(r, cl(0.68 - k * 0.15 + (hash(k, j, i) - 0.5) * 0.35))); }
}
function logs(s: Sprite, x: number, base: number, w: number): void {
  for (let row = 0; row < 3; row++) for (let i = 0; i < fl(w / 8) - (row & 1); i++) { const X = x + 4 + i * 8 + (row & 1) * 4, Y = base - 4 - row * 7; s.ball(X, Y, 4, 3.8, P.wood, 0.4); s.ball(X, Y, 3, 2.8, P.wood, 0.92); s.px(X, Y, P.wood[2]); }
}

function sign(s: Sprite, what: NonNullable<Style['sign']>, x: number, y: number): void {
  s.rect(x, y, 24, 2, P.wood[1]); s.rect(x + 3, y + 2, 1, 3, P.iron[2]); s.rect(x + 20, y + 2, 1, 3, P.iron[2]);
  s.rect(x + 1, y + 5, 22, 15, P.wood[2]); s.rect(x + 2, y + 6, 20, 13, P.wood[5]); s.rect(x + 2, y + 18, 20, 1, P.wood[4]);
  const c = x + 12, m = y + 12;
  if (what === 'bread') { s.ball(c, m, 7, 4.2, P.gold, 0.6); for (const i of [-4, -1, 2]) s.rect(c + i, m - 2, 1, 4, P.gold[0]); }
  else if (what === 'cross') { s.rect(c - 1, m - 5, 3, 10, P.red[2]); s.rect(c - 5, m - 1, 11, 3, P.red[2]); }
  else if (what === 'bed') { s.rect(c - 7, m, 14, 3, P.blue[2]); s.rect(c - 7, m - 3, 4, 3, P.plaster[4]); s.rect(c - 8, m - 4, 1, 9, P.wood[1]); s.rect(c + 7, m - 1, 1, 6, P.wood[1]); }
  else if (what === 'hammer') { s.rect(c - 5, m - 5, 10, 4, P.iron[2]); s.rect(c - 5, m - 5, 10, 1, P.iron[4]); s.rect(c - 1, m - 1, 2, 7, P.wood[1]); }
  else for (const i of [-4, 0, 4]) { s.rect(c + i, m - 1, 1, 6, P.hay[1]); s.ball(c + i + 0.5, m - 3, 1.7, 3, P.hay, 0.6); }
}

const BROW = 5;
/** How high the walls and the roof of a building show in the picture, for a building `h` tiles deep. */
export function shape(kind: string, h: number, storeys = own(STYLES, kind)?.storeys): { eaves: number; ridge: number; walls: number; roof: number } {
  const D = plan(1, h).side, eaves = storeys === 2 ? 128 : kind === 'mill' ? 96 : 88, ridge = D * 0.42, p = ridge / (D / 2), hang = BROW * (p + FALL);
  return { eaves, ridge, walls: eaves - hang, roof: (D / 2) * (p + FALL) + hang };
}

/** A patch where the plaster has come away from the bricks. */
function bricks(s: Sprite, x: number, y: number, seed: number): void {
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (hash(i, j, seed) < 0.72 && !(j % 3 === 0 && i % 3 === 0)) { const X = x + i * 6 + (j & 1) * 3, Y = y + j * 4; s.rect(X, Y, 5, 3, P.red[hash(i, j, seed + 1) < 0.5 ? 2 : 3]); s.rect(X, Y, 5, 1, P.red[4]); }
}

/** Draws a wall flat, as if seen straight on. The end wall is the gable, so it rises to a point. */
function wall(o: Style, w: number, eaves: number, peak: number, seed: number, front: boolean, feature = 0): { s: Sprite; door: number } {
  const H = eaves + (front ? 0 : peak), s = new Sprite(w, H), top = H - eaves, broad = !front && w >= 64, up = eaves > 100 ? 42 : 0;
  if (o.stone) masonry(s, 0, 0, w, H, seed, 13);
  else for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) s.px(x, y, at(P.plaster, cl(0.88 - (x / w) * 0.1 + (fbm(x / 11, y / 8, seed) - 0.5) * 0.42)));
  masonry(s, 0, H - 13, w, 13, seed + 4);
  const slots: number[] = [], row = (a: number, b: number): void => { const n = fl((b - a + 6) / 32); for (let i = 0; i < n; i++) slots.push(fl(a + ((b - a) * (i + 0.5)) / n - 8)); };
  const wide = w >= 84, dx = fl((w - DOOR.w) / 2) - (wide ? 5 : 0), end = dx + DOOR.w + (o.open ? DOOR.leaf + 1 : 4);
  if (front) { row(8, dx - 6); row(end, w - 5); } else if (broad) { slots.push(fl(w * 0.27 - 8)); if (feature === 1) slots.push(fl(w * 0.74 - 8)); } else row(4, w - 4);
  if (!o.stone && broad) bricks(s, w * 0.56, H - 34, seed);
  if (!o.stone) {
    if (!front) {
      // The gable: a post up the middle, and struts leaning in to it.
      beam(s, fl(w / 2) - 2, 0, 4, top); beam(s, fl(w * 0.24), top - fl(peak * 0.46), fl(w * 0.52), 4);
      for (const q of [-1, 1]) { brace(s, w / 2 + q * w * 0.4, top - 1, w / 2 + q * w * 0.24, top - peak * 0.42); brace(s, w / 2 + q * w * 0.04, top - 1, w / 2 + q * w * 0.2, top - peak * 0.42); }
      if (broad) {
        beam(s, fl(w / 2) - 2, top + 4, 4, eaves - 16); beam(s, 0, H - 20, w, 4);
        const low = up ? top + up : top; // Struts across the upper corners of each panel.
        for (const [a, b] of [[5, 15], [w / 2 - 4, w / 2 - 14], [w / 2 + 3, w / 2 + 13], [w - 7, w - 17]]) brace(s, a, low + 17, b, low + 5);
      }
    }
    beam(s, 0, front ? 11 : top, w, 5); if (up) beam(s, 0, top + up, w, 5);
    for (const x of [0, w - 5]) beam(s, x, top, 5, eaves - 12);
    if (front && wide) for (const x of [dx - 9, end + 1]) beam(s, x, top + 14, 4, eaves - 26);
    if (!front && up) for (const q of [0.06, 0.62]) brace(s, w * q + (q < 0.5 ? 0 : w * 0.3), top + up - 1, w * q + (q < 0.5 ? w * 0.3 : 0), top + 5);
  }
  if (up) { const n = Math.max(1, fl(w / 42)); for (let i = 0; i < n; i++) window_(s, fl((w * (i + 0.5)) / n - 8), top + 21, 16, 14, front || broad ? o.paint : null, i % 2 === 0, seed + i); }
  slots.forEach((x, i) => window_(s, x, H - 50, 16, 20, front || broad ? o.paint : null, true, seed + i));
  if (front) {
    door(s, dx, H - 2, o.paint, !!o.open);
    const lx = dx - 11; s.rect(lx, H - 54, 7, 1, P.iron[0]); s.rect(lx + 1, H - 52, 5, 8, '#ffd978'); s.rect(lx + 1, H - 53, 5, 1, P.iron[1]); s.rect(lx + 1, H - 44, 5, 1, P.iron[1]); s.light(lx + 1, H - 52, 5, 8, '#ffe9a8');
    if (o.sign) sign(s, o.sign, Math.max(1, dx - 37), H - (up ? 72 : 63));
    s.shade(0, 0, w, 20, 0.3); s.shade(0, 20, w, 3, 0.14);
    return { s, door: dx + DOOR.w / 2 };
  }
  const cut = new Sprite(w, H); // Trim the top to the slope of the roof.
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) if (y >= top || Math.abs(x + 0.5 - w / 2) < ((y + 1) / peak) * (w / 2)) { cut.px(x, y, s.color(x, y)); if (s.glow?.on(x, y)) { cut.glow ??= new Sprite(w, H); cut.glow.px(x, y, s.glow.color(x, y)); } }
  cut.halos.push(...s.halos);
  return { s: cut, door: 0 };
}

function cottage(o: Style, kind: string, h: number, W: number, D: number, seed: number): Painted {
  const R = (n: number): number => hash(n, 5, seed), { eaves, ridge } = shape(kind, h, o.storeys), over = 8, brow = BROW, p = ridge / (D / 2);
  const cx = D + EDGE, cy = Math.ceil(W * RISE + D * FALL + eaves + ridge + 20), s = new Sprite(W + D + EDGE * 2, cy + 22), to = place(cx, cy, D);
  const front = wall(o, W, eaves, 0, seed, true), mill = kind === 'mill', feature = fl(seed / 2) % 3, side = wall(o, D, eaves, ridge, seed + 3, false, feature);
  const long = W + over * 2, half = D / 2 + brow, steps = fl(half * (p + FALL) * 1.05), k = half / steps, roofAt = (y: number): number => eaves + ridge - Math.abs(y - D / 2) * p;
  // The far slope first, then both walls, then the near slope over the top of them.
  const [rx, ry] = to(-over, D / 2, eaves + ridge);
  s.lay(tiles(o.roof, seed + 1, long, steps, o.snow ? 0.16 : 0.3, o.snow), rx, ry, [1, -RISE], [-k, k * (p - FALL)]);
  s.slant(side.s, cx - D, cy - D * FALL - side.s.h, FALL, 0.1);
  // Shade under the overhanging gable.
  for (let y = 0; y < D; y++) { const [X, Y] = to(0, y, roofAt(y)); for (let j = 0; j < 14; j++) if (s.on(X, Y + j)) s.px(X, Y + j, [48, 24, 72], j < 10 ? 0.3 : 0.14); }
  if (D >= 64) beside(s, o, to, D, feature, seed);
  s.slant(front.s, cx, cy - front.s.h, -RISE);
  // The ends of the rafters, under the eaves.
  s.lay(tiles(o.roof, seed, long, steps, 0, o.snow), rx, ry, [1, -RISE], [k, k * (p + FALL)]);
  // Boards along the end of the roof, and a cap of tiles along the ridge.
  for (let i = 0; i <= half; i += 0.25) for (const n of [-1, 1]) {
    const [X, Y] = to(-over, D / 2 + n * i, eaves + ridge - i * p);
    for (let j = -2; j < 5; j++) for (let m = 0; m < 2; m++) s.px(X + m - 1, Y + j, j < 0 ? at(o.roof, 0.85) : j < 1 ? P.wood[5] : j < 4 ? P.wood[3] : P.wood[1]);
  }
  for (let i = 0; i < long; i++) { const [X, Y] = to(i - over, D / 2, eaves + ridge); for (let j = -3; j < 3; j++) s.px(X, Y + j, i % 9 === 0 ? o.roof[0] : j === -3 ? o.roof[o.roof.length - 1] : j > 1 ? o.roof[1] : o.roof[Math.min(3, o.roof.length - 1)]); }
  for (let i = 0; i < long; i++) { const [X, Y] = to(i - over, D + brow, eaves - brow * p); s.px(X, Y, P.wood[3]); s.px(X, Y + 1, P.wood[2]); s.px(X, Y + 2, P.wood[0]); }
  for (let i = 4; i < W - 4; i += 10) { const [X, Y] = to(i, D + brow - 1, eaves - brow * p - 3); s.rect(X, Y, 3, 3, P.wood[1]); s.rect(X, Y, 3, 1, P.wood[4]); }
  if (W >= 100 && ridge > 30 && !mill) for (const m of W > 160 ? [0.42, 0.76] : [0.68]) dormer(s, o, to, roofAt, W * m, D * 0.9, seed);
  // The chimney stands on the near slope, close to the end wall.
  const hx = W * 0.14, hy = D * 0.5, cz = eaves + ridge + 15, brick = new Sprite(14, 80), paint = (x: number, y: number, z: number, i: number, dim: number): void => { const [X, Y] = to(x, y, z), c = brick.color(i, fl(cz - z) % 80); s.px(X, Y, c.map((v, n) => v * (1 - dim) + [52, 26, 92][n] * dim)); };
  masonry(brick, 0, 0, 14, 80, seed + 2, 8);
  for (let i = 0; i < 10; i++) for (let z = cz; z > roofAt(hy + i); z--) paint(hx, hy + i, z, i, 0.24);
  for (let i = 0; i < 14; i++) for (let z = cz; z > roofAt(hy + 10); z--) paint(hx + i, hy + 10, z, i, 0);
  slab(s, to, hx - 2, hy - 2, cz, 18, 14, 4, P.stone); const [mx, my] = to(hx + 7, hy + 5, cz + 4); s.ball(mx, my, 5, 3, P.slate, 0.1);
  // Steps at the door, tubs of flowers, and vines up the far end of the front.
  const door = front.door, step = to(door, D + 12, 0);
  slab(s, to, door - 20, D, 0, 40, 12, 3, P.stone); slab(s, to, door - 17, D, 3, 34, 7, 3, P.stone);
  if (o.vines) {
    const balls: number[][] = [], high = eaves - 14;
    for (let i = 0; i < 12; i++) { const [X, Y] = to(W - 3, D + 1, (i * high) / 12); balls.push([X + (R(i + 20) - 0.5) * 10, Y, 4.6 + R(i + 40) * 2.4]); }
    for (let i = 1; i < 9; i++) { const [X, Y] = to(W - i * 5, D + 5, high - 1); balls.push([X, Y + Math.sin(i * 1.7) * 2, 4.8 - i * 0.3]); }
    foliage(s, balls, o.vines, seed, 4);
    if (o.vines === P.leaf) for (let i = 0; i < 9; i++) { const b = balls[fl(R(i + 60) * balls.length)]; blossom(s, fl(b[0]), fl(b[1]), FLOWERS[(seed + 1) % 3]); }
  }
  const tub = (x: number, plants: boolean, n: number): void => { const [X, Y] = to(x, D + 4, 0); barrel(s, X, Y + 4, plants, n); };
  if (W >= 84) { if (W > 120) tub(door + 34, R(8) < 0.7, seed + 1); tub(door - 30, true, seed); }
  if (D >= 40) { const [X, Y] = to(-3, D * (D >= 64 ? 0.24 : 0.6), 0); foliage(s, [[X - 7, Y - 8, 5], [X + 7, Y + 1, 5], [X, Y - 5, 6]], P.leaf, seed, 4); for (let i = 0; i < 5; i++) blossom(s, fl(X - 9 + i * 4.5), fl(Y - 10 + i * 2.4 - (i & 1) * 3), FLOWERS[seed % 3]); }
  const out: Painted = { sprite: s.outline(0.4), base: to(W / 2, D / 2, 0), shadow: cast(s, to, W, D, eaves, ridge), smoke: to(hx + 7, hy + 5, cz + 8), door: step };
  if (mill) out.sails = to(W * 0.2, D + brow + 4, eaves + 12);
  return out;
}

/** What stands against the end wall: a wood store, a window awning over a planter, or a bench under roses. */
function beside(s: Sprite, o: Style, to: To, D: number, feature: number, seed: number): void {
  const y0 = D * 0.54, long = D * 0.42, out = 15;
  const cover = (cloth: Sprite, z: number, drop: number): void => { const [X, Y] = to(0, y0 - 2, z); s.lay(cloth, X, Y, [1, FALL], [-1, RISE + drop]); };
  if (feature === 0) {
    const pile = new Sprite(long, 30); for (let row = 0; row < 4; row++) for (let i = 0; i < fl(long / 8) - (row & 1); i++) { const X = 4 + i * 8 + (row & 1) * 4, Y = 26 - row * 6.6; pile.ball(X, Y, 4, 3.8, P.wood, 0.4); pile.ball(X, Y, 3, 2.8, P.wood, 0.92); pile.px(X, Y, P.wood[2]); }
    const [X, Y] = to(-9, y0, 0); s.slant(pile, X, Y - 30, FALL);
    for (const y of [y0, y0 + long]) for (let z = 0; z < 34; z++) { const [U, V] = to(-out + 2, y, z); s.rect(U, V, 3, 1, P.wood[3]); s.px(U + 2, V, P.wood[1]); }
    cover(tiles(o.roof, seed + 7, long + 5, out, 0.04, o.snow), 45, 0.7);
    for (let i = 0; i < long + 5; i++) { const [U, V] = to(-out, y0 - 2 + i, 45 - out * 0.7); s.px(U, V, P.wood[4]); s.px(U, V + 1, P.wood[1]); }
  } else if (feature === 1) {
    const cloth = new Sprite(long + 2, 12); for (let y = 0; y < 12; y++) for (let x = 0; x < cloth.w; x++) if (y < 10 || x % 6 < 4) cloth.px(x, y, at(fl(x / 6) & 1 ? P.plaster : o.paint, cl(0.88 - y * 0.02)));
    cover(cloth, 61, 0.55);
    slab(s, to, -10, y0 + 2, 0, 9, long - 4, 7, P.wood);
    const balls: number[][] = []; for (let i = 0; i < 7; i++) { const [X, Y] = to(-6, y0 + 4 + (i * (long - 8)) / 6, 10); balls.push([X, Y, 4.2]); }
    foliage(s, balls, P.leaf, seed, 4); balls.forEach(([x, y], i) => blossom(s, fl(x) + (i & 1), fl(y) - 3, FLOWERS[(seed + (i & 1)) % 3]));
  } else {
    // Roses on a trellis.
    for (let i = 0; i <= 4; i++) for (let z = 14; z < 62; z++) { const [X, Y] = to(-1, y0 + 2 + (i * (long - 6)) / 4, z); s.px(X, Y, P.wood[5]); s.px(X + 1, Y, P.wood[2]); }
    for (let z = 20; z < 62; z += 9) for (let i = 0; i < long - 4; i++) { const [X, Y] = to(-1, y0 + 2 + i, z); s.px(X, Y, P.wood[4]); }
    const balls: number[][] = []; for (let i = 0; i < 15; i++) { const [X, Y] = to(-2, y0 + 3 + hash(i, 1, seed) * (long - 8), 16 + (i / 15) * 44); balls.push([X, Y, 3.2 + hash(i, 2, seed) * 2.2]); }
    foliage(s, balls, P.leaf, seed, 4); balls.forEach(([x, y], i) => { if (i % 3) s.ball(x, y - 1, 2, 2, seed & 1 ? P.pink : P.red, 0.78); });
    for (const y of [y0 + 5, y0 + long - 7]) slab(s, to, -11, y, 0, 8, 3, 8, P.wood);
    slab(s, to, -13, y0 + 1, 8, 11, long - 4, 2, P.wood);
    const [X, Y] = to(-7, y0 + long - 10, 10); s.ball(X, Y - 3, 3.5, 3.5, P.red, 0.6); foliage(s, [[X, Y - 8, 3.6]], P.leaf, seed, 3); blossom(s, fl(X), fl(Y) - 10, FLOWERS[seed % 3]);
  }
}

/** A low block: a step, a counter or the cap of a chimney. */
function slab(s: Sprite, to: To, x0: number, y0: number, z0: number, w: number, d: number, tall: number, r: Ramp): void {
  const dot = (x: number, y: number, z: number, t: number): void => { const [X, Y] = to(x, y, z); s.px(X, Y, at(r, cl(t))); s.px(X + 1, Y, at(r, cl(t))); };
  for (let z = 0; z < tall; z++) { for (let i = 0; i < d; i++) dot(x0, y0 + i, z0 + z, 0.4); for (let i = 0; i < w; i++) dot(x0 + i, y0 + d, z0 + z, 0.62 - (i % 11 === 0 ? 0.25 : 0)); }
  for (let y = 0; y <= d; y += 0.5) for (let x = 0; x <= w; x += 0.5) dot(x0 + x, y0 + y, z0 + tall, y > d - 1 || x < 1 ? 0.99 : 0.82 + (hash(fl(x / 6), fl(y / 6), 3) - 0.5) * 0.14);
}

/** A small window with its own roof, looking out of the near slope toward the street. */
function dormer(s: Sprite, o: Style, to: To, roofAt: (y: number) => number, x: number, y: number, seed: number): void {
  const w = 24, foot = roofAt(y), head = foot + 17, peak = 11, face = new Sprite(w, 17 + peak), half = w / 2 + 4, x0 = x - w / 2;
  // It ends where it meets the roof, and never passes the ridge.
  let deep = 0; while (deep < 60 && roofAt(y - deep - 1) > roofAt(y - deep)) deep++;
  for (let j = 0; j < face.h; j++) for (let i = 0; i < w; i++) if (j >= peak || Math.abs(i + 0.5 - w / 2) < ((j + 1) / peak) * (w / 2)) face.px(i, j, at(P.plaster, cl(0.86 + (fbm(i / 6, j / 6, seed) - 0.5) * 0.3)));
  window_(face, 6, peak + 1, 12, 11, null, false, seed); beam(face, 0, face.h - 3, w, 3);
  // Its side wall, where that stands clear of the main roof.
  for (let i = 0; i < deep; i += 0.5) for (let z = roofAt(y - i); z < head; z++) { const [X, Y] = to(x0, y - i, z); s.px(X, Y, P.plaster[i < 2 ? 2 : 3].map((v, n) => v * 0.8 + [52, 26, 92][n] * 0.2)); }
  const [X, Y] = to(x0, y, foot); s.slant(face, X, Y - face.h, -RISE);
  const slope = (n: 1 | -1): void => {
    for (let i = deep; i >= -3; i -= 0.5) for (let j = 0; j <= half; j += 0.5) {
      const z = head + peak + 2 - j * (peak / (w / 2)); if (i > 0 && z < roofAt(y - i)) continue;
      const [U, V] = to(x + n * j, y - i, z), t = (n < 0 ? 0.74 : 0.56) - (fl(j) % 7 === 6 ? 0.26 : 0) - (fl(i + 40 + (fl(j / 7) & 1) * 4) % 8 === 0 ? 0.14 : 0);
      s.px(U, V, i < -2 ? P.wood[4] : at(o.roof, cl(t))); s.px(U, V + 1, i < -2 ? P.wood[2] : at(o.roof, cl(t)));
    }
  };
  slope(1); slope(-1);
}

/** Four cloth sails on a wooden cross, on the slant of the front wall, at one of `SAIL_FRAMES` points of a quarter turn. */
export const SAIL_FRAMES = 12;
export function sails(frame: number): Sprite {
  const n = 124, c = n / 2, flat = new Sprite(n, n), s = new Sprite(n, n + n * RISE), turn = (frame / SAIL_FRAMES) * (Math.PI / 2);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let a = 0; a < 4; a++) {
    const q = turn + (a * Math.PI) / 2, X = x + 0.5 - c, Y = y + 0.5 - c, r = X * Math.cos(q) + Y * Math.sin(q), k = -X * Math.sin(q) + Y * Math.cos(q);
    if (r < 3 || r > 57 || k < -2 || k > 13 || (k > 2 && r < 15)) continue;
    flat.px(x, y, k < 2 ? P.wood[k < 0 ? 2 : 4] : r % 10 < 1.2 || k > 11.8 ? P.wood[3] : P.plaster[k % 5 < 1 ? 2 : 4]);
  }
  flat.ball(c, c, 5, 5, P.wood, 0.75);
  s.slant(flat.outline(0.4), 0, n * RISE, -RISE);
  return s;
}

function market(W: number, D: number, cloth: Ramp[] = [P.red, P.teal, P.blue], snow = false): Painted {
  if (snow) cloth = cloth.map(snowed);
  const cx = D + EDGE, cy = Math.ceil(W * RISE + D * FALL + 98), s = new Sprite(W + D + EDGE * 2, cy + 14), to = place(cx, cy, D);
  const n = Math.max(1, Math.round(W / 64)), each = W / n, goods = [[P.red, P.gold, P.leaf], [P.hay, P.violet, P.pink], [P.gold, P.red, P.olive]], d0 = Math.min(4, D / 5), deep = D - d0 - 4;
  const post = (x: number, y: number, tall: number): void => { for (let z = 0; z < tall; z++) { const [X, Y] = to(x, y, z); for (let i = 0; i < 4; i++) s.px(X + i, Y, P.wood[4 - i]); } };
  for (let i = n - 1; i >= 0; i--) { // the far stall first
    const x0 = i * each + 4, w = each - 9;
    post(x0, d0 - 2, 80); post(x0 + w - 2, d0 - 2, 80);
    // A counter of planks with crates of goods on it.
    const planks = (len: number): Sprite => { const f = new Sprite(fl(len), 24); for (let y = 0; y < 24; y++) for (let x = 0; x < f.w; x++) f.px(x, y, x % 9 === 0 ? P.wood[1] : at(P.wood, cl(0.66 + (noise(x, y / 8, 1) - 0.5) * 0.3 - y * 0.008))); return f; };
    const [fx, fy] = to(x0, D - 4, 24), [gx, gy] = to(x0, d0, 24); s.slant(planks(deep), gx, gy, FALL, 0.2); s.slant(planks(w), fx, fy, -RISE);
    slab(s, to, x0 - 1, d0 - 1, 22, w + 2, deep + 2, 2, P.wood);
    goods[i % 3].forEach((g, k) => {
      const cw = w / 3 - 3, bx = x0 + 2 + (k * w) / 3; slab(s, to, bx, d0 + 4, 24, cw, deep - 10, 5, P.wood);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) { const [X, Y] = to(bx + 2.5 + (a * (cw - 5)) / 2, d0 + 7 + (b * Math.max(2, deep - 16)) / 3, 31 + (a === 1 ? 1 : 0)); s.ball(X, Y, 2.8, 2.7, g, 0.68); }
    });
    post(x0, D - 5, 66); post(x0 + w - 2, D - 5, 66);
    // The awning slopes down toward the street.
    const run = D - d0 + 14, sheet = new Sprite(fl(each + 2), fl(run * 1.3)), v = run / sheet.h;
    for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) { const m = x % 9; if (y > sheet.h - 5 && Math.abs(m - 4) > (y > sheet.h - 3 ? 2 : 3)) continue; sheet.px(x, y, at(fl(x / 9) & 1 ? (snow ? snowed(P.plaster) : P.plaster) : cloth[i % cloth.length], cl(0.95 - (y / sheet.h) * 0.3 - (m === 0 ? 0.1 : 0)))); }
    const [ax, ay] = to(x0 - 4, d0 - 6, 84); s.lay(sheet, ax, ay, [1, -RISE], [v, v * FALL + (20 * v) / run]);
    const [lx, ly] = to(x0 + w / 2, D + 5, 58); s.rect(lx, ly, 5, 7, '#ffd978'); s.rect(lx, ly - 1, 5, 1, P.iron[1]); s.light(fl(lx), fl(ly), 5, 7, '#ffe9a8');
  }
  return { sprite: s.outline(0.4), base: to(W / 2, D / 2, 0), shadow: cast(s, to, W, D, 48, 0) };
}

function well(snow = false): Sprite {
  const roof = snow ? snowed(P.red) : P.red;
  const s = new Sprite(48, 64);
  for (let y = 38; y < 60; y++) for (let x = -17; x < 17; x++) { const c = cells(x + 40, y, 9, 6, 6.5); if (y > 53 + Math.sqrt(Math.max(0, 1 - (x / 17) ** 2)) * 6) continue; s.px(24 + x, y, c.edge < 1.2 ? P.stone[1] : at(P.stone, cl(0.7 - (x / 17) * 0.24 - (c.dx + c.dy) * 0.4))); }
  s.ball(24, 38, 17, 7, P.stone, 0.9); s.ball(24, 38.5, 13, 5, P.water, 0.4);
  beam(s, 9, 14, 4, 26); beam(s, 35, 14, 4, 26); s.rect(11, 22, 26, 2, P.wood[3]); s.rect(23, 24, 1, 8, P.wood[5]); s.rect(20, 31, 7, 6, P.wood[2]); s.rect(20, 32, 7, 1, P.iron[3]);
  s.lay(tiles(roof, 5, 26, 14, 0.2, snow), 22, 2, [0.86, 0.3], [-0.8, 0.95]); s.lay(tiles(roof, 6, 26, 14, 0, snow), 20, 1, [0.86, 0.3], [-0.95, 0.9]);
  return s.outline(0.4);
}

export function lamp(): Sprite {
  const s = new Sprite(20, 66);
  for (let y = 18; y < 62; y++) for (let i = 0; i < 3; i++) s.px(9 + i, y, P.iron[2 - i]);
  s.rect(6, 59, 9, 5, P.iron[1]); s.rect(6, 59, 9, 1, P.iron[3]); s.rect(5, 7, 11, 2, P.iron[1]); s.rect(8, 4, 5, 3, P.iron[2]);
  s.rect(6, 9, 9, 9, '#ffe08a'); s.rect(7, 10, 3, 4, '#fff7d1'); s.rect(10, 9, 1, 9, P.iron[1]); s.rect(6, 18, 9, 2, P.iron[1]); s.light(6, 9, 9, 9, '#fff0b0');
  return s.outline(0.4);
}
export function sack(): Sprite {
  const s = new Sprite(30, 28); s.ball(14, 18, 11, 8.5, P.wood, 0.85); s.ball(14, 9.5, 4, 3, P.wood, 0.95); s.rect(10, 11, 8, 2, P.red[2]); s.ball(23, 22, 5, 4.5, P.gold, 0.7); return s.outline(0.42);
}
