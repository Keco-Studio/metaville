import type { AreaUse, Look } from '@metaville/shared';
import { FALL, RISE, plan } from './angle';
import { EDGE, frameOf, masonry, place, slab, type Painted, type To } from './buildings';
import { P, Sprite, at, cl, fl, hash, noise, ramp, type Ramp } from './pixels';

// What stands on a piece of ground while somebody is building there: marked out, then a foundation,
// the frame, the walls, and the roof. And the hut of sticks and straw that everyone begins with.

/** A round piece of wood from one place to another. */
function pole(s: Sprite, to: To, a: [number, number, number], b: [number, number, number], thick = 4, r: Ramp = P.wood, dim = 0): void {
  const [x0, y0] = to(...a), [x1, y1] = to(...b), n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0)), upright = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  for (let i = 0; i <= n; i++) for (let j = 0; j < thick; j++) {
    const x = x0 + ((x1 - x0) * i) / n + (upright ? j : 0), y = y0 + ((y1 - y0) * i) / n + (upright ? 0 : j);
    s.px(fl(x), fl(y), at(r, cl(0.86 - (j / thick) * 0.6 - dim + (hash(fl(i / 5), j, 3) - 0.5) * 0.14)));
  }
}
/** Trodden earth where the building will stand. */
function earth(s: Sprite, to: To, W: number, D: number, seed: number): void {
  for (let y = -6; y <= D + 6; y += 0.5) for (let x = -6; x <= W + 6; x += 0.5) {
    const edge = Math.min(x + 6, W + 6 - x, y + 6, D + 6 - y);
    if (edge < noise(x / 7, y / 7, seed) * 9) continue;
    const [X, Y] = to(x, y, 0); s.px(fl(X), fl(Y), at(P.soil, cl(0.72 + (noise(x / 5, y / 5, seed + 1) - 0.5) * 0.4)));
  }
}
function stack(s: Sprite, to: To, x: number, y: number, stone: boolean, seed: number): void {
  if (stone) for (let i = 0; i < 9; i++) { const [X, Y] = to(x + (i % 4) * 8 - fl(i / 4) * -4, y + (i % 2) * 3, fl(i / 4) * 6); s.ball(X, Y - 3, 5, 4, P.stone, 0.75 + hash(i, 1, seed) * 0.2); }
  else for (let row = 0; row < 4; row++) for (let i = 0; i < 3; i++) slab(s, to, x + (row % 2) * 2, y + i * 6, row * 3, 34, 5, 2, P.wood);
}

