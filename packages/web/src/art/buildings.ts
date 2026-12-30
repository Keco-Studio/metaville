import type { Crown, Solid } from '../sun';
import { own, type Look, type Season } from '@metaville/shared';
import { FALL, RISE, plan } from './angle';
import { P, Sprite, at, blend, cells, cl, fbm, fl, foliage, hash, noise, ramp, rgb, tones, type Ramp } from './pixels';
import { GREENS, seasoned, snowed } from './season';
import { blossom } from './nature';
import { hut } from './sites';

/** Room around the edge of a picture for eaves and plants. */
export const EDGE = 24;
/** The season of the picture that is being painted. In winter nothing is in bloom. */
let bare = false, leaves = GREENS.summer.leaf;
const bloom: typeof blossom = (...a) => { if (!bare) blossom(...a); };
const FLOWERS = [['#fbb0c0', '#fff1c0'], ['#fffaf0', '#f7bd3e'], ['#f2787a', '#ffe08a']];

type Style = {
  roof: Ramp; paint: Ramp; storeys?: 1 | 2; sign?: 'bread' | 'cross' | 'bed' | 'hammer' | 'wheat'; vines?: Ramp; open?: boolean; snow?: boolean;
  /** What the walls are made of, and their color if it is not their own. */
  walls?: 'plaster' | 'stone' | 'logs' | 'boards' | 'brick'; tint?: Ramp;
  cover?: 'tiles' | 'thatch' | 'shingles';
  /** How high the walls are, how steep the roof is, and how much of its ground the front takes up. */
  eaves?: number; pitch?: number; wide?: number;
  porch?: boolean;
  /** What stands against the end wall: see `beside`. */
  yard?: number;
  /** What rises through the roof, seen from far away: a tower for sails, a turret with a bell, a raised roof that lets the smoke out, or a lookout. */
  crown?: 'tower' | 'bell' | 'vent' | 'lookout';
  /** A broad gable over the door, looking onto the street, with a balcony if there is a floor for one. */
  gable?: boolean;
  /** How wide the chimney is and how far it stands above the ridge, and whether there is a second one. */
  stack?: { w: number; up: number; two?: boolean };
  /** A striped cloth over the windows beside the door. */
  awning?: Ramp;
};
const STRAW = ramp('#573a35', '#80583a', '#a87f42', '#c9a354', '#e2c472', '#f4e09c'), MOSSY = ramp('#36402f', '#55603a', '#7d8446', '#a3a457', '#c6c273', '#e3dc9a'), GREY = ramp('#352f45', '#544d60', '#777080', '#99929a', '#b9b1b0', '#d8d0c4');

const STYLES: Record<string, Style> = {
  bakery: { roof: P.gold.slice(0, 5), paint: P.red, sign: 'bread', open: true, walls: 'brick', yard: 1, stack: { w: 30, up: 34 }, awning: P.red },
  workshop: { roof: P.slate, paint: P.blue, sign: 'hammer', open: true, walls: 'boards', tint: P.wood, yard: 0, crown: 'vent', stack: { w: 18, up: 40, two: true } },
  inn: { roof: P.blue, paint: P.red, storeys: 2, sign: 'bed', open: true, vines: P.leaf, gable: true },
  healer: { roof: P.green, paint: P.violet, sign: 'cross', open: true, vines: P.pink, yard: 2, crown: 'bell' },
  mill: { roof: P.red, paint: P.teal, walls: 'stone', sign: 'wheat', open: true, crown: 'tower' },
};
/** A house shows what whoever lives there does for a living. */
const HOUSES: Record<string, Style[]> = {
  farmer: [
    { cover: 'thatch', roof: STRAW, paint: P.green, tint: tones('#e8bd78'), eaves: 82, pitch: 0.6, yard: 4, vines: P.leaf },
    { walls: 'boards', tint: tones('#b8483c'), roof: P.slate, paint: P.plaster, pitch: 0.52, yard: 4, crown: 'vent' },
    { cover: 'thatch', roof: MOSSY, paint: P.red, eaves: 82, pitch: 0.6, yard: 4 },
  ],
  fisher: [
    { walls: 'boards', tint: tones('#5f97bd'), cover: 'shingles', roof: GREY, paint: P.red, eaves: 84, pitch: 0.34, wide: 0.9, yard: 3 },
    { walls: 'boards', tint: tones('#e4dcc8'), cover: 'shingles', roof: P.teal, paint: P.blue, eaves: 84, pitch: 0.4, wide: 0.86, yard: 3, porch: true, crown: 'lookout' },
    { walls: 'boards', tint: tones('#58a394'), cover: 'shingles', roof: GREY, paint: P.gold, eaves: 84, pitch: 0.34, wide: 0.9, yard: 3 },
  ],
  woodcutter: [
    { walls: 'logs', cover: 'shingles', roof: P.green, paint: P.red, eaves: 84, pitch: 0.54, porch: true, yard: 0 },
    { walls: 'logs', cover: 'shingles', roof: P.bark, paint: P.green, eaves: 84, pitch: 0.48, porch: true, yard: 0 },
  ],
  hunter: [{ walls: 'logs', cover: 'thatch', roof: MOSSY, paint: P.red, eaves: 82, pitch: 0.58, porch: true, yard: 0 }],
  miner: [
    { walls: 'stone', roof: P.slate, paint: P.gold, wide: 0.84, pitch: 0.46, yard: 5, stack: { w: 24, up: 26 } },
    { walls: 'stone', cover: 'shingles', roof: P.bark, paint: P.blue, wide: 0.88, eaves: 82, pitch: 0.38, yard: 5 },
  ],
  forager: [
    { cover: 'thatch', roof: MOSSY, paint: P.violet, tint: tones('#e6a99a'), eaves: 82, pitch: 0.66, wide: 0.84, vines: P.pink, yard: 2 },
    { cover: 'thatch', roof: STRAW, paint: P.teal, tint: tones('#a9c08a'), eaves: 82, pitch: 0.66, wide: 0.84, vines: P.leaf, yard: 2 },
  ],
  miller: [{ walls: 'stone', roof: P.red, paint: P.teal, storeys: 2, wide: 0.82, pitch: 0.5, yard: 4 }],
  baker: [{ walls: 'brick', roof: P.gold.slice(0, 5), paint: P.green, storeys: 2, wide: 0.84, pitch: 0.46, yard: 1, stack: { w: 26, up: 26 } }],
  carpenter: [{ walls: 'boards', tint: P.wood, roof: P.red, paint: P.teal, storeys: 2, wide: 0.9, porch: true, yard: 0 }],
  cook: [{ tint: tones('#efc765'), roof: P.teal, paint: P.red, storeys: 2, wide: 0.86, pitch: 0.5, vines: P.leaf, yard: 1, gable: true }],
  healer: [{ tint: tones('#c9b3dc'), roof: P.green, paint: P.violet, pitch: 0.58, wide: 0.92, vines: P.pink, yard: 2 }],
};
const ANY_HOUSE = Object.values(HOUSES).flat();
/** `floors` is how many it has been given, where that is up to its owner. Elsewhere it goes by the trade. */
const houseOf = (trade: string | undefined, seed: number, floors?: 1 | 2): Style => { const all = own(HOUSES, trade) ?? ANY_HOUSE; return { ...all[seed % all.length]!, open: true, ...(floors ? { storeys: floors } : {}) }; };

