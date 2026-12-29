import type { Creature } from '@metaville/shared';
import { P, Sprite, at, cells, cl, fl, foliage, hash, noise, ramp, rgb, type Ramp } from './pixels';

export function tree(seed: number, r: Ramp = P.leaf, big = 1): Sprite {
  const w = fl(96 * big), h = fl(116 * big), s = new Sprite(w, h), cx = w / 2, b = h - 2;
  for (let y = fl(h * 0.52); y < b; y++) {
    const k = (y - h * 0.52) / (b - h * 0.52), hw = (5.5 + k ** 5 * 8) * big;
    for (let x = fl(cx - hw); x < cx + hw; x++) {
      if (k > 0.93 && noise(x / 3, 1, seed) < 0.45) continue;
      s.px(x, y, at(P.bark, cl(0.66 - ((x - cx) / hw) * 0.38 + (noise(x / 1.6, y / 9, seed) - 0.5) * 0.6 - (1 - k) * 0.4)));
    }
  }
  const balls: number[][] = [], n = 15;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + hash(i, 1, seed) * 0.5, q = 0.55 + hash(i, 2, seed) * 0.22;
    balls.push([cx + Math.cos(a) * 43 * big * q, h * 0.36 + Math.sin(a) * 34 * big * q, (11 + hash(i, 3, seed) * 4) * big]);
  }
  for (const [a, q] of [[0, 0], [-15, 4], [15, 4], [0, -14], [0, 15]]) balls.push([cx + a * big, h * 0.36 + q * big, 15 * big]);
  for (let i = 0; i < 7; i++) balls.push([cx + (hash(i, 4, seed) - 0.5) * 42 * big, h * 0.36 + (hash(i, 5, seed) - 0.55) * 36 * big, (12 + hash(i, 6, seed) * 4) * big]);
  balls.sort((p, q) => q[1] - p[1]);
  foliage(s, balls, r, seed, 5.5);
  return s.outline();
}

export function apples(s: Sprite, seed: number): Sprite {
  for (let i = 0; i < 9; i++) {
    const x = fl(s.w * (0.18 + hash(i, 1, seed) * 0.6)), y = fl(s.h * (0.16 + hash(i, 2, seed) * 0.4));
    if (s.on(x, y) && s.on(x + 5, y + 5)) { s.ball(x + 2.5, y + 3, 3, 3, P.red, 0.6); s.px(x + 1, y + 1, P.red[5]); s.px(x + 2, y - 1, P.bark[1]); }
  }
  return s;
}

export function pine(seed: number, h = 118): Sprite {
  const w = 66, s = new Sprite(w, h), cx = w / 2, tiers = fl((h - 34) / 14);
  for (let y = h - 22; y < h - 2; y++) for (let x = -4; x < 5; x++) s.px(cx + x, y, at(P.bark, cl(0.5 - x * 0.08 + (hash(x, fl(y / 4), seed) - 0.5) * 0.3)));
  for (let k = tiers - 1; k >= 0; k--) {
    const top = 2 + k * 14, ht = 30, hw = 9 + (k * 23) / tiers;
    for (let y = 0; y < ht; y++) {
      const half = hw * (y / ht) ** 0.8;
      for (let x = -half; x <= half; x++) {
        if (y > ht - 7 * noise((x + 40) / 2.6, k * 9, seed) - 1) continue;
        const L = cells(cx + x, top + y, 4.5, seed + k, 6);
        s.px(cx + x, top + y, at(P.pine, cl(0.76 - (x / hw) * 0.28 - (y / ht) * 0.44 - (L.dx + L.dy) * 0.26)));
      }
    }
  }
  return s.outline();
}

export function stump(): Sprite {
  const s = new Sprite(30, 24);
  for (let y = 9; y < 22; y++) { const hw = 8 + Math.max(0, y - 17); for (let x = -hw; x < hw; x++) s.px(15 + x, y, at(P.bark, cl(0.6 - (x / hw) * 0.35 + (hash(x, 1, 4) - 0.5) * 0.3))); }
  s.ball(15, 9, 8, 4, P.wood, 0.85); s.ball(15, 9, 4.5, 2, P.wood, 0.6); s.ball(15, 9, 2, 1, P.wood, 0.9);
  return s.outline();
}

