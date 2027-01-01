import type * as T from 'three';
import { Art, dark, group, gold, linen, pi, split, timber, wood, type Vec } from './art';
import { blossom } from './growing';
import { leaf } from './leaves';
import { posy } from './keepsakes';
import { dye } from './textiles';
import type { Plan } from './plan';

import { plate, mug, bottle } from './ceramics';
export { plate, mug };

export function dining(a: Art, p: Plan, w: number, d: number, r: () => number) {
  const color = dye(p);
  a.surface('canvas', p.hut ? '#dcaf68' : color, 0, 0.921, 0, w * 0.391, 0.019, d + 0.019);
  for (const side of [-1, 1]) {
    a.box(linen, side * w * 0.124, 0.932, 0, 0.036, 0.011, d + 0.025);
    a.surface('canvas', color, 0, 0.847, side * d * 0.503, w * 0.39, 0.163, 0.03);
    a.box('#e8b34c', 0, 0.811, side * (d * 0.504 + 0.016), w * 0.379, 0.027, 0.012);
  }
  const inn = p.kind === 'inn';
  const x = inn ? 0 : -w * 0.339,
    z = inn ? 0 : d * 0.306;
  posy(a, x, inn ? 0.931 : 0.911, z, 0.883, inn ? '#ba5330' : '#c27245', r() > 0.52 ? '#ee4250' : '#ffc345');
  if (inn) {
    const positions = d > 1.74 ? [-0.466, 0.466] : [0];
    for (const side of [-1, 1])
      for (const dz of positions) {
        const u = w * 0.294 * side;
        plate(a, u, 0.925, dz, 0.93);
        mug(a, u - 0.041, 0.919, dz - side * 0.265, color, 0.83);
        a.box('#8d8c78', u, 0.927, dz + side * 0.199, 0.193, 0.011, 0.025);
        a.lump('#b1bbc2', u - side * 0.129, 0.937, dz + side * 0.199, 0.084, 0.029, 0.068, 0, 0);
      }
    if (positions.length < 2) {
      // Leave the centre of a small table free of the place settings.
      mug(a, 0, 0.939, d * 0.338, '#d99a49', 0.91);
    }
  } else if (!p.hut) {
    mug(a, w * 0.308, 0.913, d * 0.269, '#357777', 0.927);
  }
}

/** Fixtures sit on the edges of the preparation surface. Its centre is
 * reserved for the recipe currently being worked on. */
export function tools(a: Art, k: string, w: number, d: number) {
  const x = w * 0.393,
    y = 0.948,
    z = 0.152;
  const color = k === 'healer' ? '#458980' : k === 'inn' ? '#a93724' : '#926640';
  for (const side of [-1, 1]) {
    a.box(color, w * 0.291 * side, y, 0, 0.024, 0.014, d + 0.018);
    a.box('#c88849', w * 0.269 * side, y, 0, 0.012, 0.014, d + 0.018);
  }
  if (k === 'healer') {
    const pot = -x + 0.064;
    a.cyl('#7d786c', pot, 1.019, z, 0.154, 0.117, 0.195, 10);
    a.ring('#c3c6ae', pot, 1.124, z, 0.16, 0.034, 10);
    a.ring('#61594c', pot, 1.143, z, 0.126, 0.011, 10);
    a.beam('#d7d2c5', [pot, 1.139, z], [pot - 0.135, 1.397, z - 0.02], 0.049, 0.036, 7);
    const start: Vec = [x, 1.131, -0.118];
    a.cyl('#b9613e', x, 1.035, -0.118, 0.119, 0.087, 0.238, 9);
    a.ring(gold, x, 1.135, -0.118, 0.131, 0.046, 10);
    for (let i = 0; i < 9; i++)
      leaf(a, start, 0.211, 0.091, i * 2.4, 0.159 + i * 0.027, i % 2 ? '#71ab49' : '#346846');
    blossom(a, [x, 1.51, -0.118], '#feec7b', 0.149);
    for (let i = 0; i < 2; i++)
      a.cyl(linen, x - 0.061 + i * 0.103, 1.012, 0.218, 0.073, 0.076, 0.251, 9, [0, 0, pi / 2]);
  } else if (k === 'bakery') {
    a.cyl('#378780', x - 0.046, 1.026, z, 0.177, 0.102, 0.184, 12);
    a.ring('#ffe5b7', x - 0.046, 1.123, z, 0.187, 0.026, 12);
    a.ring('#245f5a', x - 0.046, 1.136, z, 0.152, 0.009, 12);
    a.beam(wood, [x - 0.08, 1.123, z], [x + 0.068, 1.37, z - 0.021], 0.017, 0.023, 6);
    a.lump(split, x + 0.086, 1.362, z - 0.028, 0.076, 0.124, 0.029, [0, 0, -0.513], 1);
    a.cyl(timber, -x, 0.992, 0, 0.031, 0.03, 0.785, 8, [pi / 2, 0, 0]);
    a.cyl('#d89c54', -x, 0.994, 0, 0.079, 0.077, 0.493, 10, [pi / 2, 0, 0]);
  } else if (k === 'inn') {
    for (let j = 0; j < 3; j++) plate(a, x - 0.012, 0.919 + j * 0.062, 0.16, 0.757);
    mug(a, -x + 0.027, 0.917, 0.171, color, 0.93);
    bottle(a, -x + 0.031, 0.912, -0.094, '#236456', 1.208);
  }
}

/** Brass-bound cabinet with shallow drawers. The sellable items above the
 * trim are exclusively the result of laidOut() in goods.ts. */
