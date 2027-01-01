import type * as T from 'three';
import { between, tint, pi, group, tau, type Vec, type Tint } from './art';
import { Sculpt, sin, cos, type Knot } from './sculpt';
import { skin, bell, ease, blade, cover, clad, noise, type Hue } from './pelt';

const dark = '#221d1c',
  nose = '#3e2a24',
  straw = '#b59571',
  ivory = '#d3c4ac';
const { abs, max } = Math;

function coatOf(main: Tint, mark: Tint, cat: boolean) {
  const guard = between(main, cat ? '#9a886d' : '#564236', cat ? 0.597 : 0.544);
  const black = between(dark, mark, 0.227);
  const light = between(guard, ivory, cat ? 0.699 : 0.214);
  const tawny = between(guard, cat ? '#b3814c' : '#99693b', 0.446);
  return { guard, black, light, tawny };
}
type Coat = ReturnType<typeof coatOf>;

// A deep ribcage rises into the scapula, tucked behind the elbow and
// narrowing at the loin. A boar carries most of its weight in front.
function trunk(a: Sculpt, tones: Coat, cat: boolean) {
  const { guard, black, light, tawny } = tones;
  const surface = skin(
    cat
      ? [
          [0.821, 0.813, 0.009, 0.012],
          [0.819, 0.756, 0.11, 0.125],
          [0.796, 0.676, 0.163, 0.185],
          [0.772, 0.541, 0.205, 0.239],
          [0.706, 0.397, 0.231, 0.283],
          [0.684, 0.271, 0.243, 0.277],
          [0.686, 0.036, 0.221, 0.248],
          [0.707, -0.144, 0.184, 0.191],
          [0.721, -0.271, 0.184, 0.201],
          [0.722, -0.41, 0.223, 0.239],
          [0.713, -0.538, 0.219, 0.237],
          [0.721, -0.648, 0.166, 0.162],
          [0.739, -0.706, 0.076, 0.076],
          [0.751, -0.717, 0.008, 0.008],
        ]
      : [
          [0.812, 0.81, 0.021, 0.021],
          [0.814, 0.723, 0.154, 0.2],
          [0.788, 0.61, 0.241, 0.298],
          [0.756, 0.493, 0.278, 0.341],
          [0.762, 0.363, 0.304, 0.388],
          [0.758, 0.222, 0.308, 0.383],
          [0.722, 0.087, 0.294, 0.365],
          [0.695, -0.124, 0.266, 0.308],
          [0.692, -0.257, 0.253, 0.273],
          [0.697, -0.401, 0.251, 0.279],
          [0.702, -0.542, 0.226, 0.257],
          [0.704, -0.682, 0.166, 0.164],
          [0.713, -0.755, 0.09, 0.079],
          [0.72, -0.771, 0.003, 0.003],
        ],
    (x, y, t) => 1 + 0.081 * bell(t - 0.258, 0.056) * bell(abs(x) - 0.873, 0.121) + 0.016 * cos(11 * t + 4 * y)
  );
  const shade: Hue = (p, u, v) => {
    const [x, y, z] = p;
    const axis = sin(tau * u);
    const flank = ease(0.264, 0.986, abs(x) * 5);
    const patch = 0.5 + 0.29 * sin(9 * z + 5.41 * y) + 0.18 * cos(13 * y - 3 * x);
    let col = between(guard, tawny, flank * patch * 0.81);
    const venter = ease(-0.38, -0.849, axis);
    col = between(col, light, venter);
    col = between(col, black, (cat ? 0.483 : 0.702) * ease(0.587, 0.994, axis));
    // Broken rosettes wrap over the spine and fade toward the belly.
    const bands = sin(z * 32.48 + sin(y * 24) + 5 * x) + 0.51 * cos(41 * y + x * 21 + sin(v * 11));
    const marks = ease(0.72, 1.31, bands) * ease(0.444, 0.51, y) * (0.88 - 0.21 * axis);
    return between(col, black, (cat ? 0.684 : 0.201) * marks);
  };
  a.use('fur');
  cover(a, surface, 61, 64, shade);
  clad(
    a,
    surface,
    {
      kind: 'fur',
      v0: 0.156,
      v1: 0.863,
      rows: 21,
      cols: 38,
      u0: -0.057,
      u1: 0.551,
      len: cat ? 0.064 : 0.092,
      wid: 0.741,
      lift: 0.346,
      curve: -0.18,
      cup: 0.111,
      k: 3,
    },
    shade,
    (col) => tint(col, 1.117)
  );
  const neck = skin([
    [0.869, 0.769, 0.107, 0.109, 0.62],
    [0.841, 0.687, 0.177, 0.197, 0.46],
    [0.771, 0.55, 0.191, 0.215, 0.31],
    [0.732, 0.427, 0.205, 0.233, 0.24],
  ]);
  cover(a, neck, 33, 14, shade);
  if (!cat)
    for (let j = 0; j < 31; j++) {
      const f = 0.182 + (0.467 * j) / 31;
      for (let i = -2; i <= 2; i++) {
        const t = 0.25 + i * 0.017 + 0.013 * noise(i + j * 26);
        blade(
          a,
          surface(t, f),
          [0.113 * sin(i + j), 0.652, -1],
          [0.312 * i, 1, 0.43],
          0.071 + noise(j * 31 - i) * 0.07 + 0.043 * bell(f - 0.32, 0.12),
          0.032,
          'fur',
          tint(black, 0.873 + 0.14 * noise(i * 25 + j)),
          between(black, straw, 0.22),
          -0.232,
          0.31,
          2,
          4
        );
      }
    }
}