export function bush(seed: number, r: Ramp = P.leaf, berries?: Ramp): Sprite {
  const s = new Sprite(44, 34);
  foliage(s, [[11, 23, 8], [32, 23, 8], [21, 24, 9], [15, 15, 8], [28, 15, 8], [21, 12, 8]], r, seed, 4.5);
  if (berries) for (let i = 0; i < 16; i++) {
    const x = fl(6 + hash(i, 1, seed) * 30), y = fl(7 + hash(i, 2, seed) * 20);
    if (s.on(x, y) && s.on(x + 2, y + 2)) { s.rect(x, y, 3, 3, berries[2]); s.px(x, y, berries[5]); s.px(x + 2, y + 2, berries[0]); }
  }
  return s.outline();
}

/** A weathered rock with flat faces, moss on top, and glinting ore if it has any. */
export function boulder(seed: number, w: number, h: number, ore = 0, moss = 0.35): Sprite {
  const s = new Sprite(w + 4, h + 4), cx = w / 2 + 2, cy = h * 0.58 + 2;
  for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 4; x++) {
    const u = (x - cx) / (w / 2), v = (y - cy) / (y < cy ? h * 0.56 : h * 0.42);
    const L = cells(x, y, Math.max(8, w / 3.6), seed, Math.max(7, h / 3.2));
    if (Math.abs(u) ** 2.4 + Math.abs(v) ** 2.4 > 1 + (noise(x / 6, y / 6, seed) - 0.5) * 0.35) continue;
    let t = 0.66 - u * 0.2 - v * 0.34 + (L.id - 0.5) * 0.34 - (L.dx * 0.5 + L.dy) * 0.24 + (noise(x / 2, y / 2, seed + 3) - 0.5) * 0.12;
    if (L.edge < 1.1) t -= 0.26;
    const mossy = v < -0.45 + noise(x / 4, 3, seed) * moss && moss > 0;
    s.px(x, y, mossy ? at(P.grass, cl(0.75 - u * 0.2 + (hash(x, y, seed) - 0.5) * 0.4 + (v + 0.5) * -0.3)) : at(P.stone, cl(t)));
  }
  for (let i = 0; i < ore; i++) {
    const x = fl(cx + (hash(i, 1, seed) - 0.5) * w * 0.66), y = fl(cy + (hash(i, 2, seed) - 0.6) * h * 0.6);
    s.rect(x - 1, y, 5, 3, P.gold[1]); s.rect(x, y - 1, 3, 5, P.gold[2]); s.rect(x, y, 2, 2, P.gold[4]); s.px(x, y, P.gold[5]);
  }
  return s.outline(0.4);
}

/** One tile of wheat. `full` runs from stubble at 0 to ripe at 2. */
export function wheat(seed: number, full: number): Sprite {
  const s = new Sprite(56, 64), stalks: number[][] = [];
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) { const x = (i + 0.2 + hash(i, j, seed) * 0.6) / 7, y = (j + 0.2 + hash(i, j, seed + 1) * 0.6) / 7; stalks.push([4 + x * 48, 30 + y * 32, i * 7 + j]); }
  stalks.sort((p, q) => p[1] - q[1]);
  for (const [x, foot, n] of stalks) {
    if (full === 0) { if (n % 2 === 0) { s.rect(x, foot - 4, 1, 5, P.hay[1]); s.px(x, foot - 5, P.hay[3]); } continue; }
    const tall = (full === 2 ? 15 : 9) + hash(n, 1, seed + 2) * 6, lean = hash(n, 2, seed + 3) * 4 - 2, r = full === 1 ? P.olive : P.hay;
    for (let j = 0; j < tall; j++) for (let k = 0; k < 2; k++) s.px(x + k + lean * (j / tall), foot - j, r[j < 4 ? 0 : j < 9 ? 1 : 2]);
    for (let j = 0; j < 8; j++) { const X = x + lean + (j > 5 ? Math.sign(lean) : 0), Y = foot - tall - j + 3; s.px(X, Y, r[j > 3 ? 4 : 3]); s.px(X + (j & 1 ? 1 : -1), Y, r[j & 1 ? 2 : 5]); }
  }
  return s;
}

export function herbs(seed: number, left: boolean): Sprite {
  const s = new Sprite(38, 36);
  foliage(s, [[10, 29, 5], [19, 30, 6], [28, 29, 5]], P.leaf2, seed, 4);
  if (left) for (let i = 0; i < 7; i++) spike(s, 6 + i * 4 + fl(hash(i, 1, seed) * 2), 27, 13 + fl(hash(i, 2, seed) * 9), P.violet, seed + i);
  return s.outline(0.45);
}
/** A tall flower: small bells all the way up a stem. */
function spike(s: Sprite, x: number, foot: number, tall: number, r: Ramp, seed: number): void {
  s.rect(x, foot - 5, 1, 6, P.leaf[2]);
  for (let j = 4; j < tall; j++) { const hw = j > tall - 3 ? 0 : 1; for (let i = -hw; i <= hw; i++) s.px(x + i, foot - j, at(r, cl(0.62 - i * 0.16 + (hash(i, j, seed) - 0.5) * 0.4))); }
}

