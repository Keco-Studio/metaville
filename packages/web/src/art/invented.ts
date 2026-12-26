import type { Look } from '@metaville/shared';
import { P, Sprite, at, cl, fl, foliage, hash, rgb, tones, type Ramp } from './pixels';

// Pictures for what the world mind invents: a few shapes, in any two colours.

/** A creature, the same size as the ones drawn by hand. `frame` is 0 or 1, for a hop. */
export function inventedCreature({ shape, colour, accent }: Look, frame: number): Sprite {
  const s = new Sprite(36, 38), a = tones(colour), b = tones(accent), up = frame % 2;
  const feet = (x1: number, x2: number): void => { s.ball(x1, 34 - up, 3.2, 2.6, b, 0.5); s.ball(x2, 33 + up, 3.2, 2.6, b, 0.45); };
  const face = (x: number, y: number, wide: number): void => {
    for (const e of [x - wide, x + wide - 4]) { s.rect(e, y, 4, 6, '#33233f'); s.rect(e, y, 2, 2, '#fffaf0'); s.px(e + 2, y + 4, rgb('#9a7a5a')); }
    s.rect(x - 1, y + 6, 2, 1, '#8a4a4a'); s.rect(x - wide - 2, y + 6, 3, 2, '#f2a08a'); s.rect(x + wide - 1, y + 6, 3, 2, '#f2a08a');
  };
  switch (shape) {
    case 'long':
      feet(8, 28); s.ball(20, 26, 14, 7.5, a, 0.7); s.ball(22, 29, 9, 3.6, b, 0.8);
      for (let i = 0; i < 9; i++) s.rect(30 + fl(i / 3), 24 - i - up, 3, 2, a[i % 3 ? 3 : 1]);
      for (let i = 0; i < 4; i++) s.ball(17 + i * 4, 19, 2, 2.4, b, 0.7);
      s.ball(10, 20, 8.5, 8, a, 0.78); face(10, 17, 6); break;
    case 'tall':
      feet(14, 22); s.ball(18, 25, 8, 9, a, 0.68); s.ball(18, 27, 5, 5.5, b, 0.85); s.ball(18, 13, 9, 8.5, a, 0.76);
      for (const x of [10, 24]) for (let j = 0; j < 8; j++) s.rect(x + (x < 18 ? -fl(j / 4) : fl(j / 4)), 8 - j + up, 2, 1, b[j > 5 ? 5 : 3]);
      face(18, 11, 7); break;
    case 'winged':
      feet(13, 23);
      for (const n of [-1, 1]) for (let j = 0; j < 12; j++) for (let i = 0; i < 9 - Math.abs(j - 4); i++) s.px(18 + n * (9 + i), (up ? 12 : 17) + j + (up ? -i / 2 : i / 3), at(b, cl(0.8 - i * 0.05 - j * 0.03)));
      s.ball(18, 22, 10.5, 10.5, a, 0.72); s.ball(18, 27, 6, 4.5, P.plaster, 0.85); s.ball(18, 9, 2, 3.5, b, 0.8); face(18, 17, 7); break;
    default:
      feet(12, 24); s.ball(18, 21, 13.5, 12.5, a, 0.72); s.ball(18, 27, 8, 5, b, 0.85);
      for (const x of [9, 27]) s.ball(x, 9 + up, 4, 4.5, a, 0.68);
      for (let i = 0; i < 5; i++) s.ball(12 + i * 3, 12 + (i % 2) * 2, 1.4, 1.4, b, 0.7);
      face(18, 19, 8);
  }
  return s.outline(0.38);
}

/** A plant or stone to gather from. `full` runs from picked bare at 0 to plenty at 2. */
export function inventedPlant({ shape, colour, accent }: Look, full: number): Sprite {
  const s = new Sprite(44, 44), a = tones(colour), b = tones(accent), n = full <= 0 ? 0 : full === 1 ? 3 : 6;
  const spread = (i: number): [number, number] => [9 + ((i * 11) % 27) + hash(i, 1, 9) * 3, 40 - (i % 3) * 4];
  switch (shape) {
    case 'stalk':
      for (let i = 0; i < 7; i++) { const [x, y] = [7 + i * 5, 41 - (i % 2) * 3], tall = 15 + hash(i, 2, 4) * 13; for (let j = 0; j < tall; j++) s.rect(x + fl(Math.sin(j / 7 + i) * 1.5), y - j, 2, 1, P.leaf[j < 4 ? 1 : j % 5 ? 3 : 4]); if (i < n + 1 && n) { s.ball(x + 1, y - tall, 3.4, 4.2, a, 0.72); s.px(x, y - fl(tall) - 2, b[5]); s.rect(x, y - fl(tall) + 2, 3, 1, b[3]); } }
      break;
    case 'mushroom':
      for (let i = 0; i < 6; i++) {
        const [x, y] = spread(i), big = 4.5 + hash(i, 3, 2) * 3;
        if (i >= n) { s.rect(x - 1, y - 2, 3, 3, P.plaster[1]); s.rect(x - 1, y - 3, 3, 1, P.plaster[3]); continue; }
        s.rect(x - 1, y - 9, 4, 10, P.plaster[3]); s.rect(x + 2, y - 9, 1, 10, P.plaster[1]);
        s.ball(x + 1, y - 10, big + 1.5, big * 0.85, a, 0.74); s.rect(x - big, y - 8, big * 2 + 2, 2, a[1]);
        for (const [dx, dy] of [[-2, -12], [2, -11], [0, -9]] as const) s.rect(x + dx, y + dy, 2, 1, b[4]);
      }
      break;
    case 'crystal':
      for (let i = 0; i < 6; i++) {
        const [x, y] = spread(i), tall = i < n ? 13 + hash(i, 4, 1) * 14 : 4, half = 3.5, r: Ramp = i % 2 ? b : a;
        for (let j = 0; j < tall; j++) { const w = Math.min(half, (tall - j) * 0.7); for (let k = -w; k < w; k++) s.px(x + k, y - j, at(r, cl((k < -0.5 ? 0.86 : k < 1.5 ? 0.62 : 0.34) - j * 0.004))); }
      }
      break;
    default:
      foliage(s, [[11, 33, 8], [32, 33, 8], [21, 34, 9], [15, 25, 8], [28, 25, 8], [21, 22, 8]], a, 21, 4.5);
      for (let i = 0; i < n * 3; i++) { const x = fl(6 + hash(i, 1, 21) * 30), y = fl(17 + hash(i, 2, 21) * 20); if (s.on(x, y) && s.on(x + 2, y + 2)) { s.rect(x, y, 3, 3, b[3]); s.px(x, y, b[5]); s.px(x + 2, y + 2, b[1]); } }
  }
  return s.outline(0.42);
}