function ear(a: Sculpt, s: number, tones: Coat, cat: boolean) {
  const { black, guard, light } = tones;
  const root: Vec = [s * 0.138, 0.114, cat ? 0 : -0.014];
  const d: Vec = [s * (cat ? 0.313 : 0.773), 1, cat ? -0.06 : -0.492];
  const n: Vec = [0.213 * s, -0.022, 1];
  const len = cat ? 0.189 : 0.232;
  // Back, ridged rim, shadowed concha, two tufts on the inside edge.
  for (const [depth, spread, c] of [
    [-0.012, 1, black],
    [0.001, 0.94, guard],
    [0.012, 0.764, '#573f35'],
    [0.018, 0.548, '#896354'],
  ] as const) {
    blade(
      a,
      [root[0], root[1], root[2] + depth],
      d,
      n,
      len * spread ** 0.39,
      (cat ? 0.099 : 0.132) * spread,
      'ear',
      c,
      c,
      -0.178,
      0.392,
      9,
      12
    );
  }
  for (let i = 0; i < 12; i++) {
    const t = i * 0.082;
    blade(
      a,
      [s * (0.075 + 0.13 * t), 0.103 + 0.022 * sin(pi * t), 0.039],
      [s * (0.255 - t), 1, 0.052],
      n,
      0.087 - 0.041 * noise(i),
      0.009,
      'fur',
      guard,
      i % 3 ? light : guard,
      0.049
    );
  }
  if (cat)
    for (let i = 0; i < 12; i++) {
      const t = (i - 6) * 0.0018;
      blade(
        a,
        [s * (0.179 + t), 0.249, -0.015],
        [s * (0.141 + 31 * t), 1, -0.446],
        [0, 0, 1],
        0.12 - 0.048 * noise(i * 1.19),
        0.008,
        'fur',
        black,
        dark,
        -0.377,
        0.31,
        2,
        5
      );
    }
}