const DAISY = [['#fffaf0', '#f7bd3e'], ['#fbb0c0', '#fff1c0'], ['#fff0a0', '#e08a34'], ['#c6c4fa', '#fff6d6']];
/** Wild flowers standing in a clump. */
export function flowers(kind: number, seed: number): Sprite {
  const s = new Sprite(32, 30);
  foliage(s, [[8, 24, 4], [16, 24, 5.5], [24, 24, 4]], P.leaf.slice(1), seed, 4);
  if (kind < 2) for (let i = 0; i < 6; i++) spike(s, 5 + i * 4, 23, 10 + fl(hash(i, 2, seed) * 9), kind ? P.pink : P.violet, seed + i);
  else for (let i = 0; i < 9; i++) blossom(s, 5 + fl(hash(i, 1, seed) * 21), 11 + fl(hash(i, 2, seed) * 12), DAISY[(kind - 2) % 4]);
  return s.outline(0.62);
}
export function blossom(s: { px(x: number, y: number, c: number[]): void }, x: number, y: number, [petal, eye]: string[]): void {
  const c = rgb(petal);
  for (const [a, b] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) { s.px(x + a, y + b, c); s.px(x + a * 2, y + b * 2, a + b > 0 ? c.map(v => v * 0.82) : c); }
  s.px(x, y, rgb(eye));
}
/** The scarves people have to spare. */
const SCARVES = [P.red, P.teal, P.gold, P.violet, P.green, P.blue];
/** A snowman, from the first ball to the last button. */
export function snowman(step: number, seed: number): Sprite {
  const s = new Sprite(40, 58), scarf = SCARVES[seed % SCARVES.length]!, snow = ramp('#8fa6cc', '#adc0de', '#ccdaee', '#e4edf7', '#f6fafd', '#ffffff');
  s.ball(20, 46, 13, 10, snow, 0.72); if (step > 1) s.ball(20, 32, 9.5, 8, snow, 0.76); if (step < 3) return s.outline(0.62);
  for (const [x, way] of [[11, -1], [29, 1]] as const) { for (let i = 0; i < 9; i++) s.px(x + way * i, 31 - fl(i * 0.7), P.bark[i > 5 ? 3 : 2]!); s.px(x + way * 6, 25, P.bark[3]!); s.px(x + way * 6, 24, P.bark[3]!); }
  s.ball(20, 19, 7.5, 7, snow, 0.8);
  s.rect(13, 25, 14, 3, scarf[3]!); s.rect(13, 27, 14, 1, scarf[1]!); s.rect(23, 27, 4, 8, scarf[2]!); s.rect(23, 34, 4, 1, scarf[4]!);
  for (const x of [17, 23]) s.rect(x, 17, 2, 2, P.slate[0]!); for (let i = 0; i < 6; i++) s.rect(20 + i, 20 + (i > 3 ? 1 : 0), 1, i > 3 ? 1 : 2, P.gold[i > 3 ? 3 : 2]!);
  for (const y of [31, 36, 43]) s.rect(19, y, 2, 2, P.slate[1]!);
  if (seed % 2) { s.rect(11, 11, 18, 2, P.slate[1]!); s.rect(14, 3, 12, 9, P.slate[2]!); s.rect(14, 9, 12, 2, scarf[2]!); s.rect(15, 3, 3, 6, P.slate[3]!); }
  else { s.ball(20, 11, 7.5, 5, scarf, 0.6); s.rect(12, 12, 16, 3, scarf[4]!); s.ball(20, 5, 2.5, 2.5, snow, 0.8); }
  return s.outline(0.62);
}
export function sunflowers(seed: number): Sprite {
  const s = new Sprite(40, 54);
  for (let i = 0; i < 3; i++) {
    const x = 9 + i * 11, top = 11 + fl(hash(i, 1, seed) * 12);
    for (let y = top; y < 51; y++) { s.px(x, y, P.leaf[3]); s.px(x + 1, y, P.leaf[1]); }
    for (const [dy, n] of [[17, -1], [23, 1], [30, -1]]) if (top + dy < 50) s.ball(x + n * 4.5, top + dy, 4.5, 2.6, P.leaf, 0.72);
    for (let a = 0; a < 12; a++) { const q = (a / 12) * 6.283; s.ball(x + 0.5 + Math.cos(q) * 5.6, top + Math.sin(q) * 5.6, 2.1, 2.1, P.hay, 0.62 - Math.sin(q) * 0.16); }
    s.ball(x + 0.5, top, 4, 4, P.bark, 0.55); s.px(x - 1, top - 1, P.bark[4]); s.px(x + 1, top + 1, P.bark[0]);
  }
  return s.outline(0.62);
}
export function reeds(seed: number): Sprite {
  const s = new Sprite(28, 40);
  for (let i = 0; i < 9; i++) {
    const x = 4 + hash(i, 1, seed) * 19, tall = 15 + hash(i, 2, seed) * 16, lean = hash(i, 3, seed) * 6 - 3;
    for (let j = 0; j < tall; j++) s.px(x + lean * (j / tall) ** 2, 38 - j, P.olive[j < 5 ? 1 : j < tall * 0.7 ? 2 : 4]);
    if (i % 3 === 0) s.rect(x + lean - 1, 38 - tall - 2, 3, 7, P.bark[2]);
  }
  return s.outline(0.5);
}
export function lily(flower: boolean): Sprite {
  const s = new Sprite(24, 14);
  s.ball(12, 8, 9.5, 4.6, P.leaf, 0.72);
  for (let i = 0; i < 7; i++) s.px(12 + i, 8 - fl(i / 3), P.leaf[1]);
  if (flower) { s.ball(9, 6, 3.6, 2.8, P.pink, 0.75); s.px(9, 5, P.gold[4]); s.px(8, 5, P.gold[4]); }
  return s.outline(0.5);
}
export function fishing(fish: boolean, frame: number): Sprite {
  const s = new Sprite(32, 30), c = rgb('#e2f7f6');
  for (const r of [6 + frame * 2, 12 + frame]) for (let a = 0; a < 40; a++) if (hash(a, r, 3) > 0.3) s.px(16 + Math.cos(a / 6.37) * r, 18 + Math.sin(a / 6.37) * r * 0.45, c);
  if (fish) { const y = frame === 1 ? 9 : 14; s.ball(15, y, 6, 3, P.blue, 0.75); s.rect(20, y - 2, 3, 2, P.blue[2]); s.rect(20, y + 1, 3, 2, P.blue[1]); s.px(11, y - 1, rgb('#1d1a30')); if (frame !== 1) for (let x = 6; x < 26; x++) s.px(x, 18, c); }
  return s;
}