/** A place on a building: along the front wall, forward from the back wall, and up. */
export type To = (x: number, y: number, z: number) => [number, number];
/**
 * A building seen from above, turned so that its long front wall faces down and one end wall faces left. `base` is where
 * the middle of its ground lies in the picture, `solid` is the shape that throws its shade, and `door` is the foot of the door.
 */
export type Painted = { /** The way round either end of its counter: a spot in the street and one in the lane behind. */
  ends?: [[number, number], [number, number]][];
  /** Where whoever keeps a stall stands, behind the counter. */ keeper?: [number, number]; sprite: Sprite; base: [number, number]; solid?: Solid; smoke?: [number, number]; sails?: [number, number]; door?: [number, number]; /** The foot of the front wall, from its left end to its right. */ wall?: { from: [number, number]; to: [number, number] }; /** Where goods lie on the counters of a stall, on their lower edge: for each crate from the front to the back. */ slots?: [number, number][][]; /** What stands before the goods. */ before?: Sprite; /** The ground along the front, from its left end to its right, how wide that is and where the door comes. */ front?: { from: [number, number]; to: [number, number]; w: number; door: number } };

/** How a building invented later is built, from its shape and its two colours. */
/** A look changes what a building is made of. An upper floor that it has stays. */
const keepsFloor = (kind: string, floors?: 1 | 2): boolean => kind === 'inn' || floors === 2;
function styled({ shape: s, colour, accent }: Look, up = false): Style {
  const o: Style = { roof: tones(colour), paint: tones(accent), open: true, ...(up ? { storeys: 2 as const } : {}) };
  return s === 'tower' ? { ...o, storeys: 2, walls: 'stone' } : s === 'hall' ? { ...o, walls: 'stone' } : { ...o, vines: P.leaf };
}
/** Any kind at any size: kinds invented later get a plain cottage. `trade` is the work of whoever lives there. */
export function building(kind: string, w: number, h: number, seed: number, look?: Look, season: Season = 'summer', trade?: string, lit = true, floors?: 1 | 2): Painted {
  bare = season === 'winter'; leaves = GREENS[season].leaf;
  const made = raise(kind, w, h, seed, look, bare, trade, lit, floors);
  bare = false; leaves = GREENS.summer.leaf;
  // What climbs the walls and stands in tubs turns with the season too.
  seasoned(made.sprite, season, seed);
  return made;
}
function raise(kind: string, w: number, h: number, seed: number, look: Look | undefined, snow: boolean, trade?: string, lit = true, floors?: 1 | 2): Painted {
  const roofed = (o: Style): Style => (snow ? { ...o, roof: snowed(o.roof), snow } : o);
  const { front, side } = plan(w, h);
  if (kind === 'well') { const sprite = well(snow); return { sprite, base: [24, sprite.h - 10], solid: { W: front, D: side, tall: 30, ridge: 8, over: 0, floor: 22 } }; }
  if (kind === 'hut') return hut(w, h, seed, snow, false, lit);
  if (kind === 'market') return market(front, side, undefined, snow);
  if (look?.shape === 'stall') return market(front, side, [tones(look.colour), tones(look.accent)], snow);
  if (look) return cottage(roofed(styled(look, keepsFloor(kind, floors))), kind, h, front, side, seed);
  return cottage(roofed(own(STYLES, kind) ?? houseOf(trade, seed, floors)), kind, h, front, side, seed);
}
/** How long the front of a building is, and how deep it goes. Its room inside is the same size. */
export function insideOf(kind: string, w: number, h: number, seed: number, trade?: string, invented = false): { W: number; D: number } {
  const { front, side } = plan(w, h);
  return { W: Math.round(front * (invented ? 1 : (own(STYLES, kind) ?? houseOf(trade, seed)).wide ?? 1)), D: side };
}
/** How large it will be once it stands, and how high its walls and its roof go: what is being built is as large from the first day. */
export function frameOf(kind: string, w: number, h: number, seed: number, trade?: string, look?: Look, floors?: 1 | 2): { W: number; D: number; eaves: number; ridge: number } {
  const o = look ? styled(look, keepsFloor(kind, floors)) : own(STYLES, kind) ?? houseOf(trade, seed, floors), { eaves, ridge } = shape(kind, h, o); return { ...insideOf(kind, w, h, seed, trade, !!look), eaves, ridge };
}
/** Whether it has an upper floor. */
export const hasUpstairs = (kind: string, seed: number, trade?: string, invented = false, floors?: 1 | 2): boolean => (invented ? keepsFloor(kind, floors) : (own(STYLES, kind) ?? houseOf(trade, seed, floors)).storeys === 2);
/** Lays a building out with its nearest corner at cx, cy. */
export const place = (cx: number, cy: number, D: number): To => (x, y, z) => [cx + x - (D - y), cy - x * RISE - (D - y) * FALL - z];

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
  foliage(s, Array.from({ length: 5 }, (_, i) => [x - 3 + (i * (w + 6)) / 4, y + h + 2, 3.4]), leaves, seed, 3.5);
  for (let i = 0; i < 6; i++) bloom(s, x - 4 + fl((i * (w + 8)) / 5), y + h - 1 + fl(hash(i, x, seed) * 4), FLOWERS[(seed + (i & 1)) % 3]);
}

export function beam(s: Sprite, x: number, y: number, w: number, h: number): void {
  const up = h > w;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.px(x + i, y + j, at(P.wood, cl(0.6 - (up ? i / w : j / h) * 0.4 + (noise(up ? i : i / 8, up ? j / 8 : j, x) - 0.5) * 0.36)));
}
function brace(s: Sprite, x0: number, y0: number, x1: number, y1: number): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; s.rect(x, y, 2, 1, P.wood[3]); s.px(x + 2, y, P.wood[1]); s.px(x, y - 1, P.wood[4]); }
}

export function masonry(s: Sprite, x0: number, y0: number, w: number, h: number, seed: number, size = 11): void {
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

/** Long straw in thick layers, ragged where each one ends. */
function thatch(r: Ramp, seed: number, w: number, h: number, dim: number, snow = false): Sprite {
  const s = new Sprite(Math.max(1, fl(w)), Math.max(1, fl(h)));
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const v = y + hash(fl(x / 2), 1, seed) * 5 + noise(x / 9, 2, seed) * 5, k = v % 19;
    const t = 0.7 - dim + (hash(x, fl(v / 6), seed) - 0.5) * 0.24 + (noise(x / 3, y / 14, seed) - 0.5) * 0.26 - (k > 15 ? 0.24 : k < 3 ? -0.1 : 0) - (y / s.h) * 0.06, c = at(r, cl(t));
    s.px(x, y, !snow && fbm(x / 21, y / 13, seed + 40) > 0.68 ? blend(c, at(P.leaf, cl(t)), 0.4) : c);
  }
  return s;
}
/** Split wood in rows, no two pieces alike. */
function shingles(r: Ramp, seed: number, w: number, h: number, dim: number, snow = false): Sprite {
  const s = new Sprite(Math.max(1, fl(w)), Math.max(1, fl(h)));
  for (let y = 0; y < s.h; y++) {
    const row = fl(y / 9), k = y % 9; let x = -fl(hash(row, 1, seed) * 7), n = 0;
    while (x < s.w) {
      const wide = 5 + fl(hash(n, row, seed) * 6), id = hash(n, row, seed + 1), short = hash(n, row, seed + 2) < 0.3 ? 1 : 0;
      for (let i = 0; i < wide; i++) if (x + i >= 0 && x + i < s.w) { const t = 0.64 - dim + (id - 0.5) * 0.36 - (i === wide - 1 ? 0.2 : 0) - (k >= 8 - short ? 0.3 : k === 0 ? 0.16 : 0) + (noise((x + i) / 2, y / 9, seed) - 0.5) * 0.14, c = at(r, cl(t)); s.px(x + i, y, !snow && fbm((x + i) / 17, y / 12, seed + 40) > 0.72 ? blend(c, at(P.leaf, cl(t)), 0.5) : c); }
      x += wide; n++;
    }
  }
  return s;
}
const covering = (o: Style, seed: number, w: number, h: number, dim: number): Sprite => (o.cover === 'thatch' ? thatch : o.cover === 'shingles' ? shingles : tiles)(o.roof, seed, w, h, dim, o.snow);

