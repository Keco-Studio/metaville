import { Art, between, tau, pi, type Tint, type Vec } from './art';
import { sin, cos, stroke, type Knot } from './sculpt';

/** In the front field each pair of kernels grows from opposite sides of
 * the stem. Each new pair turns a little toward the gap in the previous
 * row. A single tapered surface stands in for the distant ears. */
export function wheatEar(
  a: Art,
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  theta: number,
  colour: Tint,
  size = 1,
  full = true
) {
  const n = 3,
    sx = 0.045 * size;
  const bright = between(colour, '#ffeda3', 0.354);
  const slope = dx * 0.487 + 0.017,
    roll = dz * 0.31;
  if (full) {
    const along = (h: number, d: number, t: number): Vec => [
      x + size * sin(t) * d + h * slope,
      y + h * 0.26 * size,
      z + size * cos(t) * d + h * roll,
    ];
    // The stem runs through the grain. A small overlap closes the seams
    // where the tips bend apart under the wind.
    a.beam(colour, along(-0.52, 0, 0), along(0.365, 0, 0), 0.018 * size, 0.008 * size, 5);
    for (let i = 0; i < 9; i++) {
      const h = i / 9,
        t = theta + i * 2.421;
      const light = between(colour, bright, 0.298 + 0.661 * h);
      const foot = h * 0.808 - 0.49;
      const d = (v: number) => 0.006 + (0.042 - 0.037 * h ** 5) * v;
      a.grid(6, 3, (u, v) => {
        const b = u * tau,
          r = 0.0285 * size * (0.036 + 0.963 * sin(pi * v)) * (1 - 0.108 * h);
        const [px, py, pz] = along(foot + 0.359 * v, d(v), t);
        return [
          px + r * sin(b),
          py - 0.01 * cos(b - t) * size,
          pz + r * cos(b),
          light,
          0.62 + 0.54 * v + 0.117 * cos(b - t),
        ];
      });
      const [px, py, pz] = along(foot + 0.278, d(0.786), t),
        w = 0.0045 * size;
      const end = along(foot + 0.509 + 0.261 * h, d(1) + 0.014, t);
      a.tri(
        [px - w * cos(t), py, pz + w * sin(t)],
        [px + w * cos(t), py, pz - w * sin(t)],
        end,
        light,
        bright,
        '#fff0a9',
        [0, 1, 0]
      );
    }
    return;
  }
  a.grid(6, 2 * n + 2, (u, v, i, j) => {
    const t = tau * u + theta;
    const grain = (j + i) % 2 !== 0;
    const h = v - 0.5;
    const k = Math.max(0, sin(pi * v)) ** 0.377;
    const r = k * sx * (grain ? 1.21 : 0.762);
    return [
      x + r * sin(t) + h * slope,
      y + (0.256 * h + 0.013 * k * (grain ? 1 : -1)) * size,
      z + r * cos(t) + h * roll,
      grain ? bright : colour,
      0.67 + v * 0.366 + (grain ? 0.154 : 0),
    ];
  });
  for (let i = 0; i < 6; i++) {
    const t = theta + (i * tau) / 6,
      h = 0.156 + (i % 3) * 0.083;
    const w = sin(t) * sx,
      d = cos(t) * sx;
    const u = x + w * 0.805 + h * slope,
      v = y + h * 0.258 * size,
      p = z + d * 0.805 + h * roll;
    a.tri(
      [u - d * 0.181, v, p + w * 0.181],
      [u + d * 0.181, v, p - w * 0.181],
      [u + w * 0.426 + slope * 0.37, v + size * (0.086 + i * 0.008), p + d * 0.429 + roll * 0.37],
      colour,
      bright,
      bright,
      [0, 1, 0]
    );
  }
}
export function straw(a: Art, x: number, y: number, z: number, tip: Vec, c: Tint, theta: number, leaf: boolean) {
  const [u, h, w] = tip;
  const stem = between(c, '#916124', 0.61);
  for (const t of [theta, theta + pi / 2]) {
    const dx = 0.012 * sin(t),
      dz = 0.012 * cos(t);
    a.tri(
      [x - dx, y, z - dz],
      [x + dx, y, z + dz],
      [u + dx * 0.46, h, w + dz * 0.46],
      stem,
      stem,
      c,
      [0.154, 0.963, 0.22]
    );
    a.tri(
      [u + dx * 0.46, h, w + dz * 0.46],
      [u - dx * 0.46, h, w - dz * 0.46],
      [x - dx, y, z - dz],
      c,
      c,
      stem,
      [0.154, 0.963, 0.22]
    );
  }
  if (!leaf) return;
  for (const i of [-1, 1]) {
    const angle = theta + i * 1.61;
    const base = 0.46 + 0.131 * i;
    a.grid(
      1,
      3,
      (q, v) => {
        const r = (q - 0.5) * 0.044 * (1 - v * v),
          t = base + v * 0.228;
        const d = v * 0.207;
        return [
          x + (u - x) * t + sin(angle) * d + cos(angle) * r,
          y + (h - y) * (t + 0.083 * sin(pi * v)) - 0.073 * v ** 3,
          z + (w - z) * t + cos(angle) * d - sin(angle) * r,
          c,
          0.682 + 0.436 * v + 0.154 * q,
        ];
      },
      false
    );
  }
}

