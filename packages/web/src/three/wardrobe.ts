import { between, pi, tau, tint, type Tint, type Vec } from './art';
import { Sculpt, blend, cos, curve, ramp, shape, sin, sq, type Knot } from './sculpt';
import type { Outfit } from './figure';

export const flax = '#d7c4a3',
  brass = '#b78a4e',
  rawhide = '#6b3e28',
  sole = '#36281f';
export const wide = (o: Outfit) => o.beard || o.job === 'logs' || o.job === 'mine';
export function attire(o: Outfit) {
  const { job, cloth } = o;
  const apron = ['craft', 'mill', 'bakery', 'cook', 'mine'].includes(job);
  const linen = job === 'bakery' || job === 'mill' || job === 'cook';
  const layer =
    job === 'mill' ? '#8e9b95' : linen ? flax : job === 'field' ? '#bcab89' : job === 'orchard' ? '#d3b396' : cloth;
  const waistcoat = job === 'mill' || job === 'orchard' || job === 'field' || job === 'craft' || job === 'logs';
  const hood = job === 'hunt' || job === 'herbalist' || job === 'river';
  const leather = job === 'hunt' ? '#4b3427' : job === 'field' ? '#704432' : job === 'river' ? '#533426' : '#5a3728';
  return { layer, linen, waistcoat, hood, leather, apron };
}

/** From the hem to the back of the neck. Separate chest and waist
 * measurements leave space to bend the torso and fold the arms. */
