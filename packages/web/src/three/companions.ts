import type * as T from 'three';
import { group, tau, pi, tint, between, type Tint, type Vec } from './art';
import { Sculpt, type Knot } from './sculpt';

import { type Surf, type Hue, skin, ease, bell, clamp, noise, cover, blade, clad, plus } from './pelt';

function gaze(eyes: T.Group, rest: T.Group, iris: Tint, lid: Tint, rim: Tint): void {
  const open = new Sculpt(),
    shut = new Sculpt();
  for (const s of [-1, 1]) {
    const at = (t: number, h: number, o: number): Vec => [
      s * (0.118 - 0.39 * t + 0.92 * o),
      0.01 + h,
      0.14 + 0.92 * t + 0.39 * o,
    ];
    const arc = (h: number, o: number, r: number): Knot[] =>
      [
        [-0.028, 0.003, 0.002, 0.001],
        [-0.014, h * 0.8, o, r],
        [0.002, h, o, r],
        [0.016, h * 0.55, o, r],
        [0.031, -0.005, 0.001, 0.001],
      ].map(([t, y, q, w]): Knot => [...at(t, y, q), w]);
    const ball = at(0, 0, 0.001),
      pupil = at(0.002, 0, 0.0065);
    open.use('eye').oval(iris, ...ball, 0.01, 0.0125, 0.02, 14, [0, -s * 0.4, 0]);
    open.oval('#090b0a', ...pupil, 0.0055, 0.0095, 0.0085, 10, [0, -s * 0.4, 0]);
    open.use('skin').line(rim, arc(0.0125, 0.0085, 0.0042), 6, 3);
    open.line(rim, arc(-0.0115, 0.007, 0.003), 6, 3);
    open.line(lid, arc(0.02, 0.006, 0.0045), 6, 3);
    shut.use('skin').grid(
      10,
      6,
      (u, v) => {
        const t = -s * (u * 2 - 1),
          h = v * 2 - 1,
          w = Math.sqrt(Math.max(0, 1 - t * t));
        const p = at(t * 0.029, h * 0.017 * w - 0.003 * t, 0.001 + 0.011 * w * (1 - h * h));
        return [...p, lid, 0.9 + 0.14 * v];
      },
      false
    );
    shut.line(rim, arc(-0.008, 0.0095, 0.0026), 6, 3);
    shut.line(tint(lid, 0.8), arc(0.014, 0.006, 0.003), 6, 3);
  }
  open.mesh(eyes);
  shut.mesh(rest);
}

function mouth(a: Sculpt, surf: Surf, tone: Tint, from: number, to: number): void {
  for (const s of [-1, 1]) {
    const pts = [0, 0.25, 0.5, 0.75, 1].map((q): Knot => {
      const drop = 0.105 - 0.025 * q,
        p = surf(s > 0 ? 1 - drop : 0.5 + drop, from + (to - from) * q);
      return [p[0], p[1], p[2], q === 0 ? 0.0006 : 0.0021];
    });
    a.line(tone, pts, 5, 2);
  }
}

const trunk = [
  [0.4, 0.445, 0.004, 0.004],
  [0.4, 0.43, 0.065, 0.07],
  [0.4, 0.385, 0.115, 0.125],
  [0.4, 0.3, 0.155, 0.17],
  [0.402, 0.18, 0.18, 0.195],
  [0.4, 0.02, 0.172, 0.185],
  [0.405, -0.14, 0.176, 0.19],
  [0.405, -0.28, 0.16, 0.172],
  [0.41, -0.385, 0.105, 0.115],
  [0.412, -0.43, 0.05, 0.055],
  [0.41, -0.445, 0.004, 0.004],
];
const nape = [
  [0.545, 0.36, 0.095, 0.095, 0.75],
  [0.525, 0.315, 0.112, 0.112, 0.75],
  [0.485, 0.265, 0.135, 0.135, 0.6],
  [0.44, 0.2, 0.155, 0.16, 0.35],
  [0.41, 0.1, 0.16, 0.165, 0],
];
const skull = [
  [-0.005, -0.13, 0.006, 0.006],
  [-0.002, -0.105, 0.075, 0.08],
  [0, -0.04, 0.122, 0.125],
  [0.004, 0.05, 0.134, 0.128],
  [0.002, 0.14, 0.12, 0.104],
];