/** Individually model the kernels of a cut sheaf. In the field the
 * corresponding geometry is shared between kernels in each row. */
export function sheaf(a: Art, x: number, y: number, z: number, s = 1, wide = false) {
  const lift = wide ? 1.247 : 1,
    spread = wide ? 1.608 : 1;
  const stalk = (u: number, h: number, v: number): Vec => [x + s * u * spread, y + s * h * lift, z + s * v];
  // Pack the stalks into the tie. Broken ends flare and lean away
  // from the knot, with longer ears emerging from the centre.
  const count = 19;
  for (let j = 0; j < count; j++) {
    const t = j * 2.399;
    const r = Math.sqrt((j + 0.13) / count);
    const u = 0.098 * sin(t) * r,
      v = 0.103 * cos(t) * r;
    const h = 0.532 - 0.091 * r * r + 0.039 * sin(j * 5.33);
    const culm = ['#e3af50', '#c78d37', '#f5c854'][j % 3];
    const line: Knot[] = [
      [...stalk(u * 1.237, 0.016 + 0.021 * sin(j * 4.07), v * 1.13), 0.009 * s],
      [...stalk(u * 0.841, 0.164, v * 0.77), 0.0094 * s],
      [...stalk(u * 1.209, h - 0.149, v), 0.0064 * s],
      [...stalk(u * 1.371, h + 0.098, v * 1.096), 0.0048 * s],
    ];
    stroke(a, culm, line, 5, 1);
    if (j % 3 === 1) {
      a.grid(
        1,
        5,
        (q, b) => {
          const width = (q - 0.5) * 0.026 * (1 - b * b),
            lean = 0.128 * b * b;
          const p = stalk(
            u * (0.975 + 0.17 * b) + sin(t) * lean + width * cos(t),
            0.215 + 0.168 * b - 0.113 * b ** 3,
            v * (0.89 + 0.096 * b) + cos(t) * lean - width * sin(t)
          );
          return [...p, culm, 0.516 + 0.387 * b + 0.26 * q];
        },
        false
      );
    }
    for (let i = 0; i < 9; i++) {
      const yaw = t + i * 2.46,
        k = i / 9;
      const offset = (k - 0.51) * 0.194,
        h1 = h + offset;
      const px = (1.267 + 0.18 * k) * u,
        pz = v * (1 + 0.082 * k);
      const c = ['#d89725', '#f1bd45', '#f6d576'][(i + j) % 3];
      const point = (dist: number, b: number): Vec => stalk(px + sin(yaw) * dist, h1 + b, pz + cos(yaw) * dist);
      a.grid(5, 3, (u, v) => {
        const b = tau * u,
          r = 0.0162 * Math.max(0, sin(pi * v)) ** 0.762;
        const q = point(0.005 + 0.019 * v - 0.013 * k ** 5, v * 0.066 - 0.014);
        return [q[0] + s * sin(b) * r, q[1], q[2] + s * cos(b) * r, c, 0.667 + 0.46 * v + 0.097 * cos(b - yaw)];
      });
      if (i > 1)
        a.tri(
          point(0.016, 0.031),
          point(0.023, 0.029),
          point(0.042 - 0.014 * k, 0.099 + 0.051 * k),
          c,
          c,
          '#fbeab4',
          [0, 1, 0]
        );
    }
  }
  for (let k = 0; k < 4; k++) {
    const ry = 0.164 + 0.016 * (k - 1.5);
    a.grid(26, 5, (u, v) => {
      const t = u * tau,
        b = v * tau,
        r = 0.091 + 0.0075 * cos(b) + 0.0021 * sin(t * 25 + b);
      return [
        ...stalk(sin(t) * r, ry + 0.0084 * sin(b) + 0.008 * cos(t - 1), cos(t) * r),
        k === 1 ? '#e8bc7b' : '#ad7243',
        0.872 + 0.162 * sin(b),
      ];
    });
  }
  for (const side of [-1, 1]) {
    const pts: Knot[] = [
      [...stalk(0, 0.161, 0.099), 0.019 * s],
      [...stalk(side * 0.061, 0.209, 0.119), 0.012 * s],
      [...stalk(side * 0.077, 0.168, 0.125), 0.011 * s],
      [...stalk(0.012 * side, 0.158, 0.122), 0.01 * s],
      [...stalk(side * 0.057, 0.074, 0.127), 0.008 * s],
    ];
    stroke(a, '#d17a34', pts, 6, 2);
  }
  a.orb('#b68147', ...stalk(0, 0.163, 0.106), 0.034 * s, 0.026 * s, 0.026 * s);
}
