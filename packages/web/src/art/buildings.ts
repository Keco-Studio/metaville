import { own } from '@metaville/shared';
import { P, Sprite, at, cells, cl, fbm, fl, foliage, hash, noise, rgb, type Ramp } from './pixels';
import { blossom } from './nature';

const T = 32;
/** Room around the edge of a picture for eaves and plants. */
const EDGE = 24;
const FLOWERS = [['#fbb0c0', '#fff1c0'], ['#fffaf0', '#f7bd3e'], ['#f2787a', '#ffe08a']];

type Style = { roof: Ramp; paint: Ramp; stone?: boolean; storeys?: 1 | 2; sign?: 'bread' | 'cross' | 'bed' | 'hammer' | 'wheat'; vines?: Ramp; open?: boolean };

const STYLES: Record<string, Style> = {
  bakery: { roof: P.gold.slice(0, 5), paint: P.red, sign: 'bread', open: true, vines: P.leaf },
  workshop: { roof: P.slate, paint: P.blue, sign: 'hammer', open: true },
  inn: { roof: P.blue, paint: P.red, storeys: 2, sign: 'bed', open: true, vines: P.leaf },
  healer: { roof: P.green, paint: P.violet, sign: 'cross', vines: P.pink },
  mill: { roof: P.red, paint: P.teal, stone: true, sign: 'wheat' },
};
const HOUSES: Style[] = [
  { roof: P.red, paint: P.teal, vines: P.leaf, open: true }, { roof: P.red, paint: P.blue }, { roof: P.teal, paint: P.red, vines: P.leaf },
  { roof: P.violet, paint: P.green, open: true }, { roof: P.red, paint: P.green, vines: P.pink },
];

/**
 * A building seen from above at an angle, with its front wall facing down to the left. `base` is where the far
 * corner of its ground lies in the picture, `shadow` lines up with the picture, and `door` is the tile the door is on.
 */
export type Painted = { sprite: Sprite; base: [number, number]; shadow: Sprite; smoke?: [number, number]; sails?: [number, number]; door?: number };

/** Any kind at any size: kinds invented later get a plain cottage. */
export function building(kind: string, w: number, h: number, seed: number): Painted {
  if (kind === 'well') { const sprite = well(); return { sprite, base: [sprite.w / 2, sprite.h - 26], shadow: cast(sprite, sprite.w / 2, sprite.h - 26, w * T, h * T, 34, 0) }; }
  if (kind === 'market') return market(w * T, h * T);
  return cottage(own(STYLES, kind) ?? HOUSES[seed % HOUSES.length], w * T, h * T, seed, kind === 'mill');
}