function mossling(
  body: T.Group,
  head: T.Group,
  tail: T.Group,
  eyes: T.Group,
  rest: T.Group,
  coat: Tint,
  trim: Tint
): void {
  const ochre = between('#9b632f', coat, 0.55),
    dark = between('#211914', trim, 0.14);
  const ivory = between('#d8cfb9', trim, 0.15),
    leaf = between('#2f4a29', coat, 0.1),
    dry = between('#70713a', trim, 0.2);
  const a = new Sculpt();
  const torso = skin(
    trunk,
    (c, s, v) => 1 + 0.012 * Math.sin(c * 9 + v * 31) - 0.035 * bell(v - 0.56, 0.12) * bell(s + 0.25, 0.4)
  );
  const neck = skin(nape);
  const pelt: Hue = (p, u) => {
    const s = Math.sin(tau * u),
      saddle = between(ochre, dark, 0.48 * ease(0.5, 1, s));
    return between(saddle, ivory, ease(0.3, 0.8, -s) * (0.3 + 0.7 * ease(0.02, 0.3, p[2])));
  };
  const frost = (b: Tint) => between(b, ivory, 0.22);
  a.use('fur');
  cover(a, torso, 40, 32, pelt);
  cover(a, neck, 32, 12, pelt);
  clad(
    a,
    torso,
    { v0: 0.1, v1: 0.96, rows: 20, cols: 26, u0: 0, u1: 1, len: 0.07, wid: 0.72, lift: 0.1, kind: 'fur' },
    pelt,
    frost
  );
  clad(
    a,
    neck,
    { v0: 0.08, v1: 0.88, rows: 7, cols: 20, u0: 0, u1: 1, len: 0.075, wid: 0.75, lift: 0.18, kind: 'fur' },
    pelt,
    frost
  );
  a.use('clay');
  for (let i = 0; i < 17; i++) {
    const q = i / 16,
      s = (i % 3) - 1,
      v = 0.12 + q * 0.62;
    const p = i < 6 ? neck(0.25 - s * 0.045, 0.12 + i * 0.13) : torso(0.25 - s * 0.03, v);
    blade(
      a,
      plus(p, [0, -0.004, 0]),
      [s * 0.5, 0.62 - q * 0.3, -0.85],
      [s * 0.4, 0.8, 0.5],
      0.115 - q * 0.045,
      0.033 - q * 0.01,
      'oak',
      tint(leaf, 0.8 + 0.4 * noise(i)),
      between(leaf, dry, 0.2 + 0.4 * noise(i + 40)),
      -0.15,
      0.2,
      4,
      16
    );
  }
  a.mesh(body);

  const face = skin(
    [
      ...skull,
      [-0.02, 0.205, 0.083, 0.078],
      [-0.034, 0.275, 0.053, 0.052],
      [-0.042, 0.345, 0.036, 0.034],
      [-0.044, 0.385, 0.024, 0.022],
      [-0.044, 0.395, 0.003, 0.003],
    ],
    (c, s, v) =>
      1 +
      0.045 * bell(s - 0.5, 0.2) * bell(v - 0.43, 0.09) -
      0.05 * bell(s - 0.15, 0.25) * bell(v - 0.62, 0.1) +
      0.025 * bell(s + 0.4, 0.25) * bell(v - 0.34, 0.1)
  );
  const mark: Hue = (p, u) => {
    const s = Math.sin(tau * u),
      line = 0.014 - 0.26 * Math.max(0, p[2] - 0.14) + 0.12 * Math.max(0, 0.1 - p[2]);
    const mask = bell(p[1] - line, 0.027) * ease(-0.07, 0.05, p[2]);
    const blaze = ease(0.88, 1, s) * ease(0.0, 0.12, p[2]) * 0.65;
    const base = between(ochre, ivory, ease(0.18, 0.5, -s));
    return between(between(base, dark, clamp(mask * 1.15)), dark, Math.max(blaze, ease(0.366, 0.382, p[2])));
  };
  a.use('fur');
  cover(a, face, 44, 36, mark);
  clad(
    a,
    face,
    { v0: 0.12, v1: 0.46, rows: 9, cols: 20, u0: 0, u1: 1, len: 0.055, wid: 0.7, lift: 0.1, kind: 'fur', flow: -1 },
    mark,
    frost
  );
  for (const s of [-1, 1]) {
    const root: Vec = [s * 0.078, 0.085, -0.015],
      d: Vec = [s * 0.3, 0.82, -0.58];
    blade(a, root, d, [s * 0.5, -0.45, -0.75], 0.185, 0.047, 'ear', ochre, dark, 0.1, 0.5, 6, 10);
    blade(
      a,
      plus(root, [s * -0.001, 0.008, 0.006]),
      d,
      [s * -0.5, 0.45, 0.75],
      0.158,
      0.037,
      'ear',
      dark,
      ivory,
      -0.1,
      -0.5,
      6,
      10
    );
    for (let i = 0; i < 5; i++)
      blade(
        a,
        [s * (0.105 - i * 0.004), -0.045 - i * 0.012, 0.035 - i * 0.012],
        [s * 0.55, -0.45, -0.8],
        [s, 0.1, 0.2],
        0.085,
        0.013,
        'fur',
        ivory,
        ochre,
        -0.1,
        0.2
      );
    for (let i = 0; i < 4; i++)
      a.line(
        dark,
        [
          [s * 0.036, -0.04 - i * 0.004, 0.325 + i * 0.008, 0.0009],
          [s * 0.09, -0.045 - i * 0.009, 0.32, 0.0006],
          [s * 0.145, -0.065 - i * 0.013, 0.285, 0.0002],
        ],
        3,
        2
      );
  }
  a.use('leather');
  cover(
    a,
    skin([
      [-0.036, 0.37, 0.019, 0.015],
      [-0.036, 0.39, 0.018, 0.014],
      [-0.038, 0.403, 0.002, 0.002],
    ]),
    14,
    7,
    () => dark
  );
  mouth(a, face, dark, 0.6, 0.95);
  a.use('clay');
  for (let i = 0; i < 13; i++) {
    const s = (i % 3) - 1,
      p = face(0.25 - s * 0.055, 0.44 - i * 0.026);
    blade(
      a,
      plus(p, [0, -0.004, 0]),
      [s * 0.42, 0.55 + i * 0.02, -0.8],
      [s * 0.3, 0.8, 0.55],
      0.075 + i * 0.004,
      0.021 + i * 0.001,
      'oak',
      tint(leaf, 0.85 + 0.35 * noise(i + 70)),
      between(leaf, dry, 0.35 * noise(i + 90)),
      -0.12,
      0.2,
      4,
      16
    );
  }
  a.mesh(head);

  const brush = skin([
    [0, 0.06, 0.035, 0.035],
    [0, -0.02, 0.045, 0.045, -0.05],
    [0.01, -0.12, 0.066, 0.065, -0.2],
    [0.04, -0.25, 0.088, 0.084, -0.35],
    [0.1, -0.38, 0.078, 0.074, -0.5],
    [0.17, -0.49, 0.043, 0.043, -0.5],
    [0.22, -0.57, 0.003, 0.003, -0.5],
  ]);
  const plume: Hue = (_p, u, v) =>
    between(between(ochre, ivory, 0.5 * ease(0.3, 1, -Math.sin(tau * u))), dark, ease(0.6, 0.82, v));
  a.use('fur');
  cover(a, brush, 32, 28, plume);
  clad(
    a,
    brush,
    {
      v0: 0.14,
      v1: 0.97,
      rows: 16,
      cols: 18,
      u0: 0,
      u1: 1,
      len: 0.125,
      wid: 0.8,
      lift: 0.2,
      kind: 'fur',
      curve: -0.08,
    },
    plume,
    frost
  );
  a.mesh(tail);
  gaze(eyes, rest, '#80551f', between(dark, ochre, 0.2), dark);
}

