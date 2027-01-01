import type * as T from 'three';
import { group, tau, pi, tint, between, type Vec } from './art';
import { Sculpt, type Knot } from './sculpt';
import { blade, cover, clad, skin, noise, ease, bell, type Hue, type Surf } from './pelt';

const { sin, cos, abs, sqrt, max } = Math;
const sole = '#b47c3a',
  horn = '#564132',
  scarlet = '#ac3223',
  ink = '#211b18';

// Colour and lacing of the hackles, mantle, primaries and breast.
const hens = [
  ['#c59361', '#914529', '#3b3028', '#cf9659'],
  ['#e6d7b6', '#c8b999', '#373438', '#e1d9c6'],
  ['#b98345', '#403638', '#233036', '#77523b'],
];
export function hen(body: T.Group, head: T.Group, n: number) {
  const [gold, coat, deep, buff] = hens[n % hens.length];
  const a = new Sculpt();
  const shape = skin([
    [0.408, 0.237, 0.002, 0.004],
    [0.37, 0.202, 0.082, 0.076],
    [0.334, 0.143, 0.122, 0.129, 0.074],
    [0.314, 0.072, 0.15, 0.148, 0.046],
    [0.324, -0.022, 0.156, 0.151],
    [0.33, -0.115, 0.124, 0.116],
    [0.35, -0.19, 0.078, 0.083],
    [0.379, -0.253, 0.006, 0.01],
  ]);
  const hue: Hue = ([, y, z]) =>
    between(between(gold, coat, ease(0.36, 0.225, y)), buff, ease(0.216, 0.17, y) + 0.13 * bell(z - 0.1, 0.05));
  a.use('fur');
  cover(a, shape, 27, 29, hue);
  clad(
    a,
    shape,
    { kind: 'feather', v0: 0.16, v1: 0.81, u0: 0, u1: 1, rows: 10, cols: 19, len: 0.073, wid: 0.789, lift: 0.216 },
    hue,
    (c) => tint(c, 1.21)
  );
  // Flight feathers fold back against a much shorter fan of coverts.
  for (const s of [-1, 1]) {
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 9; i++) {
        const f = i / 8,
          q = row * 0.5,
          p: Vec = [
            s * (0.098 + 0.041 * sin(pi * f) + q * 0.012),
            0.393 - 0.099 * f + 0.015 * q,
            0.081 + 0.053 * f + 0.031 * q,
          ];
        const shade = between(row ? gold : deep, coat, 0.265 + 0.46 * noise(i + row * 17));
        blade(
          a,
          p,
          [s * (0.067 + 0.085 * q), -0.014 - 0.307 * f + 0.072 * row, -1],
          [s, 0.095, 0],
          (0.344 - 0.119 * f) * (1 - 0.308 * row),
          0.029,
          'feather',
          shade,
          tint(shade, 1.32),
          -0.159 + 0.065 * row,
          0.328,
          3,
          6
        );
      }
    // Fan the tail upwards and expose its dark underside at the tips.
    for (let j = 0; j < 8; j++) {
      const f = j / 7,
        base: Vec = [s * (0.014 + f * 0.064), 0.383 - f * 0.088, -0.111];
      blade(
        a,
        base,
        [s * (0.127 - 0.212 * f), 1.182 - 1.097 * f, -1],
        [s, 0.152, 0.16],
        0.301 - 0.091 * f,
        0.039,
        'feather',
        coat,
        tint(deep, 1 + noise(284 + j) * 0.688),
        -0.149,
        0.275,
        4,
        7
      );
    }
  }
  const neck = skin([
    [0.328, 0.111, 0.113, 0.102, 1.567],
    [0.389, 0.151, 0.105, 0.096, 1.525],
    [0.447, 0.177, 0.083, 0.079, 1.426],
    [0.506, 0.197, 0.064, 0.065, 1.361],
    [0.542, 0.223, 0.031, 0.032, 1.312],
  ]);
  const point: Hue = ([, y, z], u) =>
    between(
      gold,
      deep,
      0.567 * ease(0.195, 0.122, z) * (0.79 + 0.21 * sin(u * tau * 13)) + 0.174 * ease(0.466, 0.433, y)
    );
  cover(a, neck, 24, 15, point);
  clad(
    a,
    neck,
    {
      kind: 'feather',
      u0: 0,
      u1: 1,
      v0: 0.184,
      v1: 0.84,
      rows: 7,
      cols: 23,
      len: 0.081,
      wid: 0.772,
      lift: 0.306,
      flow: -1,
    },
    point,
    (c) => between(c, buff, 0.45)
  );
  a.mesh(body);
  // A shallow bony ridge under the scalloped comb, ears and hooked upper bill.
  const skull = skin([
    [0.001, -0.097, 0.002, 0.002],
    [0.013, -0.063, 0.057, 0.061],
    [0.031, -0.009, 0.075, 0.074],
    [0.033, 0.041, 0.071, 0.067],
    [0.021, 0.083, 0.051, 0.044],
    [0.014, 0.117, 0.019, 0.021],
    [-0.002, 0.123, 0.004, 0.003],
  ]);
  cover(a, skull, 26, 23, ([, y, z]) => between(gold, scarlet, ease(0.014, 0.081, z) * bell(y - 0.024, 0.042)));
  a.use('lip').line(
    '#812321',
    [
      [0, 0.063, -0.101, 0.004],
      [0, 0.072, -0.044, 0.014, 0.034],
      [0, 0.104, 0.011, 0.015, 0.021],
      [0, 0.081, 0.062, 0.01, 0.015],
      [0, 0.069, 0.088, 0.002],
    ],
    10,
    3,
    [1, 0, 0]
  );
  for (let i = 0; i < 7; i++) {
    const z = 0.075 - 0.023 * i,
      h = 0.091 + 0.026 * sin((pi * i) / 6);
    a.line(
      i % 2 ? scarlet : '#b52c20',
      [
        [0, h - 0.043, z, 0.013, 0.03],
        [0, h - 0.004, z - 0.01, 0.012, 0.022],
        [0.009 * sin(i), h + 0.022, z - 0.01 - i * 0.005, 0.008, 0.01],
        [0.011 * sin(i), h + 0.034, z - 0.016 - i * 0.005, 0.001],
      ],
      10,
      3,
      [1, 0, 0]
    );
  }
  for (const s of [-1, 1]) {
    a.use('lip').line(
      '#983125',
      [
        [0.032 * s, 0.003, 0.074, 0.013, 0.024],
        [0.021 * s, -0.02, 0.094, 0.009, 0.023],
        [0.021 * s, -0.048, 0.097, 0.011, 0.022],
        [0.021 * s, -0.067, 0.098, 0.002, 0.005],
      ],
      9,
      3,
      [1, 0, 0]
    );
    a.oval(scarlet, s * 0.068, -0.002, 0.017, 0.011, 0.02, 0.016, 11);
    a.use('skin').oval('#c79b82', s * 0.071, 0.001, 0.006, 0.007, 0.012, 0.009, 11);
    a.use('leather').oval('#9d3826', s * 0.065, 0.04, 0.057, 0.011, 0.023, 0.025, 15, [0, -s * 0.408, 0]);
    a.use('eye').oval('#c57429', s * 0.071, 0.041, 0.061, 0.006, 0.014, 0.014, 14, [0, -s * 0.408, 0]);
    a.oval(ink, s * 0.076, 0.041, 0.062, 0.004, 0.008, 0.009, 12);
    a.oval('#efd9bd', s * 0.08, 0.044, 0.066, 0.001, 0.0025, 0.0023, 8);
  }
  a.use('lacquer').line(
    '#c28636',
    [
      [0, 0.028, 0.084, 0.038, 0.018],
      [0, 0.023, 0.128, 0.028, 0.018],
      [0, 0.012, 0.174, 0.012, 0.009],
      [0, -0.006, 0.197, 0.004, 0.006],
      [0, -0.017, 0.202, 0.001],
    ],
    14,
    3,
    [1, 0, 0]
  );
  a.line(
    '#8a5622',
    [
      [0, 0.001, 0.078, 0.029, 0.019],
      [0, -0.001, 0.135, 0.02, 0.009],
      [0, -0.006, 0.19, 0.003, 0.003],
    ],
    13,
    3,
    [1, 0, 0]
  );
  for (const s of [-1, 1]) a.oval(horn, s * 0.024, 0.025, 0.137, 0.005, 0.003, 0.012, 8, [0.234, -s * 0.257, 0]);
  a.mesh(head);
  const feet: T.Group[] = [];

  for (const s of [-1, 1]) {
    const leg = group(body, s * 0.068, 0.224, 0);
    a.use('fur').line(
      coat,
      [
        [0, 0.091, 0.04, 0.03],
        [0, 0.041, 0.011, 0.061],
        [0, -0.015, -0.008, 0.062],
        [0, -0.066, 0, 0.045],
        [0, -0.108, 0.002, 0.021],
        [0, -0.118, 0.002, 0.002],
      ],
      14,
      3
    );
    a.use('leather').line(
      sole,
      [
        [0, -0.085, 0, 0.014],
        [0, -0.14, -0.004, 0.014],
        [0, -0.19, 0, 0.016],
        [0, -0.211, 0.006, 0.004],
      ],
      9,
      3
    );
    for (let i = 0; i < 5; i++) a.oval(tint(sole, 1.12), 0, -0.122 - i * 0.017, 0.01, 0.011, 0.0095, 0.006, 8);
    for (const e of [-1, 0, 1, 3]) {
      const back = e === 3,
        d = back ? pi : e * 0.56,
        l = back ? 0.052 : e ? 0.068 : 0.105;
      const at = (q: number, y: number, r: number): Knot => [sin(d) * l * q, y, cos(d) * l * q, r];
      a.line(
        sole,
        [at(0, -0.199, 0.012), at(0.4, -0.207, 0.013), at(0.75, -0.214, 0.011), at(0.94, -0.219, 0.003)],
        8,
        3,
        [0, 1, 0]
      );
      a.line(horn, [at(0.79, -0.208, 0.005), at(0.97, -0.211, 0.005), at(1.14, -0.224, 0.001)], 6, 2, [0, 1, 0]);
    }
    a.mesh(leg);
    feet.push(leg);
  }
  return feet;
}