function eyesFor(a: Sculpt, eyes: T.Group, rest: T.Group, tones: Coat, cat: boolean) {
  const { black, guard } = tones;
  const shut = new Sculpt();
  for (const side of [-1, 1]) {
    const angle = cat ? 0.661 : 1.012;
    const x = cat ? 0.117 : 0.168,
      y = cat ? 0.049 : 0.037,
      z = cat ? 0.143 : 0.169;
    const k = cat ? 1 : 0.764;
    const point = (v: number, h: number, depth: number): Vec => [
      side * (x + k * (cos(angle) * v + sin(angle) * depth)),
      y + k * (h + 0.265 * v),
      z + k * (-sin(angle) * v + cos(angle) * depth),
    ];
    const rot: Vec = [-0.023, side * angle, 0.197 * side];
    a.use('ink').oval(black, ...point(0, 0, 0.0), 0.046 * k, 0.036 * k, 0.019 * k, 22, rot);
    a.use('eye').oval(cat ? '#b58b39' : '#735132', ...point(0, 0, 0.006), 0.037 * k, 0.027 * k, 0.018 * k, 23, rot);
    a.oval('#171312', ...point(-0.002, 0, 0.012), k * (cat ? 0.011 : 0.019), 0.023 * k, 0.015 * k, 19, rot);
    a.oval('#f2eee0', ...point(-0.008, 0.009, 0.028), 0.0047 * k, 0.004 * k, 0.0028 * k, 8, rot);
    for (const sign of [-1, 1]) {
      const lid: Knot[] = [],
        crease: Knot[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10,
          curve = sin(pi * t);
        const h = 0.024 * curve * sign - (1 - curve) * 0.002;
        lid.push([...point((t - 0.5) * 0.098, h, 0.012 * curve), k * (0.004 + 0.006 * curve)]);
        crease.push([...point((t - 0.5) * 0.12, h * 1.33 + 0.029 * sign, -0.015), k * (0.011 + 0.017 * curve)]);
      }
      a.use('skin').line(black, lid, 8, 2);
      a.use('fur').line(sign > 0 ? guard : tones.light, crease, 10, 2);
    }
    shut.use('fur').oval(guard, ...point(0, 0, -0.002), 0.052 * k, 0.036 * k, 0.021 * k, 19, rot);
    const line: Knot[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      line.push([...point((t - 0.5) * 0.097, -0.013 * sin(pi * t), 0.019 * sin(pi * t)), 0.004 * k]);
    }
    shut.use('ink').line(black, line, 6, 1);
  }
  a.mesh(eyes);
  shut.mesh(rest);
}

