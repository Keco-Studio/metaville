import type * as T from 'three';
import { group, timber, wood, seeded, tint } from '../three/art';
import { headwear } from '../three/millinery';
import { Sculpt, sin, cos, type Knot } from '../three/sculpt';

const hemp = '#89663a',
  twine = '#c39b61',
  coat = '#6e6753',
  lining = '#4b4437';

// A jackdaw has found a useful resting place on the free end of the pole.
function jackdaw(parent: T.Group) {
  const bird = group(parent, -0.843, 1.594, 0.008, 0.547);
  const a = new Sculpt(),
    slate = '#25282d',
    plumage = '#191e23',
    claw = '#3a3632';
  for (const sign of [-1, 1]) {
    const x = 0.038 * sign;
    a.use('leather').line(
      claw,
      [
        [x, 0.129, -0.018, 0.012],
        [x, 0.079, -0.033, 0.011],
        [x, 0.006, 0.017, 0.008],
      ],
      7
    );
    for (let k = -1; k <= 1; k++)
      a.line(
        claw,
        [
          [x, 0.01, 0.013, 0.006],
          [x + 0.017 * k, 0.003, 0.039, 0.005],
          [x + 0.023 * k, -0.012, 0.056, 0.005],
          [x + 0.022 * k, -0.038, 0.053, 0.002],
        ],
        6,
        2
      );
    a.line(
      claw,
      [
        [x, 0.007, 0.005, 0.005],
        [x, -0.006, -0.043, 0.005],
        [x, -0.044, -0.056, 0.002],
      ],
      6,
      2
    );
  }
  a.use('wool').oval(slate, 0, 0.128, 0, 0.074, 0.083, 0.136, 18, [-0.491, 0, 0]);
  for (let i = -3; i <= 3; i++) {
    a.use('hair').line(
      i % 3 ? plumage : '#30383a',
      [
        [0.005 * i, 0.153, -0.05, 0.012],
        [0.011 * i, 0.092, -0.124, 0.021, 0.01],
        [0.013 * i, 0.018, -0.24 + 0.005 * i * i, 0.009, 0.005],
      ],
      6,
      2,
      [1, 0, 0]
    );
  }
  for (const s of [-1, 1]) {
    a.oval(plumage, 0.057 * s, 0.142, -0.031, 0.029, 0.064, 0.121, 17, [-0.416, 0, 0]);
    for (let j = 0; j < 6; j++)
      a.line(
        j % 2 ? slate : '#1e262d',
        [
          [s * (0.073 - 0.0014 * j * j), 0.149 + 0.01 * j, 0.024, 0.013, 0.006],
          [s * (0.084 - 0.0047 * j), 0.099 + 0.014 * j, -0.079, 0.019, 0.01],
          [s * (0.052 - 0.003 * j), 0.019 + 0.014 * j, -0.16 - 0.014 * j, 0.002, 0.002],
        ],
        7,
        2,
        [0, 1, 0]
      );
  }
  a.mesh(bird);
  const head = group(bird, 0, 0.21, 0.068);
  a.use('hair').oval('#363e43', 0, 0.009, -0.013, 0.064, 0.072, 0.061, 19);
  a.oval('#191c20', 0, 0.026, 0.024, 0.062, 0.062, 0.062, 22);
  a.use('lacquer').line(
    '#171a1b',
    [
      [0, 0.024, 0.057, 0.027],
      [0, 0.021, 0.091, 0.021, 0.017],
      [0, 0.014, 0.133, 0.009, 0.006],
      [0, 0.006, 0.148, 0.001],
    ],
    10,
    2,
    [1, 0, 0]
  );
  for (const side of [-1, 1]) {
    a.use('lacquer').oval('#a6b5b1', side * 0.052, 0.031, 0.055, 0.009, 0.009, 0.009, 11);
    a.oval('#0c1219', side * 0.056, 0.031, 0.056, 0.006, 0.007, 0.006, 10);
  }
  a.mesh(head);
  return (t: number) => {
    head.rotation.y = 0.151 * Math.sin(t * 2.13) + 0.722 * Math.tanh(5 * Math.sin(t * 0.843 + 0.66));
    head.rotation.x = 0.337 * Math.sin(t * 0.829 + 0.23) + 0.243 * Math.sin(t * 4.087) ** 15;
    bird.rotation.x = 0.034 * sin(3 * t);
  };
}

/** A rough sacking head and a patched smock held by twine. The two
 * cuffs and the torn hem reveal the wheat straw packed into the coat. */
