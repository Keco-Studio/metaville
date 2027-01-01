import { Art, between, pi, tau, type Vec } from './art';
import { sin, cos, ramp, sq, stroke, Sculpt, type Knot, type Sample } from './sculpt';

/** The loaf rises past each diagonal slash. The very bottom is flattened
 * so it can rest on a shelf, in a basket or on the baker's peel. */
export function loaf(a: Art, x: number, y: number, z: number, s = 1, angle = 0) {
  const c = cos(angle),
    t = sin(angle);
  const baked = '#91431a',
    bun = '#b66525',
    crumb = '#f4ddad';
  if (a instanceof Sculpt) a.use('crust');
  const section = (u: number, v: number): Sample => {
    const b = (v - 0.5) * pi,
      k = u * tau;
    const r = cos(b) ** 0.741 * (1 + 0.0192 * sin(5 * k + b * 6.4) + 0.0113 * cos(8 * k + b * 19));
    const dx = sin(b) * 0.266,
      dz = r * 0.132 * sin(k),
      high = cos(k);
    const offset = dx - dz * 0.392 + 0.006 * sin(88 * dx + 4.7 * sin(21 * dz));
    const i = Math.max(-1, Math.min(1, Math.round(offset / 0.123)));
    const h = offset - 0.123 * i;
    const incision = ramp(0.54, 0.93, high) * Math.exp(-sq(h / 0.021));
    const crust = ramp(0.044, 0.031, Math.abs(h)) * ramp(0.51, 0.91, high);
    const scorch = 0.088 * sin(22 * dx + 9 * sin(k)) + 0.061 * sin(277 * dz) + 0.054 * cos(380 * dx + sin(dz * 14));
    const shade = 0.87 + 0.19 * r + 0.09 * high + scorch;
    const dy = Math.max(-0.103, 0.006 + r * high * (0.123 + 0.006 * sin(dx * 39)) - 0.031 * incision + 0.016 * crust);
    const tone = between(baked, bun, ramp(-0.25, 0.924, high + r * 0.131));
    tone.lerp(between('#d9924c', crumb, ramp(0.067, 0.81, incision)), ramp(0.023, 0.722, incision));
    return [
      x + s * (dx * c + dz * t),
      y + s * dy,
      z + s * (dz * c - dx * t),
      tone.lerp(
        between('#e8d4ab', '#f4e0ad', incision),
        Math.max(0, 0.212 * cos(91 * dx + 2.421 * sin(39 * dz)) + 0.091 * cos(211 * dz + 317 * dx) + 0.067) *
          ramp(0.12, 0.82, high)
      ),
      shade - 0.154 * crust + 0.134 * incision,
    ];
  };
  a.grid(28, 44, section);
  for (let i = 0; i < 12; i++) {
    const [u, v, w] = section(0.142 * sin(i * 7.1), 0.198 + 0.583 * ((i * 0.618) % 1));
    a.orb('#ddba82', u, v + 0.001 * s, w, s * 0.009, s * 0.005, s * 0.018, [0.21, angle + i * 2, 0.03]);
  }
}