function pebblit(
  body: T.Group,
  head: T.Group,
  tail: T.Group,
  eyes: T.Group,
  rest: T.Group,
  coat: Tint,
  trim: Tint
): void {
  const stone = between('#68695f', coat, 0.5),
    deep = between('#35352f', coat, 0.22);
  const hide = between('#77695a', trim, 0.25),
    amber = between('#a7661c', trim, 0.2);
  const a = new Sculpt(),
    torso = skin(trunk),
    neck = skin(nape);
  const under: Hue = (p, u) =>
    between(deep, hide, ease(0.1, 0.65, -Math.sin(tau * u)) * (0.8 + 0.2 * Math.sin(p[2] * 130)));
  const strata: Hue = (p) => between(stone, deep, 0.3 + 0.25 * Math.sin(p[1] * 105 + p[2] * 19));
  const worn = (b: Tint) => between(b, hide, 0.38);
  const shard = (p: Vec, h: number, i: number) => {
    const x = (noise(i) - 0.5) * 0.018;
    a.line(
      tint(amber, 0.8 + 0.5 * noise(i + 3)),
      [
        [p[0], p[1] - 0.008, p[2], h * 0.24],
        [p[0] + x * 0.4, p[1] + h * 0.55, p[2] - h * 0.22, h * 0.2],
        [p[0] + x, p[1] + h, p[2] - h * 0.55, 0.0006],
      ],
      5,
      1
    );
  };
  a.use('leather');
  cover(a, torso, 40, 32, under);
  cover(a, neck, 32, 12, under);
  a.use('clay');
  clad(
    a,
    neck,
    {
      v0: 0.05,
      v1: 0.7,
      rows: 4,
      cols: 11,
      u0: -0.06,
      u1: 0.56,
      len: 0.085,
      wid: 0.66,
      lift: 0.15,
      kind: 'scale',
      m: 4,
      k: 5,
    },
    strata,
    worn
  );
  clad(
    a,
    torso,
    {
      v0: 0.22,
      v1: 0.97,
      rows: 13,
      cols: 13,
      u0: -0.09,
      u1: 0.59,
      len: 0.108,
      wid: 0.68,
      lift: 0.14,
      kind: 'scale',
      m: 4,
      k: 5,
      cup: 0.32,
    },
    strata,
    worn
  );
  a.use('lacquer');
  for (let i = 0; i < 20; i++) {
    const p = torso(0.25 + (noise(i + 20) - 0.5) * 0.035, 0.28 + i * 0.031);
    shard(plus(p, [0, 0.002, 0]), 0.026 + 0.022 * noise(i + 8), i);
  }
  a.mesh(body);

  const face = skin(
    [
      ...skull,
      [-0.018, 0.215, 0.088, 0.073],
      [-0.036, 0.3, 0.056, 0.045],
      [-0.052, 0.385, 0.033, 0.027],
      [-0.06, 0.44, 0.018, 0.015],
      [-0.061, 0.45, 0.003, 0.003],
    ],
    (c, s, v) =>
      1 + 0.05 * bell(s - 0.5, 0.18) * bell(v - 0.43, 0.09) - 0.045 * bell(s - 0.05, 0.2) * bell(v - 0.66, 0.13)
  );
  const muzzle: Hue = (p, u) =>
    between(
      between(stone, hide, ease(-0.15, 0.5, -Math.sin(tau * u))),
      deep,
      Math.max(0.3 * bell(p[1] - 0.01, 0.03), ease(0.415, 0.44, p[2]))
    );
  a.use('leather');
  cover(a, face, 44, 36, muzzle);
  mouth(a, face, deep, 0.66, 0.95);
  for (const s of [-1, 1])
    a.line(
      '#171713',
      [
        [s * 0.012, -0.053, 0.434, 0.0008],
        [s * 0.017, -0.054, 0.426, 0.0028],
        [s * 0.019, -0.05, 0.415, 0.0006],
      ],
      5,
      2
    );
  a.use('clay');
  clad(
    a,
    face,
    {
      v0: 0.1,
      v1: 0.76,
      rows: 9,
      cols: 9,
      u0: 0.075,
      u1: 0.425,
      len: 0.068,
      wid: 0.66,
      lift: 0.11,
      kind: 'scale',
      flow: -1,
      m: 4,
      k: 5,
    },
    strata,
    worn
  );
  for (const s of [-1, 1]) {
    blade(
      a,
      [s * 0.112, 0.045, 0.025],
      [s * 0.42, 0.22, -0.9],
      [s, 0.35, 0.25],
      0.095,
      0.027,
      'scale',
      stone,
      hide,
      0.05,
      0.4,
      4,
      7
    );
    for (let i = 0; i < 3; i++)
      blade(
        a,
        [s * 0.117, -0.03 - i * 0.022, 0.06 - i * 0.018],
        [s * 0.14, -0.12, -1],
        [s, -0.2, 0.1],
        0.085,
        0.019,
        'scale',
        stone,
        hide,
        0,
        0.3,
        4,
        5
      );
  }
  a.use('lacquer');
  for (let i = 0; i < 6; i++)
    shard(plus(face(0.25 + (noise(i) - 0.5) * 0.03, 0.4 - i * 0.045), [0, 0.009, 0]), 0.018 + i * 0.003, i + 50);
  a.mesh(head);

  const spine = skin([
    [-0.015, 0.07, 0.095, 0.09],
    [-0.015, -0.03, 0.108, 0.088, 0.06],
    [-0.032, -0.15, 0.098, 0.073, 0.12],
    [-0.055, -0.29, 0.077, 0.054, 0.12],
    [-0.072, -0.43, 0.05, 0.035, 0.08],
    [-0.08, -0.55, 0.025, 0.018, 0],
    [-0.08, -0.63, 0.003, 0.003, 0],
  ]);
  a.use('leather');
  cover(a, spine, 32, 28, under);
  a.use('clay');
  clad(
    a,
    spine,
    {
      v0: 0.12,
      v1: 0.96,
      rows: 13,
      cols: 10,
      u0: -0.1,
      u1: 0.6,
      len: 0.105,
      wid: 0.68,
      lift: 0.13,
      kind: 'scale',
      m: 4,
      k: 5,
      cup: 0.32,
    },
    strata,
    worn
  );
  a.use('lacquer');
  for (let i = 0; i < 12; i++) shard(plus(spine(0.25, 0.2 + i * 0.058), [0, 0.01, 0]), 0.032 - i * 0.0015, i + 80);
  a.mesh(tail);
  gaze(eyes, rest, '#704719', between(stone, hide, 0.4), deep);
}

