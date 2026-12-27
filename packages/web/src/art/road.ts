import { P, Sprite, at, cells, cl, hash } from './pixels';

const W = 48, H = 32, RIM = 5;
/** One tile of paving: fitted stones, with a rough edge toward the sides that have no more of it (up, right, down, left). Worn through, half of them are gone and the earth shows. */
export function paving(seed: number, open: readonly boolean[], worn = false): Sprite {
  const s = new Sprite(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const edge = Math.min(open[0] ? y : 99, open[1] ? W - 1 - x : 99, open[2] ? H - 1 - y : 99, open[3] ? x : 99), c = cells(x, y, 13, seed, 9);
    // The outermost stones are missing here and there, and grass comes in between.
    if (edge < RIM && (c.id < 0.45 || edge < c.id * RIM)) continue;
    if (worn && c.id > 0.42) { s.px(x, y, at(P.soil, 0.5 + (hash(x >> 1, y >> 1, seed) - 0.5) * 0.3)); continue; }
    if (c.edge < 1.1) { s.px(x, y, at(P.stone, 0.42)); continue; }
    s.px(x, y, at(P.stone, cl(0.68 - (c.dx + c.dy) * 0.12 + (c.id - 0.5) * 0.14)));
  }
  return s;
}
/** One tile where a road is to come: the turf taken off, and a peg at every other one. */
export function roadbed(seed: number, open: readonly boolean[], peg: boolean): Sprite {
  const s = new Sprite(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const edge = Math.min(open[0] ? y : 99, open[1] ? W - 1 - x : 99, open[2] ? H - 1 - y : 99, open[3] ? x : 99), n = hash(x >> 1, y >> 1, seed);
    if (edge < 4 + n * 7) continue;
    s.px(x, y, at(P.soil, cl(0.62 + (n - 0.5) * 0.3)));
  }
  if (peg) { s.rect(22, 9, 4, 14, P.wood[2]!); s.rect(22, 9, 2, 13, P.wood[4]!); s.rect(21, 7, 6, 3, P.wood[5]!); }
  return s;
}
