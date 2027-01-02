import * as T from 'three';
import { Art, between, gold, linen, pi, split, tau, timber, wood, type Vec, type Tint } from './art';
import { clamp, mix, smooth } from './space';
import { lathe, stroke, sin, cos, sq, type Knot } from './sculpt';
import { swatch } from './paint';

/** A soft rectangular cushion. Four pinched corners gather the cloth along
 * the seam. A superellipse leaves space for the centre to compress. */
export function cushion(
  a: Art,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  tone: Tint,
  border: Tint
) {
  const angular = (u: number) => Math.sign(u) * Math.abs(u) ** 0.425;
  const point = (t: number, angle: number): Vec => {
    const v = cos(angle),
      p = angular(sin(t)),
      q = angular(cos(t));
    const corner = sq(p * q);
    const ripple = 0.039 * sq(v) * cos(t * 16);
    return [
      x + p * w * v * (0.489 + corner * 0.052 + ripple * 0.27),
      y + h * (sin(angle) * (0.526 - 0.067 * sq(cos(t * 6)) * v * v) + corner * 0.148 + ripple),
      z + q * d * v * (0.485 + corner * 0.079 + ripple * 0.34),
    ];
  };
  a.grid(36, 12, (u, v) => [...point(u * tau, (v - 0.5) * pi), tone, 0.856 + 0.26 * v], true, swatch('canvas', 0));
  const seam: Knot[] = [];
  for (let j = 0; j <= 48; j++) seam.push([...point((j * tau) / 48, 0), Math.min(0.009, h * 0.09)]);
  stroke(a, border, seam, 5, 1);
}

export function spindle(a: Art, x: number, lo: number, top: number, z: number, w: number, c: Tint) {
  lathe(
    a,
    c,
    [
      [0, 0.85],
      [0.074, 1],
      [0.175, 0.996],
      [0.224, 0.674],
      [0.298, 0.678],
      [0.343, 0.98],
      [0.409, 0.94],
      [0.479, 0.623],
      [0.76, 0.533],
      [0.825, 0.885],
      [0.881, 0.924],
      [0.923, 0.706],
      [1, 0.839],
    ],
    10,
    (p) => {
      p[0] = x + p[0] * w;
      p[1] = lo + p[1] * (top - lo);
      p[2] = z + p[2] * w;
    }
  );
}

export function bedstead(a: Art, long: number) {
  const end = long * 0.5 - 0.077;
  a.plank(timber, 0, 0.243, 0, 1.071, 0.153, long - 0.135);
  a.bevel('#fcedce', 0, 0.407, 0, 1.079, 0.192, long - 0.193, 0.074);
  a.plank(wood, 0, 0.402, end, 1.024, 0.184, 0.083);
  a.plank(split, 0, 0.491, end, 1.021, 0.033, 0.098);
  for (let k = -2; k <= 2; k++) a.box('#956930', k * 0.176, 0.391, end + 0.044, 0.051, 0.051, 0.019, [0, 0, pi / 4]);
  for (const s of [-1, 1]) {
    a.plank(wood, s * 0.51, 0.283, 0, 0.091, 0.175, long - 0.122);
    for (const j of [-1, 1]) {
      const z = j * end,
        h = j === -1 ? 0.788 : 0.524;
      spindle(a, s * 0.501, -0.012, h, z, 0.074, wood);
      a.plank(timber, s * 0.501, 0.292, z, 0.143, 0.288, 0.14);
      a.plank(split, s * 0.501, h, z, 0.151, 0.052, 0.15);
      a.ring('#74432a', s * 0.501, h + 0.03, z, 0.055, 0.023);
      a.cyl('#85663d', s * 0.501, h + 0.051, z, 0.034, 0.078, 0.046, 4, pi / 4);
      a.ring('#6c5330', s * 0.501, h + 0.083, z, 0.032, 0.019, 8);
    }
  }
  a.plank(wood, 0, 0.531, -end, 1.022, 0.415, 0.114);
  // Arched headboard with inset vertical slats and a rolled top.
  const rail: Knot[] = [];
  for (let j = -4; j <= 4; j++) {
    const x = 0.106 * j,
      rise = 0.096 * cos(pi * x);
    a.plank(j % 2 ? '#795237' : '#98673e', x, 0.56 + rise * 0.5, -end + 0.017, 0.102, 0.417 + rise, 0.11);
    rail.push([x, 0.766 + rise, -end, 0.043, 0.079]);
  }
  stroke(a, timber, rail, 9);
  cushion(a, 0, 0.568, -long * 0.5 + 0.469, 0.897, 0.202, 0.554, '#fff4db', '#e0c293');
}

