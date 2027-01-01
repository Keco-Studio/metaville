import { Art, between, linen, pi, tau, wood, type Vec } from './art';
import { Sculpt, sin, cos, stroke, lathe, type Knot } from './sculpt';
import { thrown } from './ceramics';
import { leaf } from './leaves';
import { blossom } from './growing';

/** A blown apothecary bottle with a pinched neck, torn label, flax cord
 * and a dab of sealing wax. All the marks sit on the actual bottle. */
export function medicine(a: Art, x: number, y: number, z: number, s: number) {
  if (a instanceof Sculpt) a.use('glass');
  lathe(
    a,
    '#384c30',
    [
      [0, 0.0],
      [0, 0.108],
      [0.008, 0.123],
      [0.021, 0.129],
      [0.042, 0.131],
      [0.059, 0.128],
      [0.277, 0.128],
      [0.305, 0.126],
      [0.319, 0.121],
      [0.329, 0.113],
      [0.346, 0.08],
      [0.361, 0.052],
      [0.401, 0.049],
      [0.425, 0.05],
      [0.43, 0.058],
      [0.441, 0.059],
      [0.456, 0.06],
      [0.461, 0.057],
      [0.461, 0.037],
    ],
    40,
    (p, t, v, j) => {
      const rib = j >= 4 && j <= 9 ? 0.0046 * (1 - cos(16 * t)) : 0;
      const raw = between('#223025', '#556738', 0.19 + 0.44 * sin(t * 8) ** 2 + 0.317 * v);
      p[0] = x + s * (p[0] - sin(t) * rib);
      p[1] = y + s * (p[1] + 0.0007 * sin(t * 6));
      p[2] = z + s * (p[2] - cos(t) * rib);
      p[3] = j < 5 || j > 13 ? '#3e5435' : raw;
      p[4] = 0.66 + 0.39 * v + 0.128 * cos(t * 16) - 0.17 * sin(t * 9 + 0.267);
    }
  );
  if (a instanceof Sculpt) a.use('clay');
  lathe(
    a,
    '#9e6f43',
    [
      [0.45, 0.039],
      [0.49, 0.042],
      [0.504, 0.041],
      [0.509, 0.037],
      [0.509, 0],
    ],
    26,
    (p, t, v, j) => {
      p[0] = x + p[0] * s;
      p[1] = y + p[1] * s;
      p[2] = z + p[2] * s;
      p[4] = 0.783 + 0.253 * sin(t * 9 + 22 * j) + 0.193 * cos(5 * t + 2 * j) + 0.114 * v;
    }
  );
  if (a instanceof Sculpt) a.use('linen');
  // One label wraps the front and sides. A line of ink frames the
  // illustration, with no highlights painted on the glass.
  const mark = (u: number, v: number, lift = 0): Vec => {
    const t = (u - 0.5) * 3.041 + 0.093,
      r = 0.131 + lift;
    const nick = 0.0027 * (cos(22 * t) * sin(6 * t) + 0.51 * sin(61 * t));
    return [x + s * r * sin(t), y + s * (0.089 + 0.169 * v - 0.006 * u + nick), z + s * r * cos(t)];
  };
  a.grid(
    64,
    24,
    (u, v, i, j) => {
      const edge = i === 0 || i === 64 || !j || j === 24;
      const ink = i === 3 || i === 61 || j === 2 || j === 22;
      return [
        ...mark(u, v),
        edge ? '#997546' : ink ? '#79522e' : '#d9c9a4',
        0.81 + 0.13 * v + 0.05 * sin(63 * u + 4 * v) + 0.031 * sin(i * 4 + j),
      ];
    },
    false
  );
  if (a instanceof Sculpt) a.use('ink');
  const print = (u: number, v: number) => mark(u, v, 0.001);
  stroke(
    a,
    '#394637',
    [
      [...print(0.44, 0.169), 0.0016 * s],
      [...print(0.508, 0.427), 0.0021 * s],
      [...print(0.492, 0.661), 0.0014 * s],
      [...print(0.51, 0.817), 0.0004 * s],
    ],
    5,
    2
  );
  for (const side of [-1, 1])
    for (let k = 0; k < 4; k++) {
      const h = 0.263 + 0.133 * k + (side === 1 ? 0.044 : 0);
      a.grid(
        2,
        6,
        (u, v) => [
          ...print(
            0.485 + side * (0.157 - 0.017 * k) * v + (u - 0.5) * 0.04 * sin(pi * v),
            h + v * 0.149 + (u - 0.5) * 0.073 * sin(pi * v)
          ),
          k % 2 ? '#384130' : '#565737',
        ],
        false
      );
    }
  for (const side of [-1, 1])
    for (let j = 0; j < 3; j++) {
      const u = 0.5 + side * 0.333;
      a.grid(
        5,
        1,
        (p, v) => [...print(u + (0.071 - 0.011 * j) * (p - 0.5), 0.446 + 0.064 * j + 0.016 * v), '#6e4e2b'],
        false
      );
    }
  if (a instanceof Sculpt) a.use('straw');
  for (let k = 0; k < 4; k++) {
    const cord: Knot[] = [];
    for (let i = 0; i <= 28; i++) {
      const t = (i * tau) / 28;
      cord.push([
        x + s * 0.052 * sin(t),
        y + s * (0.381 + k * 0.009 + 0.002 * sin(3 * t + k)),
        z + s * 0.052 * cos(t),
        0.0054 * s,
      ]);
    }
    stroke(a, k % 2 ? '#8e6234' : '#b58d59', cord, 5, 1);
  }
  for (const side of [-1, 1])
    stroke(
      a,
      '#a97b50',
      [
        [x + s * 0.009 * side, y + s * 0.402, z + s * 0.048, 0.004 * s],
        [x + s * 0.016 * side, y + s * 0.361, z + s * 0.053, 0.004 * s],
        [x + s * 0.029 * side, y + s * 0.33, z + s * 0.119, 0.003 * s],
        [x + s * 0.007 * side, y + s * 0.286, z + s * 0.13, 0.003 * s],
      ],
      5,
      2
    );
  if (a instanceof Sculpt) a.use('lacquer');
  // Shallow relief pressed into the wax.
  a.grid(25, 5, (u, v, i, j) => {
    const t = u * tau,
      r = [0.03, 0.032, 0.028, 0.025, 0.022, 0][j] * (1 + 0.076 * cos(3 * t) + 0.049 * sin(7 * t));
    return [
      x + s * r * sin(t),
      y + s * (0.296 + r * cos(t)),
      z + s * [0.119, 0.134, 0.14, 0.143, 0.14, 0.14][j],
      j === 3 ? '#ad4125' : '#862c1e',
      0.88 + 0.086 * cos(8 * t) + 0.098 * v,
    ];
  });
  for (const t of [0, pi / 2])
    a.box('#b75331', x, y + 0.296 * s, z + 0.14 * s, 0.029 * s, 0.007 * s, 0.004 * s, [0, 0, t]);
}

