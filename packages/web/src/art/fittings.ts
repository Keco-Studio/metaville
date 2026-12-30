import { barrel, slab, type To, takes } from './buildings';
import { P, at, cl, fl, foliage, hash, type Ramp, type Sprite } from './pixels';

// What stands in a room besides its plain furniture: the way up, what is up there, and the things of a trade.

/** How high the upper floor lies above the lower one, and how high the walls go where there is one. A grown person stands upright on both. */
export const UPSTAIRS = 72, TWO_HIGH = 128;
/** How long the stairs are, and how far the upper floor comes out from the back wall. */
export const FLIGHT = 42, GALLERY = 42;

const pt = (to: To, x: number, y: number, z: number): [number, number] => to(x, y, z).map(Math.round) as [number, number];
/** A thin stick from one place to another. */
export function stick(s: Sprite, to: To, a: readonly [number, number, number], b: readonly [number, number, number], r: Ramp, thick = 2): void {
  const n = Math.ceil(Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))) * 2 || 1;
  for (let i = 0; i <= n; i++) { const t = i / n, [X, Y] = to(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); for (let k = 0; k < thick; k++) s.px(X + k, Y, at(r, 0.75 - k * 0.25)); }
}
function sack(s: Sprite, to: To, x: number, y: number, fill: Ramp, z = 0): void { if (!z) takes(x - 5, y - 4, 10, 8); const [X, Y] = to(x, y, z); s.ball(X, Y - 6, 7, 7, P.plaster, 0.62); s.rect(X - 4, Y - 14, 8, 4, P.plaster[2]!); s.ball(X, Y - 14, 4.4, 2.2, fill, 0.8); }
function basket(s: Sprite, to: To, x: number, y: number, fill: Ramp, seed: number, z = 0): void {
  if (!z) takes(x - 5, y - 4, 10, 8); const [X, Y] = to(x, y, z);
  for (let j = 0; j < 8; j++) for (let i = -7 + (j > 5 ? 1 : 0); i < 7 - (j > 5 ? 1 : 0); i++) s.px(X + i, Y - 8 + j, at(P.hay, (i + j) & 1 ? 0.2 : 0.38));
  for (let i = 0; i < 9; i++) s.ball(X - 5 + (i % 5) * 2.5, Y - 9 - (i > 4 ? 2.4 : 0) - hash(i, 1, seed), 1.9, 1.8, fill, 0.72);
}
function crate(s: Sprite, to: To, x: number, y: number, w: number, d: number, high: number): void { slab(s, to, x, y, 0, w, d, high, P.wood); for (const z of [fl(high / 2)]) for (let i = 0; i < w; i++) { const [X, Y] = to(x + i, y + d, z); s.px(X, Y, P.wood[0]!); } }