/** What has been brought and lies there. */
export type Stock = { stone: boolean; wood: boolean };
export const stockOf = (has: Record<string, number>): Stock => { const there = Object.keys(has).filter(i => has[i]! > 0); return { stone: there.includes('stone'), wood: there.includes('wood') || there.includes('plank') }; };
/** `step` is how many steps are done: 0 marked ground, 1 foundation, 2 frame, 3 walls, 4 the roof half covered. */
export function site(kind: string, w: number, h: number, step: number, seed: number, stock: Stock, will: { seed: number; trade?: string | undefined; look?: Look | undefined; floors?: 1 | 2 | undefined } = { seed }): Painted {
  const full = frameOf(kind, w, h, will.seed, will.trade, will.look, will.floors), bare = kind === 'hut' || kind === 'market' || kind === 'well' ? plan(w, h) : { front: full.W, side: full.D }, W0 = bare.front, D0 = bare.side, small = kind === 'hut', W = small ? fl(W0 * 0.62) : W0, D = small ? fl(D0 * 0.72) : D0;
  const open = kind === 'market' || kind === 'well', eaves = small ? 26 : open ? 56 : full.eaves, ridge = small ? 34 : open ? 22 : full.ridge;
  const cx = D + EDGE + 12, cy = Math.ceil(W * RISE + D * FALL + eaves + ridge + 28), s = new Sprite(W + D + EDGE * 2 + 40, cy + 34), to = place(cx, cy, D);
  earth(s, to, W, D, seed);
  if (step === 0) {
    const pegs: [number, number][] = [[0, 0], [W, 0], [W, D], [0, D]];
    pegs.forEach(([x, y], i) => { const [u, v] = pegs[(i + 1) % 4]!; pole(s, to, [x, y, 12], [u, v, 12], 1, P.plaster); });
    for (const [x, y] of pegs) { pole(s, to, [x, y, 18], [x, y, 0], 4); const [X, Y] = to(x, y, 18); s.rect(fl(X), fl(Y) - 1, 5, 3, P.red[3]!); }
  }
  const base = small ? 2 : 9, posts = (): number[] => Array.from({ length: Math.max(2, Math.round(W / 34) + 1) }, (_, i, ) => (i * (W - 4)) / (Math.max(2, Math.round(W / 34) + 1) - 1));
  if (step >= 1) {
    const ring = new Sprite(W, base + 4), end = new Sprite(D, base + 4); masonry(ring, 0, 0, W, base + 4, seed, 9); masonry(end, 0, 0, D, base + 4, seed + 1, 9);
    slab(s, to, 0, 0, 0, W, 5, base, P.stone); slab(s, to, W - 5, 0, 0, 5, D, base, P.stone);
    s.slant(end, cx - D, cy - D * FALL - base - 4, FALL, 0.1); s.slant(ring, cx, cy - base - 4, -RISE);
    for (let i = 0; i < W; i++) for (let j = 0; j < 4; j++) { const [X, Y] = to(i, D - j, base + 4); s.px(fl(X), fl(Y), P.stone[4]!); }
    for (let i = 0; i < D; i++) for (let j = 0; j < 4; j++) { const [X, Y] = to(j, i, base + 4); s.px(fl(X), fl(Y), P.stone[5] ?? P.stone[4]!); }
  }
  if (step >= 2) {
    const top = base + 2;
    for (const x of posts()) pole(s, to, [x, 0, eaves], [x, 0, top], 4, P.wood, 0.2);
    pole(s, to, [0, 0, eaves], [W, 0, eaves], 4, P.wood, 0.2); pole(s, to, [W - 2, 0, eaves], [W - 2, D, eaves], 4, P.wood, 0.2);
    // The rafters on the far side, before what is nearer.
    for (const x of posts()) pole(s, to, [x, D / 2, eaves + ridge], [x, 0, eaves], 3, P.wood, 0.15);
    if (step >= 3 && !open) walls(s, to, W, D, eaves, ridge, base + 4, seed, small);
    // None in the doorway.
    for (const x of posts()) if (step < 3 || open || x + 5 < W * 0.42 || x > W * 0.42 + (small ? 18 : 26)) pole(s, to, [x, D, eaves], [x, D, top], 5);
    for (const y of [0, D / 2]) pole(s, to, [0, y, eaves + (y ? ridge : 0)], [0, y, top], 4, P.wood, step >= 3 ? 0.1 : 0);
    pole(s, to, [0, D, eaves], [W, D, eaves], 5); pole(s, to, [0, 0, eaves], [0, D, eaves], 5);
    pole(s, to, [0, D / 2, eaves + ridge], [W, D / 2, eaves + ridge], 5);
    for (const x of posts()) pole(s, to, [x, D / 2, eaves + ridge], [x, D, eaves], 3);
    pole(s, to, [0, D / 2, eaves + ridge], [0, 0, eaves], 4);
    if (step === 2) for (let i = 0; i + 1 < posts().length; i += 2) pole(s, to, [posts()[i]!, D, top + 4], [posts()[i + 1]!, D, eaves - 4], 3, P.wood, 0.1);
    if (step >= 4) for (let y = D / 2; y < D + 5; y += 0.5) for (let x = -6; x < W * 0.62 + noise(y / 6, 1, seed) * 14; x++) {
      const row = fl((y - D / 2) / 5), z = eaves + ridge - (y - D / 2) * (ridge / (D / 2)), [X, Y] = to(x, y, z + 3);
      s.px(fl(X), fl(Y), at(small ? P.hay : P.wood, cl(0.74 - ((y - D / 2) % 5) * 0.06 + (hash(fl((x + (row % 2) * 6) / 12), row, seed) - 0.5) * 0.24)));
      s.px(fl(X), fl(Y) + 1, at(small ? P.hay : P.wood, cl(0.6 - ((y - D / 2) % 5) * 0.06)));
    }
    // A ladder against the front.
    if (step >= 3 && !small && !open) { const x = W * 0.8; for (const d of [0, 11]) pole(s, to, [x + d, D + 16, 0], [x + d, D + 2, eaves + 6], 3); for (let k = 1; k < 9; k++) { const t = k / 9; pole(s, to, [x, D + 16 - 14 * t, (eaves + 6) * t], [x + 11, D + 16 - 14 * t, (eaves + 6) * t], 2); } }
  }
  if (step < 4) { if (stock.stone) stack(s, to, W * 0.1, D + 12, true, seed); if (stock.wood) stack(s, to, W * (small ? 0.1 : 0.52), D + 12, false, seed + 1); }
  return { sprite: s.outline(0.35), base: to(W / 2, D / 2, 0), ...(step >= 3 ? { solid: { W, D, tall: eaves, ridge: step >= 4 ? ridge : 0, over: 0, ...(open ? { floor: eaves - 8 } : {}) } } : {}), wall: { from: to(0, D, 0), to: to(W, D, 0) } };
}