function berry(a: Art, x: number, y: number, z: number, s: number, i: number) {
  const tone = ['#702233', '#992334', '#39334a', '#8e3634', '#632339'][i % 5];
  const point = (t: number, h: number): Vec => {
    const r = 0.078 * cos(h) * (1 + 0.043 * cos(t * 5 + i) + 0.049 * sin(h));
    const dip = 0.014 * Math.exp(-18 * cos(h) ** 2);
    return [x + s * r * sin(t), y + s * sin(h) * (0.077 - dip), z + s * r * cos(t)];
  };
  a.grid(18, 12, (u, v) => {
    const t = u * tau,
      b = (v - 0.5) * pi;
    return [
      ...point(t, b),
      between(tone, i % 5 === 2 ? '#707492' : '#d16447', (0.08 + 0.146 * cos(2 * t + i)) * v),
      0.607 + 0.578 * v + 0.058 * cos(3 * t),
    ];
  });
  const col = i % 5 === 2 ? '#4b2138' : '#771632';
  a.grid(10, 2, (u, v, j) => {
    const r = v * (j % 2 ? 0.016 : 0.028);
    return [x + s * sin(u * tau) * r, y + s * (0.064 + 0.009 * v), z + s * cos(u * tau) * r, col, 1 - v * 0.344];
  });
}
function broth(a: Art, x: number, y: number, z: number, s: number) {
  const top = y + 0.223 * s;
  // Darken at the wall of the bowl. A curl of cream runs between the
  // vegetables, followed by a few small bubbles in the glaze.
  a.grid(38, 7, (u, v) => {
    const theta = tau * u,
      r = 0.25 * v;
    return [
      x + s * sin(theta) * r,
      top + s * (0.003 * cos(4 * theta) * sin(v * pi) + 0.005 * v ** 7),
      z + s * cos(theta) * r,
      between('#b4873f', '#803912', v * 0.55 + 0.3 * cos(5 * theta + v * 6) ** 2),
      1 - 0.172 * v ** 9,
    ];
  });
  a.grid(
    2,
    64,
    (u, v) => {
      const t = 0.476 + v * 11.5,
        r = 0.041 + 0.164 * v + 0.011 * sin(3 * t) + (0.5 - u) * 0.021 * sin(pi * v) ** 0.495;
      return [
        x + s * sin(t) * r,
        top + s * (0.004 + 0.002 * sin(pi * u) + 0.001 * cos(t * 4)),
        z + s * cos(t) * r,
        '#e8cf95',
        0.936 + 0.126 * sin(u * pi),
      ];
    },
    false
  );
  for (let i = 0; i < 22; i++) {
    const t = i * 2.39996,
      r = 0.174 + 0.056 * cos(9.318 * i),
      l = s * (0.016 + 0.009 * sin(i * 4.38));
    a.orb(
      i % 4 ? '#ffdfa1' : '#ffc94b',
      x + r * s * sin(t),
      top + 0.004 * s,
      z + r * s * cos(t),
      l,
      l * 0.441,
      l * 0.941
    );
  }
  for (const [dx, dz, r] of [
    [-0.077, -0.061, 0.039],
    [0.019, 0.112, 0.045],
    [-0.089, 0.138, 0.036],
    [0.172, 0.037, 0.027],
  ]) {
    const xx = x + dx * s,
      zz = z + dz * s;
    // Fluted carrot rounds and colour in the core.
    a.grid(20, 4, (u, v, i, j) => {
      const t = u * tau,
        m = [0.916, 1, 0.944, 0.538, 0][j] * (1 + 0.067 * sin(5 * t)) * r;
      return [
        xx + sin(t) * s * m,
        top + s * ((v - 0.33) * 0.044 + cos(t) * m * 0.296),
        zz + cos(t) * s * m,
        ['#c72d11', '#c1611e', '#ff8421', '#ff720b', '#ffc343'][j],
        0.91 + 0.145 * v + 0.09 * (i % 2),
      ];
    });
  }
  for (let j = 0; j < 9; j++) {
    const t = j * 2.39996 + 0.9,
      r = 0.152 * Math.sqrt((j + 1) / 9);
    const xx = x + s * sin(t) * r,
      zz = z + s * cos(t) * r;
    if (j % 2) {
      a.bevel('#d6bd8b', xx, top + 0.009 * s, zz, 0.069 * s, 0.061 * s, 0.056 * s, 0.013 * s, [0.231, t, 0.259]);
    } else {
      for (let i = 0; i < 3; i++) {
        const k = t + i * 2.092;
        const px = xx + sin(k) * 0.027 * s,
          pz = zz + cos(k) * 0.026 * s;
        const py = top + s * (i === 1 ? 0.014 : 0.011);
        a.grid(10, 7, (u, v) => {
          const b = pi * (v - 0.5),
            w = 0.022 * s * cos(b);
          return [
            px + w * sin(u * tau),
            py + 0.02 * s * sin(b),
            pz + w * cos(u * tau),
            i === 1 ? '#869138' : '#5e7226',
            0.73 + 0.341 * v,
          ];
        });
      }
    }
  }
  for (let j = 0; j < 7; j++) {
    const t = 0.6 + j * 2.401,
      r = 0.204 * Math.sqrt((j + 1) / 7);
    a.bevel(
      '#47782b',
      x + s * r * sin(t),
      top + 0.009 * s,
      z + s * r * cos(t),
      0.053 * s,
      0.014 * s,
      0.017 * s,
      0.004 * s,
      t
    );
  }
  for (let j = 0; j < 6; j++)
    leaf(
      a,
      [x + 0.019 * s, top + 0.015 * s, z + 0.028 * s],
      s * (0.072 + 0.014 * cos(j * 4.23)),
      s * 0.049,
      j * 1.136,
      s * (0.024 + 0.014 * sin(j * 3.077)),
      j % 2 ? '#506627' : '#7a9928'
    );
}

