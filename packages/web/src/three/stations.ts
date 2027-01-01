import { lathe, stroke, cos, sin, type Knot } from './sculpt';
import { swatch } from './paint';
import { rosette } from './joinery';
import * as T from 'three';
import { Art, contact, dark, gold, group, pi, seeded, split, tau, timber, tint, wood, type Vec } from './art';

export function millstone(g: T.Group, handles: number[]) {
  const r = seeded(732);
  const a = new Art();
  for (let j of [-1, 1]) {
    for (let i of [-1, 1]) a.plank(timber, 0.281 * i, 0.149, 0.281 * j, 0.14, 0.695, 0.14);
    a.plank(wood, 0, 0.314, j * 0.279, 0.738, 0.13, 0.15);
  }
  for (const sign of [-1, 1]) {
    a.plank(split, 0.279 * sign, 0.189, 0, 0.099, 0.071, 0.611);
    for (const j of [-1, 1]) a.orb('#343a34', 0.284 * sign, 0.311, 0.36 * j, 0.054);
  }
  lathe(
    a,
    wood,
    [
      [0.353, 0.417],
      [0.362, 0.443],
      [0.421, 0.476],
      [0.448, 0.478],
      [0.472, 0.463],
    ],
    32
  );
  a.ring('#774628', 0, 0.418, 0, 0.481, 0.022, 32);
  lathe(
    a,
    '#b4a484',
    [
      [0.456, 0.431],
      [0.47, 0.465],
      [0.5, 0.472],
      [0.608, 0.469],
      [0.623, 0.446],
      [0.625, 0.01],
    ],
    40
  );
  a.ring('#595449', 0, 0.623, 0, 0.451, 0.038, 36);
  a.ring('#50514c', 0, 0.494, 0, 0.477, 0.036, 36);
  a.mesh(g);
  const wheel = group(g);
  // Open eye and radial dressing of the running stone.
  lathe(
    a,
    '#c7b899',
    [
      [0.641, 0.071],
      [0.638, 0.439],
      [0.657, 0.464],
      [0.719, 0.479],
      [0.765, 0.476],
      [0.797, 0.46],
      [0.805, 0.427],
      [0.806, 0.154],
      [0.793, 0.116],
      [0.715, 0.097],
    ],
    48,
    (p, t, v, j) => {
      const mottling = Math.sin(t * 31.294 + v * 51.793);
      p[4] = 0.98 + 0.089 * mottling;
      if (j >= 8) p[4] *= j === 8 ? 0.766 : 0.433;
    }
  );
  a.ring('#645543', 0, 0.717, 0, 0.483, 0.056, 40);
  a.ring('#b88745', 0, 0.746, 0, 0.486, 0.015, 40);
  a.ring('#704326', 0, 0.762, 0, 0.104, 0.038, 26);
  for (let i = 0; i < 16; i++) {
    const t = (i * tau) / 16;
    a.orb('#d3ae65', 0.481 * sin(t), 0.715, 0.481 * cos(t), 0.023, 0.023, 0.015, t);
    for (let j = 0; j < 3; j++) {
      const u = t + j * 0.118;
      a.beam(
        j ? '#ad9f82' : '#81755c',
        [sin(u + 0.203) * (j ? 0.202 : 0.138), 0.806, cos(u + 0.203) * (j ? 0.202 : 0.138)],
        [sin(u) * 0.441, 0.805, cos(u) * 0.441],
        j ? 0.003 : 0.008,
        j ? 0.002 : 0.005,
        5
      );
    }
  }
  a.mesh(wheel);
  const kernels = group(wheel);
  for (let j = 0; j < 34; j++) {
    const t = tau * r(),
      u = r() ** 2 * 0.319 + 0.033;
    a.orb(
      j % 3 ? '#e9a327' : '#ffde88',
      sin(t) * u,
      0.823 - Math.max(0, 0.151 - u) * 0.217,
      cos(t) * u,
      0.035,
      0.038,
      0.063,
      1.21 * t
    );
  }
  a.mesh(kernels);
  // A pair of short handles lets two villagers work the same stone. The
  // arms follow these pivots directly as the upper stone swings back and forth.
  const knobs = handles.map((angle) => {
    const x = Math.sin(angle) * 0.456,
      z = Math.cos(angle) * 0.456;
    a.cyl('#453836', x, 0.806, z, 0.089, 0.075, 0.124, 14);
    a.cyl('#f9ae46', x, 0.862, z, 0.081, 0.097, 0.039, 16);
    lathe(
      a,
      wood,
      [
        [0.864, 0.061],
        [0.909, 0.041],
        [0.943, 0.039],
        [0.995, 0.052],
        [1.021, 0.067],
        [1.042, 0.061],
        [1.059, 0.035],
        [1.063, 0],
      ],
      18,
      (p) => {
        p[0] += x;
        p[2] += z;
      }
    );
    a.ring('#f6bf67', x, 1.007, z, 0.062, 0.017, 16);
    a.orb('#eda959', x, 1.061, z, 0.043, 0.018, 0.044);
    return group(wheel, x, 0.974, z);
  });
  a.mesh(wheel);
  contact(g, 0, 0.015, 0, 1.655, 1.578);
  return { stone: wheel, knobs, kernels };
}