/** The three poses of a cover share out its movement: folded away, in the
 * hand, and over the guest. The pull of the hand is strong in the middle, so
 * that every thread follows a curve instead of two straight lines. */
const PULL = 4.6;
function halfway(d: number) {
  const a = sq(1 - d),
    b = PULL * d * (1 - d),
    c = d * d,
    all = a + b + c;
  return [a / all, b / all, c / all];
}
/** The outline of somebody on their back, arms at their sides and toes up,
 * with a little air around them. Measured from the shoulders down. */
const sleeper = (x: number, v: number) =>
  (0.335 - 0.055 * smooth(0.3, 0.52, v) + 0.05 * Math.exp(-sq((v - 0.855) / 0.08)) - 0.24 * smooth(0.89, 0.97, v)) *
  Math.max(0, 1 - sq(x / 0.42) ** 3);
/** The highest or the mean of each thread and those around it. */
function nearby(from: Float32Array, highest: boolean) {
  return from.map((_, at) => {
    const i = at % 33,
      j = Math.floor(at / 33);
    let top = -Infinity,
      sum = 0,
      n = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(36, j + 1); b++)
      for (let a = Math.max(0, i - 1); a <= Math.min(32, i + 1); a++) {
        const h = from[b * 33 + a];
        top = Math.max(top, h);
        sum += h;
        n++;
      }
    return highest ? top : sum / n;
  });
}
/** How high the hand has to draw each thread to slide it just over the guest,
 * on a grid of 33 by 37. The same for every cover of this cut. */
const arcs = new Map<string, Float32Array>();

/**
 * Piece the whole cover over the same curved surface. Cord, quilting and
 * woven stripes rise with the guest and turn down over the mattress edge.
 * Height is measured from the top of the mattress or bedroll.
 */
