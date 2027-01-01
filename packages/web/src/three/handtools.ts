import { dark, gold, linen, pi, split, tau, timber, wood, type Tint, type Vec } from './art';
import { Sculpt, sin, cos, ramp, type Knot } from './sculpt';

// Heads are built around local +Z so the pose can point each edge at
// the same target that the simulation chose, even on a sloping bank.
export const iron = '#5e7380',
  steel = '#a9bdc3',
  edge = '#edf5ee';
const bronze = '#b1732f';

function collar(a: Sculpt, z: number, r: number, w: number, tone: Tint = gold) {
  const left = z - w / 2,
    right = z + w / 2;
  a.use('brass').line(
    tone,
    [
      [0, 0, left, r * 0.78],
      [0, 0, left + 0.162 * w, r],
      [0, 0, right - 0.162 * w, r],
      [0, 0, right, r * 0.78],
    ],
    16,
    1,
    [0, 1, 0]
  );
}

export function haft(a: Sculpt, end: number, r = 0.042, start = -0.123) {
  const h = end - start;
  a.use('leather').grid(28, 22, (u, v) => {
    const t = u * tau;
    const s = r * (0.966 - 0.13 * v + 0.167 * ramp(0.28, 0, v)) * (1 - 0.64 * ramp(0.9, 1, v) ** 4);
    const grain = sin(8 * t + 0.71 * sin(6 * v + 2 * t)) * 0.152 + sin(3 * t) * 0.137 + 0.046 * cos(12 * t + v * 10);
    return [s * sin(t), s * cos(t), start + v * h, split, 0.932 + grain];
  });
  collar(a, start + 0.021, r * 1.204, 0.033, bronze);
  a.use('leather').oval(timber, 0, 0, start + 0.007, r * 1.13, r * 1.13, 0.023);
  // A narrow strip of overlapping leather, bound with two ferrules.
  // Keep the centreline clear for the reach and tool alignment code.
  const left = start + 0.057;
  const span = Math.min(0.222, h * 0.48);
  a.use('leather').grid(18, 35, (u, v) => {
    const t = u * tau;
    const wrap = 6 * v + u;
    const seam = (1 + cos(tau * wrap)) / 2;
    const d = r * (1.125 - 0.054 * v + 0.069 * seam - 0.048 * seam ** 4);
    return [sin(t) * d, cos(t) * d, left + v * span, '#843e23', 0.734 + seam * 0.45 + 0.117 * sin(wrap * pi * 2)];
  });
  for (const v of [0, 1]) {
    const z = left + span * v;
    collar(a, z, r * (1.207 - v * 0.061), 0.018, bronze);
    collar(a, z, r * (1.221 - v * 0.061), 0.008);
    for (const side of [-1, 1])
      a.use('brass').oval(
        gold,
        r * side * (1.116 - v * 0.048),
        0,
        z + 0.021 * (v ? -1 : 1),
        r * 0.104,
        0.007,
        0.007,
        8
      );
  }
  collar(a, end - 0.028, r * 1.023, 0.045);
  collar(a, end - 0.072, r * 1.02, 0.016, bronze);
}

export function sickle(a: Sculpt, small = false) {
  const z = small ? 0.206 : 0.425,
    w = small ? 0.194 : -0.327,
    h = small ? 0.211 : 0.555;
  haft(a, z + 0.012, small ? 0.038 : 0.043);
  // Broad back, hollow-ground core and a narrow bright bevel along the
  // inside edge. The waterline converges to a single pointed tip.
  const face = [
    [-1, 0, edge],
    [-0.813, 0.49, edge],
    [-0.668, 0.66, steel],
    [0.53, 1, iron],
    [1, 0.81, steel],
    [1, -0.81, steel],
    [0.53, -1, iron],
    [-0.668, -0.66, steel],
    [-0.813, -0.49, edge],
  ] as const;
  a.use('brass').grid(face.length, 36, (_, v, i) => {
    const t = v * 3.397;
    const [d, y, tone] = face[i];
    const scale = Math.max(0.008, 1 - v ** 3.36);
    const width = scale * (small ? 0.046 : 0.073) * (0.752 + 0.26 * sin(v * pi));
    const side = d * width * Math.sign(w);
    return [
      (w + side) * cos(t) - w,
      scale * y * (small ? 0.011 : 0.016),
      z + (h + d * width) * sin(t),
      tone,
      0.918 + 0.182 * cos(6 * t),
    ];
  });
}