/** Bark on the outside, rings and a drying split on the exposed end. */
function firewood(a: Art, x: number, y: number, z: number, k: number) {
  const radius = 0.093 + 0.006 * sin(k * 7.4),
    oak = k % 3 ? '#845338' : '#693923';
  a.cyl(oak, x, y, z, radius, radius, 0.46, 11, [pi / 2, 0, 0]);
  const end = z + 0.231;
  a.cyl(k % 3 ? '#eab06a' : '#ce8e44', x, y, end, radius - 0.014, radius - 0.014, 0.012, 13, [pi / 2, 0, 0]);
  for (const r of [0.028, 0.054]) {
    const points: Knot[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = (i * tau) / 12;
      points.push([x + sin(t) * (r + 0.004 * cos(3 * t + k)) + 0.006, y + cos(t) * r, end + 0.006, 0.0028]);
    }
    stroke(a, '#b66c38', points, 4, 1);
  }
  const t = 2.361 * k;
  a.beam(
    dark,
    [x + 0.039 * cos(t), y + 0.039 * sin(t), end + 0.007],
    [x + 0.076 * cos(t), y + 0.076 * sin(t), end + 0.007],
    0.001,
    0.006,
    5
  );
}

function voussoirs(a: Art) {
  const r = seeded(524);
  // Cut each brick on the radius of the opening. The front lip rolls
  // into the side and soffit. The keystone stands slightly proud.
  for (let i = 0; i < 13; i++) {
    const mid = i === 6,
      l = (pi * (i + 0.024)) / 13,
      h = (pi * (i + 0.976)) / 13;
    const tone = tint(mid ? '#e8ae6b' : i % 3 === 0 ? '#ab5138' : '#bc6541', 0.829 + 0.397 * r());
    const outside = mid ? 0.747 : 0.702 + 0.013 * r(),
      inside = mid ? 0.452 : 0.467 + 0.013 * r(),
      front = mid ? 0.614 : 0.58 + 0.011 * r();
    const edge = [
      [inside, 0.141, 0.164],
      [inside, front - 0.14, 0.219],
      [inside, front - 0.031, 0.3],
      [inside + 0.008, front - 0.008, 0.42],
      [inside + 0.015, front - 0.003, 0.492],
      [inside + 0.026, front, 0.635],
      [inside + 0.044, front, 0.867],
      [inside + 0.057, front, 0.971],
      [inside + 0.079, front, 1.025],
      [inside + 0.114, front, 1.105],
      [outside - 0.074, front, 1.123],
      [outside - 0.051, front, 1.115],
      [outside - 0.026, front, 1.16],
      [outside - 0.009, front - 0.003, 1.23],
      [outside, front - 0.016, 1.01],
      [outside, 0.04, 0.779],
      [inside, 0.04, 0.43],
    ];
    const brick = (t: number, d: number, z: number): Vec => [cos(t) * d, 1.218 + sin(t) * d, z];
    // The inner courses are blackened by smoke. Chip individual
    // corners and leave the mortar just behind the uneven outer lip.
    const burnt = tint('#3a2d26', 0.51 + 0.542 * r());
    const divisions = 10;
    a.grid(
      divisions,
      edge.length - 1,
      (u, _v, k, j) => {
        const [d, z, brightness] = edge[j];
        const bevel = k === 0 || k === divisions ? 1 : 0;
        const soot = Math.min(1, Math.max(0, (6.68 - j + 0.76 * sin(7 * u + i * 18.6) + r() * 0.78) / 4.97));
        const chip = bevel || j === 4 || j === 13 ? 0.011 * r() ** 3 : 0.002 * r();
        const p = brick(l + (h - l) * u, d + 0.002 * (r() - 0.5), z - 0.009 * bevel - chip);
        return [...p, tone.clone().lerp(burnt, soot * 0.89), brightness * (1.03 + 0.205 * r() - 0.292 * bevel)];
      },
      false,
      swatch('stone', i)
    );
    if (i !== 12) {
      const end = h + (pi * 0.055) / 13;
      a.quad(
        '#83644c',
        brick(h - 0.001, inside + 0.005, 0.555),
        brick(end, inside + 0.006, 0.555),
        brick(end, 0.702, 0.555),
        brick(h - 0.001, 0.702, 0.555)
      );
    }
    for (const t of [l, h]) {
      a.quad(
        tint(tone, 0.58),
        brick(t, inside, 0.07),
        brick(t, inside, front - 0.016),
        brick(t, outside, front - 0.016),
        brick(t, outside, 0.07)
      );
    }
  }
  rosette(a, 0, 1.832, 0.627, 0.078);
}

