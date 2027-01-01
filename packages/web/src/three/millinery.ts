import { between, pi, tau, tint, type Tint } from './art';
import { Sculpt, sin, cos, ramp, type Knot } from './sculpt';

const flax = '#dbcaad',
  hemp = '#9a753e',
  hide = '#543023',
  copper = '#b18a55';

/** A split-straw field hat. The brim is sagged over the brow and
 * upturned behind the ear. Each concentric run ends on the next coil. */
function harvest(a: Sculpt) {
  const straw = '#c39b5c';
  function height(t: number, v: number) {
    return (
      0.078 +
      0.009 * sin(2 * t + 0.39) -
      0.009 * cos(t) -
      v * (0.027 + 0.014 * cos(t * 3 + 0.16) + 0.002 * cos(t * 7)) +
      0.012 * v ** 4 +
      0.02 * v * ramp(0.49, 1, cos(t))
    );
  }
  a.use('straw');
  const n = a.count(76);
  a.grid(n, a.count(26), (u, v, _i, j) => {
    const t = tau * u,
      w = 0.111 + 0.123 * v + 0.004 * v * sin(5 * t);
    const d = 0.148 + 0.102 * v + 0.004 * v * cos(7 * t + 0.42);
    const ridge = 0.00104 * cos(13 * tau * v);
    return [
      sin(t) * w,
      height(t, v) + ridge,
      cos(t) * d - 0.011,
      straw,
      0.91 + 0.09 * sin(3 * t + v * 7) + (j % 2 ? 0.13 : -0.03) + 0.047 * cos(33 * t),
    ];
  });
  a.piping(hemp, 0, 0.234, 0.25, 0.0043, -0.011, 0, n, (t) => height(t, 1));
  a.piping(hide, 0, 0.119, 0.15, 0.006, -0.011, 0, n, (t) => height(t, 0) - 0.003);
  a.form(
    straw,
    [
      [0.055, 0.12, 0.152, -0.009],
      [0.068, 0.123, 0.154, -0.009],
      [0.103, 0.122, 0.152, -0.009],
      [0.156, 0.114, 0.142, -0.012],
      [0.184, 0.102, 0.122, -0.014],
      [0.195, 0.091, 0.106, -0.015],
      [0.19, 0.069, 0.081, -0.014],
      [0.177, 0.062, 0.064, -0.013],
      [0.175, 0, 0, -0.01],
    ],
    48,
    (p, t, v) => {
      p[1] += ((1 - v) * 0.007 - 0.008 * v) * sin(2 * t + 0.39) - 0.015 * cos(t) * (1 - v);
      p[4] = 0.913 + 0.077 * cos(20 * t + 0.34 * v) + 0.109 * sin(36 * v + t) * sin(t * 35);
    }
  );
  a.use('leather').form(
    hide,
    [
      [0.068, 0.124, 0.157, -0.009],
      [0.074, 0.126, 0.158, -0.009],
      [0.101, 0.124, 0.155, -0.009],
      [0.103, 0.119, 0.153, -0.009],
    ],
    48,
    (p, t) => {
      p[1] += 0.007 * sin(2 * t + 0.39) - 0.013 * cos(t);
    }
  );
  a.piping(
    tint(hide, 1.4),
    0.102,
    0.123,
    0.155,
    0.0018,
    -0.009,
    0,
    40,
    (t) => 0.007 * sin(2 * t + 0.39) - 0.013 * cos(t)
  );
  if (!a.fine) return;
  a.use('straw');
  for (let j = 0; j < 6; j++)
    a.piping(
      j % 2 ? hemp : tint(straw, 1.08),
      0.111 + j * 0.009,
      0.121 - 0.0013 * j,
      0.152 - 0.0017 * j,
      0.0016,
      -0.01,
      0,
      54,
      (t) => 0.005 * sin(t * 2 + 0.64) - 0.01 * cos(t)
    );
  // Start the stems behind the band, then attach every grain and awn
  // to the same bowed shaft. Both the stem and the kernels taper.
  for (let k = -1; k < 2; k++) {
    const stem = (u: number): [number, number, number] => [
      0.109 + 0.016 * u + 0.004 * sin(2.5 * u),
      0.076 + (0.118 - 0.013 * k) * u,
      0.045 + 0.002 * sin(3.14 * u) + 0.037 * k * u - 0.042 * u * u,
    ];
    a.line(
      hemp,
      Array.from({ length: 9 }, (_, i): Knot => [...stem(i / 8), 0.00155 - (0.00127 * i) / 8])
    );
    for (let j = 0; j < 10; j++) {
      const side = j % 2 ? 1 : -1,
        t = 0.387 + j * 0.049;
      const [x, y, z] = stem(t);
      const q = side * 0.006;
      a.line(
        j % 2 ? '#cfac65' : '#b69250',
        [
          [x, y, z, 0.001],
          [x + 0.002, y + 0.005, z + 0.612 * q, 0.0031],
          [x + 0.002, y + 0.011, z + q, 0.0011],
          [x + 0.002, y + 0.027, z + q * 1.8, 0.00015],
        ],
        6,
        2
      );
    }
  }
  for (const s of [-1, 1]) {
    const ring: Knot[] = [];
    for (let k = 0; k < 25; k++) {
      const t = 1.222 + s * 0.167 + 0.59 * (k / 24 - 0.5);
      const width = 0.126 - (0.0023 * k) / 24;
      ring.push([
        width * sin(t),
        0.085 + 0.007 * sin(t * 2 + 0.39) - 0.013 * cos(t),
        0.157 * cos(t) - 0.009,
        0.00056,
      ]);
    }
    a.line('#966e4c', ring, 4, 1);
  }
  a.use('brass').oval(copper, 0.116, 0.083, 0.049, 0.004, 0.007, 0.007, 12);
}
function tweed(a: Sculpt, shade: Tint) {
  // Flat cap, not a circular beret. Eight bias-cut panels pinch into
  // a bound crescent over the brow.
  const seam = tint(shade, 0.59);
  a.use('wool').form(
    seam,
    [
      [0.018, 0.116, 0.144, -0.012],
      [0.028, 0.119, 0.15, -0.012],
      [0.057, 0.124, 0.155, -0.012],
      [0.06, 0.122, 0.145, -0.012],
    ],
    44,
    (p, t) => {
      p[1] += 0.029 * cos(t);
    }
  );
  function cap(t: number, v: number) {
    const rise = v * pi * 0.5;
    const radius = cos(rise) ** 0.736 * (1 + 0.133 * sin(v * pi) ** 0.72 + 0.013 * cos(t * 8));
    const x = 0.126 * sin(t) * radius - 0.017 * v,
      y = 0.043 + 0.134 * sin(rise) + 0.014 * cos(t) * (1 - v) - 0.006 * sin(2 * t) * radius,
      z = 0.164 * cos(t) * radius + 0.008 * sin(v * pi) - 0.035 * v - 0.01;
    return [x, y, z];
  }
  a.grid(a.count(72), a.count(20), (u, v) => {
    const t = tau * u;
    const [x, y, z] = cap(t, v);
    const line = cos(t * 8);
    return [
      x,
      y,
      z,
      shade,
      0.864 + 0.133 * v + 0.052 * line - 0.18 * ramp(0.8, 1, line) + 0.05 * cos(t * 23 + 2 * v),
    ];
  });
  a.grid(
    a.count(41),
    a.count(6),
    (u, v) => {
      const t = (u - 0.5) * 2.729,
        z = 0.118 + 0.068 * v;
      return [
        0.128 * sin(t),
        0.047 + 0.009 * cos(t) - 0.013 * v * cos(t) - 0.017 * sin(t) ** 2,
        0.018 + z * cos(t),
        v > 0.88 ? seam : shade,
        0.832 + 0.131 * v,
      ];
    },
    false
  );
  const welt: Knot[] = [];
  for (let i = 0; i < 24; i++) {
    const t = (i / 23 - 0.5) * 2.729;
    welt.push([0.128 * sin(t), 0.047 - 0.004 * cos(t) - 0.017 * sin(t) ** 2, 0.018 + 0.186 * cos(t), 0.0032]);
  }
  a.use('leather').line(seam, welt, 8, 1);
  a.use('wool');
  if (a.fine)
    for (let j = 0; j < 8; j++) {
      const line: Knot[] = [];
      for (let k = 0; k < 11; k++) {
        const [x, y, z] = cap((j * pi) / 4, k * 0.097);
        line.push([x * 1.002, y + 0.0008, z * 1.003, 0.0015]);
      }
      a.line(seam, line, 6, 2);
    }
  a.use('brass').oval('#826a45', -0.016, 0.177, -0.045, 0.012, 0.004, 0.012, 11);
}
function ties(a: Sculpt, tone: Tint, side: number) {
  const x = 0.101 * side;
  a.use('linen');
  a.line(
    tone,
    [
      [0.071 * side, -0.034, -0.12, 0.016],
      [x, -0.031, -0.134, 0.025],
      [0.114 * side, -0.027, -0.119, 0.013],
    ],
    15,
    3,
    [0, 0, 1],
    4
  );
  for (let j = 0; j < 2; j++) {
    const d = j ? 1 : -1;
    a.line(
      j ? tone : tint(tone, 0.787),
      [
        [x, -0.028, -0.132, 0.017, 0.012],
        [x + 0.018 * d, -0.063, -0.16, 0.025, 0.008],
        [x + 0.024 * d, -0.101, -0.169, 0.023, 0.009],
        [x + 0.016 * d, -0.153 + 0.019 * d, -0.186, 0.021, 0.007],
        [x + 0.03 * d, -0.192 + 0.025 * d, -0.17, 0.001],
      ],
      12,
      3,
      [0, 0, 1],
      4
    );
  }
}
function linenWrap(a: Sculpt, tone: Tint, band: Tint, side: number, open = false) {
  const cap = (t: number, v: number) => {
    const f = cos(t),
      h = -0.006 + 0.078 * f - 0.014 * cos(t * 2 + 0.5) + 0.006 * sin(t * 3);
    const theta = v * 1.571;
    const r = Math.max(0, cos(theta)) ** 0.658;
    const p = 0.0027 * sin(13 * t + v * 4.6) + 0.0038 * sin(8 * t - v * 2);
    return [
      sin(t) * r * (0.132 + p) + 0.009 * side * v,
      h + (0.193 - h) * sin(theta) + p * 0.768,
      -0.012 + (f >= 0 ? 0.164 : 0.191) * r * f - 0.019 * v,
    ];
  };
  a.use('linen');
  if (!open)
    a.grid(a.count(70), a.count(18), (u, v) => {
      const t = u * tau,
        [x, y, z] = cap(t, v);
      return [x, y, z, tone, 0.823 + 0.079 * sin(12 * t + v * 4.6) + 0.121 * v + 0.074 * sin(7 * t - v * 1.52)];
    });
  a.grid(a.count(64), a.count(13), (u, v) => {
    const t = u * tau;
    const [x, y, z] = cap(t, 0.02 + 0.278 * v);
    const fold = 0.007 + 0.0036 * sin(v * 17 + sin(t * 3)) + 0.008 * ramp(0, -0.9, cos(t));
    return [
      x + sin(t) * fold,
      y - 0.008,
      z + cos(t) * fold,
      v < 0.132 ? tint(band, 0.779) : band,
      0.835 + 0.113 * sin(v * 17 + sin(t * 3)),
    ];
  });
  const edge: Knot[] = [];
  for (let j = 0; j <= 48; j++) {
    const t = (tau * j) / 48;
    const [x, y, z] = cap(t, 0.022);
    edge.push([x + 0.008 * sin(t), y - 0.009, z + 0.008 * cos(t), 0.0034]);
  }
  a.line(tint(band, 0.81), edge, 7, 1);
  ties(a, band, side);
}
function knit(a: Sculpt, tone: Tint) {
  const trim = tint(tone, 1.27);
  a.use('wool');
  a.form(
    tone,
    [
      [0.01, 0.115, 0.138, -0.01],
      [0.052, 0.125, 0.155, -0.012],
      [0.107, 0.126, 0.152, -0.019],
      [0.149, 0.108, 0.127, -0.029],
      [0.173, 0.081, 0.086, -0.034],
      [0.19, 0.046, 0.047, -0.051],
      [0.194, 0, 0, -0.058],
    ],
    50,
    (p, t, v) => {
      p[1] += (0.039 * cos(t) - 0.016 * sin(t)) * (1 - v);
      p[0] -= 0.032 * v * v;
      p[4] = 0.93 + 0.064 * cos(21 * t + v * 2.83) + 0.087 * sin(t * 10 + v * 6);
    }
  );
  a.form(
    trim,
    [
      [0.006, 0.116, 0.149, -0.01],
      [0.009, 0.133, 0.162, -0.011],
      [0.019, 0.135, 0.162, -0.011],
      [0.062, 0.132, 0.156, -0.012],
      [0.068, 0.131, 0.155, -0.012],
      [0.068, 0.121, 0.143, -0.012],
    ],
    a.fine ? 104 : 53,
    (p, t, v) => {
      p[1] += 0.037 * cos(t) - 0.015 * sin(t);
      p[4] = 0.76 + 0.16 * sin(v * pi) + 0.138 * cos(47 * t);
    }
  );
  for (const y of [0.012, 0.059])
    a.piping(tint(trim, 0.772), y, 0.134, 0.161, 0.0027, -0.012, 0, 48, (t) => 0.037 * cos(t) - 0.015 * sin(t));
  if (a.fine) {
    a.use('leather').box('#805333', 0.079, 0.05, 0.12, 0.038, 0.048, 0.011, [0.18, 0.723, -0.21]);
    a.use('brass').oval(copper, 0.081, 0.051, 0.125, 0.006, 0.006, 0.004, 9);
  }
}
export function headwear(a: Sculpt, job: string) {
  switch (job) {
    case 'guest':
      return;
    case 'field':
      return harvest(a);
    case 'mill':
      return tweed(a, '#353d44');
    case 'craft':
      return tweed(a, '#684837');
    case 'mine':
      return tweed(a, '#453b31');
    case 'bakery':
      return linenWrap(a, flax, between(flax, '#c7ab93', 0.433), 1);
    case 'cook':
      return linenWrap(a, '#bbb09a', '#8f6b52', 1);
    case 'orchard':
      return linenWrap(a, '#79453b', '#925137', -1, true);
    case 'herbalist':
      return linenWrap(a, '#829186', '#4d6957', -1);
    case 'hunt':
      return knit(a, '#354236');
    case 'river':
      return knit(a, '#82412b');
    default:
      return knit(a, '#584434');
  }
}