/** Stairs up along the back wall, from the left, with a rail on the open side. */
export function stairs(s: Sprite, to: To): void {
  const n = 9, run = FLIGHT / n, rise = UPSTAIRS / n, deep = 15;
  // The far steps are the high ones.
  for (let i = n - 1; i >= 0; i--) { slab(s, to, 3 + i * run, 1, 0, run, deep, Math.round((i + 1) * rise), P.wood); for (let y = 5; y < deep - 3; y += 0.5) for (let x = 0; x < run; x += 0.5) { const [X, Y] = to(3 + i * run + x, 1 + y, Math.round((i + 1) * rise)); s.px(X, Y, P.red[y < 6 || y > deep - 4.5 ? 4 : 3]!); } }
  // From the side one steps onto the lowest step, so the rail begins after it.
  for (const i of [1, 4, 8]) stick(s, to, [4 + i * run, deep + 1, (i + 1) * rise], [4 + i * run, deep + 1, (i + 1) * rise + 15], P.wood, 2);
  stick(s, to, [4 + run, deep + 1, 2 * rise + 15], [3 + FLIGHT, deep + 1, UPSTAIRS + 15], P.hay, 2);
}
/** The upper floor: boards on joists along the back wall. Whatever stands on it is painted next, and its rail last. */
export function gallery(s: Sprite, to: To, W: number, deep = GALLERY): void {
  const x0 = FLIGHT + 3;
  // It rests on a post at each corner. The narrow one of a home has a strut from the wall at the near end, for there somebody sits.
  for (const x of deep > GALLERY ? [x0 + 1, W - 4] : [W - 4]) stick(s, to, [x, deep - 2, 0], [x, deep - 2, UPSTAIRS - 6], P.wood, 4);
  if (deep === GALLERY) stick(s, to, [x0 + 1, 1, UPSTAIRS - 34], [x0 + 1, deep - 4, UPSTAIRS - 6], P.wood, 3);
  slab(s, to, x0, 0, UPSTAIRS - 5, W - x0, deep, 5, P.wood);
  for (let y = 0; y < deep; y += 0.5) for (let x = x0; x < W; x += 0.5) { const row = fl(y / 7), [X, Y] = to(x, y, UPSTAIRS); s.px(X, Y, at(P.wood, cl(0.7 + (hash(fl((x + row * 19) / 34), row, 8) - 0.5) * 0.18 - (y % 7 < 0.8 ? 0.24 : 0)))); }
  for (let x = x0 + 4; x < W - 2; x += 12) { const [X, Y] = to(x, deep, UPSTAIRS - 3); s.rect(X, Y, 4, 3, P.wood[1]!); s.rect(X, Y, 4, 1, P.wood[4]!); }
}
export function rail(s: Sprite, to: To, W: number, deep = GALLERY): void {
  const x0 = FLIGHT + 3;
  for (let x = x0 + 1; x < W - 1; x += 9) stick(s, to, [x, deep - 1, UPSTAIRS], [x, deep - 1, UPSTAIRS + 12], P.wood, 2);
  stick(s, to, [x0, deep - 1, UPSTAIRS + 13], [W - 2, deep - 1, UPSTAIRS + 13], P.hay, 2);
}
/** A bed with its head to the back wall. Gives where whoever sleeps in it lays their head. */
export function bed(s: Sprite, to: To, x: number, y: number, z: number, w: number, long: number, cover: Ramp): [number, number] {
  slab(s, to, x, y - 2, z, w, 2, 22, P.wood); slab(s, to, x, y, z, w, long, 7, P.wood); slab(s, to, x + 1, y + 1, z + 7, w - 2, long - 2, 4, P.plaster);
  slab(s, to, x, y + 15, z + 9, w, long - 15, 3, cover); slab(s, to, x + 3, y + 3, z + 11, w - 6, 9, 3, P.plaster);
  // A thick blanket: whoever lies there has a body under it.
  for (let j = 0; j < long - 19; j += 0.5) for (let i = 0; i < w - 5; i += 0.5) { const u = (i / (w - 5)) * 2 - 1, v = (j / (long - 19)) * 2 - 1, up = 6 * Math.sqrt(Math.max(0, 1 - u * u)) * Math.min(1, (1 - Math.abs(v) ** 5) * 1.2), [X, Y] = to(x + 2.5 + i, y + 17 + j, z + 12 + up); s.px(X, Y, at(cover, cl(0.78 - u * 0.2 + (fl(j / 6) + fl(i / 6) & 1 ? 0.06 : -0.06)))); }
  return pt(to, x + w / 2, y + 15, z + 14);
}
/** A dresser: a cupboard below, plates and jars above. */
export function dresser(s: Sprite, to: To, x: number, y: number, seed: number): void {
  slab(s, to, x, y, 0, 30, 14, 22, P.wood); for (const i of [2, 16]) { for (let z = 4; z < 18; z++) for (const k of [0, 11]) { const [X, Y] = to(x + i + k, y + 14, z); s.px(X, Y, P.wood[1]!); } const [X, Y] = to(x + i + (i < 9 ? 9 : 2), y + 14, 11); s.rect(X, Y, 2, 2, P.gold[4]!); }
  slab(s, to, x + 1, y, 36, 28, 6, 2, P.wood); for (const k of [0, 27]) stick(s, to, [x + 1 + k, y + 4, 22], [x + 1 + k, y + 4, 50], P.wood, 2); slab(s, to, x, y, 50, 30, 7, 2, P.wood);
  for (const [z, n] of [[24, 3], [38, 3]] as const) for (let i = 0; i < n; i++) { const [X, Y] = to(x + 6 + i * 8, y + 4, z); if ((i + z + seed) % 3) { s.ball(X, Y - 4, 3.4, 4, P.plaster, 0.86); s.ball(X, Y - 4, 1.7, 2.2, i & 1 ? P.blue : P.red, 0.8); } else { s.ball(X, Y - 4, 3, 3.8, [P.teal, P.violet, P.green][seed % 3]!, 0.7); s.rect(X - 2, Y - 9, 4, 2, P.wood[4]!); } }
}
/** A long bench with loaves, bottles or whatever else is painted on it by `things`. */
export function counter(s: Sprite, to: To, x: number, y: number, w: number, d: number, r: Ramp, things: (x: number, y: number, n: number) => void, each = 10): void {
  slab(s, to, x, y, 0, w, d, 18, r); slab(s, to, x - 1, y - 1, 18, w + 2, d + 2, 2, P.wood);
  for (let n = fl((w - 6) / each); n >= 0; n--) { const [X, Y] = to(x + 5 + n * each, y + d / 2 + 1, 20); things(X, Y, n); }
}
export const pot = (s: Sprite, to: To, x: number, y: number, z: number, seed: number): void => { if (!z) takes(x - 4, y - 3, 8, 6); const [X, Y] = to(x, y, z); s.ball(X, Y - 4, 5, 4.6, P.red, 0.6); s.rect(X - 5, Y - 8, 10, 2, P.red[3]!); foliage(s, [[X - 3, Y - 12, 4], [X + 3, Y - 12, 4], [X, Y - 16, 4.4]], P.leaf, seed, 3.5); };