export function brickOven(g: T.Group) {
  const a = new Art();
  // Storage under a stone hearth, with the oven mouth at the height of the peel.
  a.box('#683c27', 0, 0.452, -0.151, 1.384, 0.869, 0.538);
  for (const s of [-1, 1]) {
    a.plank(timber, s * 0.657, 0.434, 0.119, 0.15, 0.87, 0.846);
    for (let j = 0; j < 3; j++)
      a.surface('stone', j === 1 ? '#b1754e' : '#ac6038', s * 0.621, 0.83 + j * 0.226, -0.129, 0.262, 0.206, 0.489);
  }
  a.plank('#653720', 0, 0.067, 0.252, 1.244, 0.131, 0.614);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 6 - (j % 2); i++) {
      const k = i + 6 * j;
      const x = (i - 2.5 + 0.5 * (j % 2)) * 0.192,
        y = 0.225 + 0.177 * j;
      firewood(a, x, y, 0.251 + 0.041 * sin(k * 6.734), k);
    }
  a.plank(timber, 0, 0.685, 0.288, 1.317, 0.121, 0.58);
  for (const k of [-1, 1]) {
    a.box('#413531', 0.615 * k, 0.683, 0.558, 0.162, 0.145, 0.064);
    a.orb('#ce914f', 0.614 * k, 0.683, 0.595, 0.047);
  }
  a.bevel('#87614b', 0, 0.81, 0.021, 1.654, 0.205, 1.147, 0.043);
  a.bevel('#deb67f', 0, 0.903, 0.072, 1.516, 0.078, 1.115, 0.032);
  a.box('#502b20', 0, 1.209, -0.102, 1.125, 0.564, 0.67);
  lathe(
    a,
    '#bb5731',
    [
      [0.95, 0.714, 0.348, -0.154],
      [1.184, 0.746, 0.389, -0.175],
      [1.383, 0.72, 0.381, -0.156],
      [1.593, 0.623, 0.357, -0.136],
      [1.78, 0.467, 0.273, -0.089],
      [1.909, 0.284, 0.204, -0.059],
      [1.96, 0.14, 0.132, -0.059],
      [1.97, 0, 0, -0.059],
    ],
    34
  );
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.276;
    a.box('#362321', x, 0.965, 0.366, 0.273, 0.034, 0.166);
  }
  a.cyl('#341f1a', 0, 1.246, 0.244, 0.525, 0.525, 0.107, 20, [pi / 2, 0, 0]);
  a.box('#2e1c1b', 0, 1.077, 0.211, 1.034, 0.292, 0.194);
  voussoirs(a);
  for (const j of [-1, 1]) {
    a.box('#582b1d', j * 0.493, 1.106, 0.368, 0.064, 0.322, 0.349);
    for (let k = 0; k < 2; k++) {
      a.surface('stone', k ? '#c96837' : '#a64526', j * 0.583, 1.019 + 0.139 * k, 0.352, 0.253, 0.129, 0.46);
    }
    a.surface('stone', '#db9152', j * 0.587, 1.224, 0.352, 0.276, 0.041, 0.477);
  }
  a.mesh(g);
}