function doublet(a: Sculpt, o: Outfit) {
  const { cloth, skin, job } = o;
  const { hood, layer, waistcoat, leather } = attire(o);
  const width = wide(o) ? 1.076 : job === 'bakery' ? 1.025 : job === 'orchard' ? 0.93 : 0.962;
  const laced = job === 'orchard' || job === 'guest';
  const long = laced || job === 'bakery' || job === 'herbalist';
  const neck = (v: number) => 0.028 + (laced ? 0.784 : 0.646) * ramp(laced ? 0.682 : 0.598, 0.949, v);
  const shawl = hood || job === 'field' || job === 'logs';
  const pleat = (t: number, v: number) => {
    const tuck = 0.0082 * sin(13 * t + 0.7 * cos(2 * v + t) + 4 * v) + 0.0039 * sin(29 * t - 5 * v);
    return tuck * (0.86 - 0.49 * ramp(0.168, 0.71, v)) + 0.0052 * cos(6 * t - 31 * v) * ramp(0.81, 0.53, v);
  };
  const shapeAt = [
    [0.81, 0.213, 0.15, 0],
    [0.823, 0.215, 0.151, 0],
    [0.901, 0.21, 0.149, -0.004],
    [0.988, 0.185, 0.134, -0.004],
    [1.037, 0.173, 0.124, -0.002],
    [1.084, 0.181, 0.132, 0],
    [1.108, 0.188, 0.141, 0.004],
    [1.139, 0.178, 0.138, 0.005],
    [1.194, 0.182, 0.14, 0.007],
    [1.25, 0.191, 0.151, 0.009],
    [1.313, 0.204, 0.157, 0.013],
    [1.368, 0.211, 0.152, 0.013],
    [1.42, 0.216, 0.14, 0.006],
    [1.459, 0.219, 0.122, 0],
    [1.486, 0.208, 0.108, -0.005],
    [1.519, 0.154, 0.101, -0.008],
    [1.545, 0.084, 0.082, -0.01],
    [1.544, 0.059, 0.065, -0.01],
  ];
  function garment(t: number, v: number) {
    const [y, x, z, offset] = curve(shapeAt, v);
    const f = pleat(t, v);
    const flap = cos(t * 5) * 0.009 + 0.015 * sin(3 * t) - (long ? 0.063 : 0) + 0.032 * ramp(0.921, 1, cos(t));
    return [
      (width * x +
        f +
        (long ? 0.014 : 0) * ramp(0.29, 0, v) -
        (laced ? 0.01 : 0) * ramp(0.251, 0.45, v) * ramp(0.75, 0.53, v)) *
        sin(t),
      y +
        flap * ramp(0.25, 0, v) -
        (shawl ? 0.017 : 0) * ramp(0.799, 0.954, v) -
        0.031 * sq(sin(t)) * ramp(0.706, 0.841, v) * ramp(1, 0.846, v),
      offset + (z + f + (long ? 0.031 : 0) * ramp(0.25, 0, v)) * cos(t),
      f,
    ];
  }
  a.use('wool');
  a.grid(a.count(52), a.fine ? 34 : 17, (u, v) => {
    const t = tau * u;
    const [x, y, z, fold] = garment(t, v);
    const centre = Math.abs(sin(t / 2));
    const vneck = sin(neck(v) / 2);
    const opening = !shawl && centre < vneck && v > 0.611;
    const tone = opening ? (waistcoat ? layer : flax) : v < 0.033 ? tint(cloth, 0.613) : cloth;
    const shade = 0.932 + 0.143 * fold * 89 - 0.114 * ramp(1.137, 1.037, y) * ramp(0.966, 1.01, y);
    return [x, y, z, tone, shade];
  });
  const hem: Knot[] = [];
  for (let i = 0; i <= 48; i++) {
    const [x, y, z] = garment((tau * i) / 48, 0.029);
    hem.push([x * 1.004, y, z * 1.003, 0.0034]);
  }
  a.line(tint(cloth, 1.34), hem, 6, 1);

  // The neck continues inside the chin during a turn or a nod.
  a.use('skin').form(
    skin,
    [
      [1.486, 0.086, 0.087, -0.012],
      [1.536, 0.077, 0.072, -0.011],
      [1.552, 0.071, 0.069, -0.011],
      [1.566, 0.068, 0.068, -0.013],
      [1.581, 0.065, 0.067, -0.014],
      [1.607, 0.064, 0.069, -0.014],
      [1.633, 0.064, 0.074, -0.014],
      [1.683, 0.071, 0.084, -0.019],
    ],
    28,
    (p, t, v) => {
      p[2] += (0.0035 * sin(4 * t + 0.53) + 0.0023 * sin(8 * t - v * 4.3)) * shape(v);
      p[4] = 0.73 + 0.205 * sin(v * pi);
    }
  );
  const edge = waistcoat ? tint(leather, 0.94) : tint(cloth, 0.66);
  for (const s of [-1, 1]) {
    const fold: Knot[] = [];
    for (let i = 0; i <= 18; i++) {
      const v = 0.286 + (0.682 * i) / 18;
      const [x, y, z] = garment(s * neck(v), v);
      fold.push([x, y, z + 0.003, laced ? 0.011 : 0.007, 0.005]);
    }
    a.use(waistcoat ? 'leather' : 'wool').line(edge, fold, 9, 2);
    if (laced) {
      const lace: Knot[] = [];
      for (let i = 0; i < 6; i++) {
        const v = 0.371 + i * 0.054,
          sign = s * (i % 2 === 0 ? 1 : -1);
        const [x, y, z] = garment(sign * 0.145, v);
        a.use('brass').oval(brass, x, y, z + 0.003, 0.0072, 0.0079, 0.0038, 8);
        a.use('ink').oval('#2c1c1a', x, y, z + 0.006, 0.0044, 0.0039, 0.0027, 7);
        lace.push([x, y, z + 0.007, 0.0029]);
        if (i < 5) {
          const [tx, ty, tz] = garment(0, v + 0.027);
          lace.push([tx, ty, tz + 0.014 + s * 0.0028, 0.0031]);
        }
      }
      a.use('leather').line('#bd8a51', lace, 6, 2);
    } else if (!shawl && (!attire(o).linen || job === 'mill')) {
      // Fold the edge of the shirt back over the chest. The outer
      // point rests on the garment instead of hanging in front of it.
      a.use('linen').grid(
        a.count(15),
        a.count(16),
        (u, v) => {
          const k = blend(0.699 + 0.123 * u + 0.016 * s, 0.936 + 0.019 * u, v);
          const theta = s * blend(0.303 + 0.283 * u, 0.081 + 0.791 * u, v);
          const [x, y, z] = garment(theta, k);
          const ripple = sin(v * pi) * (0.012 - 0.011 * u + 0.002 * cos(u * 13));
          return [x, y, z + 0.011 + ripple, layer, 0.78 + 0.211 * sin(u * 2.9) + 0.077 * cos(4.1 * v)];
        },
        false
      );
    } else if (!shawl) {
      for (let i = 1; i < 6; i++) {
        const r = i / 5,
          seam: Knot[] = [];
        for (let k = 0; k <= 7; k++) {
          const v = 0.778 + (0.197 * k) / 7;
          const [x, y, z] = garment(r * s * (neck(v) - 0.045), v);
          seam.push([x, y, z + 0.003, 0.002 + r * 0.0006]);
        }
        a.use('linen').line(tint(layer, i % 2 ? 0.87 : 1.117), seam, 6, 2);
      }
    }
  }
  if (!shawl)
    a.use('linen').form(
      layer,
      [
        [1.493, 0.097, 0.095],
        [1.529, 0.082, 0.087],
        [1.551, 0.081, 0.084],
        [1.556, 0.072, 0.077],
      ],
      30,
      (p, t) => {
        p[1] -= (laced ? 0.057 : 0.035) * ramp(0.536, 1, cos(t)) + 0.005 * cos(4 * t);
      }
    );
  if (!hood && !laced)
    for (let j = 0; j < (shawl ? 4 : 5); j++) {
      const v = 0.336 + j * 0.065;
      const [x, y, z] = garment(0.033, v);
      a.use('brass').oval(brass, x, y, z + 0.012, 0.0094, 0.0094, 0.0044, 10);
      if (a.fine) a.oval('#65412b', x, y, z + 0.016, 0.0031, 0.0031, 0.001, 6);
    }
  if (shawl) {
    const band =
      job === 'field' ? '#965330' : job === 'logs' ? '#783a32' : job === 'river' ? '#464c43' : tint(cloth, 0.706);
    mantle(a, band, hood);
  }
}
function mantle(a: Sculpt, tone: Tint, hood: boolean) {
  a.use('wool');
  if (hood) {
    // A folded travelling hood hangs down between the shoulder blades.
    a.grid(
      a.count(30),
      a.count(15),
      (u, v) => {
        const t = (u - 0.5) * pi;
        const x = sin(t) * (0.05 + 0.177 * shape(v) ** 0.61);
        const y = 1.192 + 0.31 * v + 0.136 * sq(sin(t)) * (1 - v);
        const z = -0.118 - 0.094 * shape(v) * cos(t) + 0.073 * sq(sin(t)) + 0.014 * sin(4 * t - v * 5);
        return [x, y, z, tone, 0.792 + 0.113 * cos(5 * t - 6 * v) + 0.152 * v];
      },
      false
    );
  }
  // Tension at the pin pulls the lower corner to one side. Each
  // horizontal fold crosses the preceding one and lies down over the
  // shoulder. The edging and stitches follow the very same surface.
  function wrap(t: number, v: number): Vec {
    const wing = sin(t),
      front = cos(t),
      high = hood ? 0.021 : 0.009;
    const side = sq(wing);
    const tip = 1 - Math.sqrt(0.00013 + sq(sin(t - 0.121)));
    const hang = front > 0 ? 0.146 * tip : 0.083 * tip;
    const edge = 1.502 - hang - 0.018 * sq(front) + high * side + 0.008 * sin(3 * t + 0.23);
    const pitch = v + 0.056 * shape(v) * sin(2 * t + v * 3.1);
    const fold = cos(pitch * 19.2 + 1.11 * sin(t - 0.22)) * 0.0071 + 0.0047 * cos(pitch * 34.2 + 3 * t - 0.82);
    const ease = 0.73 + 0.24 * front;
    const loose = 0.0098 * shape(v) * sin(7 * t - 4 * v + 1.91);
    const seam = (1 - ramp(0.01, 0.083, v)) * 0.005 + 0.003 * ramp(0.879, 0.954, v) - 0.0062 * ramp(0.946, 1, v);
    const fall = 1 - ramp(0.081, 0.994, v);
    const roll = shape(v) * fold * ease + loose + seam;
    const r = 0.077 + (0.102 + high) * fall + roll;
    const depth = 0.079 + (0.094 + 0.013 * Math.max(front, 0)) * fall + roll;
    const y = blend(edge, 1.568 + 0.013 * (1 - front), pitch) + 0.005 * sin(t * 4 + v * 5) * shape(v);
    return [r * wing, y + roll * 0.51 * side, depth * front - 0.008 * v];
  }
  a.grid(a.count(67), a.count(27), (u, v) => {
    const t = u * tau;
    const weave = cos(18.92 * v + sin(t) * 0.93);
    const lower = ramp(0.067, 0.14, v) * ramp(0.229, 0.17, v);
    const shade = 0.921 + 0.097 * weave + 0.036 * sin(13 * t - 6 * v) - 0.214 * lower;
    return [...wrap(t, v), tone, shade];
  });
  function edging(v: number, r: number, colour: Tint) {
    const path: Knot[] = [];
    for (let i = 0; i <= 72; i++) {
      const t = (tau * i) / 72;
      const [x, y, z] = wrap(t, v);
      path.push([x * 1.003, y, z * 1.003, r]);
    }
    a.line(colour, path, 5, 1);
  }
  edging(0.008, 0.00292, tint(tone, 0.716));
  edging(0.954, 0.00243, tint(tone, 0.737));
  if (a.fine) {
    edging(0.132, 0.0011, between(tone, flax, 0.372));
    const stitch = between(tone, flax, 0.511);
    for (let i = 0; i < 94; i++) {
      const t = (tau * i) / 94;
      a.beam(stitch, wrap(t, 0.074), wrap(t + 0.031, 0.096), 0.000841, 0.000632, 4);
    }
  }
  const angle = hood ? 0.638 : 0.489;
  brooch(a, wrap(angle, 0.287), angle, hood);
}