/** What somebody of this trade keeps at home, in the corner by the near wall. */
export function tradeThings(s: Sprite, to: To, W: number, D: number, trade: string | undefined, seed: number): void {
  const x = 7, y = D - 25;
  switch (trade) {
    case 'farmer': sack(s, to, x + 4, y, P.hay); sack(s, to, x + 19, y + 3, P.hay); basket(s, to, x + 9, y + 16, P.gold, seed); /* Long things lean in the corner of the back wall. */ stick(s, to, [7, 5, 0], [7, 1, 44], P.wood); for (const k of [-3, 0, 3]) stick(s, to, [7 + k, 1, 44], [7 + k, 1, 52], P.iron, 1); break;
    case 'miller': for (const [a, b, z] of [[4, 0, 0], [19, 1, 0], [11, 2, 11], [8, 15, 0], [23, 16, 0]] as const) sack(s, to, x + a, y + b, P.plaster, z); break;
    case 'baker': sack(s, to, x + 4, y - 1, P.plaster); slab(s, to, x + 14, y - 4, 0, 24, 13, 9, P.wood); for (let i = 0; i < 3; i++) { const [X, Y] = to(x + 19 + i * 7, y + 3, 10); s.ball(X, Y - 1, 4, 3, P.plaster, 0.86); } basket(s, to, x + 8, y + 16, P.gold, seed); break;
    case 'cook': { barrel(s, ...pt(to, x + 4, y, 0), false, seed); const [X, Y] = to(x + 22, y + 4, 0); s.ball(X, Y - 7, 9, 7, P.slate, 0.56); s.ball(X, Y - 12, 8, 2.6, P.red, 0.6); basket(s, to, x + 9, y + 17, P.red, seed); break; }
    case 'fisher': {
      barrel(s, ...pt(to, x + 4, y, 0), false, seed); const [X, Y] = to(x + 4, y, 17); for (const k of [-3, 1, 4]) { s.ball(X + k, Y - 3, 1.8, 4.4, P.blue, 0.78); s.rect(X + k - 1, Y - 9, 3, 2, P.blue[2]!); }
      for (const k of [0, 5]) stick(s, to, [4 + k, 6, 0], [4 + k, 1, 60], P.wood);
      for (let j = 0; j < 15; j += 0.5) for (let i = 0; i < 24; i += 0.5) if (Math.hypot((i - 12) / 12, (j - 7) / 7) < 1 && ((i + j) % 4 < 0.9 || (i - j + 40) % 4 < 0.9)) { const [a, b] = to(x + 14 + i, y + 2 + j, 1); s.px(a, b, P.teal[4]!); }
      break;
    }
    case 'woodcutter': for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) { slab(s, to, x + i * 7 + row * 3.5, y - 6, row * 6, 5, 16, 5, P.bark); const [X, Y] = to(x + 2.5 + i * 7 + row * 3.5, y + 10, row * 6 + 3); s.ball(X, Y, 3.2, 3, P.wood, 0.95); s.px(X, Y, P.wood[2]!); } { const [X, Y] = to(x + 12, y + 20, 0); s.ball(X, Y - 3, 7, 5, P.bark, 0.6); s.ball(X, Y - 7, 6, 2.6, P.wood, 0.95); stick(s, to, [x + 12, y + 20, 8], [x + 24, y + 20, 20], P.wood); s.rect(X - 3, Y - 11, 6, 5, P.iron[4]!); } break;
    case 'miner': crate(s, to, x, y - 3, 22, 15, 10); for (let i = 0; i < 7; i++) { const [X, Y] = to(x + 4 + (i % 4) * 5, y + 1 + fl(i / 4) * 6, 11); s.ball(X, Y - 2, 3.4, 3, P.stone, 0.62); s.px(X, Y - 3, P.gold[4]!); s.px(X + 1, Y - 2, P.gold[3]!); } /* The pick leans on the crate. */ stick(s, to, [x + 29, y + 8, 0], [x + 23, y + 5, 26], P.wood); { const [X, Y] = to(x + 23, y + 5, 26); for (let i = -9; i <= 9; i++) s.rect(X + i, Y + fl((i * i) / 18), 1, 3, P.iron[4]!); } { const [X, Y] = to(x + 10, y + 19, 0); s.rect(X - 4, Y - 10, 8, 10, P.iron[1]!); s.rect(X - 2, Y - 8, 5, 6, P.hay[4]!); } break;
    case 'carpenter': for (const k of [0, 25]) for (const q of [0, 11]) stick(s, to, [x + k, y - 2 + q, 0], [x + k, y + 3.5, 14], P.wood, 2); slab(s, to, x - 3, y, 14, 36, 8, 3, P.hay); slab(s, to, x + 4, y + 13, 0, 28, 7, 3, P.wood); slab(s, to, x + 6, y + 13, 3, 24, 7, 3, P.hay); break;
    case 'hunter': for (let j = 0; j < 18; j += 0.5) for (let i = 0; i < 30; i += 0.5) { const e = Math.hypot((i - 15) / 15, (j - 9) / 9) + Math.sin(Math.atan2(j - 9, i - 15) * 5) * 0.12; if (e < 0.95) { const [X, Y] = to(x + 2 + i, y + 2 + j, 1); s.px(X, Y, at(P.bark, cl(0.75 - e * 0.35 + (hash(fl(i), fl(j), seed) - 0.5) * 0.2))); } } for (const k of [0, 5]) stick(s, to, [4 + k, 5, 0], [4 + k, 1, 52 - k], P.wood); { const [X, Y] = to(4, 1, 52); s.rect(X - 1, Y - 6, 3, 7, P.iron[4]!); } break;
    case 'healer': pot(s, to, x + 4, y, 0, seed); pot(s, to, x + 19, y + 2, 0, seed + 1); basket(s, to, x + 10, y + 16, P.violet, seed); break;
    case 'forager': basket(s, to, x + 4, y - 1, P.red, seed); basket(s, to, x + 21, y + 1, P.violet, seed + 2); basket(s, to, x + 11, y + 15, P.leaf, seed + 4); break;
    default: crate(s, to, x, y, 20, 13, 11); pot(s, to, x + 8, y + 6, 11, seed);
  }
}