export function bakerPeel(a: Sculpt, small = false) {
  const z = small ? 0.398 : 0.94,
    w = small ? 0.225 : 0.268,
    d = small ? 0.204 : 0.273,
    h = small ? 0.019 : 0.024;
  haft(a, z - d + 0.019, small ? 0.04 : 0.036, small ? -0.345 : -0.128);
  const power = (f: number) => Math.sign(f) * Math.pow(Math.abs(f), 0.479);
  const profile = [
    [0, -1],
    [0.76, -1],
    [0.935, -0.994],
    [0.987, -0.89],
    [1, -0.37],
    [1, 0.36],
    [0.989, 0.86],
    [0.935, 1],
    [0.74, 1],
    [0.49, 1],
    [0.287, 1],
    [0.115, 1],
    [0, 1],
  ];
  a.use('leather').grid(52, profile.length - 1, (u, _v, _i, j) => {
    const [r, b] = profile[j],
      dx = r * power(sin(u * tau)),
      dz = r * power(cos(u * tau));
    const grain = 0.094 * sin(23 * dx + dz + sin(4 * dz + 2 * dx) * 0.35) + 0.062 * sin(dx * 14);
    return [
      w * dx,
      h * (b - (1 - b * 0.16) * 0.46 * ramp(0.61, 1, dz)),
      z + dz * d,
      split,
      0.95 + grain + 0.16 * b - 0.136 * ramp(0.82, 1, r),
    ];
  });
  a.use('leather').line(
    wood,
    [
      [0, -0.012, z - d - 0.098, 0.032, 0.021],
      [0, -0.016, z - d, 0.058, 0.025],
      [0, -0.014, z - d * 0.68, 0.074, 0.017],
      [0, -0.01, z - d * 0.21, 0.021, 0.009],
    ],
    12,
    3,
    [0, 1, 0]
  );
  for (const side of [-1, 1]) a.use('brass').oval(bronze, side * 0.041, h, z - d * 0.672, 0.009, 0.003, 0.009, 10);
}