export function bowl(a: Art, x: number, y: number, z: number, s: number, fruit: boolean) {
  const clay = fruit ? '#375850' : '#7e4834';
  if (a instanceof Sculpt) a.use('lacquer');
  thrown(
    a,
    clay,
    x,
    y,
    z,
    s,
    [
      [0, 0],
      [0, 0.105],
      [0.006, 0.132],
      [0.026, 0.139],
      [0.039, 0.122],
      [0.065, 0.181],
      [0.121, 0.235],
      [0.177, 0.266],
      [0.21, 0.276],
      [0.228, 0.273],
      [0.232, 0.253],
      [0.21, 0.246],
      [0.138, 0.205],
    ],
    48
  );
  // A pair of brush lines follows the outer lip without covering the food.
  thrown(
    a,
    '#e8ab53',
    x,
    y,
    z,
    s,
    [
      [0.168, 0.264],
      [0.178, 0.27],
      [0.187, 0.273],
    ],
    48
  );
  thrown(
    a,
    linen,
    x,
    y,
    z,
    s,
    [
      [0.197, 0.274],
      [0.202, 0.2774],
      [0.206, 0.2776],
    ],
    48
  );
  thrown(
    a,
    '#ffe089',
    x,
    y,
    z,
    s,
    [
      [0.226, 0.274],
      [0.23, 0.271],
      [0.234, 0.263],
      [0.232, 0.252],
    ],
    48
  );
  for (let i = 0; i < 14; i++) {
    const t = (tau * i) / 14;
    // A fan of three slip-painted leaves on the curved wall.
    for (const dir of [-1, 0, 1])
      a.grid(
        2,
        5,
        (u, v) => {
          const w = sin(v * pi) ** 0.712;
          const angle = t + dir * 0.127 * v + (u - 0.5) * 0.083 * w;
          const h = 0.085 + (0.072 - 0.019 * Math.abs(dir)) * v;
          const r =
            (h < 0.121 ? 0.181 + (h - 0.065) * 0.965 : 0.235 + (h - 0.121) * 0.559) +
            0.0018 +
            0.002 * w * sin(u * pi);
          return [
            x + s * r * sin(angle),
            y + s * h,
            z + s * r * cos(angle),
            dir ? '#b9874a' : linen,
            1.012 + 0.06 * cos(v * tau),
          ];
        },
        false
      );
  }
  if (fruit) {
    a.ring('#572032', x, y + 0.138 * s, z, 0.204 * s, 0.016 * s, 36);
    // Nest the lower row against the glazed rim. Seat the smaller
    // row in the gaps, with an extra berry on top.
    for (let i = 0; i < 15; i++) {
      const t = i < 9 ? (i * tau) / 9 : ((i - 9) * tau) / 5 + 0.395;
      const r = i < 9 ? 0.177 : i < 14 ? 0.107 : 0;
      const h = (i < 9 ? 0.216 : i < 14 ? 0.307 : 0.391) + 0.013 * sin(i * 2.36);
      berry(a, x + sin(t) * r * s, y + h * s, z + cos(t) * r * s, s * (i < 9 ? 0.921 : 1), i);
    }
    for (const t of [-0.837, 1.963, 0.534])
      leaf(a, [x, y + 0.451 * s, z], s * 0.128, 0.069 * s, t, 0.052 * s, '#46632a');
  } else {
    broth(a, x, y, z, s);
    stroke(
      a,
      wood,
      [
        [x + 0.129 * s, y + 0.179 * s, z - 0.067 * s, 0.018 * s],
        [x + 0.165 * s, y + 0.269 * s, z - 0.113 * s, 0.015 * s],
        [x + 0.234 * s, y + 0.406 * s, z - 0.184 * s, 0.026 * s],
        [x + 0.241 * s, y + 0.421 * s, z - 0.193 * s, 0.013 * s],
        [x + 0.243 * s, y + 0.423 * s, z - 0.194 * s, 0.0006 * s],
      ],
      13,
      3
    );
  }
}