function skull(a: Sculpt, tones: Coat, cat: boolean) {
  const { guard, light, tawny, black } = tones;
  const face = skin(
    cat
      ? [
          [-0.01, -0.163, 0.008, 0.009],
          [-0.004, -0.117, 0.124, 0.142],
          [0.016, -0.067, 0.176, 0.172],
          [0.017, 0.002, 0.201, 0.183],
          [0.019, 0.075, 0.183, 0.162],
          [0.007, 0.124, 0.153, 0.139],
          [-0.012, 0.163, 0.124, 0.109],
          [-0.021, 0.19, 0.101, 0.084],
          [-0.063, 0.229, 0.091, 0.067],
          [-0.069, 0.277, 0.061, 0.041],
          [-0.067, 0.296, 0.027, 0.016],
          [-0.064, 0.297, 0.002, 0.002],
        ]
      : [
          [0.024, -0.218, 0.012, 0.016],
          [0.024, -0.137, 0.216, 0.214],
          [0, -0.021, 0.253, 0.255],
          [-0.023, 0.089, 0.213, 0.226],
          [-0.028, 0.158, 0.18, 0.186],
          [-0.059, 0.226, 0.161, 0.149],
          [-0.072, 0.306, 0.128, 0.136],
          [-0.082, 0.368, 0.112, 0.119],
          [-0.087, 0.444, 0.102, 0.101],
          [-0.082, 0.496, 0.106, 0.099],
          [-0.078, 0.542, 0.099, 0.088],
          [-0.077, 0.553, 0.009, 0.012],
        ],
    (x, y, v) => 1 - 0.056 * bell(v - 0.452, 0.074) * bell(y - 0.327, 0.29) + 0.035 * sin(6 * v + x * 4)
  );
  const tone: Hue = (p, u, v) => {
    const [x, y, z] = p,
      axis = sin(tau * u);
    const chin = ease(-0.022, -0.103, y),
      bridge = bell(x, 0.061) * ease(0.089, 0.26, z);
    const cheeks = ease(0.04, 0.19, abs(x)) * ease(0.081, -0.092, y);
    const stripes = ease(0.51, 0.915, sin(68 * x + 21 * z - 9 * y + sin(v * 8))) * ease(0.026, 0.139, y);
    const patch = bell(abs(x) - 0.138, 0.045) * bell(y - 0.039, 0.044) * ease(0.075, 0.129, z);
    const mid = between(guard, tawny, 0.751 * bridge + 0.147 * axis + 0.13);
    const shade = between(mid, black, 0.629 * patch + (cat ? 0.646 : 0.224) * stripes);
    return between(shade, light, max(cheeks, chin) * (cat ? 0.958 : 0.66));
  };
  a.use('fur');
  cover(a, face, 62, 47, tone);
  clad(
    a,
    face,
    {
      kind: 'fur',
      v0: 0.15,
      v1: 0.374,
      u0: -0.131,
      u1: 0.626,
      rows: 8,
      cols: 29,
      len: cat ? 0.069 : 0.115,
      wid: 0.782,
      lift: 0.26,
      flow: -1,
      k: 3,
    },
    tone,
    (c) => tint(c, 1.188)
  );
  for (const s of [-1, 1]) {
    ear(a, s, tones, cat);
    if (cat) {
      // A lynx's ruff sweeps back from beneath the eyes, then points down.
      for (let j = 0; j < 11; j++)
        for (let i = 0; i < 6; i++) {
          const v = i / 6,
            t = j / 11,
            u = 0.054 - v * 0.199;
          const at = face(s < 0 ? 0.5 - u : u, 0.374 - 0.135 * t);
          const base = between(tones.light, guard, ease(0.924, 0.16, v) * 0.72);
          const col = between(
            base,
            black,
            (0.24 + 0.69 * noise(j)) * (j === 0 || j === 4 || j === 8 ? 0.848 : 0.046)
          );
          blade(
            a,
            [at[0] * 0.979, at[1], at[2]],
            [s * 0.517, -0.174 - 0.779 * v, -0.536 - 0.254 * t],
            [s * 0.73, 0.2, 0.503],
            0.09 + 0.075 * v + 0.037 * noise(i + j),
            0.037,
            'fur',
            col,
            tint(col, 1.12),
            0.088,
            0.163,
            2,
            4
          );
        }
      // The inner corners of the eyes run into the edge of the pale muzzle.
      a.line(
        tint(black, 0.814),
        [
          [s * 0.093, 0.045, 0.169, 0.006],
          [s * 0.074, 0.013, 0.189, 0.012],
          [s * 0.068, -0.012, 0.207, 0.009],
          [s * 0.075, -0.04, 0.229, 0.002],
        ],
        8,
        2
      );
      a.line(
        ivory,
        [
          [s * 0.11, 0.078, 0.163, 0.014],
          [s * 0.146, 0.089, 0.131, 0.011],
          [s * 0.162, 0.097, 0.087, 0.006],
        ],
        8,
        2
      );
      a.oval(light, s * 0.044, -0.078, 0.242, 0.06, 0.054, 0.055, 22, [0, 0.21 * s, 0]);
      for (let j = 0; j < 4; j++)
        for (let k = 0; k < 3; k++) {
          const side = 0.049 + 0.013 * j,
            z = 0.296 - 0.0055 * j - 0.009 * k;
          a.use('ink').oval('#52453d', s * side, -0.06 - 0.014 * k, z, 0.0026, 0.0028, 0.0026, 7);
          if (j === 1) continue;
          a.use('hair').line(
            '#c9b89a',
            [
              [s * side, -0.068 - 0.013 * k, z, 0.0019],
              [s * (0.158 + 0.02 * k), -0.056 - 0.024 * k, z + 0.02 - 0.019 * j, 0.00143],
              [s * (0.284 - 0.01 * j + 0.043 * k), -0.104 - 0.033 * k + 0.022 * j, z - 0.071 * j, 0.00051],
            ],
            4,
            4
          );
        }
    } else {
      // Paired lower tusks curve outward, showing the worn ivory at the tip.
      a.use('skin').line(
        nose,
        [
          [s * 0.066, -0.168, 0.263, 0.061],
          [s * 0.093, -0.15, 0.344, 0.059],
          [s * 0.104, -0.131, 0.381, 0.043],
        ],
        12
      );
      a.use('clay').line(
        '#c7ab7f',
        [
          [s * 0.093, -0.159, 0.342, 0.043],
          [s * 0.148, -0.12, 0.376, 0.041],
          [s * 0.189, -0.069, 0.389, 0.032],
          [s * 0.213, -0.007, 0.381, 0.019],
          [s * 0.217, 0.053, 0.35, 0.012],
          [s * 0.216, 0.096, 0.309, 0.001],
        ],
        13,
        4
      );
      a.line(
        '#a78c60',
        [
          [s * 0.111, -0.093, 0.301, 0.027],
          [s * 0.153, -0.059, 0.319, 0.019],
          [s * 0.183, -0.039, 0.296, 0.003],
        ],
        9
      );
      a.use('fur').line(
        guard,
        [
          [s * 0.194, 0.126, 0.071, 0.046],
          [s * 0.176, 0.081, 0.159, 0.038],
          [s * 0.131, 0.061, 0.212, 0.016],
        ],
        11
      );
      for (let j = 0; j < 22; j++) {
        const z = 0.164 + 0.253 * noise(j),
          y = -0.105 + 0.069 * noise(j + 115);
        const x = 0.166 - (0.069 * (z - 0.16)) / 0.252;
        blade(
          a,
          [s * x, y, z],
          [s * 0.29, -0.429, -1],
          [s, 0, 0],
          0.056 + 0.063 * noise(j + 23),
          0.006,
          'fur',
          tawny,
          straw,
          0.066,
          0.32,
          2,
          2
        );
      }
    }
  }
  if (cat) {
    a.use('fur').oval(light, 0, -0.117, 0.202, 0.083, 0.063, 0.081, 24);
    a.use('skin').line(
      dark,
      [
        [0, -0.101, 0.288, 0.005],
        [0, -0.121, 0.276, 0.004],
        [0, -0.142, 0.258, 0.003],
      ],
      7,
      2
    );
    a.use('leather');
    a.form(
      '#4d312e',
      [
        [-0.083, 0.004, 0.004, 0.3],
        [-0.071, 0.023, 0.016, 0.295],
        [-0.044, 0.044, 0.022, 0.286],
        [-0.035, 0.039, 0.018, 0.284],
        [-0.029, 0.031, 0.021, 0.269],
        [-0.027, 0, 0, 0.261],
      ],
      27
    );
    for (const s of [-1, 1]) {
      a.oval(dark, 0.029 * s, -0.049, 0.301, 0.011, 0.009, 0.004, 13, [0, s * 0.354, 0]);
      a.line(
        dark,
        [
          [0, -0.114, 0.289, 0.002],
          [0.036 * s, -0.129, 0.269, 0.004],
          [0.066 * s, -0.129, 0.23, 0.002],
        ],
        6
      );
    }
  } else {
    a.use('fur').line(
      tint(black, 1.37),
      [
        [0, -0.121, 0.167, 0.123],
        [0, -0.161, 0.29, 0.08],
        [0, -0.173, 0.426, 0.061],
        [0, -0.15, 0.509, 0.027],
      ],
      24,
      3,
      [1, 0, 0]
    );
    a.use('skin').oval('#523732', 0, -0.083, 0.525, 0.124, 0.089, 0.053, 25, [0.192, 0, 0]);
    for (const s of [-1, 1]) {
      a.oval('#201514', s * 0.048, -0.067, 0.569, 0.023, 0.037, 0.011, 17, [0, 0.115 * s, -0.027 * s]);
      a.line(
        dark,
        [
          [0.077 * s, -0.161, 0.479, 0.004],
          [0.099 * s, -0.152, 0.414, 0.007],
          [0.114 * s, -0.151, 0.339, 0.003],
        ],
        7
      );
    }
  }
}