export function barrel(s: Sprite, x: number, base: number, plants: boolean, seed: number): void {
  for (let y = 0; y < 17; y++) { const hw = 7 + Math.sin((y / 16) * 3.14) * 1.4; for (let i = -hw; i < hw; i++) s.px(x + i, base - 17 + y, y === 3 || y === 13 ? P.iron[i < -2 ? 4 : 2] : fl(i + 20) % 4 === 0 ? P.wood[1] : at(plants ? P.wood : P.bark, cl((plants ? 0.66 : 0.8) - (i / hw) * 0.34))); }
  if (!plants) { s.ball(x, base - 17, 7, 2.6, P.wood, 0.8); s.ball(x, base - 17, 5.4, 1.8, P.bark, 0.75); return; }
  foliage(s, [[x - 5, base - 19, 4], [x + 5, base - 19, 4], [x, base - 21, 5]], P.leaf, seed, 4);
  if (!bare) for (let i = 0; i < 4; i++) { const X = x - 6 + i * 4, tall = 7 + fl(hash(i, 1, seed) * 6), r = seed & 1 ? P.violet : P.pink; for (let j = 0; j < tall; j++) for (let k = -1; k < (j > tall - 3 ? 0 : 2); k++) s.px(X + k, base - 21 - j, at(r, cl(0.68 - k * 0.15 + (hash(k, j, i) - 0.5) * 0.35))); }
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
export function shape(kind: string, h: number, o: Pick<Style, 'storeys' | 'eaves' | 'pitch'> = own(STYLES, kind) ?? {}): { eaves: number; ridge: number; walls: number; roof: number } {
  const D = plan(1, h).side, eaves = o.storeys === 2 ? 128 : kind === 'mill' ? 96 : o.eaves ?? 88, ridge = D * (o.pitch ?? 0.42), p = ridge / (D / 2), hang = BROW * (p + FALL);
  return { eaves, ridge, walls: eaves - hang, roof: (D / 2) * (p + FALL) + hang };
}

/** A patch where the plaster has come away from the bricks. */
function bricks(s: Sprite, x: number, y: number, seed: number): void {
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (hash(i, j, seed) < 0.72 && !(j % 3 === 0 && i % 3 === 0)) { const X = x + i * 6 + (j & 1) * 3, Y = y + j * 4; s.rect(X, Y, 5, 3, P.red[hash(i, j, seed + 1) < 0.5 ? 2 : 3]); s.rect(X, Y, 5, 1, P.red[4]); }
}

/** Walls of logs, painted boards or bricks. */
function clad(s: Sprite, o: Style, w: number, H: number, seed: number): void {
  const { walls, tint = P.wood } = o;
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    // Counted from the ground, so that the courses of both walls meet at the corner.
    const up = H - 1 - y;
    if (walls === 'logs') { const k = up % 10, id = hash(fl(up / 10), 3, seed); s.px(x, y, k === 0 ? P.wood[0]! : at(P.wood, cl(0.36 + Math.sin((k / 10) * 3.1) * 0.24 + (k > 6 ? 0.08 : 0) + (id - 0.5) * 0.14 + (noise(x / 13, up / 2, seed) - 0.5) * 0.26))); }
    else if (walls === 'boards') { const k = up % 7, id = hash(fl(up / 7), fl((x + hash(fl(up / 7), 1, seed) * 60) / 46), seed + 2); s.px(x, y, at(tint, cl(k === 0 ? 0.2 : (k === 6 ? 0.78 : 0.62) + (id - 0.5) * 0.16 - (x / w) * 0.06 + (noise(x / 9, up, seed) - 0.5) * 0.14))); }
    else { const row = fl(up / 5), q = x + (row & 1) * 5, id = hash(fl(q / 10), row, seed); s.px(x, y, up % 5 === 0 || q % 10 === 0 ? P.plaster[0]! : at(P.red, cl(0.42 + (id - 0.5) * 0.3 + (up % 5 === 4 ? 0.12 : 0)))); }
  }
  // Corners: the ends of the logs, white posts, or blocks of stone.
  for (const x of [0, w - 6]) {
    if (walls === 'logs') for (let y = H - 5; y > 0; y -= 10) { s.ball(x + 3, y, 3.6, 4.4, P.wood, 0.95); s.px(x + 3, y, P.wood[2]!); }
    else if (walls === 'boards') { s.rect(x, 0, 6, H, P.plaster[3]!); s.rect(x, 0, 1, H, P.plaster[4]!); s.rect(x + 5, 0, 1, H, P.plaster[1]!); }
    else for (let y = H - 9; y > -9; y -= 9) { const wide = ((H - y) / 9) & 1 ? 9 : 6, X = x === 0 ? 0 : w - wide; s.rect(X, y, wide, 8, P.stone[4]!); s.rect(X, y, wide, 1, P.stone[5]!); s.rect(X, y + 8, wide, 1, P.stone[1]!); }
  }
}