function reedfin(
  body: T.Group,
  head: T.Group,
  tail: T.Group,
  eyes: T.Group,
  rest: T.Group,
  wings: T.Group[],
  coat: Tint,
  trim: Tint
): void {
  const teal = between('#286b70', coat, 0.5),
    slate = between('#26383e', coat, 0.22);
  const ivory = between('#d5cdb7', trim, 0.14),
    gold = between('#80622b', trim, 0.2);
  const gleam = between(between('#4c9693', coat, 0.25), trim, 0.12);
  const a = new Sculpt(),
    torso = skin(trunk),
    neck = skin(nape);
  const sheen = (b: Tint) => between(b, gleam, 0.42);
  const plumage: Hue = (p, u) => {
    const s = Math.sin(tau * u),
      streak = 0.5 + 0.5 * Math.sin(u * 91 + p[2] * 24);
    const back = between(teal, slate, 0.2 + 0.45 * streak);
    return between(
      back,
      between(ivory, slate, 0.2 * streak),
      ease(0.12, 0.62, -s) * (0.55 + 0.45 * ease(-0.15, 0.2, p[2]))
    );
  };
  a.use('fur');
  cover(a, torso, 40, 32, plumage);
  cover(a, neck, 32, 12, plumage);
  clad(
    a,
    torso,
    { v0: 0.1, v1: 0.96, rows: 15, cols: 18, u0: 0, u1: 1, len: 0.09, wid: 0.7, lift: 0.07, kind: 'feather', k: 5 },
    plumage,
    sheen
  );
  clad(
    a,
    neck,
    { v0: 0.06, v1: 0.88, rows: 7, cols: 18, u0: 0, u1: 1, len: 0.08, wid: 0.7, lift: 0.1, kind: 'feather', k: 5 },
    plumage,
    sheen
  );
  for (let i = 0; i < 15; i++) {
    const q = i / 7 - 1;
    blade(
      a,
      neck(0.75 + q * 0.11, 0.2 + 0.2 * noise(i)),
      [q * 0.2, -1, -0.12],
      [q * 0.5, 0.1, 1],
      0.12 + 0.055 * noise(i + 4),
      0.008,
      'fur',
      ivory,
      between(ivory, slate, 0.45),
      -0.08,
      0.3,
      2,
      7
    );
  }
  a.mesh(body);

  const face = skin(
    [
      ...skull,
      [-0.002, 0.195, 0.082, 0.07],
      [-0.012, 0.245, 0.045, 0.043],
      [-0.018, 0.285, 0.026, 0.027],
      [-0.02, 0.31, 0.016, 0.016],
      [-0.02, 0.32, 0.003, 0.003],
    ],
    (c, s, v) => 1 + 0.04 * bell(s - 0.5, 0.2) * bell(v - 0.43, 0.09)
  );
  const cap: Hue = (p, u) => {
    const s = Math.sin(tau * u),
      stripe = bell(p[1] - 0.012 - 0.15 * Math.max(0, 0.14 - p[2]), 0.022);
    return between(
      between(between(teal, slate, 0.5 * ease(0.55, 1, s)), ivory, ease(0.08, 0.4, -s)),
      slate,
      0.9 * stripe
    );
  };
  a.use('fur');
  cover(a, face, 44, 36, cap);
  clad(
    a,
    face,
    {
      v0: 0.1,
      v1: 0.41,
      rows: 8,
      cols: 18,
      u0: 0,
      u1: 1,
      len: 0.052,
      wid: 0.7,
      lift: 0.07,
      kind: 'feather',
      flow: -1,
      k: 5,
    },
    cap,
    sheen
  );
  for (let i = 0; i < 9; i++) {
    const q = (i - 4) / 4;
    blade(
      a,
      [q * 0.045, 0.105 - Math.abs(q) * 0.012, -0.015 - 0.02 * (i % 2)],
      [q * 0.16, 0.3 - 0.12 * Math.abs(q), -1],
      [q * 0.3, 1, 0.2],
      0.27 - 0.1 * Math.abs(q),
      0.0105,
      'fur',
      slate,
      i % 2 ? gleam : teal,
      -0.2,
      0.3,
      2,
      10
    );
  }
  a.use('lacquer');
  const horn: Hue = (p) => between(gold, slate, 0.2 + 0.5 * ease(0.36, 0.57, p[2]));
  cover(
    a,
    skin(
      [
        [-0.012, 0.2, 0.04, 0.026],
        [-0.014, 0.27, 0.028, 0.021],
        [-0.02, 0.38, 0.016, 0.013],
        [-0.028, 0.5, 0.008, 0.007],
        [-0.033, 0.575, 0.001, 0.001],
      ],
      (c, s) => 1 + 0.1 * bell(s - 1, 0.12)
    ),
    16,
    14,
    horn
  );
  cover(
    a,
    skin([
      [-0.034, 0.21, 0.034, 0.018],
      [-0.035, 0.28, 0.022, 0.014],
      [-0.036, 0.38, 0.012, 0.009],
      [-0.036, 0.48, 0.006, 0.005],
      [-0.035, 0.56, 0.001, 0.001],
    ]),
    16,
    14,
    (p) => tint(horn(p, 0, 0), 0.78)
  );
  for (const s of [-1, 1])
    a.line(
      '#15191a',
      [
        [s * 0.025, -0.006, 0.275, 0.0005],
        [s * 0.022, -0.008, 0.295, 0.002],
        [s * 0.018, -0.011, 0.32, 0.0005],
      ],
      5,
      2
    );
  a.mesh(head);

  a.use('fur');
  cover(
    a,
    skin([
      [0, 0.06, 0.05, 0.045],
      [-0.005, -0.03, 0.05, 0.035],
      [-0.012, -0.1, 0.035, 0.018],
      [-0.018, -0.15, 0.003, 0.003],
    ]),
    20,
    8,
    () => teal
  );
  for (let layer = 0; layer < 2; layer++) {
    const count = layer ? 6 : 7;
    for (let i = 0; i < count; i++) {
      const q = (i / (count - 1)) * 2 - 1;
      blade(
        a,
        [q * 0.035, layer * 0.016 - Math.abs(q) * 0.008, -0.02],
        [q * 0.3, -0.13 + layer * 0.05, -1],
        [q * 0.25, 1, 0],
        (layer ? 0.2 : 0.29) - 0.035 * Math.abs(q),
        0.025,
        'feather',
        layer ? teal : slate,
        layer ? gleam : between(slate, ivory, 0.22),
        -0.06,
        0.2,
        4,
        8
      );
    }
  }
  a.mesh(tail);

  const layers = [
    [8, 0.33, -0.15, 0.019],
    [9, 0.26, -0.08, 0.018],
    [9, 0.155, -0.035, 0.018],
    [8, 0.095, 0.025, 0.018],
  ];
  for (const s of [-1, 1]) {
    const wing = group(body, s * 0.15, 0.49, 0.17),
      shell = skin([
        [-0.01, 0.055, 0.004, 0.01],
        [-0.015, 0.025, 0.018, 0.05],
        [-0.025, -0.08, 0.023, 0.083],
        [-0.03, -0.2, 0.018, 0.075],
        [-0.025, -0.31, 0.01, 0.045],
        [-0.02, -0.38, 0.002, 0.006],
      ]);
    a.use('fur');
    cover(
      a,
      (u, v) => plus(shell(u, v), [s * (0.018 - 0.035 * v * v), 0, 0]),
      16,
      12,
      () => slate
    );
    layers.forEach(([count, len, z, wid], j) => {
      for (let i = 0; i < count; i++) {
        const q = i / (count - 1),
          id = j * 20 + i;
        const tone = between(j ? teal : slate, slate, 0.4 * noise(id));
        blade(
          a,
          [s * (0.034 + j * 0.0045 - 0.012 * Math.abs(q - 0.5)), 0.046 - q * 0.135, z + 0.018 * Math.sin(pi * q)],
          [-s * (0.13 - j * 0.02), 0.03 + (q - 0.5) * 0.16, -1],
          [s, 0.28 - q * 0.35, 0],
          len * (1.06 - 0.24 * q),
          wid,
          'feather',
          tone,
          j ? between(tone, gleam, 0.6) : between(slate, gleam, 0.22),
          -0.02,
          0.22,
          4,
          8
        );
      }
    });
    a.mesh(wing);
    wings.push(wing);
  }
  gaze(eyes, rest, '#a27b2e', between(slate, teal, 0.4), slate);
}