/** Poles and boards before the front of a house that is being built on to, higher with every step, a ladder, and what has been brought. */
export function scaffold(p: Painted, W: number, D: number, eaves: number, step: number): void {
  const s = p.sprite, [bx, by] = p.base, to: To = (x, y, z) => [bx + (x - W / 2) + (y - D / 2), by - (x - W / 2) * RISE + (y - D / 2) * FALL - z], out = D + 11, top = Math.min(eaves + 10, 40 + step * 36), /* The first above the door, so that people get in. */ levels = [62, 100].filter(z => z < top && z <= eaves);
  const at_ = [2, W * 0.36, W * 0.68, W - 6]; for (const x of at_) pole(s, to, [x, out, top], [x, out, 0], 3, P.wood, 0.05);
  for (const z of levels) { for (let y = D + 2; y < out; y += 0.5) for (let x = 0; x < W; x += 0.5) { const [X, Y] = to(x, y, z); s.px(fl(X), fl(Y), at(P.hay, cl(0.66 - (fl(x / 26) % 2) * 0.1 - (y > out - 1 ? 0.3 : 0)))); } pole(s, to, [0, out, z - 1], [W, out, z - 1], 2, P.wood, 0.2); }
  const x = W * 0.78, high = (levels.at(-1) ?? 62) + 8; for (const d of [0, 9]) pole(s, to, [x + d, D + 20, 0], [x + d, out, high], 2); for (let k = 1; k * 8 < high; k++) { const t = (k * 8) / high; pole(s, to, [x, D + 20 - 9 * t, k * 8], [x + 9, D + 20 - 9 * t, k * 8], 2); }
  stack(s, to, W * 0.04, D + 14, step > 1, step);
}

/** Boards up to the eaves, a hole for the door and one for a window. */
function walls(s: Sprite, to: To, W: number, D: number, eaves: number, ridge: number, from: number, seed: number, small: boolean): void {
  const r = small ? P.hay : P.wood, board = (along: number, z: number, dim: number): number[] => at(r, cl((z % 8 < 1 ? 0.24 : 0.68) - dim + (hash(fl(z / 8), fl((along + hash(fl(z / 8), 2, seed) * 40) / 38), seed) - 0.5) * 0.2));
  for (let y = 0; y < D; y++) { const top = eaves + ridge * (1 - Math.abs(y - D / 2) / (D / 2)); for (let z = from; z < top; z++) { const [X, Y] = to(0, y, z); s.px(fl(X), fl(Y), board(y, z, 0.14)); } }
  const door = W * 0.42, wide = small ? 18 : 26, high = Math.min(eaves - 6, 58);
  for (let x = 0; x < W; x++) for (let z = from; z < eaves; z++) {
    const [X, Y] = to(x, D, z), hole = (x > door && x < door + wide && z < high) || (!small && x > W * 0.12 && x < W * 0.12 + 18 && z > 26 && z < 48);
    s.px(fl(X), fl(Y), hole ? at(P.wood, 0.06) : board(x, z, 0));
  }
}

const THATCH = [
  P.hay, ramp('#633828', '#975235', '#c6783f', '#df9554', '#f3bd71', '#ffdfa6'),
  ramp('#513a2e', '#806136', '#ab8945', '#ceb35c', '#ebcf84', '#fff2ba'),
  ramp('#543934', '#884f38', '#ae7450', '#d9a375', '#edc98c', '#fff2ba'),
];