/** Draws a wall flat, as if seen straight on. The end wall is the gable, so it rises to a point. */
function wall(o: Style, w: number, eaves: number, peak: number, seed: number, front: boolean, feature = 0): { s: Sprite; door: number } {
  const H = eaves + (front ? 0 : peak), s = new Sprite(w, H), top = H - eaves, broad = !front && w >= 64, up = eaves > 100 ? 42 : 0;
  const framed = (o.walls ?? 'plaster') === 'plaster', coat = o.tint ?? P.plaster;
  if (o.walls === 'stone') masonry(s, 0, 0, w, H, seed, 13);
  else if (!framed) clad(s, o, w, H, seed);
  else for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) s.px(x, y, at(coat, cl(0.88 - (x / w) * 0.1 + (fbm(x / 11, y / 8, seed) - 0.5) * 0.42)));
  masonry(s, 0, H - 13, w, 13, seed + 4);
  const slots: number[] = [], row = (a: number, b: number): void => { const n = fl((b - a + 6) / 32); for (let i = 0; i < n; i++) slots.push(fl(a + ((b - a) * (i + 0.5)) / n - 8)); };
  const wide = w >= 84, dx = fl((w - DOOR.w) / 2) - (wide ? 5 : 0), end = dx + DOOR.w + (o.open ? DOOR.leaf + 1 : 4);
  if (front) { row(8, dx - 6); row(end, w - 5); } else if (broad) { slots.push(fl(w * 0.27 - 8)); if (feature === 1) slots.push(fl(w * 0.74 - 8)); } else row(4, w - 4);
  if (framed && broad) bricks(s, w * 0.56, H - 34, seed);
  if (framed) {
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

/** Where the fire of such a building burns, along the front and forward from the back wall: its chimney stands over it. */
export function flueOf(kind: string, W: number, D: number): [number, number] {
  return kind === 'bakery' ? [W - 40, 10] : kind === 'workshop' ? [W - 37, 6] : kind === 'inn' ? [W - 29, 7] : kind === 'house' ? [W * 0.42 + 13, 8] : kind === 'healer' ? [W - 28, 8] : [W * 0.14 + 7, D * 0.5 + 5];
}
/** How far the upper floor of an inn comes forward, with a way along the foot of the beds. */
export const BROAD = 56;
function cottage(o: Style, kind: string, h: number, across: number, D: number, seed: number): Painted {
  const W = Math.round(across * (o.wide ?? 1));
  const R = (n: number): number => hash(n, 5, seed), { eaves, ridge } = shape(kind, h, o), over = 8, brow = BROW, p = ridge / (D / 2);
  const stack = o.stack ?? { w: 14, up: 15 }, crown = crownOf(o, W, D, eaves, ridge), above = Math.max(20, stack.up + 10 + Math.max(0, D / 2 - flueOf(kind, W, D)[1] + 12) * FALL, crown ? crown.top + crown.peak - eaves - ridge + 14 : 0);
  const cx = D + EDGE, cy = Math.ceil(W * RISE + D * FALL + eaves + ridge + above), s = new Sprite(W + D + EDGE * 2, cy + 22), to = place(cx, cy, D);
  const front = wall(o, W, eaves, 0, seed, true), mill = kind === 'mill', feature = o.yard ?? fl(seed / 2) % 3, side = wall(o, D, eaves, ridge, seed + 3, false, feature);
  const long = W + over * 2, half = D / 2 + brow, steps = fl(half * (p + FALL) * 1.05), k = half / steps, roofAt = (y: number): number => eaves + ridge - Math.abs(y - D / 2) * p;
  // The far slope first, then both walls, then the near slope over the top of them.
  const [rx, ry] = to(-over, D / 2, eaves + ridge);
  s.lay(covering(o, seed + 1, long, steps, o.snow ? 0.16 : 0.3), rx, ry, [1, -RISE], [-k, k * (p - FALL)]);
  // The chimney stands over the fire inside: most fires burn at the back wall, so that it comes up through the far slope.
  const [fx, fy] = flueOf(kind, W, D), cw = stack.w, cd = Math.max(10, Math.round(cw * 0.72)), hx = Math.round(fx - cw / 2), hy = Math.round(Math.max(3, fy - cd / 2)), cz = eaves + ridge + stack.up;
  const chimney = (x: number): void => {
    const deep = Math.ceil(stack.up + ridge + 40), brick = new Sprite(cw, deep), paint = (X0: number, y: number, z: number, i: number, dim: number): void => { const [X, Y] = to(X0, y, z), c = brick.color(i, fl(cz - z) % deep); s.px(X, Y, c.map((v, n) => v * (1 - dim) + [52, 26, 92][n]! * dim)); };
    if (o.walls === 'brick') clad(brick, { ...o, walls: 'brick' }, cw, deep, seed + 2); else masonry(brick, 0, 0, cw, deep, seed + 2, 8);
    for (let i = 0; i < cd; i++) for (let z = cz; z > roofAt(hy + i); z--) paint(x, hy + i, z, i, 0.24);
    for (let i = 0; i < cw; i++) for (let z = cz; z > roofAt(hy + cd); z--) paint(x + i, hy + cd, z, i, 0);
    if (stack.up > 24) slab(s, to, x - 1, hy - 1, cz - 14, cw + 2, cd + 2, 3, P.stone);
    slab(s, to, x - 2, hy - 2, cz, cw + 4, cd + 4, 4, P.stone); const [mx, my] = to(x + cw / 2, hy + cd / 2, cz + 4); s.ball(mx, my, cw * 0.36, cw * 0.21, P.slate, 0.1);
  }, stacks = (): void => { for (const x of stack.two ? [hx, Math.round(W * 0.16)] : [hx]) chimney(x); }, behind = hy + cd < D / 2;
  if (behind) stacks();
  s.slant(side.s, cx - D, cy - D * FALL - side.s.h, FALL, 0.1);
  // Shade under the overhanging gable.
  for (let y = 0; y < D; y++) { const [X, Y] = to(0, y, roofAt(y)); for (let j = 0; j < 14; j++) if (s.on(X, Y + j)) s.px(X, Y + j, [48, 24, 72], j < 10 ? 0.3 : 0.14); }
  if (D >= 64) beside(s, o, to, D, feature, seed);
  s.slant(front.s, cx, cy - front.s.h, -RISE);
  // The ends of the rafters, under the eaves.
  s.lay(covering(o, seed, long, steps, 0), rx, ry, [1, -RISE], [k, k * (p + FALL)]);
  // Boards along the end of the roof, and a cap of tiles along the ridge.
  for (let i = 0; i <= half; i += 0.25) for (const n of [-1, 1]) {
    const [X, Y] = to(-over, D / 2 + n * i, eaves + ridge - i * p);
    if (o.cover === 'thatch') { for (let j = -4; j < 7; j++) for (let m = 0; m < 2; m++) s.px(X + m - 1, Y + j, at(o.roof, cl(0.86 - (j + 4) * 0.06 + (hash(fl(X), fl((Y + j) / 2), seed) - 0.5) * 0.3))); continue; }
    for (let j = -2; j < 5; j++) for (let m = 0; m < 2; m++) s.px(X + m - 1, Y + j, j < 0 ? at(o.roof, 0.85) : j < 1 ? P.wood[5] : j < 4 ? P.wood[3] : P.wood[1]);
  }
  for (let i = 0; i < long; i++) { const [X, Y] = to(i - over, D / 2, eaves + ridge); if (o.cover === 'thatch') { const low = 7 + Math.abs((i % 16) - 8) * 0.8; for (let j = -5; j < low; j++) s.px(X, Y + j, j > low - 2 ? o.roof[1] : at(o.roof, cl(0.9 - (j + 5) * 0.035 + (hash(i, fl(j / 4), seed) - 0.5) * 0.24))); continue; } for (let j = -3; j < 3; j++) s.px(X, Y + j, i % 9 === 0 ? o.roof[0] : j === -3 ? o.roof[o.roof.length - 1] : j > 1 ? o.roof[1] : o.roof[Math.min(3, o.roof.length - 1)]); }
  for (let i = 0; i < long; i++) { const [X, Y] = to(i - over, D + brow, eaves - brow * p); if (o.cover === 'thatch') { const deep = 6 + fl(hash(i, 4, seed) * 3); for (let j = 0; j < deep; j++) s.px(X, Y + j, at(o.roof, cl(0.62 - j * 0.07 + (hash(i, 5, seed) - 0.5) * 0.24))); continue; } s.px(X, Y, P.wood[3]); s.px(X, Y + 1, P.wood[2]); s.px(X, Y + 2, P.wood[0]); }
  for (let i = 4; i < W - 4; i += 10) { const [X, Y] = to(i, D + brow - 1, eaves - brow * p - 3); s.rect(X, Y, 3, 3, P.wood[1]); s.rect(X, Y, 3, 1, P.wood[4]); }
  if (W >= 100 && ridge > 30 && !crown && !o.gable && o.cover === undefined) for (const m of W > 160 ? [0.42, 0.76] : [0.68]) dormer(s, o, to, roofAt, W * m, D * 0.9, seed);
  if (o.gable) streetGable(s, o, to, roofAt, W, D, front.door + 10, eaves, ridge, seed);
  if (crown) turret(s, o, to, roofAt, crown, seed);
  if (!behind) stacks();
  // Steps at the door, tubs of flowers, and vines up the far end of the front.
  const door = front.door, step = to(door, D + (o.porch ? 30 : 12), 0);
  if (!o.porch) { slab(s, to, door - 20, D, 0, 40, 12, 3, P.stone); slab(s, to, door - 17, D, 3, 34, 7, 3, P.stone); }
  if (o.vines) {
    const balls: number[][] = [], high = eaves - 14;
    for (let i = 0; i < 12; i++) { const [X, Y] = to(W - 3, D + 1, (i * high) / 12); balls.push([X + (R(i + 20) - 0.5) * 10, Y, 4.6 + R(i + 40) * 2.4]); }
    for (let i = 1; i < 9; i++) { const [X, Y] = to(W - i * 5, D + 5, high - 1); balls.push([X, Y + Math.sin(i * 1.7) * 2, 4.8 - i * 0.3]); }
    foliage(s, balls, bare ? P.leaf2 : o.vines, seed, 4);
    if (o.vines === P.leaf) for (let i = 0; i < 9; i++) { const b = balls[fl(R(i + 60) * balls.length)]; bloom(s, fl(b[0]), fl(b[1]), FLOWERS[(seed + 1) % 3]); }
  }
  if (o.porch) porch(s, o, to, D, door, seed);
  if (o.awning) awning(s, to, D, door + DOOR.w / 2 + DOOR.leaf + 3, W - 6, o.awning);
  const tub = (x: number, plants: boolean, n: number): void => { const [X, Y] = to(x, D + 4, 0); barrel(s, X, Y + 4, plants, n); };
  if (W >= 84 && !o.porch) { if (W > 120) tub(door + 34, R(8) < 0.7, seed + 1); tub(door - 30, true, seed); }
  if (D >= 40) { const [X, Y] = to(-3, D * (D >= 64 ? 0.24 : 0.6), 0); foliage(s, [[X - 7, Y - 8, 5], [X + 7, Y + 1, 5], [X, Y - 5, 6]], P.leaf, seed, 4); for (let i = 0; i < 5; i++) bloom(s, fl(X - 9 + i * 4.5), fl(Y - 10 + i * 2.4 - (i & 1) * 3), FLOWERS[seed % 3]); }
  const out: Painted = { sprite: s.outline(0.4), base: to(W / 2, D / 2, 0), solid: { W, D, tall: eaves, ridge, over: 7, chimney: { x: hx, y: hy, w: cw, d: cd, top: cz }, ...(crown ? { crown } : {}), hem: Math.round(eaves - brow * (p + FALL) - (o.cover === 'thatch' ? 8 : 3)) }, smoke: to(hx + cw / 2, hy + cd / 2, cz + 8), door: step };
  const out_ = D + (o.porch ? 36 : 15); out.front = { from: to(0, out_, 0), to: to(W, out_, 0), w: W, door }; out.wall = { from: to(0, D, 0), to: to(W, D, 0) };
  if (mill && crown) out.sails = to(crown.x + crown.w / 2, crown.y + crown.d + 5, crown.top - 12);
  return out;
}

/** Where the piece that rises through the roof stands, how high its walls go and how high its own roof is. */
function crownOf(o: Style, W: number, D: number, eaves: number, ridge: number): Crown | undefined {
  const top = eaves + ridge, mid = (w: number, d: number, at: number, up: number, peak: number): Crown => ({ x: Math.round(W * at - w / 2), y: Math.round((D - d) / 2), w, d, top: top + up, peak });
  if (o.crown === 'tower') return mid(58, 54, 0.56, 48, 46);
  if (o.crown === 'bell') return mid(28, 28, 0.3, 28, 40); // Clear of the chimney at the other end.
  if (o.crown === 'lookout') return mid(38, 36, 0.6, 24, 18);
  if (o.crown === 'vent') return mid(Math.round(W * 0.36), 30, 0.52, 13, 13);
  return undefined;
}
/** Four walls that come up through the roof, under a roof that slopes to all sides. */
function turret(s: Sprite, o: Style, to: To, roofAt: (y: number) => number, c: Crown, seed: number): void {
  const low = roofAt(c.y + c.d), H = Math.ceil(c.top - low), kind = o.crown!;
  const face = (w: number, front: boolean): Sprite => {
    const f = new Sprite(w, H);
    if (kind === 'tower') masonry(f, 0, 0, w, H, seed + (front ? 11 : 12), 12);
    else for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) f.px(x, y, at(P.plaster, cl(0.86 + (fbm(x / 6, y / 6, seed) - 0.5) * 0.3)));
    if (kind === 'tower') { window_(f, fl(w / 2) - 8, 14, 16, 18, null, false, seed); beam(f, 0, 0, w, 4); }
    else if (kind === 'lookout') { for (let n = 0; n < 2; n++) window_(f, fl((w * (n + 0.5)) / 2) - 6, 6, 12, 12, null, false, seed + n); beam(f, 0, 0, w, 3); }
    else if (kind === 'bell') {
      // An open arch, with the bell in it.
      f.rect(6, 8, w - 12, 19, P.slate[0]!); f.rect(8, 6, w - 16, 2, P.slate[0]!);
      if (front) { f.ball(w / 2, 16, 5, 6, P.gold, 0.6); f.rect(w / 2 - 6, 20, 12, 2, P.gold[4]!); f.rect(w / 2 - 1, 22, 2, 3, P.gold[1]!); }
      beam(f, 0, 0, w, 3); beam(f, 0, 27, w, 3); for (const x of [0, w - 4]) beam(f, x, 0, 4, 30);
    } else { for (let y = 3; y < H - 4; y++) for (let x = 0; x < w; x++) f.px(x, y, x % 12 < 2 ? P.wood[4]! : y % 3 === 0 ? P.wood[3]! : P.wood[0]!); beam(f, 0, 0, w, 3); }
    return f;
  };
  const end = face(c.d, false), near = face(c.w, true);
  for (let i = 0; i < c.d; i += 0.5) for (let j = 0; j < H; j++) { const z = c.top - j; if (z < roofAt(c.y + i) || !end.on(fl(i), j)) continue; const [X, Y] = to(c.x, c.y + i, z); s.px(X, Y, end.color(fl(i), j).map((v, n) => v * 0.8 + [52, 26, 92][n]! * 0.2)); }
  const [X, Y] = to(c.x, c.y + c.d, low); s.slant(near, X, Y - H, -RISE);
  // The roof: from the far side to the near one, and from the right to the left, so that what is nearer lies on top.
  const over = 5, half = c.d / 2 + over, slope = c.peak / half, thick = Math.ceil(slope * 0.5) + 1;
  for (let y = -over; y <= c.d + over; y += 0.5) for (let x = c.w + over; x >= -over; x -= 0.5) {
    const l = x + over, r = c.w + over - x, b = y + over, n = c.d + over - y, in_ = Math.min(l, r, b, n), z = c.top - 2 + in_ * slope, [U, V] = to(c.x + x, c.y + y, z);
    const side = in_ === n ? 0.64 : in_ === l ? 0.46 : 0.8, along = in_ === n || in_ === b ? x : y, course = fl((in_ * Math.hypot(1, slope)) / 6), rim = in_ < 1;
    const t = side - (fl(in_ * Math.hypot(1, slope)) % 6 === 0 ? 0.22 : 0) - (fl(along + 60 + (course & 1) * 4) % 8 === 0 ? 0.12 : 0) + (hash(fl((along + 60 + (course & 1) * 4) / 8), course, seed) - 0.5) * 0.16;
    for (let j = 0; j < thick; j++) s.px(U, V + j, rim ? P.wood[3]! : at(o.roof, cl(t)));
  }
  if (kind === 'vent') return;
  const [px, py] = to(c.x + c.w / 2, c.y + c.d / 2, c.top + c.peak);
  s.rect(px, py - 9, 2, 11, P.iron[2]!); s.ball(px + 1, py - 9, 2.4, 2.4, P.gold, 0.7);
}
/** A gable as broad as a room, flush with the front, with a window in it and a balcony under it. */
function streetGable(s: Sprite, o: Style, to: To, roofAt: (y: number) => number, W: number, D: number, mid: number, eaves: number, ridge: number, seed: number): void {
  const w = Math.min(68, Math.round(W * 0.42)), half = w / 2, peak = Math.round(ridge * 0.62), y = D + 1, low = eaves - 12, wallUp = 22, H = wallUp + 12 + peak, f = new Sprite(w, H), x0 = Math.round(mid - half);
  for (let j = 0; j < H; j++) for (let i = 0; i < w; i++) if (j >= peak || Math.abs(i + 0.5 - half) < ((j + 1) / peak) * half) f.px(i, j, at(o.tint ?? P.plaster, cl(0.88 + (fbm(i / 11, j / 8, seed + 5) - 0.5) * 0.4)));
  beam(f, 0, peak, w, 4); beam(f, 0, H - 4, w, 4); beam(f, 0, peak, 4, H - peak); beam(f, w - 4, peak, 4, H - peak); beam(f, fl(half) - 2, 2, 4, peak); for (const q of [-1, 1]) brace(f, half + q * half * 0.7, peak - 1, half + q * 3, peak * 0.4);
  window_(f, fl(half) - 9, peak + 8, 18, 17, o.paint, false, seed + 6);
  const head = low + H - peak; // Where its own roof begins.
  for (let i = 0; i < D / 2; i += 0.5) for (let z = Math.max(low, roofAt(y - i)); z < head; z++) { const [X, Y] = to(x0, y - i, z); s.px(X, Y, at(o.tint ?? P.plaster, 0.6).map((v, n) => v * 0.8 + [52, 26, 92][n]! * 0.2)); }
  const [X, Y] = to(x0, y, low); s.slant(f, X, Y - H, -RISE);
  const slope = peak / half, reach = half + 6, thick = Math.ceil(slope * 0.5) + 1;
  for (const n of [1, -1]) for (let i = D / 2; i >= -6; i -= 0.5) for (let j = 0; j <= reach; j += 0.5) {
    const z = head + peak + 2 - j * slope; if (i > 0 && z < roofAt(y - i)) continue;
    const [U, V] = to(mid + n * j, y - i, z), course = fl((j * Math.hypot(1, slope)) / 8), t = (n < 0 ? 0.68 : 0.5) - (fl(j * Math.hypot(1, slope)) % 8 === 7 ? 0.24 : 0) - (fl(i + 80 + (course & 1) * 5) % 10 === 0 ? 0.13 : 0) + (hash(fl((i + 80 + (course & 1) * 5) / 10), course, seed + n) - 0.5) * 0.16;
    for (let k = 0; k < thick; k++) s.px(U, V + k, i < -4.5 ? P.wood[k ? 2 : 4]! : at(o.roof, cl(t)));
  }
  if (eaves < 100) return;
  const bw = Math.min(56, w - 6), bx = Math.round(mid - bw / 2), out = 15, z0 = 72;
  slab(s, to, bx, D, z0, bw, out, 4, P.wood);
  for (let i = 0; i <= bw; i++) for (const z of [z0 + 17, z0 + 18]) { const [U, V] = to(bx + i, D + out, z); s.px(U, V, P.wood[z === z0 + 18 ? 5 : 3]!); }
  for (let i = 0; i <= bw; i += 5) for (let z = z0 + 4; z < z0 + 17; z++) { const [U, V] = to(bx + i, D + out, z); s.px(U, V, P.wood[3]!); s.px(U + 1, V, P.wood[1]!); }
  for (let i = 0; i <= out; i += 0.5) for (const z of [z0 + 17, z0 + 18]) { const [U, V] = to(bx, D + i, z); s.px(U, V, P.wood[z === z0 + 18 ? 4 : 2]!); }
  for (const q of [0.12, 0.5, 0.88]) { const [U, V] = to(bx + bw * q, D + out + 1, z0 + 12); foliage(s, [[U - 4, V, 3.6], [U + 4, V - 1, 3.6], [U, V - 2, 4]], P.leaf, seed, 4); if (!bare) for (let i = 0; i < 4; i++) bloom(s, fl(U - 5 + i * 3), fl(V - 2 + (i & 1) * 3), FLOWERS[(seed + i) % 3]); }
}
/** Striped cloth on two poles over part of the front. */
function awning(s: Sprite, to: To, D: number, from: number, till: number, cloth: Ramp): void {
  if (till - from < 24) return;
  for (let y = 0; y <= 20; y += 0.5) for (let x = from; x <= till; x += 0.5) { const [X, Y] = to(x, D + y, 66 - y * 0.8), c = fl((x - from) / 8) & 1 ? P.plaster : cloth; s.px(X, Y, at(c, cl(0.86 - y * 0.012))); s.px(X, Y + 1, at(c, cl(0.84 - y * 0.012))); }
  for (let x = from; x <= till; x += 0.5) { const k = (x - from) % 8, c = fl((x - from) / 8) & 1 ? P.plaster : cloth, deep = 4 + Math.sin((k / 8) * Math.PI) * 3; for (let j = 0; j < deep; j++) { const [X, Y] = to(x, D + 20, 50 - j); s.px(X, Y, at(c, cl(0.56 - j * 0.03))); } }
}