/** The same picture leaning in the wind: the top moves, the foot stays put. */
export function lean(s: Sprite, by: number, still = 0): Sprite {
  const o = new Sprite(s.w, s.h);
  for (let y = 0; y < s.h; y++) {
    const dx = Math.round(by * Math.max(0, 1 - y / (s.h * (1 - still))));
    for (let x = 0; x < s.w; x++) if (s.on(x - dx, y)) { const k = (y * s.w + x - dx) * 4; o.px(x, y, [s.d[k], s.d[k + 1], s.d[k + 2]]); }
  }
  return o;
}

/** Flat stones laid as a path straight down, `long` pixels of it. */
export function slabs(long: number, seed: number): Sprite {
  const s = new Sprite(40, long + 6);
  for (let i = 0; i * 9 + 5 < long; i++) for (const side of i % 2 ? [0] : [-1, 1]) {
    const cx = 20 + side * 9 + (hash(i, side, seed) - 0.5) * 3, cy = 5 + i * 9, rx = side ? 8 : 11;
    for (let y = -4; y < 5; y++) for (let x = -12; x < 13; x++) { const q = Math.abs(x / rx) ** 2.4 + Math.abs(y / 4) ** 2.4; if (q < 1) s.px(cx + x, cy + y, q > 0.7 && y > 0 ? P.stone[1] : at(P.stone, cl(0.86 - (x / rx) * 0.1 - (y / 4) * 0.14 + (hash(i, side, seed + 1) - 0.5) * 0.16))); }
  }
  return s;
}