function brooch(a: Sculpt, [x, y, z]: Vec, yaw: number, hood: boolean) {
  const pitch = 0.457;
  const point = (u: number, v: number, w: number): Vec => {
    const along = w * cos(pitch) - v * sin(pitch);
    return [
      x + u * cos(yaw) + along * sin(yaw),
      y + v * cos(pitch) + w * sin(pitch),
      z - u * sin(yaw) + along * cos(yaw),
    ];
  };
  const antique = '#764724',
    edge = '#daa663',
    chip = hood ? '#334e59' : '#51736a';
  const shape = [
    [0, -0.011],
    [0.018, -0.007],
    [0.026, 0.0004],
    [0.026, 0.0054],
    [0.024, 0.007],
    [0.022, 0.008],
    [0.021, 0.005],
    [0.008, 0.005],
    [0, 0.005],
  ];
  a.use('brass').grid(a.count(32), shape.length - 1, (u, v, i, j) => {
    const t = tau * u,
      [r, w] = shape[j];
    return [
      ...point(r * cos(t), r * sin(t), w),
      j > 5 ? antique : j === 4 ? edge : brass,
      j === 3 && i % 2 ? 0.681 : 1,
    ];
  });
  if (a.fine) {
    for (let i = 0; i < 8; i++) {
      const t = (tau * i) / 8;
      a.grid(4, 6, (u, v) => {
        const direction = t + 0.318 * sin(tau * u) * Math.sin(pi * v);
        const r = 0.005 + 0.015 * v;
        return [
          ...point(r * sin(direction), r * cos(direction), 0.0063 + 0.0025 * cos(tau * u) * sin(pi * v)),
          i % 2 ? edge : brass,
        ];
      });
    }
  }
  a.use('glass').oval(chip, ...point(0, 0, 0.009), 0.008, 0.008, 0.0045, 12, [-pitch, yaw, 0]);
}