/** The shade a block throws on the ground, away from a sun high on the left. */
function cast(of: Sprite, ox: number, oy: number, W: number, D: number, tall: number, ridge: number): Sprite {
  const s = new Sprite(of.w + 60, of.h + 30), c = rgb('#33148a');
  for (let z = 0; z <= tall + ridge; z += 2) {
    // Above the eaves only the ridge is left, so the block narrows toward its middle line.
    const thin = z > tall ? ((z - tall) / ridge) * (W / 2) : 0, sx = z * 0.5, sy = z * 0.1;
    for (let y = 0; y < (W + D) / 2; y++) for (let x = -D; x < W; x++) { const a = x / 2 + y, b = y - x / 2; if (a >= thin && a < W - thin && b >= 0 && b < D) s.px(ox + x + sx, oy + y + sy, c); }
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

function door(s: Sprite, x: number, base: number, paint: Ramp, open: boolean): void {
  const w = 22, h = 42, top = base - h;
  for (let y = -4; y < h; y++) for (let i = -4; i < w + 4; i++) {
    const arch = y < 10 ? Math.hypot(i + 0.5 - w / 2, 10 - y) : 0;
    if (arch > w / 2 + 3) continue;
    const inside = i >= 0 && i < w && arch < w / 2;
    if (!inside) { s.px(x + i, top + y, (y + 4) % 6 === 0 ? P.stone[1] : P.stone[(fl((y + 4) / 6) + (i < 0 ? 0 : 1)) & 1 ? 4 : 3]); continue; }
    if (!open) { s.px(x + i, top + y, i % 6 === 0 ? paint[0] : at(paint, cl(0.62 - (i % 6) * 0.04 + (noise(i, y / 7, 5) - 0.5) * 0.35))); continue; }
    // A warm room behind the open door: back wall, shelf, table and rug.
    s.px(x + i, top + y, y > 33 ? P.red[(i + y) % 5 ? 3 : 4] : y > 30 ? P.wood[1] : at(P.wood, cl(0.5 + (1 - Math.hypot(i - 11, y - 13) / 18) * 0.42)));
  }
  if (open) {
    s.rect(x + 3, top + 13, 16, 1, P.wood[1]); for (const [i, r] of [[5, P.red], [9, P.gold], [14, P.teal]] as const) s.rect(x + i, top + 10, 3, 3, r[3]);
    s.rect(x + 5, top + 24, 12, 2, P.wood[4]); s.rect(x + 6, top + 26, 2, 5, P.wood[2]); s.rect(x + 14, top + 26, 2, 5, P.wood[2]); s.rect(x + 9, top + 21, 4, 3, P.plaster[4]);
    s.light(x + 2, top + 8, w - 4, h - 12, '#ffb858');
    // The door itself, swung out beside the opening.
    for (let y = 0; y < h - 1; y++) for (let i = 0; i < 9; i++) if (y > 6 - i * 0.7) s.px(x + w + 1 + i, top + y + fl(i / 3), i % 4 === 0 ? paint[1] : paint[i < 2 ? 4 : 3]);
    s.rect(x + w + 1, top + 12, 9, 1, paint[0]); s.rect(x + w + 1, top + 31, 9, 1, paint[0]); s.rect(x + w + 7, top + 22, 2, 3, P.gold[4]);
  } else {
    s.rect(x, top + 13, w, 2, P.stone[1]); s.rect(x, top + 32, w, 2, P.stone[1]); s.rect(x + 16, top + 22, 3, 3, P.gold[4]); s.px(x + 18, top + 24, P.gold[1]);
    s.rect(x + 6, top + 16, 10, 8, P.blue[4]); s.rect(x + 11, top + 16, 1, 8, paint[1]); s.light(x + 6, top + 16, 10, 8, '#ffd27a');
  }
  s.rect(x - 7, base - 3, w + 14, 5, P.stone[3]); s.rect(x - 7, base - 3, w + 14, 1, P.stone[5]); s.rect(x - 7, base + 1, w + 14, 1, P.stone[1]);
}

/** Rows of curved tiles, each with its own shade, going mossy in places. */
function tiles(r: Ramp, seed: number, w: number, h: number, dim: number): Sprite {
  const s = new Sprite(Math.max(1, fl(w)), Math.max(1, fl(h)));
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const row = fl(y / 8), k = y % 8, q = x + (row & 1) * 4 + 400, u = q % 8, id = hash(fl(q / 8), row, seed);
    let t = 0.74 - dim + (id - 0.5) * 0.24 - Math.abs(u - 2.6) * 0.04 - (y / s.h) * 0.1 + (noise(x / 14, y / 10, seed) - 0.5) * 0.16;
    if (k === 0) t -= 0.22; if (k === 6) t += 0.1; if (k === 7) t -= 0.3; if (u === 7) t -= 0.12;
    const c = at(r, cl(t));
    s.px(x, y, fbm(x / 17, y / 12, seed + 40) > 0.7 && id > 0.3 ? at(P.leaf, cl(t)).map((v, n) => v * 0.6 + c[n] * 0.4) : c);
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

/** Draws a wall flat, as if seen straight on. The front is also the gable, so it rises to a point. */
function wall(o: Style, w: number, eaves: number, peak: number, seed: number, front: boolean): { s: Sprite; door: number } {
  const H = eaves + (front ? peak : 0), s = new Sprite(w, H), R = (n: number): number => hash(n, 5, seed), top = H - eaves, up = eaves > 60 ? 38 : 0;
  if (o.stone) masonry(s, 0, 0, w, H, seed, 13);
  else for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) s.px(x, y, at(P.plaster, cl(0.86 - (x / w) * 0.12 + (fbm(x / 11, y / 8, seed) - 0.5) * 0.42)));
  masonry(s, 0, H - 13, w, 13, seed + 4);
  const slots: number[] = [], row = (a: number, b: number): void => { const n = fl((b - a + 4) / 38); for (let i = 0; i < n; i++) slots.push(fl(a + ((b - a) * (i + 0.5)) / n - 8)); };
  const wide = w >= 84, dx = fl(w / 2 - 11 + (wide ? (R(2) - 0.5) * 10 : 0)), end = dx + 22 + (o.open ? 12 : 4);
  if (front) { row(6, dx - 7); row(end, w - 5); } else row(8, w - 8);
  if (!o.stone) {
    if (front) { for (let i = 0; i < 2; i++) { const m = w / 2, q = i ? 1 : -1; brace(s, m + q * w * 0.36, top - 1, m + q * w * 0.15, top - peak * 0.62); } if (peak > 30) beam(s, fl(w / 2) - 2, 0, 4, fl(peak * 0.4)); }
    beam(s, 0, front ? top : 0, w, 5); if (up) beam(s, 0, top + up, w, 5);
    for (const x of [0, w - 5]) beam(s, x, top, 5, eaves - 12);
    for (const x of front ? [dx - 9, end + 1] : [fl(w / 2) - 2]) if (wide || !front) beam(s, x, top + 4, 4, eaves - 16);
  }
  if (up) { const n = Math.max(1, fl(w / 40)); for (let i = 0; i < n; i++) window_(s, fl((w * (i + 0.5)) / n - 8), top + 12, 16, 15, o.paint, i % 2 === 0, seed + i); }
  slots.forEach((x, i) => window_(s, x, H - 42, 16, 16, o.paint, true, seed + i));
  if (front) {
    if (peak > 38) window_(s, fl(w / 2) - 7, top - fl(peak * 0.5), 14, 13, null, true, seed + 9);
    door(s, dx, H - 2, o.paint, !!o.open);
    const lx = dx - 12; s.rect(lx, H - 42, 7, 1, P.iron[0]); s.rect(lx + 1, H - 40, 5, 8, '#ffd978'); s.rect(lx + 1, H - 41, 5, 1, P.iron[1]); s.rect(lx + 1, H - 32, 5, 1, P.iron[1]); s.light(lx + 1, H - 40, 5, 8, '#ffe9a8');
    if (o.sign) sign(s, o.sign, Math.max(1, dx - 36), H - 60);
    const cut = new Sprite(w, H); // Trim the top to the slope of the roof.
    for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) if (y >= top || Math.abs(x + 0.5 - w / 2) < ((y + 1) / peak) * (w / 2)) { cut.px(x, y, s.color(x, y)); if (s.glow?.on(x, y)) { cut.glow ??= new Sprite(w, H); cut.glow.px(x, y, s.glow.color(x, y)); } }
    cut.halos.push(...s.halos);
    return { s: cut, door: dx + 11 };
  }
  if (w > 80) logs(s, w - 36, H, 34);
  s.shade(0, 0, w, 9, 0.34); s.shade(0, 9, w, 3, 0.16);
  return { s, door: 0 };
}

function cottage(o: Style, W: number, D: number, seed: number, mill: boolean): Painted {
  const R = (n: number): number => hash(n, 5, seed), eaves = o.storeys === 2 ? 88 : mill ? 60 : 50, ridge = Math.min(120, W * 0.44), over = 9, inset = 4;
  const p = ridge / (W / 2), ox = D + EDGE, oy = eaves + ridge + 34, s = new Sprite(W + D + EDGE * 2, (W + D) / 2 + oy + 16);
  /** Where a point of the building lies in the picture. */
  const to = (x: number, y: number, z: number): [number, number] => [ox + x - y, oy + (x + y) / 2 - z];
  const front = wall(o, W - inset * 2, eaves, ridge - p * inset, seed, true), side = wall(o, D - inset * 2, eaves, 0, seed + 3, false);
  const long = D + over * 2, half = W / 2 + over, steps = fl(half * 1.55), k = half / steps;
  // The far slope first, then both walls, then the near slope over the top of them.
  const [rx, ry] = to(W / 2, -over, eaves + ridge);
  if (p > 0.5) s.lay(tiles(o.roof, seed + 1, long, steps, 0), rx, ry, [-1, 0.5], [-k, k * (p - 0.5)]);
  const [ax, ay] = to(inset, D - inset, 0), [bx, by] = to(W - inset, D - inset, 0);
  s.slant(side.s, bx, by - side.s.h, -0.5, 0.16);
  s.slant(front.s, ax, ay - front.s.h, 0.5);
  // Shade under the overhanging gable.
  for (let x = 0; x < W - inset * 2; x++) { const z = Math.abs(x - W / 2 + inset) * p, [X, Y] = to(x + inset, D - inset, eaves + ridge - p * inset - z); for (let j = 0; j < 11; j++) if (s.on(X, Y + j)) s.px(X, Y + j, [48, 24, 72], j < 8 ? 0.3 : 0.14); }
  s.lay(tiles(o.roof, seed, long, steps, 0.04), rx, ry, [-1, 0.5], [k, k * (p + 0.5)]);
  // Boards along the front edge of the roof, and a cap of tiles along the ridge.
  for (let i = 0; i <= half; i += 0.5) for (const n of [-1, 1]) {
    const [X, Y] = to(W / 2 + n * i, D + over, eaves + ridge - i * p);
    for (let j = -2; j < 5; j++) s.px(X, Y + j, j < 0 ? at(o.roof, n < 0 ? 0.95 : 0.8) : j < 1 ? P.wood[5] : j < 4 ? P.wood[3] : P.wood[1]);
  }
  for (let i = 0; i < long; i++) { const [X, Y] = to(W / 2, i - over, eaves + ridge); for (let j = -3; j < 3; j++) s.px(X, Y + j, i % 9 === 0 ? o.roof[0] : j === -3 ? o.roof[o.roof.length - 1] : j > 1 ? o.roof[1] : o.roof[Math.min(3, o.roof.length - 1)]); }
  for (let i = 0; i < long; i++) { const [X, Y] = to(W + over, i - over, eaves - over * p); s.px(X, Y, P.wood[2]); s.px(X, Y + 1, P.wood[0]); }
  const roofAt = (x: number): number => eaves + ridge - Math.abs(x - W / 2) * p;
  if (W >= 96 && D >= 80 && !mill) dormer(s, o, to, roofAt, W * 0.84, D * 0.56, seed);
  // The chimney stands on the near slope, toward the back.
  const cx = W * 0.62, cy = D * 0.16, cz = eaves + ridge + 13, brick = new Sprite(13, 60); masonry(brick, 0, 0, 13, 60, seed + 2, 8);
  for (let i = 0; i < 13; i++) for (let z = cz; z > roofAt(cx + i); z--) { const [X, Y] = to(cx + i, cy + 13, z); s.px(X, Y, brick.color(i, fl(cz - z) % 60)); }
  for (let i = 0; i < 13; i++) for (let z = cz; z > roofAt(cx + 13); z--) { const [X, Y] = to(cx + 13, cy + 13 - i, z); s.px(X, Y, brick.color(12 - i, fl(cz - z) % 60).map((v, n) => v * 0.74 + [52, 26, 92][n] * 0.26)); }
  slab(s, to, cx - 2, cy - 2, cz, 17, 17, 4, P.stone); const [mx, my] = to(cx + 6.5, cy + 6.5, cz + 4); s.ball(mx, my, 6, 3, P.slate, 0.1);
  // Steps at the door, tubs of flowers, and vines up the near corner.
  const door = front.door + inset;
  slab(s, to, door - 17, D - inset, 0, 34, 13, 3, P.stone); slab(s, to, door - 14, D - inset, 3, 28, 7, 3, P.stone);
  if (o.vines) {
    const balls: number[][] = [];
    for (let i = 0; i < 12; i++) { const [X, Y] = to(W - 4, D - 2, (i * eaves) / 12); balls.push([X + (R(i + 20) - 0.5) * 12, Y, 5 + R(i + 40) * 2.6]); }
    for (let i = 1; i < 9; i++) { const [X, Y] = to(W + 3, D - i * 6, eaves - 7); balls.push([X, Y + Math.sin(i * 1.7) * 3, 5 - i * 0.2]); const [U, V] = to(W - i * 5, D + 2, eaves - 4 + i * 1.4); balls.push([U, V, 4.6 - i * 0.3]); }
    foliage(s, balls, o.vines, seed, 4);
    if (o.vines === P.leaf) for (let i = 0; i < 9; i++) { const b = balls[fl(R(i + 60) * balls.length)]; blossom(s, fl(b[0]), fl(b[1]), FLOWERS[(seed + 1) % 3]); }
  }
  const tub = (x: number, y: number, plants: boolean, n: number): void => { const [X, Y] = to(x, y, 0); barrel(s, X, Y + 4, plants, n); };
  if (W >= 84) { tub(door - 27, D + 2, true, seed); if (!o.open || W > 120) tub(door + 31, D + 2, R(8) < 0.7, seed + 1); }
  if (D >= 80) { const [X, Y] = to(W + 3, D * 0.62, 0); foliage(s, [[X - 7, Y - 3, 5], [X + 7, Y - 8, 5], [X, Y - 8, 6]], P.leaf, seed, 4); for (let i = 0; i < 5; i++) blossom(s, fl(X - 9 + i * 4.5), fl(Y - 6 - i * 1.6 - (i & 1) * 3), FLOWERS[seed % 3]); }
  const [qx, qy] = to(cx + 6, cy + 6, cz + 8), out: Painted = { sprite: s.outline(0.4), base: [ox, oy], shadow: cast(s, ox, oy, W, D, eaves, ridge), smoke: [qx, qy], door: fl(door / T) };
  if (mill) out.sails = to(W / 2, D + over + 3, eaves + ridge * 0.36);
  return out;
}

/** A low block: a step, a counter or the cap of a chimney. */
function slab(s: Sprite, to: (x: number, y: number, z: number) => [number, number], x0: number, y0: number, z0: number, w: number, d: number, tall: number, r: Ramp): void {
  const dot = (x: number, y: number, z: number, t: number): void => { const [X, Y] = to(x, y, z); s.px(X, Y, at(r, cl(t))); s.px(X + 1, Y, at(r, cl(t))); };
  for (let z = 0; z < tall; z++) { for (let i = 0; i < w; i++) dot(x0 + i, y0 + d, z0 + z, 0.6 - (i % 11 === 0 ? 0.25 : 0)); for (let i = 0; i < d; i++) dot(x0 + w, y0 + i, z0 + z, 0.38); }
  for (let y = 0; y <= d; y += 0.5) for (let x = 0; x <= w; x += 0.5) dot(x0 + x, y0 + y, z0 + tall, y > d - 1 || x > w - 1 ? 0.99 : 0.82 + (hash(fl(x / 6), fl(y / 6), 3) - 0.5) * 0.14);
}

/** A small window with its own roof, looking out of the near slope. */
function dormer(s: Sprite, o: Style, to: (x: number, y: number, z: number) => [number, number], roofAt: (x: number) => number, x: number, y: number, seed: number): void {
  const w = 24, foot = roofAt(x), head = foot + 19, peak = 13, face = new Sprite(w, 19 + peak), back = 60, half = w / 2 + 4;
  for (let j = 0; j < face.h; j++) for (let i = 0; i < w; i++) if (j >= peak || Math.abs(i + 0.5 - w / 2) < ((j + 1) / peak) * (w / 2)) face.px(i, j, at(P.plaster, cl(0.8 + (fbm(i / 6, j / 6, seed) - 0.5) * 0.3)));
  window_(face, 6, peak + 2, 12, 12, null, false, seed); beam(face, 0, face.h - 3, w, 3);
  // Its side wall, where that stands clear of the main roof.
  for (let i = 0; i < back; i++) for (let z = roofAt(x - i); z < head; z++) { const [X, Y] = to(x - i, y + w / 2, z); s.px(X, Y, P.plaster[i < 3 ? 2 : 3]); }
  const [X, Y] = to(x, y + w / 2, foot); s.slant(face, X, Y - face.h, -0.5, 0.1);
  const slope = (n: 1 | -1): void => {
    for (let i = -4; i < back; i += 0.5) for (let j = 0; j <= half; j += 0.5) {
      const z = head + peak + 2 - j * (peak / (w / 2)); if (i > 0 && z < roofAt(x - i)) continue;
      const [U, V] = to(x - i, y + n * j, z), t = (n > 0 ? 0.7 : 0.5) - (fl(j) % 7 === 6 ? 0.26 : 0) - (fl(i + 40 + (fl(j / 7) & 1) * 4) % 8 === 0 ? 0.14 : 0);
      s.px(U, V, i < -3 ? P.wood[4] : at(o.roof, cl(t))); s.px(U, V + 1, i < -3 ? P.wood[2] : at(o.roof, cl(t)));
    }
  };
  slope(-1); slope(1);
}

/** Four cloth sails on a wooden cross, on the slant of the front wall, at one of `SAIL_FRAMES` points of a quarter turn. */
export const SAIL_FRAMES = 12;
export function sails(frame: number): Sprite {
  const n = 124, c = n / 2, flat = new Sprite(n, n), s = new Sprite(n, n + n / 2), turn = (frame / SAIL_FRAMES) * (Math.PI / 2);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let a = 0; a < 4; a++) {
    const q = turn + (a * Math.PI) / 2, X = x + 0.5 - c, Y = y + 0.5 - c, r = X * Math.cos(q) + Y * Math.sin(q), k = -X * Math.sin(q) + Y * Math.cos(q);
    if (r < 3 || r > 57 || k < -2 || k > 13 || (k > 2 && r < 15)) continue;
    flat.px(x, y, k < 2 ? P.wood[k < 0 ? 2 : 4] : r % 10 < 1.2 || k > 11.8 ? P.wood[3] : P.plaster[k % 5 < 1 ? 2 : 4]);
  }
  flat.ball(c, c, 5, 5, P.wood, 0.75);
  s.slant(flat.outline(0.4), 0, 0, 0.5);
  return s;
}