function brush(a: Sculpt, tones: Coat, cat: boolean) {
  const { guard, black, light } = tones;
  a.use('fur');
  if (cat) {
    const curve = skin([
      [0.0, 0.073, 0.071, 0.074],
      [0.0, 0, 0.073, 0.078],
      [-0.034, -0.093, 0.071, 0.072],
      [-0.091, -0.206, 0.081, 0.078],
      [-0.15, -0.3, 0.079, 0.073],
      [-0.19, -0.41, 0.065, 0.067],
      [-0.181, -0.47, 0.048, 0.051],
      [-0.164, -0.486, 0.014, 0.014],
      [-0.156, -0.489, 0.004, 0.004],
    ]);
    const hue: Hue = (p, u, v) =>
      between(between(guard, light, ease(-0.295, -0.92, sin(u * tau))), black, ease(0.536, 0.611, v));
    cover(a, curve, 21, 29, hue);
    clad(
      a,
      curve,
      { kind: 'fur', v0: 0.121, v1: 0.711, rows: 12, u0: 0, u1: 1, cols: 18, len: 0.078, wid: 0.772, lift: 0.27 },
      hue,
      (c) => tint(c, 1.12)
    );
  } else {
    a.line(
      tint(guard, 0.692),
      [
        [0, 0.021, 0.008, 0.033],
        [0, 0.018, -0.115, 0.024],
        [0, -0.117, -0.16, 0.017],
        [0, -0.222, -0.129, 0.014],
        [0, -0.282, -0.141, 0.014],
      ],
      9,
      4
    );
    for (let i = 0; i < 16; i++) {
      const t = (tau * i) / 16;
      blade(
        a,
        [0.011 * sin(t), -0.238, -0.138 + 0.011 * cos(t)],
        [0.154 * sin(t), -1, cos(t) * 0.132 - 0.221],
        [sin(t), 0, cos(t)],
        0.132 - 0.037 * noise(i),
        0.007,
        'fur',
        black,
        guard,
        0.14,
        0.24,
        2,
        4
      );
    }
  }
}