/** A wooden floor before the door, under a roof of its own. */
function porch(s: Sprite, o: Style, to: To, D: number, door: number, seed: number): void {
  const half = 38, out = 22, high = 71;
  slab(s, to, door - half, D, 0, half * 2, out, 4, P.wood); slab(s, to, door - 15, D + out, 0, 30, 7, 2, P.stone);
  const post = (x: number): void => { for (let z = 4; z < high - 13; z++) { const [X, Y] = to(x, D + out - 3, z); for (let i = 0; i < 4; i++) s.px(X + i, Y, P.wood[4 - i]!); } };
  for (const x of [door - half + 2, door + half - 5]) post(x);
  // A rail on either side of the way in.
  for (const [a, b] of [[door - half + 4, door - 17], [door + 17, door + half - 4]] as const) { for (let x = a; x < b; x++) for (const z of [20, 21, 10]) { const [X, Y] = to(x, D + out - 3, z); s.px(X, Y, P.wood[z === 21 ? 5 : 3]!); } for (let x = a; x <= b; x += 6) for (let z = 4; z < 20; z++) { const [X, Y] = to(x, D + out - 3, z); s.px(X, Y, P.wood[2]!); } }
  const long = half * 2 + 10, sheet = covering(o, seed + 9, long, out + 5, 0), [X, Y] = to(door - half - 5, D, high);
  s.lay(sheet, X, Y, [1, -RISE], [1, FALL + 0.55]);
  for (let i = 0; i < long; i++) { const [U, V] = to(door - half - 5 + i, D + out + 5, high - (out + 5) * 0.55); s.px(U, V, P.wood[4]!); s.px(U, V + 1, P.wood[2]!); s.px(U, V + 2, P.wood[0]!); }
}

