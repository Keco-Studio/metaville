import { Art, between, dark, gold, pi, tau } from './art';
import { thrown } from './ceramics';
import { sin, cos, stroke } from './sculpt';

/** Shared masonry footprint. The lip of the grate is 0.96 above the floor,
 * the height used by the cook's pose for the bottom of the kettle. */
export function hearthStone(a: Art, forge: boolean) {
  const frame = forge ? '#414143' : '#753922',
    cornice = forge ? '#716655' : '#ad5637';
  const brick = forge ? ['#69615d', '#725449', '#785448'] : ['#ab5531', '#ac6743', '#c8794b'];
  const iron = '#473c38';
  a.surface('stone', '#6d4f41', 0, 0.326, 0, 1.463, 0.62, 1.084);
  for (let j = 0; j < 4; j++) {
    const y = 0.084 + j * 0.159;
    for (let i = 0; i < 5; i++) {
      // Offset the vertical joints by half a brick on every other course.
      const left = Math.max(-0.748, (i - (j % 2) * 0.5) * 0.374 - 0.748);
      const right = Math.min(0.748, (i + 1 - (j % 2) * 0.5) * 0.374 - 0.748);
      if (right <= left) continue;
      const color = ['#b38863', '#b88861', '#aa7b58', '#b08265', '#b98b6a'][(i + j * 3) % 5];
      a.surface('stone', color, (left + right) / 2, y, 0.512, right - left - 0.009, 0.151, 0.124);
    }
    for (const u of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        a.surface('stone', brick[(j + i) % 3], u * 0.702, y, -0.373 + i * 0.364, 0.094, 0.149, 0.353);
      a.surface('stone', brick[(2 * j + 1) % 3], u * 0.646, 0.797 + 0.122 * j, 0, 0.228, 0.114, 1.108);
    }
  }
  a.surface('stone', '#ae7954', 0, 0.053, 0, 1.536, 0.106, 1.188);
  a.surface('stone', '#593728', 0, 0.674, 0, 1.541, 0.131, 1.187);
  a.box('#301f1d', 0, 0.992, -0.281, 1.157, 0.641, 0.437);
  for (const u of [-1, 1]) {
    a.box(iron, u * 0.449, 0.823, 0.469, 0.046, 0.139, 0.048);
    a.orb('#be7931', u * 0.449, 0.959, 0.47, 0.069);
  }
  for (let k = -3; k <= 3; k++) {
    const x = 0.133 * k;
    if (forge) a.lump(k % 2 ? '#212022' : '#432923', x, 0.799, 0.374, 0.179, 0.193, 0.248, k, 1);
    else if (k % 2) {
      a.cyl('#603822', x, 0.824, 0.274, 0.079, 0.074, 0.54, 14, [pi / 2, 0, 0]);
      a.cyl('#bb673e', x, 0.824, 0.549, 0.059, 0.064, 0.018, 14, [pi / 2, 0, 0]);
      a.cyl('#7a3527', x, 0.824, 0.561, 0.032, 0.036, 0.01, 12, [pi / 2, 0, 0]);
    }
    a.beam(iron, [x, 0.943, 0.133], [x, 0.943, 0.584], 0.017, 0.017, 8);
    stroke(
      a,
      iron,
      [
        [x, 0.751, 0.591, 0.014],
        [x, 0.849, 0.61, 0.017],
        [x, 0.935, 0.588, 0.015],
        [x, 0.941, 0.542, 0.014],
      ],
      8,
      3
    );
  }
  for (const y of [0.782, 0.92]) a.beam(iron, [-0.51, y, 0.581], [0.51, y, 0.581], 0.019, 0.018, 8);
  a.plank(frame, 0, 1.328, 0, 1.615, 0.139, 1.188);
  a.plank(cornice, 0, 1.417, 0, 1.685, 0.069, 1.246);
  a.plank('#db914e', 0, 1.389, 0.6, 1.627, 0.021, 0.03);
  for (let i = -3; i <= 3; i++) {
    const x = 0.224 * i,
      accent = Math.abs(i) === 3;
    if (accent) a.box(frame, x, 1.295, 0.578, 0.206, 0.237, 0.079);
    a.box(
      accent ? gold : '#e5a15a',
      x,
      1.319,
      accent ? 0.625 : 0.599,
      accent ? 0.084 : 0.047,
      accent ? 0.084 : 0.047,
      0.017,
      [0, 0, pi / 4]
    );
  }
  // A raised, curved copper hood, folded seams and two rows of rivets.
  const hood = (t: number, v: number) => {
    const k = 0.35 + 0.438 * (1 - v) ** 1.83;
    const soft = (n: number) => Math.sign(n) * Math.abs(n) ** 0.235;
    return [soft(sin(t)) * k, 1.441 + 0.481 * v, soft(cos(t)) * (0.318 + 0.274 * (1 - v) ** 1.644)] as const;
  };
  const patina = forge ? '#50545a' : '#b8592f';
  a.grid(48, 9, (u, v) => {
    const t = tau * u;
    return [...hood(t, v), between(patina, frame, 0.482 * v), 0.88 + 0.139 * cos(t * 12) + 0.171 * (1 - v)];
  });
  for (let i = 0; i < 8; i++) {
    const t = ((i + 0.5) * tau) / 8;
    stroke(
      a,
      forge ? dark : '#81412b',
      Array.from({ length: 6 }, (_, k) => [...hood(t, k / 5), 0.017]),
      7,
      1
    );
    for (const v of [0.122, 0.834]) a.orb(gold, ...hood(t, v), 0.047);
  }
  a.surface('stone', frame, 0, 1.907, 0, 0.824, 0.086, 0.807);
  a.surface('stone', '#d6925c', 0, 1.957, 0, 0.732, 0.031, 0.738);
  a.box('#623c30', 0, 2.191, 0, 0.644, 0.443, 0.638);
  for (let j = 0; j < 4; j++) {
    const alt = j % 2 ? 1 : -1,
      y = 2.033 + j * 0.121;
    for (const side of [-1, 1]) {
      const c = brick[(j + side + 1) % 3];
      a.surface('stone', c, alt * side * 0.045, y, 0.297 * side, 0.59, 0.113, 0.097);
      a.surface('stone', c, 0.294 * side, y, -alt * side * 0.047, 0.097, 0.112, 0.593);
    }
  }
  a.surface('stone', frame, 0, 2.489, 0, 0.708, 0.064, 0.699);
  for (let k = 0; k < 4; k++) {
    const t = (pi / 2) * k;
    a.surface(
      'stone',
      brick[(k + 1) % 3],
      sin(t) * 0.305 + cos(t) * 0.073,
      2.566,
      cos(t) * 0.305 - sin(t) * 0.073,
      0.604,
      0.108,
      0.137,
      t
    );
  }
  a.box('#352621', 0, 2.524, 0, 0.476, 0.016, 0.47);
}