export function pie(a: Art, x: number, y: number, z: number, s: number) {
  thrown(
    a,
    '#553934',
    x,
    y,
    z,
    s,
    [
      [0, 0],
      [0, 0.209],
      [0.025, 0.233],
      [0.137, 0.279],
      [0.161, 0.28],
      [0.164, 0.262],
    ],
    28
  );
  a.ring('#b37437', x, y + 0.139 * s, z, 0.285 * s, 0.027 * s, 28);
  a.orb('#601e24', x, y + 0.166 * s, z, 0.533 * s, 0.089 * s, 0.533 * s);
  for (let i = 0; i < 16; i++) {
    const t = i * 2.3999,
      r = 0.224 * Math.sqrt(i / 16);
    a.orb(
      i % 2 ? '#82232f' : '#a24129',
      x + r * s * sin(t),
      y + 0.19 * s,
      z + r * s * cos(t),
      0.092 * s,
      0.067 * s,
      0.078 * s
    );
  }
  // Weave each strip over and under the next. End points are trimmed
  // against the circle instead of poking out of the crust.
  for (const axis of [-1, 1])
    for (let k = -2; k <= 2; k++) {
      const reach = Math.sqrt(0.267 ** 2 - (k * 0.094) ** 2);
      a.grid(7, 16, (u, v) => {
        const b = sin(u * tau),
          e = cos(u * tau),
          d = k * 0.094 + 0.021 * b;
        const q = (2 * v - 1) * reach,
          above = axis * 0.012 * cos(pi * (q / 0.094 + k));
        const h = 0.237 - 0.51 * (d * d + q * q) + above + 0.009 * e;
        return [
          x + (d + axis * q) * s * 0.707,
          y + h * s,
          z + (axis * q - d) * axis * s * 0.707,
          '#d99147',
          0.764 + 0.172 * e + 0.147 * sin(6.8 * pi * v + k) + 0.18 * cos(11 * b + k),
        ];
      });
    }
  a.grid(10, 84, (u, v) => {
    const t = v * tau,
      h = 0.03 * sin(14 * t),
      r = 0.263 + 0.034 * cos(u * tau) + 0.42 * h;
    return [
      x + s * r * sin(t),
      y + (0.19 + 0.031 * sin(u * tau) + 0.473 * h) * s,
      z + s * r * cos(t),
      '#c57933',
      0.878 + 0.197 * sin(t * 14) + 0.153 * sin(u * tau) + 0.095 * cos(38 * t),
    ];
  });
}