/** What stands against the end wall: 0 a wood store, 1 a window awning over a planter, 2 a bench under roses, 3 fish drying by a boat's gear, 4 sheaves and pumpkins, 5 ore and a pick. */
function beside(s: Sprite, o: Style, to: To, D: number, feature: number, seed: number): void {
  const y0 = D * 0.54, long = D * 0.42, out = 15;
  const cover = (cloth: Sprite, z: number, drop: number): void => { const [X, Y] = to(0, y0 - 2, z); s.lay(cloth, X, Y, [1, FALL], [-1, RISE + drop]); };
  if (feature === 0) {
    const pile = new Sprite(long, 30); for (let row = 0; row < 4; row++) for (let i = 0; i < fl(long / 8) - (row & 1); i++) { const X = 4 + i * 8 + (row & 1) * 4, Y = 26 - row * 6.6; pile.ball(X, Y, 4, 3.8, P.wood, 0.4); pile.ball(X, Y, 3, 2.8, P.wood, 0.92); pile.px(X, Y, P.wood[2]); }
    const [X, Y] = to(-9, y0, 0); s.slant(pile, X, Y - 30, FALL);
    for (const y of [y0, y0 + long]) for (let z = 0; z < 34; z++) { const [U, V] = to(-out + 2, y, z); s.rect(U, V, 3, 1, P.wood[3]); s.px(U + 2, V, P.wood[1]); }
    cover(covering(o, seed + 7, long + 5, out, 0.04), 45, 0.7);
    for (let i = 0; i < long + 5; i++) { const [U, V] = to(-out, y0 - 2 + i, 45 - out * 0.7); s.px(U, V, P.wood[4]); s.px(U, V + 1, P.wood[1]); }
  } else if (feature === 1) {
    const cloth = new Sprite(long + 2, 12); for (let y = 0; y < 12; y++) for (let x = 0; x < cloth.w; x++) if (y < 10 || x % 6 < 4) cloth.px(x, y, at(fl(x / 6) & 1 ? P.plaster : o.paint, cl(0.88 - y * 0.02)));
    cover(cloth, 61, 0.55);
    slab(s, to, -10, y0 + 2, 0, 9, long - 4, 7, P.wood);
    const balls: number[][] = []; for (let i = 0; i < 7; i++) { const [X, Y] = to(-6, y0 + 4 + (i * (long - 8)) / 6, 10); balls.push([X, Y, 4.2]); }
    foliage(s, balls, P.leaf, seed, 4); balls.forEach(([x, y], i) => bloom(s, fl(x) + (i & 1), fl(y) - 3, FLOWERS[(seed + (i & 1)) % 3]));
  } else if (feature === 3) {
    for (const y of [y0, y0 + long - 3]) for (let z = 0; z < 48; z++) { const [X, Y] = to(-9, y, z); for (let i = 0; i < 3; i++) s.px(X + i, Y, P.wood[4 - i]!); }
    for (const z of [46, 30]) for (let i = 0; i < long; i++) { const [X, Y] = to(-9, y0 + i, z); s.px(X, Y, P.wood[5]!); s.px(X, Y + 1, P.wood[2]!); }
    for (const z of [45, 29]) for (let i = 5; i < long - 5; i += 7) { const [X, Y] = to(-9, y0 + i, z), r = hash(i, z, seed) < 0.5 ? P.blue : P.iron; s.ball(X, Y + 6, 2.3, 4.4, r, 0.8); s.rect(X - 1, Y + 10, 3, 2, r[2]!); s.px(X, Y + 3, P.iron[0]!); }
    const [X, Y] = to(-13, y0 + long * 0.55, 0); s.ball(X, Y - 4, 7, 5, P.red, 0.7); s.rect(X - 6, Y - 5, 12, 2, P.plaster[4]!); s.ball(X + 11, Y + 2, 5, 4, P.hay, 0.5); s.ball(X + 11, Y + 1, 2.4, 1.8, P.wood, 0.2);
  } else if (feature === 4) {
    for (const [i, n] of [[4, 0], [16, 1], [28, 2]] as const) {
      const [X, Y] = to(-8, y0 + i, 0);
      for (let j = 0; j < 27; j++) { const hw = j < 10 ? 3 + (10 - j) * 0.5 : 2.6 + Math.abs(j - 14) * 0.26; for (let k = -hw; k <= hw; k++) s.px(X + k, Y - 26 + j, at(P.hay, cl(0.7 - k * 0.05 + (hash(fl(k), fl(j / 4), seed + n) - 0.5) * 0.4))); }
      s.rect(X - 3, Y - 13, 6, 2, P.red[2]!);
    }
    for (const [i, r] of [[8, 6], [21, 7], [33, 5]] as const) { const [X, Y] = to(-19, y0 + i, 0); s.ball(X, Y - r * 0.7, r, r * 0.8, P.gold, 0.55); s.ball(X, Y - r * 0.7, r * 0.45, r * 0.76, P.gold, 0.72); s.rect(X, Y - r * 1.6, 2, 3, P.leaf[2]!); }
  } else if (feature === 5) {
    slab(s, to, -17, y0 + 2, 0, 15, long - 8, 14, P.wood);
    for (let i = 0; i < 11; i++) { const [X, Y] = to(-14 + hash(i, 1, seed) * 10, y0 + 5 + (i * (long - 14)) / 10, 15); s.ball(X, Y - 1, 4, 3.6, P.stone, 0.62); if (i % 2) s.rect(X - 1, Y - 3, 3, 2, i % 4 === 1 ? P.gold[4]! : P.teal[4]!); }
    for (let z = 0; z < 40; z++) { const [X, Y] = to(-3, y0 - 6 + z * 0.14, z); s.px(X, Y, P.wood[4]!); s.px(X + 1, Y, P.wood[2]!); }
    { const [X, Y] = to(-3, y0, 40); for (let i = -9; i < 10; i++) for (let j = 0; j < 3; j++) s.px(X + i, Y + fl((i * i) / 22) + j, P.iron[j === 0 ? 4 : 2]!); }
  } else {
    // Roses on a trellis.
    for (let i = 0; i <= 4; i++) for (let z = 14; z < 62; z++) { const [X, Y] = to(-1, y0 + 2 + (i * (long - 6)) / 4, z); s.px(X, Y, P.wood[5]); s.px(X + 1, Y, P.wood[2]); }
    for (let z = 20; z < 62; z += 9) for (let i = 0; i < long - 4; i++) { const [X, Y] = to(-1, y0 + 2 + i, z); s.px(X, Y, P.wood[4]); }
    const balls: number[][] = []; for (let i = 0; i < 15; i++) { const [X, Y] = to(-2, y0 + 3 + hash(i, 1, seed) * (long - 8), 16 + (i / 15) * 44); balls.push([X, Y, 3.2 + hash(i, 2, seed) * 2.2]); }
    foliage(s, balls, P.leaf, seed, 4); balls.forEach(([x, y], i) => { if (!bare && i % 3) s.ball(x, y - 1, 2, 2, seed & 1 ? P.pink : P.red, 0.78); });
    for (const y of [y0 + 5, y0 + long - 7]) slab(s, to, -11, y, 0, 8, 3, 8, P.wood);
    slab(s, to, -13, y0 + 1, 8, 11, long - 4, 2, P.wood);
    const [X, Y] = to(-7, y0 + long - 10, 10); s.ball(X, Y - 3, 3.5, 3.5, P.red, 0.6); foliage(s, [[X, Y - 8, 3.6]], P.leaf, seed, 3); bloom(s, fl(X), fl(Y) - 10, FLOWERS[seed % 3]);
  }
}