export function sack(a: Art, x: number, y: number, z: number, s = 1) {
  if (a instanceof Sculpt) a.use('linen');
  // The same folds continue up past the binding and turn over into the neck.
  const profile = [
    [0, 0],
    [0.002, 0.166],
    [0.018, 0.208],
    [0.058, 0.231],
    [0.166, 0.252],
    [0.252, 0.249],
    [0.367, 0.221],
    [0.452, 0.159],
    [0.492, 0.113],
    [0.522, 0.082],
    [0.55, 0.087],
    [0.576, 0.121],
    [0.612, 0.138],
    [0.627, 0.144],
    [0.633, 0.131],
    [0.604, 0.11],
    [0.558, 0.076],
    [0.536, 0.042],
    [0.526, 0],
  ];
  const fabric = (theta: number, j: number): Vec => {
    const [h, w] = profile[j],
      t = theta + cos(h * 8) * 0.116;
    const p = ramp(0.29, 0.54, h);
    const groove = sin(t * 9 - 2.34 * h) + 0.603 * sin(t * 13 + h * 4.17);
    const f = w * (1 + groove * (0.013 + p * 0.098) + 0.032 * cos(4 * t + h * 3.7));
    const edge = (h > 0.57 ? 0.014 : 0) * sin(t * 5 + 0.358) + 0.008 * sin(t * 3) * ramp(0.52, 0.637, h);
    return [x + (f * sin(theta) - 0.022 * p) * s, y + (h + edge) * s, z + 0.914 * f * cos(theta) * s];
  };
  a.grid(36, profile.length - 1, (u, v, _i, j) => {
    const k = u * tau;
    return [
      ...fabric(k, j),
      j > 14 ? '#cfa678' : j > 9 ? '#ffdda4' : '#efc78b',
      (j < 3 ? 0.641 + j * 0.111 : j === 13 ? 1.14 : 0.973) + 0.09 * sin(9 * k - v * 5) + 0.08 * cos(k * 5),
    ];
  });
  for (const side of [-1, 1]) {
    const knots: Knot[] = [];
    for (let i = 1; i < 9; i++) knots.push([...fabric(side * 1.628, i), 0.008 * s]);
    stroke(a, '#dba566', knots, 5, 2);
  }
  if (a instanceof Sculpt) a.use('leather');
  for (let j = -1; j <= 1; j++) {
    a.grid(24, 5, (u, v) => {
      const t = u * tau,
        k = v * tau,
        w = 0.102 + 0.013 * cos(k);
      return [
        x + (-0.016 + w * sin(t)) * s,
        y + s * (0.51 + j * 0.021 + 0.013 * sin(k) + 0.006 * cos(t * 2)),
        z + s * w * 0.956 * cos(t),
        j === 0 ? '#9b4724' : '#c68238',
        0.934 + 0.19 * sin(k),
      ];
    });
  }
  for (const side of [-1, 1]) {
    const knots: Knot[] = [
      [0, 0.512, 0.103, 0.012],
      [0.079, 0.542, 0.132, 0.01],
      [0.096, 0.493, 0.139, 0.01],
      [0.02, 0.501, 0.132, 0.013],
      [0.046, 0.413, 0.175, 0.012],
    ];
    stroke(
      a,
      '#b2642b',
      knots.map(([u, v, w, r]): Knot => [x + (side * u - 0.016) * s, y + v * s, z + w * s, r * s]),
      6,
      3
    );
  }
  // Wheat block print, wrapped to the same textile profile as the cloth.
  const stamp = (u: number, v: number): Vec => {
    const k = v < 0.252 ? 4 : 5;
    const t = (v - profile[k][0]) / (profile[k + 1][0] - profile[k][0]);
    const lo = fabric(u, k),
      hi = fabric(u, k + 1);
    return [lo[0] * (1 - t) + t * hi[0], y + v * s, lo[2] * (1 - t) + t * hi[2] + 0.007 * s];
  };
  stroke(
    a,
    '#98421e',
    [0.126, 0.192, 0.265, 0.331].map((v): Knot => [...stamp(0, v), s * 0.008]),
    5,
    1
  );
  for (let i = 0; i < 7; i++) {
    const sign = i === 6 ? 0 : i % 2 ? -1 : 1;
    const k = 0.168 + 0.043 * Math.floor(i / 2);
    a.grid(
      3,
      6,
      (u, v) => {
        const w = sin(pi * v);
        return [
          ...stamp((u - 0.5) * 0.153 * w + sign * (0.039 + 0.223 * v), k + v * 0.086),
          i % 2 ? '#af5420' : '#b97029',
        ];
      },
      false
    );
  }
}

/** Five lobes around the blossom end and a hollow for the stalk. */
export function apple(a: Art, x: number, y: number, z: number, s: number, n = 0, small = false) {
  if (a instanceof Sculpt) a.use('lacquer');
  const c = ['#94211a', '#b34323', '#761b20', '#a72513'][Math.abs(n) % 4];
  const warm = between(c, '#dd9f3f', 0.654);
  const point = (t: number, b: number): Vec => {
    const l = cos(b),
      h = sin(b);
    const r = 0.149 * l ** 0.75 * (1 + 0.138 * h + 0.027 * cos(5 * t + n));
    const cut = 0.03 * Math.exp(-sq(4.7 * l));
    const height = h * (0.142 - cut + 0.006 * cos(t * 5 + n) * l);
    return [x + r * s * sin(t), y + s * height, z + r * s * cos(t)];
  };
  a.grid(small ? 14 : 48, small ? 10 : 27, (u, v) => {
    const t = u * tau,
      b = (v - 0.5) * pi;
    const blush = Math.max(
      0,
      0.46 * cos(t + n) +
        0.178 * sin(t * 9 + 0.718 * sin(v * 6 + t)) +
        0.178 * cos(t * 21 + v * 5) +
        0.094 * sin(71 * v + 90 * t) +
        0.279
    );
    return [...point(t, b), between(c, warm, blush * v), 0.729 + 0.359 * v + 0.112 * sin(t * 3)];
  });
  const side = n % 2 ? -1 : 1;
  if (a instanceof Sculpt) a.use('clay');
  stroke(
    a,
    '#734223',
    [
      [x, y + s * 0.104, z, s * 0.012],
      [x + 0.015 * s * side, y + s * 0.155, z, s * 0.01],
      [x + 0.014 * s * side, y + s * 0.18, z - 0.021 * s, s * 0.009],
    ],
    6,
    2
  );
  a.grid(
    4,
    6,
    (u, v) => {
      const k = sin(pi * v),
        e = (u - 0.5) * k ** 0.719;
      return [
        x + side * s * (0.014 + 0.128 * v + 0.031 * e),
        y + s * (0.157 + 0.041 * k + 0.028 * v - 0.032 * Math.abs(e)),
        z + s * (-0.005 - 0.046 * v + 0.09 * e),
        u === 0.5 ? '#8d9a4c' : '#4e7029',
        0.73 + 0.278 * v + 0.316 * u,
      ];
    },
    false
  );
  // Tiny russet lenticels follow each lobe. Gloss comes from the light.
  if (!small)
    for (let i = 0; i < 51; i++) {
      const t = i * 2.398 + n,
        b = 0.413 + 0.601 * sin(4 * i + n);
      const [u, v, w] = point(t, b);
      const radius = (0.00094 + 0.00049 * cos(i * 2.71)) * s;
      a.grid(5, 2, (f, g) => [
        u + sin(f * tau) * radius * sin(pi * g),
        v + radius * cos(g * pi),
        w + cos(f * tau) * radius * sin(pi * g),
        i % 4 ? '#d69856' : '#9b622d',
      ]);
    }
}