export function quilt(
  a: Art,
  color: string,
  length: number,
  clinical: boolean,
  lift = 0,
  base = 0.482,
  fold = 0,
  sweep = 0,
  belly = 0,
  fine = false
) {
  const depth = length - 0.868,
    back = -length * 0.5 + 0.747,
    width = 0.557;
  const shape = (u: number, v: number, h: number, lift: number, fold: number): Vec => {
    const r = 2 * u - 1,
      l = Math.abs(r),
      shoulder = 1 - r ** 4;
    const slack = 0.008 * cos(21 * v + 3 * r) + 0.005 * sin(35 * u + v * 6.3);
    const drape = 0.108 * l ** 7 + 0.068 * v ** 12;
    const quilted = 0.012 * sin(4 * u * pi) ** 2 * sin(6 * v * pi) ** 2;
    // Ease over the ribs, pelvis and knees. Bring the sides down at
    // the seams. A lateral fold gathers in pleats next to the mattress.
    const feet = Math.exp(-sq((v - 0.846) / 0.114)) * Math.exp(-sq((l - 0.276) / 0.39));
    const body = 0.409 - 0.125 * v + 0.014 * sin(13 * v) - 0.244 * v ** 5;
    // A sleeper's belly and ribs lift the cloth by a few centimetres, centred
    // on the torso and fading before the shoulders and hips.
    const torso = belly * 0.04 * Math.exp(-sq((v - 0.5) / 0.16)) * Math.exp(-sq(r / 0.62));
    const rise =
      lift * (body * shoulder + 0.102 * feet + 0.031 * cos(11 * r + 2 * v) * sq(l) + 0.018 * cos(v * 21) * r) +
      torso +
      (fine ? 0.055 * lift : 0) * Math.exp(-sq((v - 0.855) / 0.1)) * (1 - l ** 6);
    return [
      width * (r - fold * (1 + r) * 0.897) * (1 - 0.082 * v ** 9 + 0.01 * cos(v * 16)),
      base +
        0.104 +
        slack +
        quilted +
        rise -
        drape +
        h +
        fold * (0.093 + 0.18 * u * u + 0.036 * cos(u * 33 + 3 * v) + 0.026 * sin(12 * v - 6 * u)),
      back + depth * v + 0.013 * sin(8 * u) * sq(1 - v) + lift * 0.056 * sq(1 - v) * (1 - r * r),
    ];
  };
  // On its way the cloth leads at the shoulder, where the hand is, and the
  // foot of it follows. It is drawn from a little lower up to the chin.
  const ahead = (u: number, v: number) => mix(shape(u, v, 0, 0, 1)[0], shape(u, v, 0, 1, 0)[0], 0.85 - 0.25 * v);
  const height = (u: number, v: number) => {
    const away = shape(u, v, 0, 0, 1),
      over = shape(u, v, 0, 1, 0),
      x = ahead(u, v);
    let high = mix(away[1], over[1], 0.5);
    for (let i = 2; i < 20; i++) {
      const [f, g, k] = halfway(i / 20);
      const body = base + 0.104 + sleeper(f * away[0] + g * x + k * over[0], v);
      high = Math.max(high, (body - f * away[1] - k * over[1]) / g);
    }
    return high;
  };
  const drawn = (u: number, v: number, h: number): Vec => {
    const key = `${length}/${base}`;
    let arc = arcs.get(key);
    if (!arc) {
      arc = new Float32Array(33 * 37);
      for (let j = 0; j < 37; j++) for (let i = 0; i < 33; i++) arc[j * 33 + i] = height(i / 32, j / 36);
      // Wool is too thick to follow every thread: take the highest of its
      // neighbours, then ease them into one soft surface.
      arc = nearby(nearby(nearby(arc, true), false), false);
      arcs.set(key, arc);
    }
    const x = clamp(u, 0, 1) * 32,
      y = clamp(v, 0, 1) * 36,
      i = Math.min(31, Math.floor(x)),
      j = Math.min(35, Math.floor(y)),
      at = j * 33 + i;
    const near = mix(arc[at], arc[at + 1], x - i),
      far = mix(arc[at + 33], arc[at + 34], x - i);
    return [ahead(u, v), mix(near, far, y - j) + h, shape(u, v, h, 1, 0)[2] + 0.06 * (1 - clamp(v, 0, 1)) ** 3];
  };
  const point = (u: number, v: number, h = 0) => (sweep ? drawn(u, v, h) : shape(u, v, h, lift, fold));
  a.grid(
    32,
    36,
    (u, v, i, j) => {
      // Checked wool with alternating bands in the warp and weft. Draw
      // the coloured thread on the cloth so it folds over the shoulders.
      const check = (n: number) => (n % 8 < 3 ? 0.93 : 0);
      const w = check(i + 1),
        f = check(j);
      const yarn = between(color, linen, 0.033 * w + 0.053 * f + 0.056 * w * f);
      const light = 1.053 - 0.14 * (2 * u - 1) ** 6 + 0.037 * cos(pi * u * 8) - 0.142 * (w + f);
      return [...point(u, v), yarn, light];
    },
    false,
    [0, 4]
  );
  for (const s of [0, 1])
    for (const across of [false, true]) {
      a.grid(
        32,
        4,
        (u, v) => {
          const [x, y, z] = across ? point(u, s) : point(s, u);
          const lip = 0.008 * sin(pi * v);
          return [
            x + (across ? 0 : 2 * s - 1) * lip,
            // An edge in the air has only its own hem hanging from it.
            y + v * (sweep && (across || s) ? Math.max(base - 0.081 - y, -0.06) : base - 0.081 - y),
            z + (across ? 2 * s - 1 : 0) * lip,
            color,
            1.018 - v * 0.41,
          ];
        },
        false
      );
    }
  // A folded cotton sheet with a stitched contrast binding.
  a.grid(
    32,
    8,
    (u, v) => [...point(u, v * 0.133 - 0.007, 0.015 + 0.035 * sin(v * pi) ** 0.669), '#ffeed0', 1.041 - 0.118 * v],
    false,
    swatch('canvas', 0)
  );
  const seam = (x: number, y: number, w: number, d: number, c: Tint, h: number, segments = 18) => {
    const row: Knot[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      row.push([...point(x + w * t, y + d * t, h), 0.0064]);
    }
    stroke(a, c, row, 4, 1);
  };
  seam(0.009, 0.099, 0.982, 0, '#ae8e62', 0.044);
  for (const side of [0.068, 0.932]) seam(side, 0.13, 0, 0.862, gold, 0.006, 28);
  a.grid(
    fine ? 32 : 27,
    3,
    (u, v) => [...point(u, 0.864 + v * 0.066, fine ? 0.012 : 0.006), v < 0.5 ? '#ac8d56' : '#805837'],
    false
  );
  seam(0.01, 0.907, 0.98, 0, linen, 0.011);
  if (fine) {
    // The edge that is drawn up and the foot are bound with a soft band, sewn
    // over in wool: seen best where the corner is turned back.
    const band = between(color, linen, 0.5);
    a.grid(3, 36, (u, v) => [...point(0.958 + 0.042 * u, 0.13 + 0.87 * v, 0.011), band, 1.02 - 0.16 * u], false);
    a.grid(32, 3, (u, v) => [...point(u, 0.962 + 0.038 * v, 0.013), band, 1.02 - 0.16 * v], false);
    const sew = (p: [number, number], q: [number, number]) =>
      stroke(
        a,
        gold,
        [
          [...point(...p, 0.017), 0.0044],
          [...point(...q, 0.017), 0.0052],
        ],
        4,
        1
      );
    for (let i = 0; i < 26; i++) sew([0.94, 0.15 + i * 0.032], [0.998, 0.158 + i * 0.032]);
    for (let i = 0; i < 22; i++) sew([0.03 + i * 0.043, 0.955], [0.038 + i * 0.043, 0.998]);
  }
  if (clinical) {
    for (const s of [0, 1]) {
      const w = s ? 0.449 : 0.113,
        d = s ? 0.098 : 0.35;
      a.grid(
        12,
        12,
        (u, v) => [...point(0.5 + (u - 0.5) * w, 0.503 + (v - 0.5) * d, 0.014 + s * 0.003), '#fff2d9'],
        false
      );
    }
  } else {
    // Pairs of fine, slightly raised stripes catch the lamplight.
    for (const t of [0.212, 0.236, 0.741, 0.774, 0.81]) {
      const width = t === 0.774 ? 0.019 : 0.006;
      a.grid(
        40,
        2,
        (u, v) => [...point(u, t + v * width, 0.005), between(color, linen, v === 0.5 ? 0.434 : 0.198)],
        false
      );
    }
  }
}