/** A low block: a step, a counter or the cap of a chimney. */
/** While a room is painted: the ground that is taken up by what stands in it, as [along the front, from the back wall, width, depth]. */
export type Taken = [number, number, number, number];
let ground: Taken[] | null = null;
export const noting = (all: Taken[] | null): void => { ground = all; };
export const takes = (x: number, y: number, w: number, d: number): void => { ground?.push([x, y, w, d]); };
export function slab(s: Sprite, to: To, x0: number, y0: number, z0: number, w: number, d: number, tall: number, r: Ramp): void {
  if (z0 < 30) takes(x0, y0, w, d);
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
  const cx = D + EDGE, cy = Math.ceil(W * RISE + D * FALL + 114), s = new Sprite(W + D + EDGE * 2, cy + 14), to = place(cx, cy, D);
  const n = Math.max(1, Math.round(W / 64)), each = W / n, slots: [number, number][][] = [], before = new Sprite(s.w, s.h), keeper: [number, number][] = [];
  // From the back: the awning on its posts, below it the lane where whoever sells stands, and then the counter, open to the street.
  const d0 = Math.round(D * 0.5), deep = D - d0 - 4, brim = D * 0.42, over = [s, before];
  const post = (x: number, y: number, tall: number, on = s): void => { for (let z = 0; z < tall; z++) { const [X, Y] = to(x, y, z); for (let i = 0; i < 4; i++) on.px(X + i, Y, P.wood[4 - i]); } };
  for (let i = n - 1; i >= 0; i--) { // the far stall first
    const x0 = i * each + 4, w = each - 9;
    post(x0, 0, 98); post(x0 + w - 2, 0, 98); /* Seen between the posts in front of them, which stand further forward and so further to the right. */ keeper.push(to(x0 + w / 2 + brim - D * 0.2, D * 0.2, 0).map(Math.round) as [number, number]);
    for (const on of over) { post(x0, brim, 88, on); post(x0 + w - 2, brim, 88, on); }
    // A counter of planks with crates of goods on it.
    const planks = (len: number): Sprite => { const f = new Sprite(fl(len), 24); for (let y = 0; y < 24; y++) for (let x = 0; x < f.w; x++) f.px(x, y, x % 9 === 0 ? P.wood[1] : at(P.wood, cl(0.66 + (noise(x, y / 8, 1) - 0.5) * 0.3 - y * 0.008))); return f; };
    const [fx, fy] = to(x0, D - 4, 24), [gx, gy] = to(x0, d0, 24); for (const on of over) { on.slant(planks(deep), gx, gy, FALL, 0.2); on.slant(planks(w), fx, fy, -RISE);
    slab(on, to, x0 - 1, d0 - 1, 22, w + 2, deep + 2, 2, P.wood);
    // Crates that slope toward whoever buys. They are empty: what is for sale is laid in them as it comes and goes.
    for (let k = 0; k < 3; k++) { const cw = w / 3 - 3, bx = x0 + 2 + (k * w) / 3; slab(on, to, bx, d0 + 2, 24, cw, deep - 3, 4, P.wood); for (let y = 2; y < deep - 5; y += 0.5) for (let x = 2; x < cw - 1.5; x += 0.5) { const [X, Y] = to(bx + x, d0 + 2 + y, 28); on.px(X, Y, P.bark[y < 4 ? 0 : 1]!); } } }
    for (let k = 0; k < 3; k++) slots.push([0.8, 0.52, 0.24].map(y => to(x0 + 2 + (k * w) / 3 + (w / 3 - 3) / 2, d0 + 2 + (deep - 3) * y + 3, 28).map(Math.round) as [number, number]));
    const run = brim + 10, sheet = new Sprite(fl(each + 2), fl(run * 1.3)), v = run / sheet.h;
    for (let y = 0; y < sheet.h; y++) for (let x = 0; x < sheet.w; x++) { const m = x % 9; if (y > sheet.h - 5 && Math.abs(m - 4) > (y > sheet.h - 3 ? 2 : 3)) continue; sheet.px(x, y, at(fl(x / 9) & 1 ? (snow ? snowed(P.plaster) : P.plaster) : cloth[i % cloth.length], cl(0.95 - (y / sheet.h) * 0.3 - (m === 0 ? 0.1 : 0)))); }
    const [ax, ay] = to(x0 - 4, -5, 102); for (const on of over) on.lay(sheet, ax, ay, [1, -RISE], [v, v * FALL + (12 * v) / run]);
    const [lx, ly] = to(x0 + w - 6, brim + 4, 84); s.rect(lx, ly, 5, 7, '#ffd978'); s.rect(lx, ly - 1, 5, 1, P.iron[1]); s.light(fl(lx), fl(ly), 5, 7, '#ffe9a8');
  }
  return { sprite: s.outline(0.4), base: to(W / 2, D / 2, 0), solid: { W, D, tall: 74, ridge: 24, over: 5, floor: 70 }, slots: slots.reverse(), keeper: keeper[n >> 1]!, ends: ([-14, W + 12] as const).map(x => [to(x, D + 16, 0), to(x, D * 0.2, 0)].map(p => p.map(Math.round))) as [[number, number], [number, number]][], before: before.outline(0.4), wall: { from: to(0, D, 0), to: to(W, D, 0) } };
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