/** The fish lies on its side, head at +X. Both flanks are detailed, as
 * the catch turns end over end on its way out of the brook. */
export function trout(a: Art, x: number, y: number, z: number, s: number, yaw = 0) {
  const c = cos(yaw),
    t = sin(yaw);
  const point = (u: number, v: number, w: number): Vec => [
    x + s * (c * u + t * w),
    y + s * v,
    z + s * (-t * u + c * w),
  ];
  const coat = '#364636',
    belly = '#d3c7ac',
    coral = '#a35a4c';
  const body = (theta: number, p: number, lip = 0): Vec => {
    const k = maxR(p);
    return point(
      -0.253 + 0.534 * p,
      (0.067 * k + lip) * cos(theta),
      (0.096 * k + lip) * sin(theta) - 0.028 * sin(4 * p)
    );
  };
  function maxR(p: number) {
    return Math.max(0, sin(pi * p)) ** 0.785 * (0.594 + 0.778 * p) + 0.152 * (1 - p);
  }
  if (a instanceof Sculpt) a.use('lacquer');
  a.grid(34, 55, (u, v, i, j) => {
    const b = u * tau,
      h = sin(b);
    const c = between(coat, '#929780', ramp(-0.76, -0.175, h));
    c.lerp(between(coral, '#c58063', v), 0.623 * ramp(0.257, 0.015, Math.abs(h - 0.003)) * ramp(0.916, 0.647, v));
    c.lerp(between('#889681', belly, 0.948), ramp(0.128, 0.582, h));
    const fleck = 0.813 + 0.187 * sin(i * 61 + j * 749);
    return [...body(b, v), c, fleck + 0.085 * cos(b * 8 + v * 226)];
  });
  for (const side of [-1, 1]) {
    const tilt = side < 0 ? pi : 0;
    // An incomplete row of spots climbs the olive back, fading below
    // the lateral line. Each spot follows the slope of the flank.
    for (let j = 0; j < 39; j++) {
      const b = tilt - side * (0.065 + 0.422 * (j % 3) + 0.235 * sin(38 * j));
      const p = 0.172 + (j / 39) * 0.537 + 0.029 * sin(39 * j);
      const d = 0.07 + 0.032 * cos(95 * j);
      const red = j % 6 === 0;
      a.grid(7, 2, (u, v) => [
        ...body(b + d * cos(tau * u) * v, p + 0.011 * sin(tau * u) * v, 0.0011),
        v < 0.9 ? (red ? '#8f4229' : '#172524') : red ? '#d09664' : '#687154',
      ]);
    }
    const line: Knot[] = [];
    for (let k = 0; k < 8; k++) {
      const q = k / 7,
        b = tilt + side * (q * 2.196 - 0.909);
      line.push([...body(b, 0.759 - 0.062 * sin(q * pi)), 0.0028 * s]);
    }
    stroke(a, '#405144', line, 6, 2);
    const eye = (w: number) => body(tilt - side * 0.275, 0.842, w);
    a.orb('#bc9c60', ...eye(0.003), 0.021 * s, 0.01 * s, 0.021 * s, yaw);
    a.orb('#121e1b', ...eye(0.009), 0.014 * s, 0.009 * s, 0.014 * s, yaw);
    a.orb('#e3e7d5', ...eye(0.016), 0.004 * s, 0.003 * s, 0.004 * s, yaw);
    stroke(
      a,
      '#332c1e',
      Array.from(
        { length: 6 },
        (_, i): Knot => [...body(tilt + side * (0.52 - 0.061 * i), 0.842 + 0.03 * i, 0.001), 0.002 * s]
      ),
      5,
      2
    );
    a.grid(
      9,
      8,
      (u, v) => {
        const d = u * 2 - 1,
          tip = 0.006 + 0.087 * u + 0.006 * cos(u * tau * 5);
        return [
          ...point(
            -0.206 - (0.09 + tip * 0.664) * v + 0.025 * d * d * v,
            side * (0.009 + 0.003 * sin(u * pi * 2)),
            side * ((0.016 + 0.014 * d) * (1 - v) + tip * v) - 0.018
          ),
          between(coat, '#836449', v),
          0.682 + 0.291 * cos(32 * u) + 0.198 * v,
        ];
      },
      false
    );
    a.grid(
      4,
      6,
      (u, v) => {
        const d = sin(pi * v) ** 0.75;
        return [
          ...point(
            0.042 - 0.126 * v,
            (0.064 + 0.016 * sin(pi * v) - 0.039 * v) * side,
            0.013 + v * 0.106 + (u - 0.5) * 0.065 * d
          ),
          between(coral, '#ae7f5a', v),
          0.672 + 0.471 * u,
        ];
      },
      false
    );
  }
  a.grid(
    6,
    3,
    (u, v) => {
      const h = 0.054 * sin(pi * u) ** 0.711 * v;
      return [...point(-0.167 + 0.195 * u - 0.044 * v, 0.013, 0.019 * u - 0.087 - h), coat, 0.695 + 0.41 * v];
    },
    false
  );
}

