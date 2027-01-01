import { bank, benches, local, pathDistance, seeded, sites } from './landmarks';
import { Trails } from './navigation';

/** Locations are shared by the modeller, walkers and saved-game replay.
 * The order matters to the gardens and to the shadows cast from the bridge. */
export const cottages: [
  number,
  number,
  number,
  number,
  number,
  'inn' | 'bakery' | 'home',
  number,
  'blues' | 'reds' | 'honey',
][] = [
  [sites.inn.x, sites.inn.z, 0.049, 6.08, 4.34, 'inn', 15, 'blues'],
  [sites.bakery.x, sites.bakery.z, 0.295, 5.14, 3.79, 'bakery', 84, 'reds'],
  [14.154, 5.83, -0.52, 4.14, 3.64, 'home', 45, 'honey'],
  [15.68, -10.9, -0.55, 4.61, 3.84, 'home', 88, 'reds'],
  [-15.63, 9.5, 0.807, 4.95, 3.56, 'home', 116, 'blues'],
  [-5.9, -15.55, 0.576, 4.15, 3.46, 'home', 18, 'honey'],
  [12.57, 16.32, 0.22, 4.29, 4.11, 'home', 892, 'blues'],
];
export const trees: [
  number,
  number,
  number,
  'green' | 'cool' | 'amber' | 'lime',
  ('oak' | 'fir' | 'poplar')?,
  boolean?,
][] = [
  [15.75, -3.71, 4.1, 'green', 'oak', true],
  [18.7, -6.6, 4.45, 'cool', 'oak', true],
  [13.74, -5.87, 3.24, 'green', 'oak', true],
  [-15.84, -3.87, 5.3, 'cool'],
  [-18.5, -2, 6.27, 'green'],
  [-17, 0.29, 4.51, 'lime'],
  [-14.32, 3.16, 4.91, 'amber'],
  [-13.67, 6.17, 3.08, 'green', 'poplar'],
  [-13.23, 8.16, 4.13, 'cool'],
  [-12.55, 9.81, 2.86, 'lime'],
  [-11.69, -10.73, 6.39, 'cool', 'fir'],
  [-8.06, -10.87, 6.99, 'green', 'poplar'],
  [-15.6, -8.56, 5.97, 'green'],
  [-5.08, -11.95, 4.9, 'lime'],
  [-3.86, -10.42, 4.7, 'cool', 'poplar'],
  [-3.56, -5.33, 3.14, 'green', 'poplar'],
  [4.07, -8.25, 4.2, 'amber'],
  [4.03, -10.32, 5.61, 'cool', 'poplar'],
  [4.29, -6.13, 3.14, 'green', 'poplar'],
  [11.66, -9.39, 5.62, 'cool', 'fir'],
  [12.14, -7.88, 4.07, 'lime'],
  [16.87, 1.7, 4.99, 'green'],
  [9.62, 6.46, 3.23, 'green'],
  [15.31, 9.54, 5.11, 'cool', 'poplar'],
  [9.25, 12.16, 4.69, 'amber'],
  [-8.81, 15.77, 4.54, 'green'],
  [-4.69, 15.49, 3.83, 'lime'],
  [0.25, 14.41, 3.1, 'cool', 'poplar'],
  [-12.86, -13.44, 5.19, 'lime'],
  [-3.25, -14.88, 5.72, 'green'],
  [-0.61, -13.77, 6.77, 'cool', 'fir'],
  [2.85, -13.5, 5.29, 'green'],
  [6, -14.77, 6.65, 'green', 'fir'],
  [18, -10.4, 6.48, 'cool', 'poplar'],
  [14.1, 12.53, 5.42, 'lime'],
  [-17.3, 3.281, 5.51, 'lime'],
  [-12.7, -0.25, 3.14, 'cool', 'poplar'],
];
export const fences: [[number, number], [number, number], number, boolean?][] = [
  [[-7.75, -4.63], [-7.75, -8.96], 3, true],
  [[-7.75, -8.96], [-3.32, -8.96], 3, true],
  [[-7.75, -4.63], [-6.21, -4.63], 1, true],
  [[-4.49, -4.63], [-3.55, -4.63], 1, true],
  [[-15.02, -2.1], [-12.41, -2.1], 2],
  [[-14.75, 0.62], [-10.75, 0.62], 3],
  [[11.89, -5.04], [13.45, -4.282], 2],
  [[5.22, -5.4], [5.76, -3.68], 2],
  [[-8.21, 8.52], [-4.71, 7.008], 3],
  [[-4.71, 7.008], [-3.76, 7.2], 1],
  [[-1.98, 7.4], [0.047, 7.81], 2],
  [[10.76, 6.37], [9.69, 7.94], 2],
];
export const wheat: [number, number, number, number, boolean][] = [
  [sites.field.x, sites.field.z, 3.79, 4.01, true],
  [-13.49, -5.39, 2.34, 6.47, false],
  [-16.93, -10.57, 4.68, 4.06, false],
];
export const lamps = [
  [-3.5, 2.06, 0],
  [5.94, -3.463, 0.21],
  [14.093, -0.81, 2.15],
  [-7.25, -2.632, -0.85],
  [5.697, 3.392, -0.94],
  [-0.88, -4.856, 0.02],
];