export function pot(a: Art, x: number, y: number, z: number, s = 1) {
  thrown(
    a,
    '#394048',
    x,
    y,
    z,
    s,
    [
      [0, 0.174],
      [0.016, 0.229],
      [0.053, 0.273],
      [0.118, 0.328],
      [0.199, 0.354],
      [0.252, 0.352],
      [0.312, 0.336],
      [0.344, 0.343],
      [0.366, 0.359],
      [0.392, 0.355],
      [0.403, 0.335],
      [0.396, 0.32],
      [0.368, 0.314],
      [0.29, 0.303],
    ],
    24
  );
  for (const h of [0.326, 0.372]) a.ring('#ad672f', x, y + h * s, z, (h > 0.35 ? 0.363 : 0.342) * s, 0.016 * s, 24);
  for (const u of [-1, 1]) {
    const d = u * s;
    stroke(
      a,
      '#bf8244',
      [
        [x + d * 0.311, y + s * 0.281, z - s * 0.093, 0.022 * s],
        [x + d * 0.41, y + s * 0.299, z - s * 0.082, 0.023 * s],
        [x + d * 0.459, y + s * 0.301, z, 0.029 * s],
        [x + d * 0.41, y + s * 0.299, z + s * 0.082, 0.023 * s],
        [x + d * 0.311, y + s * 0.281, z + s * 0.093, 0.022 * s],
      ],
      9,
      3,
      [0, 1, 0]
    );
    for (const sign of [-1, 1]) a.orb(gold, x + d * 0.333, y + 0.272 * s, z + sign * 0.091 * s, 0.043 * s);
  }
}

export function anvil(a: Art, x: number, y: number, z: number) {
  const c = '#444756';
  a.bevel(c, x, y + 0.052, z, 0.673, 0.104, 0.403, 0.027);
  for (const s of [-1, 1])
    for (const k of [-1, 1]) {
      const xx = x + 0.26 * s,
        zz = z + 0.126 * k;
      a.cyl('#bd8449', xx, y + 0.108, zz, 0.027, 0.04, 0.03, 6);
    }
  const waist = [
    [0.078, 0.29, 0.17],
    [0.134, 0.216, 0.147],
    [0.169, 0.171, 0.119],
    [0.24, 0.164, 0.12],
    [0.305, 0.253, 0.171],
    [0.346, 0.329, 0.182],
  ];
  a.grid(24, waist.length - 1, (u, _v, i, j) => {
    const [h, w, d] = waist[j],
      t = tau * u;
    const f = (p: number) => Math.sign(p) * Math.sqrt(Math.abs(p));
    return [x + f(sin(t)) * w, y + h, z + f(cos(t)) * d, c, 0.791 + 0.011 * i];
  });
  a.bevel('#596174', x, y + 0.377, z, 0.712, 0.142, 0.404, 0.035);
  a.bevel('#aeb7bd', x, y + 0.456, z, 0.733, 0.072, 0.426, 0.013);
  a.box('#353746', x - 0.281, y + 0.491, z, 0.074, 0.004, 0.067);
  stroke(
    a,
    '#909bac',
    [
      [x + 0.269, y + 0.396, z, 0.094],
      [x + 0.388, y + 0.392, z, 0.102],
      [x + 0.524, y + 0.414, z, 0.065],
      [x + 0.68, y + 0.459, z, 0.01],
    ],
    18,
    4,
    [0, 0, 1]
  );
}