// The mill cat rests chin on folded forepaws, with its ringed tail
// following the line of the haunch. The head has its own breathing pivot.
export function kitten(body: T.Group, head: T.Group) {
  const a = new Sculpt();
  const rust = '#895334',
    flank = '#bc8d60',
    pale = '#e5d5b6',
    stripe = '#583422';
  const trunk = skin(
    [
      [0.162, -0.467, 0.004, 0.004],
      [0.168, -0.431, 0.118, 0.113],
      [0.157, -0.33, 0.19, 0.152],
      [0.146, -0.213, 0.209, 0.142],
      [0.136, -0.118, 0.194, 0.132],
      [0.137, -0.025, 0.161, 0.134],
      [0.156, 0.079, 0.141, 0.151],
      [0.173, 0.169, 0.121, 0.114],
      [0.173, 0.268, 0.047, 0.041],
      [0.156, 0.293, 0.003, 0.003],
    ],
    (c, s, v) => 1 + 0.055 * c * sin(v * 7.19) * c * c
  );
  const mantle: Hue = ([x, y, z]) => {
    const rib = ease(0.421, 0.893, cos(z * 74 + 0.966 * sin(x * 26 + y * 13) + 0.779 * sin(y * 30)));
    let c = between(flank, rust, ease(0.023, 0.229, y));
    c = between(c, stripe, 0.87 * max(ease(0.059, 0.016, abs(x)), rib) * ease(0.051, 0.153, y));
    return between(c, pale, 0.83 * max(ease(0.141, 0.027, y), ease(0.131, 0.244, z)));
  };
  a.use('fur');
  cover(a, trunk, 34, 79, mantle);
  clad(
    a,
    trunk,
    {
      kind: 'fur',
      u0: -0.076,
      u1: 0.576,
      v0: 0.074,
      v1: 0.806,
      rows: 21,
      cols: 28,
      len: 0.048,
      wid: 0.636,
      lift: 0.182,
      flow: -1,
    },
    mantle,
    (c) => tint(c, 1.15)
  );
  // The tail curls towards the forepaw rather than sticking out into a path.
  const tail: Surf = (u, v) => {
    const q = 2.129 - v * 3.682,
      w = (0.046 - 0.015 * v) * sqrt(max(0.0001, 1 - v ** 49));
    const tuck = ease(0.149, 0.014, v);
    return [
      cos(q) * (0.196 + 0.056 * sin(v * pi) + w * cos(u * tau)),
      0.046 + w * sin(u * tau) + 0.103 * tuck,
      -0.134 + 0.086 * tuck - sin(q) * (0.352 + 0.07 * v + w * cos(u * tau)),
    ];
  };
  cover(a, tail, 17, 80, (p, u, v) =>
    between(between(flank, stripe, 0.845 * ease(0.198, 0.955, sin(v * 58))), pale, ease(0.793, 0.92, v))
  );
  for (const s of [-1, 1]) {
    a.use('fur').line(
      flank,
      [
        [s * 0.074, 0.106, -0.024, 0.057],
        [s * 0.107, 0.063, 0.074, 0.061],
        [s * 0.081, 0.042, 0.233, 0.041],
        [s * 0.058, 0.042, 0.298, 0.029],
      ],
      14,
      4
    );
    a.line(
      pale,
      [
        [s * 0.093, 0.048, 0.164, 0.041],
        [s * 0.067, 0.041, 0.259, 0.041],
        [s * 0.049, 0.041, 0.297, 0.048, 0.039],
        [s * 0.057, 0.04, 0.353, 0.008],
      ],
      15,
      4,
      [1, 0, 0]
    );
    for (let j = -1; j <= 1; j++)
      a.oval(
        tint(pale, 1 - 0.043 * abs(j)),
        s * 0.053 + j * 0.027,
        0.037,
        0.321 - 0.007 * abs(j),
        0.019,
        0.029,
        0.041,
        14
      );
  }
  a.mesh(body).position.y = 0.008;
  head.position.set(0, 0.192, 0.252);
  head.rotation.y = -0.233;
  const skull = skin(
    [
      [0.013, -0.132, 0.003, 0.005],
      [0.013, -0.099, 0.081, 0.071],
      [0.007, -0.041, 0.129, 0.097],
      [0.002, 0.018, 0.138, 0.112],
      [-0.004, 0.065, 0.113, 0.095],
      [-0.036, 0.1, 0.086, 0.057],
      [-0.053, 0.137, 0.054, 0.037],
      [-0.047, 0.153, 0.022, 0.01],
      [-0.045, 0.155, 0.002, 0.002],
    ],
    (c, s, v) => 1 - 0.058 * bell(v - 0.481, 0.147) * bell(s - 0.121, 0.19)
  );
  const face: Hue = ([x, y, z]) => {
    const m = 0.048 + 0.015 * sin(57 * y + 0.384);
    const tabby =
      max(0.85 * bell(abs(x) - m, 0.012), bell(x, 0.009)) * ease(0.034, 0.066, y) +
      0.888 * ease(0.483, 0.918, sin(112 * y - 52 * z)) * ease(0.071, 0.119, abs(x));
    let c = between(flank, rust, ease(-0.062, 0.058, y));
    c = between(c, stripe, tabby);
    return between(c, pale, max(ease(-0.019, -0.067, y), bell(x, 0.027) * ease(0.087, 0.141, z)));
  };
  cover(a, skull, 48, 46, face);
  clad(
    a,
    skull,
    {
      kind: 'fur',
      u0: -0.181,
      u1: 0.686,
      v0: 0.17,
      v1: 0.49,
      rows: 11,
      cols: 33,
      lift: 0.22,
      wid: 0.58,
      len: 0.033,
      flow: -1,
    },
    face,
    (c) => tint(c, 1.188)
  );
  for (const s of [-1, 1]) {
    // Open ear with a thin folded rim and pale guard hairs.
    const ear: Surf = (u, v) => {
      const w = (u - 0.5) * 2;
      return [
        s * (0.083 + v * 0.051 + 0.055 * w * (1 - v ** 1.26)),
        0.066 + 0.109 * v - 0.031 * w,
        0.002 - 0.052 * v + 0.039 * w * w * (1 - v) + 0.014 * w,
      ];
    };
    const e = [0.014, 0.957];
    a.grid(18, 15, (u, v) => [
      ...ear(u, v),
      between('#a36551', pale, max(ease(0.287, 0.471, abs(u - 0.5)), ease(0.79, 0.99, v))),
      0.604 + 0.408 * v,
    ]);
    a.grid(12, 9, (u, v) => {
      const [x, y, z] = ear(1 - u, v);
      return [x, y, z - 0.019 * (1 - v) * sin(u * pi), between(rust, stripe, v * 0.861)];
    });
    for (const edge of e)
      a.line(
        rust,
        Array.from({ length: 6 }, (_, i): Knot => [...ear(edge, i / 5), 0.009 - (0.007 * i) / 5]),
        8,
        2
      );
    for (let i = 0; i < 10; i++)
      blade(
        a,
        ear(0.019 + 0.09 * i, 0.087 + noise(i) * 0.164),
        [s * (0.5 - i * 0.104), 1, 0.057],
        [0, 0, 1],
        0.039,
        0.006,
        'fur',
        flank,
        pale,
        0.02,
        0.18,
        2,
        3
      );
    // Sweep closed lids around the actual cheek plane.
    const eye = (i: number, r: number, dy = 0): Knot => {
      // Find the point where the eye meets the cheek. For any section
      // above the muzzle the positive half-ring rises from -Y to +Y.
      const xx = 0.02 + 0.078 * i,
        yy = 0.016 - 0.016 * sin(i * pi) + 0.003 * i + dy;
      let start = 0.32,
        end = 0.746,
        z = 0;
      for (let k = 0; k < 13; k++) {
        const v = (start + end) * 0.5;
        let lo = -0.249,
          hi = 0.249;
        for (let j = 0; j < 11; j++) {
          const u = (lo + hi) * 0.5;
          if (skull(u, v)[1] < yy) lo = u;
          else hi = u;
        }
        const p = skull((lo + hi) * 0.5, v);
        if (p[0] > xx) start = v;
        else end = v;
        z = p[2];
      }
      return [s * xx, yy, z + 0.001, r];
    };
    a.use('fur').line(
      '#d4ad82',
      Array.from({ length: 8 }, (_, i) => eye(i / 7, 0.004, -0.005)),
      10,
      2
    );
    a.use('ink').line(
      ink,
      Array.from({ length: 8 }, (_, i) => eye(i / 7, 0.0026 + 0.001 * sin((pi * i) / 7), 0.001)),
      9,
      2
    );
    a.use('fur').oval(pale, s * 0.029, -0.056, 0.126, 0.038, 0.027, 0.028, 18);
    for (let j = 0; j < 6; j++) {
      const x = (j % 3) * 0.006;
      a.use('hair').line(
        '#eadabe',
        [
          [s * (0.043 + x), -0.05 - 0.004 * j, 0.15 - x, 0.001],
          [s * (0.103 + x), -0.048 - 0.007 * j, 0.183 - j * 0.005, 0.0008],
          [s * (0.18 + x + 0.005 * j), -0.053 - 0.014 * j, 0.178 - j * 0.013, 0.00021],
        ],
        4,
        3
      );
    }
  }
  a.use('leather').line(
    '#7e4238',
    [
      [0, -0.033, 0.146, 0.013, 0.006],
      [0, -0.039, 0.154, 0.021, 0.006],
      [0, -0.051, 0.155, 0.005, 0.005],
    ],
    11,
    3,
    [1, 0, 0]
  );
  a.mesh(head);
}