/** Sticks leaned together under a thick coat of straw: just room to lie down. */
export function hut(w: number, h: number, seed: number, snow: boolean, open = false, lit = true): Painted & { bed: [number, number]; floor: [number, number][]; plan: { W: number; D: number; taken: [number, number, number, number][]; end: true } } {
  const roof = THATCH[fl(hash(seed, 7, 1) * THATCH.length)]!, cloth = [P.red, P.blue, P.teal, P.violet][fl(hash(seed, 4, 33) * 4)]!;
  const { front, side } = plan(w, h), W = fl(front * (0.6 + hash(seed, 1) * 0.18)), D = fl(side * 0.8);
  const eaves = 10 + fl(hash(seed, 2) * 17), high = 56 + fl(hash(seed, 3) * 14) + eaves, over = 6;
  const cx = D + EDGE, cy = Math.ceil(W * RISE + D * FALL + high + 22), s = new Sprite(W + D + EDGE * 2, cy + 26), to = place(cx, cy, D);
  earth(s, to, W, D, seed);
  const straw = (x: number, y: number, dim: number): number[] => { const v = Math.abs(y - D / 2) + hash(fl(x / 2), 1, seed) * 4 + noise(x / 9, 2, seed) * 4, k = v % 11, c = at(roof, cl(0.72 - dim + (hash(fl(x), fl(v / 4), seed) - 0.5) * 0.34 - (k > 8.6 ? 0.26 : 0))); return snow && noise(x / 8, y / 6, seed) > 0.32 ? at(P.plaster, cl(0.95 - dim * 0.6)) : c; };
  const up = (y: number): number => eaves + (high - eaves) * (1 - Math.abs(y - D / 2) / (D / 2 + 3));
  const bx = fl(W * 0.42), bw = 30, bd = Math.max(20, fl(D * 0.7)), by = fl((D - bd) / 2);
  if (open) {
    // Seen with the near side lifted off: the far end closed with straw, trodden earth, and a bed of straw with a blanket.
    for (let y = 0; y < D; y += 0.5) for (let x = 0; x < W; x += 0.5) { const [X, Y] = to(x, y, 0); s.px(fl(X), fl(Y), at(P.soil, cl(0.56 + (noise(x / 6, y / 6, seed + 2) - 0.5) * 0.3))); }
    for (let y = 0; y <= D; y += 0.5) for (let z = 0; z < up(y); z++) { const [X, Y] = to(W, y, z); s.px(fl(X), fl(Y), straw(z, y, 0.36)); }
  }
  for (let y = -3; y < D / 2; y += 0.4) for (let x = -over; x < W + over; x += 0.7) { const [X, Y] = to(x, y, up(y)); s.px(fl(X), fl(Y), straw(x, y, 0.3)); }
  // The open end: dark inside, with a bed of straw to be seen, and the sticks that carry it all.
  if (!open) for (let y = 0; y <= D; y += 0.5) for (let z = 0; z < up(y) - 2; z++) { const [X, Y] = to(0, y, z); s.px(fl(X), fl(Y), z < 7 && y > D * 0.2 && y < D * 0.8 ? at(P.hay, cl(0.42 + (hash(fl(y), z, seed) - 0.5) * 0.4)) : at(P.wood, 0.05)); }
  const slope = (hide: (x: number) => boolean): void => { for (let y = D / 2; y < D + 3; y += 0.4) for (let x = -over; x < W + over; x += 0.7) { if (hide(x) && y > D * 0.62) continue; const [X, Y] = to(x, y, up(y)); s.px(fl(X), fl(Y), straw(x, y, 0.02)); s.px(fl(X), fl(Y) + 1, straw(x, y, 0.08)); } };
  if (open) {
    for (let y = 0; y < bd; y += 0.5) for (let x = -3; x < bw + 3; x += 0.5) for (const z of [0, 2, 4]) { if (noise(x / 3, y / 3, seed + z) < 0.24 && (x < 2 || y < 2 || x > bw - 2 || y > bd - 2)) continue; const [X, Y] = to(bx + x, by + y, z); s.px(fl(X), fl(Y), at(P.hay, cl(0.5 + z * 0.06 + (hash(fl(x), fl(y / 3), seed) - 0.5) * 0.4))); }
    slab(s, to, bx, by + fl(bd * 0.34), 4, bw, fl(bd * 0.6), 5, P.wood); slab(s, to, bx + 4, by + 2, 4, 22, 9, 5, P.hay);
  } else {
    // Woven panels around the entrance and a lintel under the peak.
    const left = fl(D / 2) - 11, right = left + 22;
    for (let y = 0; y < D; y += 0.5) for (let z = 0; z < up(y); z++) {
      if (y > left && y < right && z < 42) continue;
      const [x0, y0] = to(0, y, z);
      s.px(fl(x0), fl(y0), at(roof, cl(0.46 - (z % 5 === 0 ? 0.2 : 0) + (hash(fl(y / 3), z, seed) - 0.5) * 0.24)));
    }
    for (const y of [left, right]) pole(s, to, [0, y, 0], [0, y, 44], 3, P.wood, 0.18);
    pole(s, to, [0, left - 2, 42], [0, right + 3, 42], 4);
    for (let y = left; y <= right; y += 0.5) for (let z = 33 + Math.abs(0.5 * (y - D / 2)); z <= 42; z++) {
      const [x0, y0] = to(-1, y, z);
      s.px(fl(x0), fl(y0), at(cloth, cl(0.56 + Math.sin(y) * 0.18)));
    }
    // Wattle wall, lashed supports, and a shutter under the eaves.
    for (let x = 0; x < W; x++) for (let z = 0; z <= eaves + 6; z++) {
      const [x0, y0] = to(x, D, z);
      s.px(fl(x0), fl(y0), at(P.wood, cl(0.48 - (z % 4 === 0 ? 0.19 : 0) + hash(fl(x / 5), z, seed) * 0.2)));
    }
    for (const x of [0, W * 0.4, W * 0.75, W - 3]) pole(s, to, [x, D, 0], [x, D, eaves + 3], 4);
    if (eaves >= 16) for (let i = 0; i < 18; i++) pole(s, to, [W * 0.5 + i, D, 6], [W * 0.5 + i, D, eaves - 3], 1, cloth, i % 5 ? 0.24 : 0.47);
    slope(() => false);
  }
  for (const y of [-2, D + 2]) pole(s, to, [-over, D / 2, high + 7], [-over, y, eaves], 4);
  pole(s, to, [-over - 5, D / 2, high + 2], [W + over + 4, D / 2, high + 2], 4);
  for (const x of [W * 0.3, W * 0.66]) { pole(s, to, [x, D / 2, high + 4], [x, D + 2, eaves], 2, P.wood, 0.1); }
  // A ring of stones, and a small fire while there is wood for one.
  const [X, Y] = to(W * 0.36, D + 24, 0); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; s.ball(X + Math.cos(a) * 11, Y + Math.sin(a) * 6, 3.4, 2.8, P.stone, 0.8); }
  s.ball(X, Y, 6, 3, P.wood, 0.12); if (lit) for (let i = -1; i < 2; i++) for (let j = 0; j < 9 - Math.abs(i) * 3; j++) s.rect(fl(X) + i * 3 - (j > 5 ? 0 : 1), fl(Y) - j, j > 5 ? 1 : 3, 1, j < 3 ? P.gold[4]! : P.red[3]!);
  if (lit) s.light(fl(X) - 6, fl(Y) - 8, 12, 10, '#ffb050');
  return { sprite: s.outline(0.4), base: to(W / 2, D / 2, 0), solid: { W, D, tall: eaves, ridge: high - eaves, over }, wall: { from: to(0, D, 0), to: to(W, D, 0) }, door: to(0, D / 2, 0), smoke: [X, Y - 10], plan: { W, D, taken: [[bx, by, bw, bd]], end: true },
    bed: to(bx + bw / 2, by + bd * 0.4, 9).map(Math.round) as [number, number], floor: [to(W * 0.24, D * 0.6, 0), to(W * 0.2, D * 0.86, 0)].map(p => p.map(Math.round) as [number, number]) };
}