export function companion(
  body: T.Group,
  head: T.Group,
  tail: T.Group,
  eyes: T.Group,
  rest: T.Group,
  wings: T.Group[],
  coat: Tint,
  trim: Tint,
  rock: boolean,
  fin: boolean
): void {
  if (rock) pebblit(body, head, tail, eyes, rest, coat, trim);
  else if (fin) reedfin(body, head, tail, eyes, rest, wings, coat, trim);
  else mossling(body, head, tail, eyes, rest, coat, trim);
}

// Independent upper and lower links let the knee fold alongside the
// resting body while the claws remain supported on the ground.
export function smallStride(legs: T.Group[], coat: Tint, trim: Tint, rock: boolean, fin: boolean) {
  const a = new Sculpt();
  const fur = rock
    ? between(coat, '#675446', 0.55)
    : fin
      ? between(coat, '#42595b', 0.721)
      : between(coat, '#95572a', 0.42);
  const sock = rock
    ? between('#2e2723', coat, 0.23)
    : fin
      ? between('#6c4426', trim, 0.223)
      : between('#27221e', coat, 0.165);
  const horn = rock ? '#b49967' : fin ? '#272016' : '#30241c';
  const radius = fin ? 0.038 : rock ? 0.062 : 0.051;
  const shin = fin ? 0.018 : rock ? 0.043 : 0.031;
  const heel = fin ? 0.019 : rock ? 0.043 : 0.037;
  const limbs = legs.map((limb, i) => {
    const front = i % 2 === 1;
    const k = front ? 1 : 1.17;
    a.use(rock ? 'clay' : 'fur').form(
      fur,
      [
        [-0.232, 0.009],
        [-0.212, radius * 0.713],
        [-0.168, radius * 0.83],
        [-0.138, radius * 0.918],
        [-0.079, k * radius * 1.249],
        [-0.023, k * radius * 1.26],
        [0.036, k * radius],
        [0.063, 0.019],
      ],
      16,
      (p, t, v) => {
        p[2] += 0.012 * Math.sin(v * pi) * (front ? -1 : 1);
        p[4] = 0.833 + 0.294 * v + 0.045 * Math.sin(7 * t);
      }
    );
    if (rock)
      for (let j = 0; j < 4; j++) {
        const layer = -0.037 - j * 0.039,
          r = radius * (1.351 - 0.105 * j) * k;
        a.form(
          tint(fur, 0.899 + 0.072 * j),
          [
            [layer - 0.045, r * 0.76],
            [layer - 0.042, r],
            [layer - 0.026, r],
            [layer, r * 0.85],
          ],
          10,
          (p, t) => {
            p[1] += 0.0067 * Math.sin(t * 5);
          }
        );
      }
    const thigh = a.mesh(limb);
    const knee = group(limb);
    a.use(fin ? 'leather' : 'fur').form(
      sock,
      [
        [-0.202, shin * 0.422],
        [-0.192, shin * 0.825],
        [-0.127, shin * 0.816],
        [-0.112, shin * 0.978],
        [-0.085, shin * 1.04],
        [-0.062, shin * 0.99],
        [-0.038, shin * 1.138],
        [0.012, shin * 1.273],
        [0.026, 0.008],
      ],
      13,
      (p, t, v) => {
        const offset = front ? -0.007 : -0.031;
        p[2] += offset * Math.sin(v * pi);
        p[4] = 0.88 + 0.093 * Math.sin(31 * v + 2 * t);
      }
    );
    if (!fin)
      a.use('fur').form(
        fur,
        [
          [-0.119, 0.01, -0.018],
          [-0.069, radius * 0.795, -0.013],
          [-0.052, radius * 0.824, -0.011],
          [0.016, radius * 0.691],
        ],
        13
      );
    if (fin)
      for (let k = 0; k < 8; k++)
        a.piping(
          '#946533',
          -0.176 + 0.012 * k,
          0.016,
          0.016,
          0.0016,
          (front ? -0.007 : -0.031) * Math.sin((k + 1) * 0.2),
          0,
          13
        );
    const calf = a.mesh(knee);
    const foot = group(limb);
    a.use('leather').form(
      sock,
      [
        [-heel, 0.021, 0.033, 0.014],
        [-heel + 0.011, radius, 0.064, 0.026],
        [-0.008, radius * 0.863, 0.054, 0.017],
        [0.016, shin * 0.821, shin * 0.874, 0.002],
        [0.024, 0.006],
      ],
      14
    );
    for (let k = -1; k <= 1; k++) {
      const side = k * (fin ? 0.045 : 0.029);
      const end = (rock ? 0.091 : fin ? 0.107 : 0.089) - Math.abs(k) * 0.013;
      const width = fin ? 0.011 : radius * 0.371;
      if (fin) {
        a.line(
          sock,
          [
            [0, 0, 0, width],
            [side * 0.6, -0.007, end * 0.52, width * 0.833],
            [side, -0.011, end, width * 0.661],
          ],
          7,
          2
        );
      } else {
        a.oval(sock, side, -heel + width * 0.878, end - 0.026, width, 0.876 * width, 0.033, 13, [
          -0.05,
          0.157 * k,
          0,
        ]);
      }
      a.use('lacquer').line(
        horn,
        [
          [side, fin ? -0.009 : -0.014, end - 0.016, width * 0.46],
          [side, fin ? -0.012 : -0.018, end + 0.006, width * 0.433],
          [side, -heel + 0.003, end + (rock ? 0.046 : 0.018), 0.001],
        ],
        7,
        2
      );
      a.use('leather');
    }
    a.mesh(foot);
    return { thigh, knee, calf, foot, front };
  });
  return (i: number, asleep: boolean, height: number, reach: number, lift: number) => {
    const { thigh, knee, calf, foot, front } = limbs[i];
    const leg = legs[i];
    const base = asleep ? (front ? 0.404 : 0.374) : 0.404 - 0.38 * height;
    leg.position.y = base;
    const advance = asleep ? (front ? 0.052 : -0.019) : reach;
    const drop = base + height - heel - lift;
    const length = Math.hypot(drop, advance);
    const link = Math.max(0.196, length * 0.5);
    const bend = Math.acos(Math.min(1, length / (link * 2))) * (front ? 1 : -1);
    const angle = Math.atan2(-advance, drop);
    thigh.scale.y = calf.scale.y = link / 0.196;
    thigh.rotation.x = angle + bend;
    knee.rotation.x = angle - bend;
    knee.position.set(0, -Math.cos(thigh.rotation.x) * link, -Math.sin(thigh.rotation.x) * link);
    foot.position.set(0, -drop, advance);
    foot.rotation.x = lift * 2.62;
  };
}