export function cutlet(a: Art, x: number, y: number, z: number, s: number) {
  const colors = ['#61212b', '#8c3632', '#e2ca9c', '#9c4939', '#7f242b', '#bf3542'];
  const rim = [
    [0, 0, 0],
    [0, 0.18, 0.09],
    [0.022, 0.25, 0.147],
    [0.091, 0.271, 0.166],
    [0.135, 0.264, 0.165],
    [0.161, 0.237, 0.141],
    [0.171, 0.218, 0.125],
  ];
  // The marbling follows the cut surface all the way to its sloping edge.
  a.grid(56, 24, (u, v, _i, j) => {
    const t = u * tau,
      r = Math.min(1, (24 - j) / 17);
    const [h, w, d] = rim[j] ?? [0.191 - 0.016 * r * r, 0.191 * r, 0.112 * r];
    const dx = w * (sin(t) + 0.091 * sin(2 * t)),
      dz = d * (cos(t) * (1 + 0.265 * sin(t)) + 0.092 * sin(t * 2));
    const fold = sin(3 * t) * Math.min(1, h / 0.09);
    const veins = cos(dx * 96 + sin(dz * 30 + 2.71 * dx) * 1.97 + sin(dx * 38 + dz * 12));
    const tone =
      j < 7
        ? colors[[0, 0, 1, 1, 2, 2, 3][j]]
        : between(colors[4], '#d5ae86', 0.11 + 0.067 * sin(4 * dx + dz * 22) + 0.46 * Math.max(0, veins) ** 7);
    return [x + s * dx, y + s * (h + 0.007 * r * fold), z + s * dz, tone, 0.882 + 0.188 * v + 0.043 * r * cos(6 * t)];
  });
  a.ring('#fff2ce', x + 0.094 * s, y + 0.182 * s, z + 0.016 * s, 0.062 * s, 0.028 * s, 28);
  a.ring('#d48d68', x + 0.094 * s, y + 0.198 * s, z + 0.016 * s, 0.032 * s, 0.007 * s, 16);
}