export function scarecrow(parent: T.Group, x: number, y: number, z: number) {
  const g = group(parent, x, y, z, -0.167);
  const a = new Sculpt(),
    r = seeded(194);
  a.plank(timber, 0, 0.881, 0, 0.081, 1.934, 0.089);
  a.plank(wood, 0.0, 1.543, 0, 1.968, 0.103, 0.087);
  a.beam(wood, [-0.069, 0.977, 0], [-0.566, 1.529, 0], 0.067, 0.067);
  const edge = (t: number) => 0.072 * sin(t * 3 + 0.716) + 0.031 * cos(t * 9) + 0.069 * sin(t * 14);
  for (let i = 0; i < 136; i++) {
    const phi = i * 2.39996;
    const len = 0.596 + 0.331 * r() + edge(phi);
    const d = 0.182 + 0.103 * r();
    a.use('straw').line(
      i % 3 ? '#bf9450' : '#a58143',
      [
        [0.181 * sin(phi), 1.15, 0.121 * cos(phi), 0.006],
        [d * sin(phi), 0.882, 0.154 * cos(phi), 0.005],
        [(d + r() * 0.056) * sin(phi), len, 0.194 * cos(phi), 0.0018],
      ],
      4,
      1
    );
  }
  a.use('linen').form(
    coat,
    [
      [0.763, 0.286, 0.178],
      [0.811, 0.286, 0.183],
      [0.871, 0.278, 0.181],
      [0.971, 0.265, 0.174],
      [1.113, 0.224, 0.171],
      [1.146, 0.18, 0.136],
      [1.207, 0.18, 0.13],
      [1.244, 0.207, 0.15],
      [1.386, 0.218, 0.142],
      [1.478, 0.237, 0.153],
      [1.533, 0.251, 0.139],
      [1.6, 0.221, 0.128],
      [1.623, 0.108, 0.089],
    ],
    58,
    (p, t, v) => {
      p[1] += edge(t) * (1 - v) ** 7;
      const fold =
        (0.012 * sin(t * 13 + 0.863 * sin(v * 7)) + 0.009 * sin(t * 7 + v * 5)) * (1 + 1.13 * (1 - v) ** 4);
      p[0] += sin(t) * fold;
      p[2] += cos(t) * fold;
      p[4] = 0.868 + 0.212 * Math.sin(t * 14) + 0.158 * v;
    }
  );
  for (const side of [-1, 1]) {
    a.line(
      coat,
      [
        [0.11 * side, 1.503, 0, 0.119],
        [0.213 * side, 1.502, 0, 0.139],
        [0.347 * side, 1.512, 0, 0.114],
        [0.419 * side, 1.519, 0, 0.093],
        [0.438 * side, 1.512, 0, 0.107],
        [0.489 * side, 1.523, 0, 0.092],
        [0.527 * side, 1.511, 0, 0.101],
        [0.586 * side, 1.52, 0, 0.081],
        [0.604 * side, 1.52, 0, 0.048],
      ],
      19,
      3,
      [0, 1, 0],
      10
    );
    a.line(
      lining,
      [
        [0.526 * side, 1.52, 0, 0.102],
        [0.577 * side, 1.52, 0, 0.091],
      ],
      18,
      1
    );
    for (let j = 0; j < 41; j++) {
      const t = j * 2.39996,
        p = 0.044 + 0.026 * r(),
        k = sin(t) * p,
        h = cos(t) * p;
      a.line(
        tint('#b99855', 0.581 + 0.711 * r()),
        [
          [0.556 * side, 1.533 + k, h, 0.006],
          [0.653 * side, 1.534 + k, h, 0.005],
          [(0.689 + 0.107 * r()) * side, 1.52 + k * 1.377 - 0.079 * r(), h * 1.485, 0.002],
        ],
        4,
        1
      );
    }
  }
  // Hem repairs, cross-stitching, rope belt and tails.
  const seam: Knot[] = [];
  for (let i = 0; i <= 18; i++) {
    const v = i / 18;
    seam.push([0.031 * sin(v * 3), 1.22 + 0.391 * v, 0.155 - 0.056 * v ** 7, 0.006]);
    if (i % 3 === 1)
      a.line(
        twine,
        [
          [-0.013, 1.22 + 0.391 * v, 0.17 - 0.057 * v ** 6, 0.004],
          [0.048, 1.231 + 0.391 * v, 0.172 - 0.057 * v ** 6, 0.003],
        ],
        4,
        1
      );
  }
  a.line(lining, seam, 6, 2);
  for (let j = -1; j <= 1; j++)
    a.piping(j ? hemp : twine, 1.18 + 0.018 * j, 0.198, 0.154, 0.011, 0, 0, 41, (t) => 0.017 * sin(t + 0.8));
  for (const sign of [-1, 1])
    a.line(
      hemp,
      [
        [0.08, 1.192, 0.148, 0.013],
        [0.083 + sign * 0.023, 1.136, 0.168, 0.009],
        [0.146 + sign * 0.051, 0.944, 0.164, 0.008],
        [0.141 + sign * 0.047, 0.92, 0.149, 0.003],
      ],
      6
    );
  a.mesh(g);
  const head = group(g, 0, 1.781, 0, 0.208);
  head.rotation.z = 0.076;
  a.use('linen').form(
    '#a48862',
    [
      [-0.208, 0.099, 0.091],
      [-0.147, 0.071, 0.065],
      [-0.111, 0.132, 0.11],
      [0.032, 0.131, 0.114],
      [0.152, 0.101, 0.092],
      [0.161, 0.034, 0.042],
    ],
    34,
    (p, t, v) => {
      const f = 0.006 * sin(7 * t + v * 4.92) + 0.005 * cos(13 * t + 0.5 * v);
      p[0] += f * sin(t);
      p[2] += f * cos(t);
      p[4] = 0.849 + 16 * f;
    }
  );
  for (let i = 0; i < 3; i++) a.piping(hemp, -0.16 + 0.012 * i, 0.097, 0.086, 0.008);
  for (let i = 0; i < 11; i++) {
    const y = -0.108 + 0.019 * i;
    a.line(
      '#614930',
      [
        [0.074, y, 0.092, 0.003],
        [0.105, y - 0.007, 0.081, 0.004],
      ],
      5,
      1
    );
  }
  a.mesh(head);
  const hat = group(head, 0, 0.012, 0, -0.417);
  hat.scale.setScalar(1.24);
  hat.rotation.x = 0.189;
  hat.rotation.z = 0.118;
  headwear(a, 'field');
  a.mesh(hat);
  return jackdaw(g);
}