function workApron(a: Sculpt, o: Outfit) {
  const linen = o.job === 'bakery' || o.job === 'cook';
  const material = linen ? 'linen' : 'leather',
    shade = linen ? flax : o.job === 'mill' ? '#876148' : rawhide;
  const body = [
    [linen ? 0.73 : 0.816, linen ? 0.194 : 0.167, linen ? 0.214 : 0.184],
    [0.993, 0.152, 0.163],
    [1.074, 0.145, 0.169],
    [1.232, 0.112, 0.194],
    [1.363, 0.119, 0.209],
  ];
  a.use(material);
  a.grid(
    a.count(29),
    a.count(21),
    (u, v) => {
      const [y, w, z] = curve(body, v),
        x = u * 2 - 1;
      const fold =
        0.008 * cos(5 * sq(x) + 0.7) + 0.003 * cos(17 * x + v) + 0.015 * sin(x * 11 + 1.74 * v) * sq(1 - v);
      const dust = ramp(
        0.35,
        1,
        0.52 * sin(v * 12.16 + u * 21) + 0.48 * sin(u * 82 - v * 23) + 0.29 * cos(u * 23 + v * 41)
      );
      const faded = o.job === 'mill' ? between(shade, flax, dust * 0.326) : tint(shade, 1 - 0.061 * dust);
      return [
        w * x,
        y + 0.011 * sin(x * 3 + v * 3) + 0.007 * sq(x) + 0.007 * sin(x * 17) * sq(1 - v),
        z - 0.031 * sq(x) + fold,
        v < 0.048 || v > 0.944 || u < 0.045 || u > 0.955 ? tint(shade, 0.71) : faded,
        0.77 + fold * 12 + 0.144 * v,
      ];
    },
    false
  );
  for (const s of [-1, 1]) {
    a.use(material).line(
      tint(shade, 0.878),
      [
        [0.101 * s, 1.326, 0.19, 0.012, 0.007],
        [0.107 * s, 1.389, 0.185, 0.018, 0.008],
        [0.12 * s, 1.462, 0.113, 0.018, 0.008],
        [0.119 * s, 1.511, 0.062, 0.019, 0.008],
        [0.118 * s, 1.527, -0.028, 0.021, 0.007],
        [0.078 * s, 1.462, -0.134, 0.018, 0.007],
        [-s * 0.154, 1.049, -0.099, 0.016, 0.008],
      ],
      10,
      3
    );
    a.use('brass').oval(brass, 0.1 * s, 1.337, 0.192, 0.008, 0.008, 0.005, 9);
  }
  if (a.fine) {
    a.use(material).grid(
      10,
      6,
      (u, v) => [
        0.138 * u - 0.134,
        1.143 + 0.093 * v + 0.006 * sin(u * pi),
        0.171 + 0.027 * u + 0.019 * v + 0.005 * sin(u * pi),
        tint(shade, v > 0.81 ? 0.711 : 1.05),
      ],
      false
    );
    if (o.job === 'craft') {
      a.use('leather').beam('#975c33', [-0.1, 1.222, 0.157], [-0.121, 1.313, 0.159], 0.011, 0.01, 9);
      a.use('brass').beam('#977d50', [-0.12, 1.286, 0.158], [-0.129, 1.317, 0.16], 0.011, 0.01, 9);
    }
  }
}
function belt(a: Sculpt, o: Outfit) {
  const { leather, apron } = attire(o);
  const depth = apron ? 0.187 : 0.151;
  const warp = (t: number) => 0.014 * sin(t + 0.71) + 0.005 * cos(t * 2 + 0.342);
  a.use('leather');
  a.form(
    leather,
    [
      [0.997, 0.193, depth - 0.008],
      [1.001, 0.203, depth],
      [1.057, 0.199, depth],
      [1.061, 0.187, depth - 0.008],
    ],
    40,
    (p, t) => {
      p[1] += warp(t);
    }
  );
  for (const k of [1.01, 1.05]) a.piping(tint(leather, 1.4), k, 0.201, depth + 0.0002, 0.00198, 0, 0, 36, warp);
  a.use('brass');
  const h = 1.042,
    z = depth + 0.005;
  for (const sign of [-1, 1]) {
    a.box(brass, 0, h + sign * 0.028, z, 0.083, 0.008, 0.011);
    a.box(brass, sign * 0.038, h, z, 0.008, 0.057, 0.011);
    if (a.fine)
      for (let j = 0; j < 3; j++) {
        const t = sign * (0.391 + 0.163 * j);
        a.oval(j === 0 ? brass : '#2a221d', 0.201 * sin(t), 1.029 + warp(t), depth * cos(t), 0.0045, 0.005, 0.005, 7);
      }
  }
  a.box(brass, 0.011, h, z + 0.006, 0.059, 0.006, 0.007);
  // A gusseted, stitched purse is tied at the hip, below the elbow.
  const x = o.job === 'river' || o.job === 'craft' ? -0.174 : 0.174;
  a.use('leather').line(tint(leather, 1.35), [
    [x, 1.067, 0.064, 0.026, 0.009],
    [x, 1.022, 0.095, 0.023, 0.008],
    [x, 0.94, 0.113, 0.023, 0.009],
  ]);
  a.form(
    tint(leather, 1.29),
    [
      [0.857, 0, 0, 0.106, x],
      [0.86, 0.053, 0.029, 0.104, x],
      [0.873, 0.067, 0.044, 0.103, x],
      [0.943, 0.069, 0.044, 0.096, x],
      [0.975, 0.056, 0.033, 0.096, x],
      [0.985, 0.039, 0.011, 0.093, x],
    ],
    21,
    (p, t, v) => {
      p[2] += 0.007 * cos(t * 4 + 0.8) * shape(v);
      p[4] = 0.671 + 0.28 * v;
    }
  );
  a.form(
    tint(leather, 1.71),
    [
      [0.917, 0.021, 0.009, 0.156, x],
      [0.926, 0.059, 0.015, 0.14, x],
      [0.954, 0.07, 0.029, 0.125, x],
      [0.986, 0.058, 0.022, 0.108, x],
      [0.991, 0.041, 0.01, 0.102, x],
    ],
    24
  );
  a.use('brass').oval(brass, x, 0.935, 0.157, 0.01, 0.01, 0.006, 10);
  if (!a.fine) return;
  for (let j = 0; j < 9; j++) {
    const w = j / 4 - 1;
    a.use('linen').box('#b38c5d', x + 0.048 * w, 0.928 + sq(w) * 0.012, 0.159 - 0.014 * sq(w), 0.006, 0.0018, 0.002, [
      0,
      w * 0.49,
      w * 0.28,
    ]);
  }
  if (o.job === 'hunt' || o.job === 'herbalist' || o.job === 'field' || o.job === 'logs') {
    a.use('leather').line(leather, [
      [-0.141, 1.06, 0.087, 0.016, 0.009],
      [-0.16, 1.036, 0.108, 0.019, 0.01],
      [-0.164, 0.986, 0.12, 0.016, 0.011],
    ]);
    for (let i = 0; i < 3; i++) {
      a.use('leather').line(tint(leather, 0.682 + 0.18 * i), [
        [-0.16, 0.985, 0.118, 0.013],
        [-0.164 + i * 0.01, 0.925, 0.121, 0.006],
        [-0.174 + 0.012 * i, 0.877 + i * 0.009, 0.136, 0.004],
      ]);
      a.use('brass').oval(brass, -0.174 + 0.012 * i, 0.878 + i * 0.009, 0.136, 0.007, 0.012, 0.008, 9);
    }
  }
}
export function tailoring(a: Sculpt, look: Outfit) {
  doublet(a, look);
  if (attire(look).apron) workApron(a, look);
  belt(a, look);
}