export function bouquet(a: Art, x: number, y: number, z: number, s: number, flowers: boolean) {
  const stem = '#66794b';
  for (let i = -2; i <= 2; i++) {
    const k = i * 0.083,
      dx = k * s,
      dz = Math.cos(i * 3.1) * s * 0.056;
    const xx = x + dx,
      zz = z + dz,
      h = y + s * (0.42 - 0.027 * Math.abs(i));
    stroke(
      a,
      stem,
      [
        [x - 0.36 * dx, y, z - 0.55 * dz, 0.016 * s],
        [x, y + 0.13 * s, z + 0.09 * dz, 0.012 * s],
        [xx, h, zz, 0.009 * s],
      ],
      7,
      4
    );
    for (const j of [-1, 1]) {
      const p: Vec = [x + 0.406 * dx, y + 0.191 * s, z + dz * 0.54];
      leaf(a, p, 0.144 * s, 0.091 * s, i + j * 1.25, 0.159 * s, j < 0 ? '#536841' : '#768b5b');
    }
    if (flowers) blossom(a, [xx, h, zz], i % 2 ? '#fffadb' : '#ff4567', 0.096 * s, i);
    else {
      // Paired whorls on a tapering lavender spike. Each bell folds
      // away from the stem, leaving air between the lower flowers.
      stroke(
        a,
        '#666339',
        [
          [xx, h - 0.075 * s, zz, 0.005 * s],
          [xx + s * 0.46 * k, h + s * 0.149, zz, 0.0016 * s],
        ],
        5,
        1
      );
      for (let j = 0; j < 10; j++) {
        const along = (j / 9) ** 0.86;
        const rise = along * 0.207 - 0.068;
        const baseX = (k * 0.46 * rise) / 0.149;
        const size = 1 - 0.51 * along ** 2;
        const n = j >= 8 ? 3 : 5;
        for (let b = 0; b < n; b++) {
          const r = (tau * b) / n + j * 2.42 + i;
          const length = (0.036 + 0.005 * sin(7.7 * r)) * size;
          const c = between('#463758', '#ab94b3', 0.284 + 0.179 * sin(5.1 * r) + 0.19 * along);
          a.grid(5, 4, (u, v, num, q) => {
            const radius = [0.004, 0.0085, 0.0101, 0.009, 0.001][q] * size;
            const shift = cos(tau * u) * radius;
            const d = v * length + 0.41 * shift;
            const e = sin(tau * u) * radius;
            const dy = v * (0.022 + 0.019 * along) * size - 0.83 * shift;
            return [
              xx + s * (baseX + d * sin(r) + e * cos(r)),
              h + s * (rise + dy + 0.004 * sin(2 * r)),
              zz + s * (d * cos(r) - e * sin(r)),
              q === 0 ? '#4f6543' : q === 3 && num % 2 ? '#a48bad' : c,
              0.704 + 0.31 * v,
            ];
          });
        }
      }
      for (let j = 0; j < 4; j++) {
        const side = j % 2 ? 1 : -1;
        const start: Vec = [xx - 0.312 * dx, y + 0.252 * s, zz - 0.38 * dz];
        leaf(
          a,
          start,
          s * (0.045 + 0.022 * sin(i + j)),
          0.019 * s,
          i + side * 1.464 + 0.3 * j,
          s * (0.089 + 0.026 * j),
          j < 2 ? '#577354' : '#7e8c63'
        );
      }
    }
  }
  for (const k of [-1, 0, 1])
    a.ring(k ? '#bfa678' : '#926639', x, y + s * (0.122 + 0.019 * k), z, 0.051 * s, 0.019 * s, 15);
  for (const sign of [-1, 1]) {
    stroke(
      a,
      '#ae8c57',
      [
        [x, y + 0.131 * s, z + 0.042 * s, 0.012 * s],
        [x + 0.062 * sign * s, y + 0.167 * s, z + 0.058 * s, 0.011 * s],
        [x + 0.083 * sign * s, y + 0.129 * s, z + 0.059 * s, 0.009 * s],
        [x, y + 0.12 * s, z + 0.051 * s, 0.009 * s],
        [x + 0.046 * s * sign, y + 0.048 * s, z + 0.091 * s, 0.01 * s],
      ],
      7,
      3
    );
  }
}