/** Raised hopper with chamfered sides and a brass slide over the mill eye.
 * The bearing frame and flour chute both stay inside the millstone lot. */
export function hopper(g: T.Group) {
  const a = new Art();
  for (const s of [-1, 1]) {
    a.plank(timber, 0.612 * s, 0.851, 0.119, 0.13, 1.722, 0.173);
    a.plank(split, 0.612 * s, 0.233, 0.126, 0.19, 0.107, 0.197);
    a.box('#384b47', 0.613 * s, 1.461, 0.124, 0.162, 0.184, 0.194);
    a.orb(gold, 0.613 * s, 1.477, 0.233, 0.071);
    a.beam(wood, [0.619 * s, 1.088, 0.113], [0.35 * s, 1.532, 0.113], 0.089);
  }
  a.plank('#a95c32', 0, 1.563, 0.116, 1.48, 0.116, 0.184);
  a.cyl('#9d5928', 0, 1.482, 0.073, 0.443, 0.134, 0.438, 4, pi / 4);
  a.cyl('#5a3621', 0, 1.694, 0.073, 0.394, 0.393, 0.032, 4, pi / 4);
  for (const s of [-1, 1]) {
    a.plank(split, 0.297 * s, 1.714, 0.073, 0.068, 0.091, 0.649);
    a.plank(split, 0, 1.714, 0.073 + 0.297 * s, 0.639, 0.092, 0.062);
  }
  a.ring('#505242', 0, 1.183, 0.051, 0.123, 0.21, 8);
  a.ring('#df9d41', 0, 1.232, 0.051, 0.134, 0.05, 8);
  for (let j = 0; j < 3; j++) a.box(gold, 0.133 * (j - 1), 1.576, 0.221, 0.061, 0.063, 0.037, [0, 0, pi / 4]);
  a.cyl('#80502d', 0, 0.137, 0.604, 0.226, 0.191, 0.231, 10);
  a.ring('#cc8d46', 0, 0.247, 0.604, 0.234, 0.051, 10);
  a.ring(timber, 0, 0.26, 0.604, 0.191, 0.022, 10);
  a.plank(wood, 0, 0.456, 0.476, 0.231, 0.073, 0.36, [0.541, 0, 0]);
  for (const s of [-1, 1]) a.plank(split, s * 0.124, 0.496, 0.476, 0.031, 0.12, 0.343, [0.541, 0, 0]);
  a.mesh(g);
  const work = group(g),
    r = seeded(7205);
  // Raw grain above the eye, meal in the receiving pail. These belong
  // to the live job and disappear when the finished sack is put away.
  a.box('#d48b32', 0, 1.723, 0.073, 0.512, 0.051, 0.504);
  for (let i = 0; i < 83; i++) {
    const x = (r() - 0.5) * 0.466,
      z = (r() - 0.5) * 0.46;
    a.lump(
      i % 3 ? '#ffd76d' : '#f2ae43',
      x,
      1.748 + 0.147 * (0.322 - Math.hypot(x, z)) + r() * 0.018,
      z + 0.073,
      0.071,
      0.061,
      0.093,
      r() * pi,
      0
    );
  }
  a.lump('#fff1c6', 0, 0.241, 0.615, 0.411, 0.147, 0.411, 0, 1);
  a.plank('#f4d4a1', 0, 0.501, 0.476, 0.126, 0.021, 0.324, [0.541, 0, 0]);
  for (let j = 0; j < 8; j++)
    a.orb('#ffeaba', (r() - 0.5) * 0.151, 0.304 + r() * 0.118, 0.618 + r() * 0.06, 0.037, 0.047, 0.038);
  a.mesh(work);
  const stream = group(work);
  for (let i = 0; i < 9; i++)
    a.lump(
      i % 2 ? '#ec9a38' : '#ffe58c',
      (r() - 0.5) * 0.101,
      0.874 + r() * 0.172,
      0.041 + r() * 0.087,
      0.028,
      0.043,
      0.029,
      r() * tau,
      0
    );
  a.mesh(stream);
  return (active: boolean, t: number) => {
    work.visible = active;
    if (active) stream.position.y = 0.051 - 0.104 * ((t * 6.2) % 1);
  };
}