/** A guest turns the bed down, slides in, and draws the quilt across.
 * All four shapes share the same stitching and UVs. Blend between the
 * individual poses in both directions without touching a saved clock. */
export function innQuilt(bed: T.Group, c: string) {
  const a = new Art();
  quilt(a, c, 2.219, false, 0, 0.482, 0, 0, 0, true);
  const mesh = a.mesh(bed);
  mesh.name = 'Inn quilt';
  const poses = [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
  ].map(([lift, fold, sweep]) => {
    quilt(a, c, 2.219, false, lift, 0.482, fold, sweep, 0, true);
    return a.mesh(new T.Group()).geometry;
  });
  for (const key of ['position', 'normal'] as const)
    mesh.geometry.morphAttributes[key] = poses.map((g) => g.getAttribute(key));
  mesh.updateMorphTargets();
  const drape = (open: number, drawn = 0, breath = 0) => {
    const poses = mesh.morphTargetInfluences!;
    const [away, hand, over] = halfway(drawn);
    // Turned back by its corner, it comes off the mattress a little.
    poses[0] = open * away;
    poses[1] = open * hand + open * (1 - open);
    poses[2] = over * (1 + 0.019 * breath);
  };
  // Pick an actual vertex from the 32 by 36 checked panel. The two
  // handholds follow the moving cloth as well as the bed's transform.
  const seam = (upper: boolean, p: T.Vector3) => {
    mesh.getVertexPosition(upper ? 2 * 33 + 22 : 34 * 33 + 12, p);
    return mesh.localToWorld(p);
  };
  return Object.assign(drape, { seam });
}