/** Hammered, reeded edges and the village mill in low relief. */
export function coins(a: Art, x: number, y: number, z: number, s: number, single = false) {
  if (a instanceof Sculpt) a.use('brass');
  const rim = '#d8ab58',
    face = '#bf8945',
    edge = '#936431';
  const first = single ? 3 : 0;
  for (let j = first; j < 4; j++) {
    const cx = x + s * [0.012, -0.019, 0.019, 0][j],
      cz = z + s * [0.028, 0.006, -0.009, 0][j];
    const h = y + s * (j - first) * 0.029;
    lathe(
      a,
      face,
      [
        [0, 0],
        [0, 0.136],
        [0.002, 0.145],
        [0.004, 0.149],
        [0.006, 0.149],
        [0.022, 0.149],
        [0.024, 0.149],
        [0.026, 0.146],
        [0.029, 0.143],
        [0.029, 0.137],
        [0.028, 0.133],
        [0.024, 0.132],
        [0.024, 0.121],
        [0.022, 0.117],
        [0.022, 0],
      ],
      88,
      (p, t, v, k) => {
        const r =
          0.0016 * cos(3 * t + j) +
          0.0007 * cos(9 * t) +
          0.0012 * sin(5 * t + j) -
          (k === 5 || k === 4 ? 0.0018 * cos(44 * t) : 0);
        p[0] = cx + (p[0] + r * sin(t)) * s;
        p[1] = h + s * p[1];
        p[2] = cz + (p[2] + r * cos(t)) * s;
        p[3] = k === 8 || k === 12 || k === 1 || k === 3 ? rim : k < 11 ? edge : face;
        p[4] =
          k === 4 || k === 5 ? 0.71 + 0.287 * cos(t * 44) : 0.918 + 0.079 * cos(18 * t) + 0.059 * sin(13 * t + j);
      }
    );
  }
  // Pearl border struck into the die.
  const d = y + s * (0.11 - 0.029 * first);
  for (let k = 0; k < 33; k++) {
    const t = (tau * k) / 33;
    a.cyl(
      k % 3 === 0 ? rim : face,
      x + 0.125 * s * sin(t),
      d + 0.002 * s,
      z + 0.125 * s * cos(t),
      0.004 * s,
      0.006 * s,
      0.004 * s,
      6
    );
  }
  // In plan, the mill, its cap, four sails, ridge and two ears of barley.
  const hit = (tone: string, u: number, v: number, w: number, l: number, t = 0, up = 0) => {
    a.box(tone, x + s * u, d + s * up, z + s * v, w * s, 0.004 * s, l * s, t);
  };
  a.grid(
    2,
    3,
    (u, v) => [
      x + s * (0.5 - u) * (0.053 + 0.026 * v),
      d + (0.001 + 0.0019 * sin(u * pi)) * s,
      z + s * (-0.019 + 0.079 * v),
      u === 0.5 ? face : edge,
    ],
    false
  );
  hit(edge, 0, 0.048, 0.014, 0.031, 0, 0.003);
  for (let j = 0; j < 2; j++) hit(rim, 0, 0.053 + j * 0.011, 0.087 + j * 0.038, 0.006, 0, 0.002);
  for (const k of [-1, 1]) {
    hit(rim, k * 0.019, -0.029, 0.049, 0.008, -k * 0.667, 0.003);
    for (let j = 0; j < 6; j++) {
      const t = 0.91 + j * 0.221;
      hit(rim, k * sin(t) * 0.096, cos(t) * 0.096, 0.02, 0.006, k * t, 0.002);
      hit(face, k * sin(t) * 0.083, cos(t) * 0.083, 0.009, 0.02, -k * (0.49 - t), 0.001);
    }
  }
  for (let k = 0; k < 4; k++) {
    const t = (k * pi) / 2 + 0.83;
    hit(edge, 0.038 * sin(t), 0.038 * cos(t) - 0.02, 0.007, 0.081, t, 0.005);
    hit(rim, 0.052 * sin(t) + 0.006 * cos(t), 0.052 * cos(t) - 0.02 - 0.006 * sin(t), 0.013, 0.042, t, 0.008);
  }
  a.cyl(rim, x, d + 0.008 * s, z - 0.02 * s, 0.006 * s, 0.011 * s, 0.007 * s, 12);
}