function layOut() {
  const p = new Trails();
  for (const [x, z, yaw, w, d, kind] of cottages) {
    p.rect(x, z, w + 0.31, d + 0.38, yaw);
    if (kind === 'bakery') {
      const shelf = local(x, z, yaw, -1.55, d * 0.5 + 0.46);
      p.rect(shelf.x, shelf.z, 1.91, 0.78, yaw);
    }
  }
  p.circle(sites.mill.x, sites.mill.z, 2.12);
  p.rect(sites.market.x, sites.market.z, 4.38, 2.55, -0.137);
  p.circle(sites.well.x, sites.well.z, 1.135);
  p.circle(benches.mill.x, benches.mill.z, 0.502);
  const oven = local(sites.bakery.x, sites.bakery.z, 0.295, 1.74, 2.41);
  p.rect(oven.x, oven.z, 1.587, 1.082, 0.295);
  for (const [x, z, size] of trees) p.circle(x, z, size * 0.043 + 0.155);
  for (const [x, z, w, d] of wheat) p.rect(x, z, w, d);
  for (const [[x, z], [endX, endZ], n] of fences) {
    const w = (endX - x) / n,
      d = (endZ - z) / n;
    p.rect((x + endX) / 2, (z + endZ) / 2, Math.hypot(w, d) * n + 0.1, 0.157, -Math.atan2(d, w));
  }
  p.rect(-4.61, 9.49, 4.74, 3.45);
  for (const [x, z] of lamps) p.circle(x, z, 0.14);
  return p;
}

// Scatter the larger plants first. Small plants only need their colours and
// dimensions on the client, but the same stones and bushes block either path.
export function meadow() {
  const paths = layOut();
  const r = seeded(1842);
  const tufts: {
    x: number;
    z: number;
    size: number;
    shrub: boolean;
    colour: number;
    spin: number;
    leaves: number[][];
  }[] = [];
  for (let i = 0; i < 610; i++) {
    const x = r() * 42 - 21,
      z = r() * 30 - 14.9;
    if (pathDistance(x, z) < 0.46 || !paths.clear(x, z, 0.63) || bank(x, z) < 0.93 || Math.hypot(x, z) < 6.45)
      continue;
    const size = 0.49 + r() ** 2 * 0.82,
      shrub = r() < 0.71,
      colour = Math.floor(r() * (shrub ? 4 : 3)),
      spin = r();
    const leaves = shrub ? Array.from({ length: 3 }, () => [r(), r(), r(), r(), r()]) : [];
    tufts.push({ x, z, size, shrub, colour, spin, leaves });
    if (size > 0.8) paths.circle(x, z, 0.353 * size);
  }
  paths.prepare();
  return { paths, tufts, random: r };
}