export function basket(a: Art, x: number, y: number, z: number, s = 1) {
  if (a instanceof Sculpt) a.use('linen');
  const wall = (t: number, v: number, offset = 0): Vec => {
    const w = 0.342 + 0.063 * v + offset;
    return [x + w * sin(t) * s, y + (0.008 + 0.161 * v) * s, z + w * cos(t) * s];
  };
  const dark = '#985128',
    cane = '#dd9b4c';
  a.grid(36, 4, (u, v) => [...wall(u * tau, v, -0.006), dark, 0.629 + 0.404 * v]);
  a.ring('#ac642f', x, y + 0.044 * s, z, 0.346 * s, 0.085 * s, 36);
  for (let j = -7; j <= 7; j++) {
    const d = j * 0.044,
      l = Math.sqrt(0.345 ** 2 - d * d);
    a.box(j % 2 ? '#b47135' : '#c38144', x, y + 0.085 * s, z + s * d, 2 * s * l, 0.009 * s, 0.041 * s);
  }
  for (let j = 0; j < 24; j++) {
    const t = (j * tau) / 24;
    a.grid(6, 10, (u, v) => {
      const k = u * tau;
      return [
        ...wall(t + 0.033 * sin(k), v, 0.011 * cos(k) + 0.01 * cos(5 * pi * v + j * pi)),
        cane,
        0.949 + 0.178 * cos(k),
      ];
    });
  }
  for (let i = 0; i < 5; i++) {
    const v = (i + 0.5) / 5;
    a.grid(72, 6, (u, q) => {
      const t = u * tau,
        b = q * tau;
      return [
        ...wall(t, v + 0.112 * sin(b), 0.014 * cos(b) + 0.008 * cos(t * 12 + i * pi)),
        i % 2 ? '#c97a31' : '#e6a350',
        0.889 + 0.169 * cos(b - 0.33),
      ];
    });
  }
  if (a instanceof Sculpt) a.use('clay');
  for (let k = 0; k < 2; k++) {
    a.grid(112, 6, (u, v) => {
      const t = tau * u,
        q = tau * v,
        twist = t * 31 + k * pi;
      return [
        ...wall(t, 1 + 0.092 * sin(q) + 0.049 * sin(twist), 0.017 * cos(q) + 0.012 * cos(twist)),
        k ? '#fac66e' : '#ba6b2c',
        0.93 + 0.196 * sin(q),
      ];
    });
  }
  for (const side of [-1, 1]) {
    const handle: Knot[] = [];
    for (let j = 0; j < 9; j++) {
      const t = (j * pi) / 8;
      handle.push([
        x + s * side * (0.37 + 0.022 * sin(t)),
        y + s * (0.158 + 0.102 * sin(t) ** 0.73),
        z + s * 0.145 * cos(t),
        s * 0.017,
      ]);
    }
    stroke(a, cane, handle, 9, 2);
    for (let j = -3; j <= 3; j++) {
      const z1 = z + s * 0.018 * j;
      a.cyl(
        j % 2 ? '#f1bf6d' : '#b96327',
        x + s * side * 0.392,
        y + s * (0.26 - 0.00093 * j * j),
        z1,
        0.022 * s,
        0.022 * s,
        0.016 * s,
        9,
        [pi / 2, 0, 0]
      );
    }
  }
}