/** Worn cobbles over one tile, thinning out toward sides that have none next to them (up, right, down, left). */
export function cobbles(seed: number, open: readonly boolean[]): Sprite {
  const w = 48, h = 32, s = new Sprite(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = cells(x, y, 12, seed, 8), edge = Math.min(open[0] ? y : 99, open[1] ? w - 1 - x : 99, open[2] ? h - 1 - y : 99, open[3] ? x : 99);
    if (c.edge < 1.3 || (edge < 13 && c.id * 13 > edge)) continue;
    s.px(x, y, at(P.stone, cl(0.8 - (c.dx + c.dy) * 0.3 + (c.id - 0.5) * 0.2)));
  }
  return s;
}
/** One tile of a bridge. `along` is true if the road over it runs left and right; `rails` says which of its two sides are over the water. */
export function bridge(along: boolean, rails: readonly [boolean, boolean], seed: number): Sprite {
  const w = 48, h = 32, rail = 14, s = new Sprite(w, h + rail), n = along ? 8 : 6;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = along ? x : y, id = hash(fl(k / n), seed, 9); s.px(x, y + rail, k % n === 0 ? P.wood[1]! : at(P.wood, cl(0.7 + (id - 0.5) * 0.26 - (k % n === n - 1 ? 0.12 : 0) + (noise(along ? x : x / 9, along ? y / 9 : y, seed) - 0.5) * 0.2))); }
  if (along) rails.forEach((on, i) => { if (!on) return; const y = i ? h - 2 : 0; for (const x of [2, 24]) s.rect(x, y + 2, 4, rail, P.wood[2]!); s.rect(0, y, w, 3, P.wood[4]!); s.rect(0, y, w, 1, P.wood[5]!); s.rect(0, y + 3, w, 1, P.wood[1]!); });
  else rails.forEach((on, i) => { if (!on) return; const x = i ? w - 4 : 0; s.rect(x, 0, 4, h + 2, P.wood[3]!); s.rect(x, 0, 1, h + 2, P.wood[5]!); s.rect(x + 3, 0, 1, h + 2, P.wood[1]!); s.rect(x, h, 4, rail, P.wood[2]!); });
  return s;
}
/** A bed of vegetables, three tiles by two. */
export function garden(v: number, /** Dug, sown, green, or in full growth. */ step = 4): Sprite {
  const w = 128, h = 54, s = new Sprite(w, h + 12), kinds = [[P.leaf, P.red], [P.leaf2, P.gold], [P.green, P.violet], [P.leaf, P.plaster]] as const;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, w - 1 - x, y, h - 1 - y) + (noise(x / 5, y / 5, v) - 0.5) * 5; if (e > 0) s.px(x, y + 10, e < 2 ? P.soil[1]! : at(P.soil, cl(0.62 - (y % 17 > 12 ? 0.3 : 0) + (hash(fl(x / 2), y, v) - 0.5) * 0.2))); }
  for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) {
    const [green, fruit] = kinds[(r + v) % 4]!, x = 12 + i * 15 + hash(i, r, v) * 3, y = 18 + r * 17;
    if (step < 2) continue;
    if (step === 2) { s.rect(x, y - 3, 1, 4, green[2]!); s.rect(x - 3, y - 4, 3, 2, green[4]!); s.rect(x + 1, y - 5, 3, 2, green[5] ?? green[4]!); continue; }
    if (step === 3) { foliage(s, [[x - 2, y, 3], [x + 2, y - 1, 3], [x, y - 3, 2.6]], green, v + i, 3); continue; }
    foliage(s, [[x - 3, y, 3.6], [x + 3, y, 3.6], [x, y - 3, 4]], green, v + i, 3.5);
    if (hash(i, r, v + 1) < 0.75) { s.ball(x - 2, y - 1, 1.9, 1.9, fruit, 0.75); s.ball(x + 3, y - 3, 1.6, 1.6, fruit, 0.8); }
  }
  return s;
}

// ---------- animals