export function henPose(
  body: T.Group,
  head: T.Group,
  feet: T.Group[],
  peck: number,
  rest: boolean,
  moving: boolean,
  step: number
) {
  head.rotation.x = rest ? 0.43 : peck * 0.846;
  const pitch = peck * 0.805,
    roll = moving ? Math.sin(step) * 0.081 : 0;
  body.rotation.set(pitch, 0, roll);
  body.position.y = moving ? 0.023 * Math.sin(step) ** 2 : rest ? -0.114 : 0;
  body.scale.y = rest ? 0.859 : 1;
  // The bird rocks back over its toes as the neck extends.
  body.position.z = -0.126 * peck;
  for (const [i, foot] of feet.entries()) {
    // Compensate at the hip for the lean while pecking, so the toes
    // do not arc backwards and lift off the dirt.
    const t = step + pi * i;
    const swing = moving ? 0.476 * Math.sin(t) : 0;
    const lift = moving ? 0.055 * Math.max(0, Math.cos(t)) : 0;
    foot.visible = !rest;
    foot.rotation.set(-pitch - swing, 0, -roll, 'ZXY');
    foot.position.y =
      0.224 * Math.cos(pitch) -
      body.position.z * Math.sin(pitch) -
      body.position.y -
      foot.position.x * Math.sin(roll) +
      lift -
      0.224 * (1 - Math.cos(swing));
    foot.position.z = -0.224 * Math.sin(pitch) - body.position.z * Math.cos(pitch);
  }
}