function limb(a: Sculpt, leg: T.Group, front: boolean, tones: Coat, cat: boolean) {
  const { guard, tawny, black, light } = tones;
  const sole = cat ? 0.07445 : 0.079;
  const fur = cat ? between(guard, tawny, 0.374) : guard;
  const sock = cat ? between(light, guard, 0.281) : tint(black, 1.73);
  const side = Math.sign(leg.position.x);
  a.use('fur');
  a.form(
    fur,
    [
      [-0.302, 0.026, 0.037],
      [-0.282, 0.063, 0.069],
      [-0.244, 0.078, 0.092],
      [-0.188, 0.084, 0.121],
      [-0.08, 0.106, 0.169],
      [0.022, 0.111, 0.183],
      [0.148, 0.083, 0.157],
      [0.23, 0.041, 0.093],
      [0.241, 0.009, 0.026],
    ],
    24,
    (p, t, v) => {
      p[0] -= v * v * side * 0.106;
      p[2] += (front ? 0.071 : -0.044) * v;
      const sine = cos(17 * t + 21 * v + 0.88 * sin(7 * t));
      p[3] = between(fur, black, ease(0.669, 1, sine) * ease(0.937, 0.381, v) * (cat ? 0.655 : 0.172));
      p[4] = 0.857 + 0.16 * v + 0.11 * cos(t + 1);
    }
  );
  const thigh = a.mesh(leg);
  const knee = group(leg);
  a.use('fur').form(
    sock,
    [
      [-0.271, 0.033, 0.043],
      [-0.231, 0.049, 0.059],
      [-0.181, 0.043, 0.054],
      [-0.119, 0.054, 0.064],
      [-0.073, 0.064, 0.071],
      [-0.012, 0.07, 0.079],
      [0.038, 0.054, 0.044],
      [0.062, 0.026, 0.022],
    ],
    19,
    (p, t, v) => {
      p[2] += (front ? 0.013 : -0.041) * sin(v * pi);
      p[3] = between(sock, guard, ease(0.243, 0.948, v));
      p[4] = 0.816 + 0.163 * v + 0.089 * cos(17 * v + sin(t * 4));
    }
  );
  const calf = a.mesh(knee);
  const ankle = group(leg);
  if (cat) {
    a.use('fur').form(
      sock,
      [
        [-0.061, 0.053, 0.068, 0.018],
        [-0.048, 0.079, 0.077, 0.027],
        [-0.019, 0.077, 0.071, 0.021],
        [0.015, 0.057, 0.059],
        [0.046, 0.037, 0.048],
        [0.056, 0.019, 0.031],
      ],
      16
    );
    for (let j = 0; j < 4; j++) {
      const t = j - 1.5;
      a.oval(tint(sock, 1.058), 0.037 * t, -0.041, 0.099 - 0.017 * t * t, 0.026, 0.033, 0.049, 12, [
        -0.187,
        0.132 * t,
        0,
      ]);
      a.use('leather').oval(tint(black, 0.681), 0.039 * t, -0.071, 0.084 - 0.014 * t * t, 0.014, 0.003, 0.022, 9);
      a.use('fur');
    }
  } else {
    for (const i of [-1, 1]) {
      a.use('leather').form(
        black,
        [
          [-0.079, 0.031, 0.067, 0.025],
          [-0.064, 0.033, 0.069, 0.026],
          [-0.041, 0.031, 0.057, 0.018],
          [-0.004, 0.026, 0.039, 0.006],
          [0.011, 0.027, 0.033],
        ],
        12,
        (p, t, v) => {
          p[0] += i * (0.034 + 0.132 * (p[2] - 0.041));
          p[4] = 0.756 + 0.329 * v + 0.103 * cos(17 * t);
        }
      );
      a.use('lacquer').line(
        '#271f1a',
        [
          [0.028 * i, 0.052, -0.036, 0.017],
          [0.031 * i, 0.025, -0.062, 0.014],
          [0.033 * i, 0.004, -0.071, 0.003],
        ],
        9,
        2
      );
    }
    a.use('fur').form(
      sock,
      [
        [-0.01, 0.056, 0.049],
        [0.023, 0.062, 0.063],
        [0.044, 0.051, 0.058],
        [0.069, 0.043, 0.043],
      ],
      18
    );
  }
  a.mesh(ankle);
  return { leg, front, ankle, thigh, knee, calf, sole };
}
export function hunter(
  body: T.Group,
  head: T.Group,
  tail: T.Group,
  eyes: T.Group,
  rest: T.Group,
  legs: T.Group[],
  coat: Tint,
  trim: Tint,
  cat: boolean
) {
  const a = new Sculpt();
  const tones = coatOf(coat, trim, cat);
  trunk(a, tones, cat);
  const back = a.mesh(body);
  // Lower the throat between the chest and the head as the muzzle
  // reaches down. The hindquarters and the gait stay independent.
  const position = back.geometry.getAttribute('position');
  const bowed = position.clone();
  for (let j = 0; j < position.count; j++) {
    const amount = ease(0.327, 0.766, position.getZ(j));
    bowed.setY(j, position.getY(j) - amount * 0.394);
    bowed.setZ(j, position.getZ(j) + amount * 0.082);
  }
  back.geometry.morphAttributes.position = [bowed];
  back.updateMorphTargets();
  const bendNeck = (angle: number) => {
    back.morphTargetInfluences![0] = angle / 0.394;
  };
  skull(a, tones, cat);
  a.mesh(head);
  eyesFor(a, eyes, rest, tones, cat);
  brush(a, tones, cat);
  a.mesh(tail);
  const joints = legs.map((leg, i) => limb(a, leg, i % 2 === 1, tones, cat));
  const stride = (i: number, asleep: boolean, height: number, reach: number, lift: number) => {
    const { leg, front, ankle, thigh, knee, calf, sole } = joints[i];
    const hip = asleep && !front ? 0.645 : 0.581 - height * 0.309;
    leg.position.y = hip;
    const extension = asleep ? (front ? 0.128 : -0.044) : reach;
    const drop = hip + height - sole - lift;
    const link = Math.max(0.263, 0.5 * Math.hypot(drop, extension));
    const bend = Math.acos(Math.min(1, Math.hypot(drop, extension) / (2 * link))) * (front ? 1 : -1);
    const axis = Math.atan2(-extension, drop);
    thigh.scale.y = calf.scale.y = link / 0.263;
    thigh.rotation.x = axis + bend;
    knee.rotation.x = axis - bend;
    knee.position.set(0, -cos(axis + bend) * link, -sin(axis + bend) * link);
    ankle.position.set(0, -drop, extension);
    ankle.rotation.x = lift * 1.14;
  };
  return Object.assign(stride, { bendNeck });
}