/** A boar as big as a barrel: a ridge of bristles, small eyes and two pale tusks. It faces right. */
function tusker(f: number, mood?: Mood): Sprite {
  if (mood === 'asleep') { const s = new Sprite(58, 44); s.ball(24, 32, 19, 9.5, P.bark, 0.6); s.ball(41, 35, 10, 6.5, P.bark, 0.72); for (let i = 0; i < 26; i++) for (let j = 0; j < 4; j++) s.px(10 + i - fl(j / 3), 24 - Math.sin((i / 26) * Math.PI) * 3 - j + 2, P.bark[i % 3 ? 0 : 1]!); s.ball(50, 37, 3.6, 3.4, P.pink, 0.5); s.rect(41, 33, 4, 1, '#33233f'); s.rect(47, 38, 2, 2, P.plaster[4]!); return s.outline(0.34); }
  const s = new Sprite(58, 44), hide = P.bark, step = f ? 1 : -1;
  for (const [x, far, go] of [[14, 1, step], [36, 1, -step], [18, 0, -step], [40, 0, step]] as const) { for (let j = 0; j < 9; j++) s.rect(x + (j > 4 ? go : 0), 32 + j - far, 5, 1, hide[far ? 1 : 2]!); s.rect(x + go, 40 - far, 5, 2, P.slate[0]!); }
  s.ball(24, 24, 18, 11.5, hide, 0.62); s.ball(35, 23, 12, 11.5, hide, 0.7); s.ball(44, 27, 9, 7.5, hide, 0.74);
  for (let i = 0; i < 30; i++) { const x = 9 + i, top = 15 - Math.sin((i / 30) * Math.PI) * 5; for (let j = 0; j < 4 + (i * 7) % 4; j++) s.px(x - fl(j / 3), top - j + 2, hide[j > 3 ? 4 : i % 3 ? 0 : 1]!); }
  for (let j = 0; j < 6; j++) s.rect(35 - fl(j / 2), 11 + j, 5 - fl(j / 2), 1, hide[j < 2 ? 1 : 3]!);
  s.ball(51, 29, 3.6, 4, P.pink, 0.5); s.rect(51, 28, 1, 2, '#33233f'); s.rect(53, 28, 1, 2, '#33233f');
  for (const x of [44, 49]) for (let j = 0; j < 7; j++) s.rect(x + fl(j / 3), 33 - j, j < 4 ? 2 : 1, 1, P.plaster[j < 2 ? 2 : 4]!);
  s.rect(43, 21, 3, 3, '#33233f'); s.px(44, 21, rgb('#ffb14a')); s.rect(41, 19, 5, 1, hide[0]!);
  s.rect(4, 19, 2, 1, hide[1]!); s.rect(3, 20 + f, 2, 4, hide[1]!);
  // At bay it tosses dust with a hoof, its tail straight up.
  if (mood === 'bay') { s.rect(4, 11, 2, 9, hide[1]!); for (let i = 0; i < 5; i++) s.rect(6 + i * 3, 41 - ((i * 5 + f * 3) % 7), 2, 2, P.dirt[3]!); }
  return s.outline(0.34);
}
/** A long grey cat of the crags, striped and low to the ground, with bright eyes. It faces right. */
function cragcat(f: number, mood?: Mood): Sprite {
  const s = new Sprite(62, 44), fur = P.slate, step = f ? 2 : -2, dark = '#33233f', stripe = (x: number, y: number, n = 7): void => { for (let j = 0; j < n; j++) s.rect(x - fl(j / 3), y + j, 2, 1, fur[0]!); };
  const face = (x: number, y: number, o: { ears: 'up' | 'flat'; eyes: 'open' | 'slit' | 'shut'; snarl?: boolean }): void => {
    if (o.ears === 'up') for (const e of [-5, 2]) for (let j = 0; j < 6; j++) { s.rect(x + e + 2 - fl(j / 2), y - 10 + j, 1 + j - fl(j / 3), 1, fur[j < 2 ? 0 : 3]!); if (j > 2 && j < 5) s.px(x + e + 2, y - 10 + j, P.pink[2]!); }
    else for (let j = 0; j < 7; j++) s.rect(x - 9 + j, y - 6 + fl(j / 3), 3, 2, fur[j < 2 ? 0 : 2]!);
    s.ball(x, y, 7.4, 6.6, fur, 0.76); s.ball(x + 5, y + 3, 3.8, 3, P.stone, 0.86); s.rect(x - 2, y - 5, 1, 3, fur[0]!); s.rect(x + 1, y - 6, 1, 3, fur[0]!);
    for (const e of [0, 6]) { if (o.eyes === 'shut') s.rect(x + e - 1, y - 1, 3, 1, dark); else { s.rect(x + e, y - 2, e ? 2 : 3, o.eyes === 'slit' ? 2 : 3, '#ffd24a'); s.rect(x + e + 1, y - 2, 1, o.eyes === 'slit' ? 2 : 3, dark); } }
    if (o.eyes === 'slit') s.rect(x - 1, y - 3, 5, 1, fur[0]!); s.rect(x + 7, y + 1, 2, 1, P.pink[2]!);
    if (o.snarl) { s.rect(x + 4, y + 4, 5, 4, P.red[0]!); s.rect(x + 4, y + 4, 1, 2, P.plaster[4]!); s.rect(x + 8, y + 4, 1, 2, P.plaster[4]!); s.px(x + 6, y + 7, P.pink[3]!); } else s.rect(x + 5, y + 5, 3, 1, fur[1]!);
    for (const w of [0, 2]) s.rect(x + 9, y + 3 + w, 3, 1, P.stone[4]!);
  };
  if (mood === 'asleep') {
    // Curled up, nose under its tail. It breathes.
    s.ball(28, 33, 19, 9 + f * 0.6, fur, 0.64); for (const x of [16, 22, 28, 34]) stripe(x, 25, 6); face(42, 33, { ears: 'up', eyes: 'shut' });
    for (let i = 0; i < 22; i++) s.ball(12 + i * 1.5, 40 + Math.sin(i / 7) * 1.4, 2.2, 2, fur, i % 5 > 2 ? 0.3 : 0.7); return s.outline(0.34);
  }
  if (mood === 'bay') {
    // Its back is arched and every hair stands up; a paw is raised.
    for (let i = 0; i < 18; i++) s.ball(12 - i * 0.2, 18 - i * 0.95, 2.6 + (i > 4 && i < 14 ? 1 : 0), 2.4, fur, i % 5 > 2 ? 0.3 : 0.62);
    for (const [x, far] of [[17, 1], [21, 0], [36, 1]] as const) { for (let j = 0; j < 16; j++) s.rect(x - fl(j / 8), 25 + j - far, 4, 1, fur[far ? 1 : 3]!); s.ball(x + 1, 41 - far, 3.2, 1.8, fur, far ? 0.4 : 0.75); }
    for (let j = 0; j < 9; j++) s.rect(41 + j, 26 + (f ? -j : fl(j / 2)) * 0.7, 4, 3, fur[3]!); for (const c of [0, 2]) s.rect(52, (f ? 20 : 30) + c, 3, 1, P.plaster[4]!);
    s.ball(19, 21, 8.5, 9, fur, 0.66); s.ball(28, 16, 11, 8, fur, 0.7); s.ball(38, 20, 8, 8.5, fur, 0.72); for (const x of [17, 22, 27, 32, 37]) stripe(x, 10 + Math.abs(x - 27) / 3);
    for (let i = 0; i < 13; i++) { const x = 14 + i * 2; s.rect(x, 12 - Math.sin((i / 12) * Math.PI) * 6 - (i & 1), 1, 4, fur[i & 1 ? 0 : 4]!); }
    face(47, 20, { ears: 'flat', eyes: 'open', snarl: true }); return s.outline(0.34);
  }
  // Creeping it is pressed to the ground, its shoulders above its back and only the end of its tail alive.
  const low = mood === 'stalking' ? 7 : 0, run = mood === 'fleeing', eat = mood === 'feeding', go = run ? step * 3 : step, y = 4 + low;
  for (let i = 0; i < 17; i++) { const x = 12 - i * 0.55, lift = low ? 0.25 : run ? 0.15 : 0.95; s.ball(x, y + 21 - i * lift + Math.sin(i / 3 + f * (low && i < 11 ? 0 : 1.6)) * 1.6, 2.3, 2.3, fur, i % 5 > 2 ? 0.3 : 0.62); }
  for (const [x, far, g] of [[15, 1, go], [37, 1, -go], [19, 0, -go], [41, 0, go]] as const) { for (let j = 0; j < 12 - low; j++) s.rect(x + (g * j) / 11, y + 25 + j - far, 4, 1, fur[far ? 1 : 3]!); s.ball(x + g + 3, 40.5 - far, 3.2, 1.8, fur, far ? 0.4 : 0.75); }
  s.ball(18, y + 22, 9, low ? 6.5 : 8, fur, 0.66); s.ball(29, y + 22, 13, low ? 5.4 : 6.6, fur, 0.68); s.ball(40, y + 20 + (low ? 1 : 0), 8.5, low ? 7 : 8, fur, 0.72); s.ball(30, y + 26, 11, 2.6, P.stone, 0.8);
  for (const x of [15, 20, 25, 30, 35]) stripe(x, y + 16, low ? 5 : 7);
  face(eat ? 51 : 49, eat ? 31 + f : y + 16 + (low ? 4 : 0), { ears: low || run ? 'flat' : 'up', eyes: low ? 'slit' : eat ? 'shut' : 'open' });
  return s.outline(0.34);
}