function market(W: number, D: number): Painted {
  const ox = D + EDGE, oy = 84, s = new Sprite(W + D + EDGE * 2, (W + D) / 2 + oy + 12), to = (x: number, y: number, z: number): [number, number] => [ox + x - y, oy + (x + y) / 2 - z];
  const n = Math.max(1, Math.round(W / 64)), each = W / n, goods = [[P.red, P.gold, P.leaf], [P.hay, P.violet, P.pink], [P.gold, P.red, P.olive]], cloth = [P.red, P.teal, P.blue], d0 = Math.max(4, D - 40), deep = D - d0 - 4;
  const post = (x: number, y: number, tall: number): void => { for (let z = 0; z < tall; z++) { const [X, Y] = to(x, y, z); for (let i = 0; i < 4; i++) s.px(X + i, Y, P.wood[4 - i]); } };
  for (let i = 0; i < n; i++) {
    const x0 = i * each + 4, w = each - 9;
    post(x0, d0 - 2, 66); post(x0 + w - 2, d0 - 2, 66);
    // A counter of planks with crates of goods on it.
    const planks = (len: number): Sprite => { const f = new Sprite(fl(len), 24); for (let y = 0; y < 24; y++) for (let x = 0; x < f.w; x++) f.px(x, y, x % 9 === 0 ? P.wood[1] : at(P.wood, cl(0.66 + (noise(x, y / 8, 1) - 0.5) * 0.3 - y * 0.008))); return f; };
    const [fx, fy] = to(x0, D - 4, 24), [gx, gy] = to(x0 + w, D - 4, 24); s.slant(planks(w), fx, fy, 0.5); s.slant(planks(deep), gx, gy, -0.5, 0.2);
    slab(s, to, x0 - 1, d0 - 1, 22, w + 2, deep + 2, 2, P.wood);
    goods[i % 3].forEach((g, k) => {
      const cw = w / 3 - 3, bx = x0 + 2 + (k * w) / 3; slab(s, to, bx, d0 + 4, 24, cw, deep - 10, 5, P.wood);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) { const [X, Y] = to(bx + 2.5 + (a * (cw - 5)) / 2, d0 + 7 + (b * (deep - 16)) / 3, 31 + (a === 1 ? 1 : 0)); s.ball(X, Y, 2.8, 2.7, g, 0.68); }
    });
    post(x0, D - 5, 54); post(x0 + w - 2, D - 5, 54);
    // The awning slopes down toward the street.
    const run = D - d0 + 14, sheet = new Sprite(fl(each + 2), fl(run * 1.3)), v = run / sheet.h;
    for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) { const m = x % 9; if (y > sheet.h - 5 && Math.abs(m - 4) > (y > sheet.h - 3 ? 2 : 3)) continue; sheet.px(x, y, at(fl(x / 9) & 1 ? P.plaster : cloth[i % 3], cl(0.95 - (y / sheet.h) * 0.3 - (m === 0 ? 0.1 : 0)))); }
    const [cx, cy] = to(x0 - 4, d0 - 6, 70); s.lay(sheet, cx, cy, [1, 0.5], [-v, v * 0.5 + (20 * v) / run]);
    const [lx, ly] = to(x0 + w / 2, D + 5, 46); s.rect(lx, ly, 5, 7, '#ffd978'); s.rect(lx, ly - 1, 5, 1, P.iron[1]); s.light(fl(lx), fl(ly), 5, 7, '#ffe9a8');
  }
  return { sprite: s.outline(0.4), base: [ox, oy], shadow: cast(s, ox, oy, W, D, 48, 0) };
}

function well(): Sprite {
  const s = new Sprite(T + 16, 64);
  for (let y = 38; y < 60; y++) for (let x = -17; x < 17; x++) { const c = cells(x + 40, y, 9, 6, 6.5); if (y > 53 + Math.sqrt(Math.max(0, 1 - (x / 17) ** 2)) * 6) continue; s.px(24 + x, y, c.edge < 1.2 ? P.stone[1] : at(P.stone, cl(0.7 - (x / 17) * 0.24 - (c.dx + c.dy) * 0.4))); }
  s.ball(24, 38, 17, 7, P.stone, 0.9); s.ball(24, 38.5, 13, 5, P.water, 0.4);
  beam(s, 9, 14, 4, 26); beam(s, 35, 14, 4, 26); s.rect(11, 22, 26, 2, P.wood[3]); s.rect(23, 24, 1, 8, P.wood[5]); s.rect(20, 31, 7, 6, P.wood[2]); s.rect(20, 32, 7, 1, P.iron[3]);
  s.lay(tiles(P.red, 5, 26, 14, 0.2), 22, 2, [0.86, 0.3], [-0.8, 0.95]); s.lay(tiles(P.red, 6, 26, 14, 0), 20, 1, [0.86, 0.3], [-0.95, 0.9]);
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