/** A punched brass washer with an inset square pin and two witness marks. */
export function rivet(a: Sculpt, x: number, y: number, z: number, r: number) {
  const sign = Math.sign(x);
  a.use('brass').cyl('#363341', x, y, z, r * 1.09, r * 1.09, 0.24 * r, 18, [0, 0, pi / 2]);
  a.cyl(bronze, x + 0.122 * r * sign, y, z, r, r, 0.23 * r, 18, [0, 0, pi / 2]);
  a.cyl(gold, x + 0.244 * r * sign, y, z, r * 0.762, r * 0.762, 0.084 * r, 18, [0, 0, pi / 2]);
  a.bevel('#91542b', x + 0.293 * r * sign, y, z, 0.123 * r, 0.772 * r, 0.772 * r, 0.047 * r, [pi / 4, 0, 0]);
  a.bevel('#ffdc76', x + 0.365 * r * sign, y, z, 0.113 * r, 0.44 * r, 0.44 * r, 0.052 * r, [pi / 4, 0, 0]);
  for (const s of [-1, 1])
    a.oval(linen, x + 0.289 * r * sign, y + r * 0.423 * s, z + r * 0.428 * s, r * 0.075, r * 0.092, r * 0.095, 8);
}
export function axe(a: Sculpt) {
  haft(a, 0.88);
  // One tapered forging, including the poll at the back. The cheek
  // widens to a bright crescent as it approaches the cutting edge.
  const profile = [
    [-0.169, 0.157, 0, 0.885, edge],
    [-0.165, 0.172, 0.006, 0.885, edge],
    [-0.151, 0.171, 0.012, 0.882, '#cedcdb'],
    [-0.137, 0.166, 0.018, 0.879, steel],
    [-0.132, 0.165, 0.019, 0.877, '#738590'],
    [-0.099, 0.152, 0.029, 0.864, iron],
    [-0.037, 0.134, 0.049, 0.839, '#435665'],
    [-0.014, 0.125, 0.054, 0.83, iron],
    [0.006, 0.115, 0.056, 0.821, iron],
    [0.032, 0.113, 0.057, 0.816, '#6b8188'],
    [0.102, 0.105, 0.057, 0.816, '#415668'],
    [0.148, 0.102, 0.05, 0.816, '#3c5363'],
    [0.158, 0.106, 0.049, 0.816, steel],
    [0.168, 0.109, 0.054, 0.816, steel],
    [0.187, 0.109, 0.054, 0.816, '#d1e0dc'],
    [0.194, 0.098, 0.045, 0.816, steel],
    [0.194, 0, 0, 0.816, iron],
  ] as const;
  const power = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.488);
  a.use('brass').grid(32, profile.length - 1, (u, v, _i, j) => {
    const [y, d, r, z, c] = profile[j];
    const f = power(sin(tau * u)),
      k = power(cos(tau * u));
    const bend = 0.047 * ramp(-0.012, -0.169, y);
    return [r * f, y + bend * k * k, z + d * k, c, 0.91 + 0.189 * f * f + 0.057 * cos(k * 6 + j * 0.719)];
  });
  for (const side of [-1, 1]) {
    rivet(a, side * 0.056, 0.046, 0.817, 0.044);
    for (const m of [-1, 1]) {
      a.oval(bronze, 0.057 * side, 0.046, 0.817 + m * 0.073, 0.004, 0.014, 0.014, 10);
      a.oval(gold, 0.061 * side, 0.046, 0.817 + m * 0.073, 0.003, 0.009, 0.009, 10);
    }
    a.line(
      steel,
      [
        [0.056 * side, 0.125, 0.745, 0.001],
        [0.058 * side, 0.122, 0.805, 0.004],
        [0.058 * side, 0.127, 0.874, 0.001],
      ],
      6,
      2,
      [0, 1, 0]
    );
  }
}
export function handsaw(a: Sculpt) {
  a.use('leather').line(
    wood,
    [
      [0, -0.079, 0.205, 0.048, 0.053],
      [0, -0.126, 0.113, 0.039, 0.038],
      [0, -0.096, -0.022, 0.045, 0.032],
      [0, 0.027, -0.04, 0.045, 0.038],
      [0, 0.123, -0.022, 0.051, 0.039],
      [0, 0.118, 0.095, 0.044, 0.038],
      [0, 0.062, 0.198, 0.046, 0.038],
    ],
    12,
    4,
    [1, 0, 0]
  );
  a.bevel(split, 0, -0.004, 0.147, 0.126, 0.223, 0.127, 0.027, [0.217, 0, 0]);
  a.use('brass').box(steel, 0, -0.044, 0.632, 0.024, 0.214, 0.934);
  a.bevel(iron, 0, 0.063, 0.649, 0.048, 0.047, 0.923, 0.013);
  for (const sign of [-1, 1]) {
    for (const y of [-0.061, 0.039]) {
      a.oval(gold, sign * 0.061, y, 0.143, 0.009, 0.021, 0.021, 10);
    }
    rivet(a, sign * 0.012, -0.009, 1.034, 0.032);
    a.line(
      '#dce8dd',
      [
        [sign * 0.012, -0.098, 0.243, 0.0003],
        [sign * 0.012, -0.105, 0.424, 0.0033],
        [sign * 0.012, -0.119, 0.817, 0.0027],
        [sign * 0.012, -0.105, 1.046, 0.0001],
      ],
      5,
      3,
      [0, 1, 0]
    );
    for (let i = 0; i < 5; i++) {
      const z = 0.356 + 0.054 * i;
      a.beam('#728b96', [sign * 0.012, -0.032, z], [sign * 0.012, 0.014, z + 0.036], 0.003, 0.0009, 5);
    }
  }
  for (let j = 0; j < 17; j++) {
    const z = 0.196 + 0.052 * j;
    for (const sign of [-1, 1]) {
      const p: Vec = [sign * 0.016, -0.143, z],
        q: Vec = [sign * 0.016, -0.143, z + 0.056],
        r: Vec = [sign * 0.004, -0.193, z + 0.01];
      a.tri(p, q, r, iron, steel, edge);
      a.tri(p, r, [0, -0.19, z + 0.01], edge);
      a.tri(q, r, [0, -0.19, z + 0.01], steel);
    }
  }
}
export function spade(a: Sculpt) {
  haft(a, 0.733);
  const profile = [
    [0.646, 0.054, iron],
    [0.674, 0.152, steel],
    [0.723, 0.164, iron],
    [0.883, 0.157, iron],
    [0.938, 0.133, steel],
    [0.98, 0.092, steel],
    [0.996, 0.068, edge],
    [1.022, 0.006, edge],
  ] as const;
  a.use('brass').grid(24, profile.length - 1, (u, v, _i, j) => {
    const [z, w, c] = profile[j],
      k = sin(u * tau);
    return [k * w, 0.057 * k * k * (0.38 + 0.61 * v) - 0.018 + 0.009 * cos(u * tau), z, c, 0.9 + 0.13 * cos(k * 4)];
  });
  a.line(
    iron,
    [
      [0, 0.004, 0.59, 0.041],
      [0, 0.003, 0.717, 0.037],
      [0, -0.009, 0.814, 0.026],
      [0, -0.014, 0.911, 0.005],
    ],
    12,
    3,
    [1, 0, 0]
  );
  for (const side of [-1, 1]) a.beam(steel, [0, 0.017, 0.68], [0.154 * side, 0.025, 0.68], 0.019, 0.017, 10);
}
export function wateringCan(a: Sculpt) {
  const enamel = '#287f89',
    lip = '#abcbbe';
  a.use('lacquer').form(
    enamel,
    [
      [-0.218, 0],
      [-0.221, 0.219],
      [-0.213, 0.248],
      [-0.19, 0.259],
      [0.068, 0.247],
      [0.124, 0.234],
      [0.133, 0.207],
      [0.118, 0.194],
      [0.041, 0.196],
      [-0.014, 0.173],
      [-0.052, 0],
    ],
    24,
    (p, t, _v, j) => {
      p[2] += 0.164;
      if (j > 6) p[3] = '#20545a';
      p[4] = 0.85 + 0.148 * sin(16 * t);
    }
  );
  a.piping(lip, -0.182, 0.258, 0.258, 0.013, 0.164);
  a.piping(lip, 0.128, 0.224, 0.224, 0.013, 0.164);
  a.use('brass').piping(gold, 0.084, 0.244, 0.244, 0.007, 0.164);
  a.use('lacquer').line(
    enamel,
    [
      [0, -0.134, 0.262, 0.09],
      [0, -0.087, 0.399, 0.083],
      [0, 0.054, 0.756, 0.042],
      [0, 0.096, 0.861, 0.049],
    ],
    16,
    3,
    [0, 1, 0]
  );
  a.use('brass').line(
    lip,
    [
      [0, 0.07, 0.798, 0.043],
      [0, 0.08, 0.832, 0.061],
      [0, 0.096, 0.869, 0.113],
      [0, 0.105, 0.891, 0.128],
    ],
    20,
    2,
    [1, 0, 0]
  );
  a.cyl(bronze, 0, 0.105, 0.894, 0.123, 0.125, 0.017, 24, [1.194, 0, 0]);
  for (let j = 0; j < 15; j++) {
    const t = j * 2.399,
      r = 0.103 * Math.sqrt(j / 15),
      k = r * cos(t);
    a.oval(dark, r * sin(t), 0.109 + k * 0.927, 0.905 - k * 0.368, 0.01, 0.01, 0.008, 8);
  }
  const arch: Knot[] = [
    [0, 0.102, 0.299, 0.026],
    [0, 0.236, 0.258, 0.032],
    [0, 0.262, 0.09, 0.03],
    [0, 0.201, -0.098, 0.032],
    [0, -0.041, -0.085, 0.031],
    [0, -0.091, -0.014, 0.032],
  ];
  a.line(lip, arch, 12, 4);
  a.use('leather').line(
    wood,
    [
      [0, 0.087, -0.11, 0.035],
      [0, 0, -0.095, 0.037],
      [0, -0.057, -0.074, 0.036],
    ],
    12,
    3
  );
  for (const s of [-1, 1]) {
    a.use('brass').oval(gold, 0.253 * s, -0.034, 0.154, 0.012, 0.092, 0.091, 18);
    a.use('lacquer').oval('#174d52', 0.264 * s, -0.034, 0.154, 0.01, 0.079, 0.077, 18);
    for (let i = 0; i < 3; i++)
      a.oval(linen, 0.272 * s, -0.024 - (i % 2) * 0.02, 0.154 + (i - 1) * 0.032, 0.007, 0.034, 0.013, 10, [
        (i - 1) * 0.56,
        0,
        0,
      ]);
  }
}