export type Mood = NonNullable<Creature['mood']>;
export function creature(species: string, f: number, mood?: Mood): Sprite {
  if (species === 'tusker') return tusker(f, mood);
  if (species === 'cragcat') return cragcat(f, mood);
  const s = new Sprite(36, 38), eyes = (y: number): void => {
    for (const x of [10, 22]) { s.rect(x, y, 4, 6, '#33233f'); s.rect(x, y, 2, 2, '#fffaf0'); s.px(x + 2, y + 4, rgb('#9a7a5a')); }
    s.rect(7, y + 6, 3, 2, '#f2a08a'); s.rect(26, y + 6, 3, 2, '#f2a08a'); s.px(16, y + 5, rgb('#8a4a4a')); s.rect(17, y + 6, 2, 1, '#8a4a4a'); s.px(19, y + 5, rgb('#8a4a4a'));
  };
  const feet = (r: Ramp): void => { s.ball(12, 33 - f, 3.2, 2.6, r, 0.55); s.ball(24, 32 + f, 3.2, 2.6, r, 0.5); };
  if (species === 'pebblit') {
    feet(P.stone); s.stamp(boulder(77, 29, 27, 0, 0.5), 2, 5); eyes(18);
    for (const [x, y, h] of [[12, 1, 8], [18, 0, 10], [23, 3, 7]]) for (let j = 0; j < h; j++) for (let i = -1; i < 3; i++) if (j > Math.abs(i - 0.5)) s.px(x + i, y + j, P.gold[i < 0 ? 5 : i < 1 ? 4 : 2]);
  } else if (species === 'reedfin') {
    feet(P.gold); s.ball(18, 22, 13, 11, P.teal, 0.72); s.ball(18, 28, 8, 5, P.plaster, 0.85);
    for (let j = 0; j < 13; j++) for (let i = 0; i < 9 - Math.abs(j - 8); i++) s.px(14 + i + fl(j / 4), 1 + j, P.gold[j % 3 ? 3 : 1]);
    for (const [x, n] of [[4, -1], [31, 1]]) for (let j = 0; j < 9; j++) s.rect(n < 0 ? x - fl(j / 3) : x, 17 + j, 2 + fl(j / 3), 1, P.teal[j % 3 ? 4 : 2]);
    eyes(19);
  } else {
    feet(P.leaf); s.ball(18, 25, 12.5, 9.5, P.hay, 0.72);
    foliage(s, [[8, 17, 4.5], [28, 17, 4.5], [13, 14, 5.5], [23, 14, 5.5], [18, 12, 6]], P.leaf, 8, 4); eyes(22);
    s.rect(17, 4, 2, 5, P.leaf[2]); s.ball(15, 6, 3, 2, P.leaf, 0.8); s.ball(21, 6, 3, 2, P.leaf, 0.7); s.ball(18, 5, 2.4, 2.2, P.pink, 0.75);
  }
  return s.outline(0.38);
}
export function chicken(f: number): Sprite {
  if (f === 3) {
    // Asleep: sat down, with its head drawn in and its eye shut.
    const s = new Sprite(24, 24);
    s.ball(11, 17, 8, 5.5, P.plaster, 0.9); s.ball(4.5, 14, 3, 3.4, P.plaster, 0.8); s.ball(10, 17.5, 4.4, 2.8, P.plaster, 0.6);
    s.ball(16, 13, 3.8, 3.6, P.plaster, 1); s.rect(15, 8, 3, 2, P.red[2]); s.rect(19, 14, 2, 2, P.gold[3]); s.rect(16, 13, 3, 1, '#33233f');
    return s.outline(0.42);
  }
  const s = new Sprite(24, 24), peck = f === 2 ? 5 : 0;
  s.rect(10 - (f === 1 ? 1 : 0), 19, 1, 4, P.gold[2]); s.rect(14 + (f === 1 ? 1 : 0), 19, 1, 4, P.gold[2]);
  s.ball(11, 14, 7.5, 6, P.plaster, 0.95); s.ball(4.5, 10, 3, 4, P.plaster, 0.85); s.ball(10, 14.5, 4.2, 3, P.plaster, 0.62);
  s.ball(17, 8 + peck, 3.8, 4, P.plaster, 1); s.rect(16, 3 + peck, 3, 2, P.red[2]); s.px(15, 4 + peck, P.red[3]); s.rect(20, 8 + peck, 3, 2, P.gold[3]); s.rect(19, 11 + peck, 2, 2, P.red[2]); s.px(18, 7 + peck, rgb('#2a1c33'));
  return s.outline(0.42);
}
export function cat(f: number): Sprite {
  const s = new Sprite(34, 20);
  s.ball(19, 11.5 - f * 0.5, 11.5, 6.5 + f * 0.5, P.gold, 0.7);
  for (const x of [15, 19, 23]) for (let j = 0; j < 5; j++) s.px(x + fl(j / 3), 6 + j, P.gold[1]);
  s.ball(8, 12, 5.6, 5, P.gold, 0.76); s.rect(4, 5, 2, 3, P.gold[3]); s.rect(10, 5, 2, 3, P.gold[2]); s.ball(6, 14.5, 3, 1.8, P.plaster, 0.9);
  s.rect(4, 12, 3, 1, P.gold[0]); s.rect(9, 12, 2, 1, P.gold[0]);
  for (let x = 9; x < 27; x++) s.rect(x, 16, 1, 2, P.gold[x % 5 ? 3 : 1]);
  return s.outline(0.42);
}
