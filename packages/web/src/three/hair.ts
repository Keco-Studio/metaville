import { between, col, pi, tau, tint, type Vec, type Tint } from './art';
import { Sculpt, blend, cos, ramp, shape, sin, sq, type Knot } from './sculpt';
import { features } from './visage';
import type { Outfit } from './figure';

// A swept scalp with a recessed natural part. The front hairline,
// temples and nape share the same profile, visible with or without a hat.
export function hair(a: Sculpt, o: Outfit) {
  const { hair, cut, beard, curl, braids, bone, job } = o;
  const part = o.part ? Math.sign(o.part) : job === 'river' ? -1 : 1;
  const shade = col(hair),
    shine = between(hair, '#c69468', 0.064);
  const edge = (t: number) => {
    const d = Math.abs(t),
      p = part * t;
    return (
      0.071 -
      0.0031 * cos(7 * p) +
      0.0022 * sin(11 * p) +
      0.012 * ramp(0.12, 0.83, d) -
      0.069 * ramp(0.673, 1.27, d) -
      0.093 * ramp(1.474, 2.167, d) -
      (beard ? 0.016 : 0) * ramp(1.13, 0.647, d)
    );
  };
  function scalp(t: number, v: number): Vec {
    const phi = blend(Math.asin((edge(t) - 0.015) / 0.145), pi * 0.5, v);
    const swirl = sin(t * 12.473 + 4 * v + sin(t * 4) * 1.56);
    const w = Math.max(0, cos(phi)) ** 0.846 * (1 + (curl ? 0.032 : 0.014) * swirl);
    const rear = ramp(1, 0.3, cos(t));
    return [
      sin(t) * (0.104 + 0.0046 * rear + 0.002 * bone) * w - 0.011 * v * part,
      0.015 + 0.145 * sin(phi),
      -0.012 + 0.138 * w * cos(t) - rear * (curl ? 0.009 : 0.003) * w,
    ];
  }
  a.use('hair');
  a.grid(a.count(94), a.count(23), (u, v) => {
    const t = tau * (u - 0.5);
    const drift = t + part * v * 0.5 * sin(2 * t) + v * 0.36 * sin(3 * t + 0.4);
    const [x, y, z] = scalp(drift, v);
    const comb = t * 41 + 2.12 * sin(t * 7 + v * 5) + v * 6.87;
    const relief = 0.73 * cos(comb) + 0.24 * sin(comb * 3.37) + 0.181 * cos(comb * 8.97);
    const r = 1 + 0.018 * relief;
    return [
      r * x,
      y + 0.0013 * relief * v,
      r * z,
      shade,
      (0.84 + 0.224 * relief) * (0.783 + 0.242 * ramp(0, 0.14, v)),
    ];
  });
  const stroke = (points: Knot[], t: Tint = shade, axis: Vec = [0, 0, 1]) => {
    a.line(t, points, 12, 3, axis, 5);
  };
  // Asymmetric locks taper out over the hairline, separated by the part.
  for (const sign of [-1, 1]) {
    const s = sign * part;
    for (let j = 0; j < (a.fine ? 7 : 4); j++) {
      const u = j / (a.fine ? 6 : 3);
      const path: Knot[] = [];
      for (let k = 0; k <= 7; k++) {
        const v = k / 7,
          m = 0.47 + 0.43 * u;
        const t = part * (-0.37 + sign * (sign === 1 ? 1.54 : 0.88) * (v ** 0.81 + u * 0.043));
        const [x, y, z] = scalp(t, m * (1 - v) ** 2 + 0.26 * u * v);
        const l = (0.7 + 0.317 * sin(u * 5.212)) * (0.016 * sin(v * pi) ** 0.6);
        const drop =
          sign === 1 ? (0.019 + 0.007 * (job === 'river' ? 1 : 0)) * (1 - u) ** 2 * sin(pi * v) : 0.004 * sin(pi * v);
        path.push([
          x + (s * 0.011 - 0.004 * part) * cos(v * 1.61),
          y - drop + 0.001 + 0.003 * sin(v * 6.4),
          z + 0.0023,
          l + 0.00044,
          l * 0.476 + 0.00066,
        ]);
      }
      stroke(path, tint(shade, 0.91 + 0.16 * sin(j * 2.91)));
    }
    if (a.fine) {
      // Thin strands follow the direction of the comb. The last few
      // escape the sweep and end in fine points over the brow.
      for (let j = 0; j < 11; j++) {
        const path: Knot[] = [];
        for (let k = 0; k < 7; k++) {
          const u = j / 10,
            v = k / 6,
            t = part * (-0.33 + sign * (sign === 1 ? 1.46 : 0.85) * v);
          const [x, y, z] = scalp(t, (0.17 + 0.25 * u) * (1 - v) ** 2 + 0.124 * u * v);
          const breeze = 0.002 * sin(j * 2.03 + k * 0.68);
          path.push([
            x + 0.003 * sin(t),
            y - 0.017 * sin(pi * v) * (1 - u) ** 2 + breeze,
            z + 0.003 * cos(t),
            0.0021 * sin(pi * v) ** 0.85 + 0.000071,
            0.0014 * sin(pi * v) + 0.00008,
          ]);
        }
        a.line(j === 4 ? shine : tint(shade, 0.767 + sin(1.47 * j) * 0.324), path, 6, 2);
      }
    }
    // Separate sideburn and the lock behind the ear.
    const d = beard ? 0.026 : braids ? 0.041 : 0.015;
    stroke(
      [
        [s * 0.067, 0.092, 0.065, 0.007],
        [s * 0.084, 0.051, 0.064, 0.015, 0.011],
        [s * 0.094, 0.016, 0.044, 0.013, 0.01],
        [s * 0.092, -0.012, 0.035, 0.007],
        [s * 0.094, -d, 0.033, 0.001],
      ],
      shade,
      [s, 0, 0.29]
    );
    if (a.fine)
      stroke(
        [
          [s * 0.084, 0.057, 0.044, 0.003],
          [s * 0.091, 0.019, 0.047, 0.004],
          [s * 0.09, -0.006, 0.049, 0.003],
          [s * 0.09, -d - 0.017, 0.043, 0.00025],
        ],
        shine,
        [s, 0, 0.26]
      );
    const len = cut === 'long' || cut === 'bob' ? 0.078 : job === 'river' ? 0.047 : 0.015;
    for (let j = 0; j < (a.fine ? 6 : 3); j++) {
      const v = j / (a.fine ? 5 : 2),
        z = -0.032 - 0.062 * v;
      const r = 0.099 - 0.049 * v * v;
      stroke(
        [
          [s * r * 0.69, 0.091, z * 0.62, 0.006],
          [s * r, 0.021, z, 0.026, 0.016],
          [s * (r + 0.008), -0.029, z + 0.003 * sin(j * 2.5), 0.022, 0.014],
          [s * (r + 0.003 + 0.004 * sin(j * 1.721)), -0.035 - len * 0.369, z - 0.002, 0.015, 0.011],
          [
            s * (r + 0.002 + 0.006 * cos(j * 2.256)),
            -0.049 - len * 0.693 - 0.006 * cos(2 * j),
            z - 0.007,
            0.008,
            0.006,
          ],
          [
            s * (r + (curl ? 0.027 : 0.006) * cos(j * 4.2)),
            -0.061 - len - 0.012 * sin(j * 2.1),
            z - 0.023 + 0.014 * cos(j * 1.695),
            0.00023,
          ],
        ],
        tint(shade, 0.79 + 0.321 * sq(cos(j))),
        [s, 0, -v * 0.763]
      );
    }
    if (a.fine) {
      // Follow each temple into the nape in narrow overlapping ribbons.
      // Wisps at the hairline have a shorter, asymmetric curl.
      for (let j = 0; j < 57; j++) {
        const f = j / 56,
          vary = cos(11.782 * j + 3 * bone),
          root = -0.03 - 0.076 * f;
        const short = j < 9,
          front = j < 4;
        const r = 0.107 - 0.051 * f * f;
        const drop = short ? 0.077 + d * (0.706 + 0.406 * vary) : 0.132 + len * (0.741 + 0.326 * f) + 0.017 * vary;
        const width = (front ? 0.00051 : 0.00104) + 0.000293 * sin(4.27 * j);
        a.grid(
          2,
          13,
          (u, v) => {
            const t = v ** 0.851;
            const tail = ramp(0.18, 1, v);
            const curve =
              0.004 * sin(6.9 * t + 4 * f + 1.73 * bone) + (curl ? 0.009 : 0.002) * sin(t * 14.98 + 2 * sign + 3 * f);
            const swing = curve + (curl ? 0.023 : 0.009) * tail * cos(17.91 * f + bone);
            const k = (u - 0.5) * 2 * width * (0.015 + sin(pi * v) ** 0.584);
            const x =
              s *
              (short
                ? 0.078 + 0.012 * sin(pi * t) + 0.009 * t + curve * 0.614
                : r + 0.0078 * sin(pi * t) ** 0.5 + swing - 0.032 * (1 - t) ** 3);
            const y =
              (short ? 0.055 : 0.063) + 0.005 * sin(37.43 * j) - drop * t + 0.007 * cos(6.2 * f) * sin(t * 5.44);
            const z = short
              ? (front ? 0.054 : 0.034) +
                0.006 * cos(f * 23.71) -
                0.013 * tail +
                curve * 0.678 +
                0.004 * sin(t * 5.33 + vary)
              : root -
                (0.025 + vary * 0.0131) * tail +
                0.009 * vary +
                curve * 0.864 +
                (curl ? 0.012 : 0.0068) * sin(6.91 * t + vary * 2.43) * tail;
            return [
              x + k * f,
              y,
              z + k,
              shade,
              (0.864 + 0.336 * cos(2.307 * j + vary)) *
                (0.437 + 0.694 * ramp(0, 0.59, v)) *
                (u === 0.5 ? 1.264 : 0.809),
            ];
          },
          false
        );
      }
    }
  }
  if (beard) whiskers(a, o);
  if (cut === 'bun' || (curl && !braids)) {
    a.oval(shade, 0, -0.052, -0.147, 0.065, 0.059, 0.054, 24);
    for (let j = 0; j < (a.fine ? 12 : 6); j++) {
      const t = (tau * j) / (a.fine ? 12 : 6);
      stroke(
        [
          [0.049 * cos(t + 0.72), -0.049 + 0.043 * sin(t + 0.72), -0.112, 0.005],
          [0.063 * cos(t + 0.4), -0.051 + 0.058 * sin(t + 0.4), -0.141, 0.018],
          [0.052 * cos(t), -0.054 + 0.044 * sin(t), -0.178, 0.014],
          [0.018 * cos(t - 0.44), -0.053 + 0.025 * sin(t - 0.44), -0.201, 0.013],
          [0.007 * cos(t), -0.058, -0.188, 0.002],
        ],
        tint(shade, 0.848 + 0.177 * cos(j))
      );
    }
  }
  if (!braids && cut !== 'long') return;
  const ties = new Sculpt(a.fine);
  if (braids) {
    // A three-strand braid with a linen tie, pulled to one side of the neck.
    for (let i = 0; i < 3; i++) {
      const path: Knot[] = [];
      for (let k = 0; k <= 35; k++) {
        const v = k / 35,
          t = (i * tau) / 3 + v * 15.42;
        const r = 0.031 - 0.017 * v;
        path.push([
          part * (0.052 + 0.052 * sin(v * 1.94)) + r * 0.86 * sin(t),
          -0.048 - v * 0.344,
          -0.104 - 0.067 * sin(v * 2.61) - 0.021 * v + 0.412 * r * cos(2 * t),
          0.018 - 0.009 * v,
        ]);
      }
      ties.use('hair').line(tint(shade, 0.847 + 0.106 * i), path, 15, 2, [0, 0, 1], 6);
      if (a.fine)
        for (let lock = 0; lock < 9; lock++) {
          const points: Knot[] = path.map(([x, y, z, w], k) => {
            const t = (lock * tau) / 9 + 0.215 * k + 0.346 * sin(k * 0.3 + lock);
            const r = w * (1.009 + 0.054 * sin(lock * 3.36 - 0.661 * k));
            return [x + 0.914 * r * cos(t), y, z + r * sin(t), 0.000527 + 0.000164 * sin(0.7 * k)];
          });
          ties.line(tint(shade, 0.84 + 0.406 * sin(lock * 6.97)), points, 4, 1);
        }
    }
    const x = part * 0.102;
    ties.use('linen').beam('#664330', [x, -0.405, -0.16], [x, -0.382, -0.165], 0.02, 0.027, 12);
    for (let j = 0; j < 5; j++) {
      ties.use('hair').line(
        tint(shade, 0.92 + 0.14 * sin(j * 4.6)),
        [
          [x, -0.399, -0.16, 0.01],
          [x + 0.018 * sin(j * 5), -0.422, -0.162 + 0.008 * sin(j * 11), 0.013],
          [x + 0.011 * cos(j * 4), -0.461 - 0.013 * sin(j * 3), -0.169 + 0.015 * cos(j * 3), 0],
        ],
        8,
        2,
        [0, 0, 1],
        3
      );
    }
  } else {
    for (let j = 0; j < (a.fine ? 14 : 7); j++) {
      const t = (j / (a.fine ? 13 : 6) - 0.5) * 2.44;
      const path: Knot[] = [];
      for (let k = 0; k < 9; k++) {
        const v = k / 8,
          w = sin(v * 12 + t * 8);
        path.push([
          0.112 * sin(t) + 0.011 * w,
          -0.023 - v * (0.294 + 0.037 * sin(j * 0.47)),
          -0.127 * cos(t) - 0.017 - 0.074 * sin(v * 2.2) - 0.01 * w,
          k === 8 ? 0 : 0.035 - 0.019 * v,
          0.024 - 0.007 * v,
        ]);
      }
      ties.use('hair').line(tint(shade, 0.81 + 0.17 * sin(j * 3.91)), path, 10, 2, [0, 0, 1], 3);
    }
  }
  return ties;
}
// The beard grows out from the cheeks, turns below the mandible and
// returns into the neck. Keep its roots on the individual face, including
// at low detail where we omit the wisps along the silhouette.
function whiskers(a: Sculpt, o: Outfit) {
  const { front, meridian } = features(o),
    base = between(o.hair, '#a9a090', 0.016);
  a.use('hair');
  function jaw(u: number, f: number): Vec {
    const d = Math.abs(u),
      arc = 1.893 * u;
    const edge =
      -96 +
      55 * sq(d) +
      28 * ramp(0.446, 0.913, d) +
      7 * Math.exp(-sq(d / 0.105)) -
      4 * Math.exp(-sq((d - 0.142) / 0.096)) +
      17 * ramp(0.151, 0.308, d) * (1 - ramp(0.311, 0.743, d));
    const v = Math.min(1, f / 0.814),
      under = ramp(0.809, 1, f);
    const root = meridian(arc, edge);
    const end = meridian(arc * 0.914, -122 + 41.799 * d * d);
    const mid = meridian(arc * 0.942, blend(edge, -126 + 45 * d * d, 0.56));
    const l = 1 - v,
      t = 2 * v * l,
      h = sq(v);
    const ridges = cos(67 * u + 2.176 * f + 0.773 * sin(31 * u + f * 5)) + 0.51 * sin(108 * u + f);
    const weight = (0.81 + ridges * 0.17) * (1 - ramp(0.841, 1, d));
    const side = ramp(0.808, 1, d);
    const fullness = (-2.497 + 14.92 * Math.sin(v * 2.174) ** 0.744 * weight) * (1 - under);
    const x = l * l * root.x + t * (mid.x * 1.084) + h * end.x + sin(arc) * fullness;
    const z = l * l * root.z + t * (mid.z + 1) + h * (end.z + 2) + cos(arc) * fullness;
    const y = blend(edge, -144 + 50 * sq(d) + ridges * 2.57, v) + 43 * under + side * v * 11;
    return [0.001 * x * (1 - 0.414 * under), 0.001 * y, 0.001 * blend(z, 24, under)];
  }
  a.grid(
    a.count(86),
    a.count(20),
    (u, v) => {
      const f = 1 - v,
        t = 2 * u - 1;
      return [
        ...jaw(t, f),
        base,
        0.821 + 0.137 * cos(t * 143 + 1.4 * f) + 0.106 * sin(376 * t - f * 3) - 0.284 * ramp(0.74, 1, f),
      ];
    },
    false
  );
  const n = a.fine ? 38 : 14;
  for (let i = -n; i <= n; i++) {
    const u = (i / n) * 0.934;
    const phase = i * 13.589;
    const tone = i % 5 === 2 ? between(base, '#bfb3a0', 0.046) : tint(base, 0.727 + 0.581 * sq(sin(phase)));
    const path: Knot[] = [];
    for (let j = 0; j < 8; j++) {
      const r = j / 7,
        sweep = 0.014 * sin(6 * r + phase);
      const f = r * (0.832 + 0.028 * cos(i * 65.12)) + 0.014 * cos(phase);
      const [x, y, z] = jaw(u + sweep + 0.021 * r, Math.max(0, f));
      const w = (a.fine ? 0.00316 : 0.0068) * sin(Math.PI * r) ** 0.58;
      path.push([
        x + sin(u * 1.8) * w * 0.14,
        y - 0.002 * r,
        z + w * 0.24 * cos(u * 1.92),
        w + 0.00014,
        0.00004 + 0.58 * w,
      ]);
    }
    a.line(tone, path, 6, 1, [sin(u * 1.98), 0, cos(u * 1.98)], 3);
  }
  if (a.fine) {
    // Individual guard hairs catch the light above the darker undercoat.
    // Varying their length breaks up the line below the chin.
    for (let i = -128; i <= 128; i++) {
      const theta = i * 0.00723 + 0.0034 * sin(i * 78.32),
        phi = i * 11.736;
      const seed = cos(422.84 * i);
      const strand = i % 17 === 0 ? between(base, '#987963', 0.218) : tint(base, 0.695 + 0.763 * sq(sin(i * 56.821)));
      a.grid(
        2,
        9,
        (u, t) => {
          const q = theta + 0.0131 * sin(8.3 * t + phi) + 0.021 * t * cos(phi * 6.11);
          const f = t * (0.778 + 0.065 * seed);
          const [x, y, z] = jaw(q, f);
          const w = (u - 0.5) * 0.00118 * (0.092 + shape(t) ** 0.44);
          const curl = 0.0028 * sin(t * pi) + 0.00083 * sin(13 * t + phi) + 0.00017 * (u === 0.5 ? 1 : 0);
          const arc = 1.893 * q;
          return [
            x + cos(arc) * w + sin(arc) * curl,
            y - 0.003 * t * t,
            z - sin(arc) * w + cos(arc) * curl,
            strand,
            u === 0.5 ? 1.263 : 0.723,
          ];
        },
        false
      );
    }
  }
  for (const s of [-1, 1]) {
    const n = a.fine ? 32 : 9;
    for (let i = 0; i < n; i++) {
      const d = i / n,
        p: Knot[] = [];
      for (let j = 0; j <= 8; j++) {
        const v = j / 8;
        const x = s * (-1.671 + v * (32 + 13 * d) + 0.394 * d * (1 - v) ** 1.44 + 0.505 * sin(v * 12 + i * 0.337));
        const y =
          -58.11 -
          16.624 * (1 - d) -
          (2.649 + 5.98 * d) * v -
          (8 + 29 * d) * v ** 2.86 +
          1.26 * sin(6.1 * v - i * 0.254) -
          3.3 * sin(i * 2.61) * v * v;
        const w = 0.293 + (a.fine ? 0.946 : 2.429) * sin(Math.PI * v) ** 0.568;
        p.push([
          x * 0.001,
          y * 0.001,
          (front(x, y) - 0.531 + 4.932 * sin(Math.PI * v * 0.832) + 1.158 * d - 0.614 * cos(i)) * 0.001,
          w * 0.001,
          w * 0.00121,
        ]);
      }
      a.line(tint(base, 0.62 + 0.503 * d + 0.219 * cos(i * 2.46)), p, 7, 1, [0, 0, 1], 3);
    }
  }
}