/** A table for guests with a stool at either end, or only at the left one. A candle and mugs stand on it. */
export function feast(s: Sprite, to: To, x: number, y: number, seed: number, both = true): void {
  const stool = (a: number): void => { for (const [i, j] of [[0, 0], [11, 0], [0, 11], [11, 11]] as const) stick(s, to, [a + i, y + 3 + j, 0], [a + i, y + 3 + j, 8], P.wood, 2); slab(s, to, a, y + 3, 8, 13, 13, 3, P.wood); };
  stool(x - 17); for (const [a, b] of [[1, 1], [24, 1], [1, 18], [24, 18]] as const) stick(s, to, [x + a, y + b, 0], [x + a, y + b, 16], P.wood, 2);
  slab(s, to, x, y, 15, 27, 20, 3, P.wood); for (let j = 0; j < 20; j += 0.5) for (let i = 9; i < 18; i += 0.5) { const [X, Y] = to(x + i, y + j, 18); s.px(X, Y, at([P.red, P.blue, P.green, P.violet][seed % 4]!, i < 10 || i > 17 ? 0.9 : 0.62)); }
  { const [X, Y] = to(x + 13, y + 9, 19); s.rect(X - 1, Y - 7, 3, 7, P.plaster[4]!); s.rect(X, Y - 10, 1, 3, P.gold[4]!); s.light(X - 1, Y - 10, 3, 5, '#ffd27a'); }
  for (const i of [4, 23]) { const [X, Y] = to(x + i, y + 11, 19); s.rect(X - 2, Y - 5, 5, 5, P.wood[2]!); s.rect(X - 2, Y - 5, 5, 1, P.plaster[4]!); }
  if (both) stool(x + 31);
}
/** A picture on the end wall. */
export function picture(s: Sprite, to: To, W: number, y: number, long: number, seed: number): void {
  for (let j = 0; j < long; j += 0.5) for (let z = 0; z < 18; z += 0.5) { const [X, Y] = to(W, y + j, 36 + z), edge = Math.min(j, long - j - 0.5, z, 17.5 - z), hill = 6 + Math.sin(j / 4 + seed) * 3; s.px(fl(X), fl(Y), edge < 2 ? P.gold[edge < 1 ? 1 : 3]! : z < 5 ? P.blue[3]! : z < hill + 2 ? P.green[2 + (fl(j) & 1)]! : P.teal[4]!); }
}
/** Books on three boards, by the end wall. */
export function bookcase(s: Sprite, to: To, x: number, y: number, long: number, seed: number): void {
  slab(s, to, x + 9, y, 0, 3, long, 46, P.wood); for (const z of [0, 15, 30, 45]) { slab(s, to, x, y, z, 11, long, 2, P.wood); if (z < 45) for (let n = 0; n * 4 + 5 < long; n++) if (hash(n, z, seed) > 0.18) slab(s, to, x + 2, y + 2 + n * 4, z + 2, 6, 3, 8 + fl(hash(z, n, seed) * 4), [P.red, P.blue, P.gold, P.green, P.violet][fl(hash(n, z, seed + 1) * 5)]!); }
}
/** A chest with iron bands. */
export function chest(s: Sprite, to: To, x: number, y: number, w: number, seed: number): void { slab(s, to, x, y, 0, w, 13, 11, P.bark); slab(s, to, x - 1, y - 1, 11, w + 2, 15, 3, seed & 1 ? P.red : P.wood); for (const i of [4, w - 5]) for (let z = 0; z < 13; z++) { const [X, Y] = to(x + i, y + 14, z); s.rect(X, Y, 2, 1, P.iron[3]!); } }
/** A tub of staves, with water in it or empty. */
export function tub(s: Sprite, to: To, x: number, y: number, water: number): void {
  takes(x - 8, y - 6, 16, 12); const [X, Y] = to(x, y, 0); for (let j = 0; j < 12; j++) for (let i = -10; i <= 10; i++) { const low = Math.sqrt(1 - (i / 10.5) ** 2) * 4; s.px(X + i, Y - 11 + j + low, j === 2 || j === 9 ? P.iron[i < -3 ? 4 : 2]! : at(P.bark, cl(0.78 - (i / 10) * 0.25 - ((i + 20) % 4 === 0 ? 0.24 : 0)))); }
  s.ball(X, Y - 11, 10, 4.4, P.bark, 0.95); s.ball(X, Y - 10.6, 8.4, 3.3, water ? P.water : P.bark, water ? 0.6 : 0.2); if (water) s.rect(X - 4, Y - 12, 4, 1, P.water[5]!);
}
/** A round stone to grind an edge on, in its frame. */
export function grinder(s: Sprite, to: To, x: number, y: number): void {
  for (const [a, b] of [[0, 0], [20, 0], [0, 9], [20, 9]] as const) stick(s, to, [x + a, y + b, 0], [x + (a ? 14 : 6), y + b, 15], P.wood, 2); takes(x, y, 21, 10);
  const [X, Y] = to(x + 10, y + 5, 17); s.ball(X, Y, 10, 10, P.stone, 0.62); s.ball(X, Y, 7, 7, P.stone, 0.8); s.ball(X, Y, 2, 2, P.iron, 0.5); stick(s, to, [x + 10, y + 6, 17], [x + 10, y + 15, 17], P.iron, 2);
}
/** Scales with two pans. */
export function scales(s: Sprite, to: To, x: number, y: number): void {
  slab(s, to, x - 5, y - 5, 0, 11, 11, 3, P.wood); stick(s, to, [x, y, 3], [x, y, 42], P.iron, 2); stick(s, to, [x, y - 16, 40], [x, y + 16, 40], P.iron, 2);
  for (const k of [-16, 16]) { const [X, Y] = to(x, y + k, 40); for (const i of [-5, 5]) for (let z = 0; z < 16; z++) s.px(X + Math.round((i * z) / 16), Y + z, P.iron[3]!); s.ball(X, Y + 17, 7, 2.6, P.gold, 0.55); }
}
/** A barrow to bring sacks in. */
export function barrow(s: Sprite, to: To, x: number, y: number): void {
  slab(s, to, x, y, 7, 26, 15, 3, P.wood); slab(s, to, x, y, 10, 26, 2, 7, P.wood); slab(s, to, x, y + 13, 10, 26, 2, 7, P.wood); for (const j of [1, 13]) stick(s, to, [x + 26, y + j, 10], [x + 37, y + j, 14], P.wood, 2); takes(x, y, 36, 15);
  const [X, Y] = to(x + 6, y + 16, 6); s.ball(X, Y, 6.5, 6.5, P.bark, 0.7); s.ball(X, Y, 4.4, 4.4, P.wood, 0.7); s.ball(X, Y, 1.6, 1.6, P.iron, 0.4);
}
/** Open shelves on the end wall, from the floor up, with `things` on every board. */
export function rack(s: Sprite, to: To, W: number, y: number, long: number, things: (x: number, y: number, n: number) => void): void {
  for (const z of [1, 19, 37]) { slab(s, to, W - 11, y, z, 10, long, 2, P.wood); for (let n = 0; n * 10 + 6 < long; n++) { const [X, Y] = to(W - 6, y + 6 + n * 10, z + 3); things(X, Y, n + z); } }
  for (const k of [0, long - 1]) stick(s, to, [W - 11, y + k, 0], [W - 11, y + k, 52], P.wood, 2);
}