export function cabinet(a: Art, p: Plan, w: number, d: number) {
  const dyeColor = dye(p);
  const n = Math.max(1, Math.ceil((w - 0.151) / 1.061));
  const step = (w - 0.188) / n;
  a.plank(timber, 0, 0.177, 0, w, 0.312, d - 0.016);
  for (let j = 0; j < n; j++) {
    const x = (j + 0.5 - n / 2) * step;
    a.plank(j % 2 ? '#aa6435' : '#b9723e', x, 0.166, d * 0.483, step - 0.038, 0.213, 0.077);
    a.box('#684128', x, 0.167, d * 0.588, 0.177, 0.089, 0.028);
    a.lump(gold, x, 0.163, d * 0.631, 0.079, 0.081, 0.057, 0, 1);
    for (let k = 0; k < 4; k++)
      a.plank(
        j % 2 ? '#764327' : '#80482b',
        x + (step * (k - 1.5)) / 4,
        1.043,
        -d * 0.499,
        step * 0.246,
        1.737,
        0.032
      );
    a.plank(timber, x - step * 0.5, 1.102, -d * 0.452, 0.067, 1.694, 0.082);
  }
  for (const s of [-1, 1]) a.plank(wood, s * (w * 0.5 - 0.061), 1.157, 0, 0.126, 2.214, d);
  for (let j = 0; j < 3; j++) {
    const h = 0.333 + j * 0.688;
    a.plank(dyeColor, 0, h, d * 0.49, w, 0.081, 0.051);
    a.box('#ffbd5c', 0, h + 0.032, d * 0.56, w, 0.022, 0.021);
    for (const s of [-1, 1]) {
      a.box('#cf8d48', s * (w * 0.5 - 0.061), h, d * 0.5, 0.157, 0.132, 0.102);
      a.lump(gold, s * (w * 0.5 - 0.061), h, d * 0.618, 0.068, 0.068, 0.071, 0, 0);
    }
  }
  a.plank(split, 0, 2.208, -d * 0.43, w, 0.141, 0.112);
  for (let j = -1; j <= 1; j++) a.box(gold, j * 0.11, 2.215, -d * 0.282, 0.061, 0.061, 0.029, [0, 0, pi / 4]);
}

/** A working clock face. Simulation hours set the hands even on a rewind.
 * The pendulum uses the same animation clock as the sails and fire. */
export function longcase(g: T.Group, w: number, d: number) {
  const a = new Art(),
    z = d / 2;
  a.plank(wood, 0, 0.918, 0, w, 1.796, d);
  a.plank(dark, 0, 0.692, z, w * 0.755, 0.976, 0.039);
  a.surface('glass', '#4d5250', 0, 0.698, z + 0.024, w * 0.66, 0.874, 0.024);
  for (const s of [-1, 1]) {
    a.plank(split, s * w * 0.442, 0.631, z, 0.077, 1.178, 0.11);
    for (const y of [0.228, 1.072]) a.box('#e9ad54', s * w * 0.44, y, z + 0.015, 0.094, 0.041, 0.122);
  }
  a.plank(timber, 0, 0.099, 0, w + 0.098, 0.179, d + 0.119);
  a.plank(timber, 0, 1.462, 0, w + 0.118, 0.773, d + 0.094);
  for (const y of [1.106, 1.808]) a.plank(split, 0, y, 0, w + 0.17, 0.078, d + 0.119);
  a.plank(wood, 0, 1.897, 0, w + 0.063, 0.113, d);
  const face = group(g, 0, 1.463, z + 0.061);
  a.mesh(g);
  a.cyl(gold, 0, 0, 0.012, 0.291, 0.291, 0.067, 24, [pi / 2, 0, 0]);
  a.cyl(linen, 0, 0, 0.046, 0.258, 0.258, 0.025, 24, [pi / 2, 0, 0]);
  for (let i = 0; i < 12; i++) {
    const t = (i * pi) / 6;
    a.box(
      dark,
      0.218 * Math.sin(t),
      0.218 * Math.cos(t),
      0.065,
      i % 3 ? 0.018 : 0.034,
      i % 3 ? 0.045 : 0.062,
      0.016,
      [0, 0, -t]
    );
  }
  a.orb(gold, 0, 0, 0.123, 0.055);
  a.mesh(face);
  const pendulum = group(g, 0, 1.092, z + 0.063);
  a.box(gold, 0, -0.333, 0, 0.026, 0.654, 0.033);
  a.cyl('#ed9c3a', 0, -0.646, 0, 0.112, 0.105, 0.042, 14, [pi / 2, 0, 0]);
  a.cyl('#ffda76', 0, -0.646, 0.027, 0.081, 0.074, 0.018, 14, [pi / 2, 0, 0]);
  a.mesh(pendulum);
  const hand = (length: number, width: number, depth: number) => {
    const o = group(face, 0, 0, depth);
    a.box('#193f43', 0, length * 0.42, 0, width, length, 0.021);
    a.box('#193f43', 0, length * 0.818, 0, width * 1.39, width * 1.39, 0.024, [0, 0, pi * 0.25]);
    a.mesh(o);
    return o;
  };
  const short = hand(0.15, 0.039, 0.084),
    long = hand(0.213, 0.02, 0.104);
  return (hour: number, t: number) => {
    short.rotation.z = (-hour * pi) / 6;
    long.rotation.z = -hour * 2 * pi;
    pendulum.rotation.z = 0.136 * Math.sin(t * pi);
  };
}