/** Pegs and a string around a plot nobody has dug yet: `i` counts across and `j` down. */
export function pegged(i: number, j: number): Sprite {
  const s = new Sprite(56, 64), y = j === 0 ? 34 : 60, peg = (x: number): void => { s.rect(x, y - 12, 3, 13, P.wood[3]!); s.rect(x, y - 12, 1, 13, P.wood[5]!); s.rect(x, y - 13, 3, 2, P.red[3]!); };
  for (let k = 0; k < 48; k++) {
    const sag = Math.round(Math.sin(((i + 2) * 48 + k) / 240 * Math.PI) * 5);
    s.px(4 + k, y - 10 + sag, P.hay[4]!); s.px(4 + k, y - 9 + sag, P.wood[3]!);
  }
  if (i === -2) peg(4); if (i === 2) peg(49);
  return s;
}

const CLOTH: Record<AreaUse, Ramp> = { square: P.gold, homes: P.red, works: P.stone, farms: P.hay };
/** What marks the edge of ground that is set aside: a tall post with a coloured cloth at the corners, a low peg between. */
export function post(use: AreaUse, tall: boolean): Sprite {
  const s = new Sprite(26, tall ? 50 : 16), foot = s.h - 2, high = tall ? 44 : 11;
  for (let j = 0; j < 4; j++) for (let z = 0; z < high; z++) s.px(4 + j, foot - z, at(P.wood, cl(0.88 - j * 0.17 + (hash(fl(z / 6), j, 7) - 0.5) * 0.14)));
  if (tall) for (let x = 0; x < 17; x++) { const drop = fl(Math.sin(x / 4) * 1.6), deep = 12 - (x > 12 ? (x - 12) * 1.4 : 0); for (let y = 0; y < deep; y++) s.px(8 + x, foot - high + 3 + y + drop, at(CLOTH[use], cl(0.84 - y * 0.03 - (Math.sin(x / 4) + 1) * 0.1))); }
  else s.rect(4, foot - high, 4, 3, CLOTH[use][3] ?? CLOTH[use][2]!);
  return s.outline(0.4);
}
