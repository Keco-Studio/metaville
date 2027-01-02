import { surface } from './surface';
import { Art, pi, tau, tint, between, type Tint, type Vec } from './art';
import { sin, cos, stroke } from './sculpt';
import { swatch } from './paint';
import { leaf } from './leaves';

/** How far up each layer of a rock is, and how wide. */
const STRATA = [
  [-1, 0],
  [-0.797, 0.882],
  [-0.677, 1],
  [0.021, 1.019],
  [0.079, 0.963],
  [0.132, 1.036],
  [0.594, 0.969],
  [0.76, 0.888],
  [0.936, 0.667],
  [0.941, 0],
];
/** Where the rock is at an angle `t`, as far up as `u` and as far out as `v`. */
function rock(x: number, y: number, z: number, w: number, h: number, d: number, spin: number) {
  const n = w > 0.409 ? 13 : 8;
  const seed = 7.11 * x + 5.96 * z,
    rotation = spin + 0.321;
  const shear = sin(seed * 0.86) * 0.276;
  const loc = (t: number, u: number, v: number, lift = 0): Vec => {
    const bleed = 1 + 0.105 * cos(3 * t + seed) + 0.061 * sin(7 * t + seed * 0.441 + u);
    const q = sin(t),
      p = cos(t);
    const cut = (0.486 * bleed * v) / Math.pow(q ** 6 + p ** 6, 0.16667);
    const axis = cut * q * (1.086 + 0.161 * sin(seed));
    const across = cut * p * (0.829 + 0.117 * cos(seed * 0.97));
    const px = w * (axis + u * 0.106),
      pz = d * (across + shear * u * 0.29);
    const top = u + 0.522 * axis + 0.507 * across * sin(seed + 0.88) + 0.083 * sin(4 * t + seed) * v;
    return [
      x + px * cos(rotation) + pz * sin(rotation),
      y + h * 0.472 * top + lift,
      z + pz * cos(rotation) - px * sin(rotation),
    ];
  };
  return { n, seed, loc };
}
/** How high the top of this rock is over a place, if it is there at all. It is the very shape that is drawn. */
export function topOf(...at: Parameters<typeof rock>) {
  const { n, loc } = rock(...at),
    rows = STRATA.map(([l, r]) => Array.from({ length: n }, (_, i) => loc((i / n) * tau, l, r))),
    faces: number[][] = [];
  let west = Infinity,
    east = -Infinity,
    north = Infinity,
    south = -Infinity;
  const face = (a: Vec, b: Vec, c: Vec) => {
    const ux = b[0] - a[0],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vz = c[2] - a[2],
      area = ux * vz - vx * uz;
    // Only what faces up.
    if (area > -1e-9) return;
    faces.push([a[0], a[1], a[2], ux, b[1] - a[1], uz, vx, c[1] - a[1], vz, area]);
    for (const [px, , pz] of [a, b, c]) {
      west = Math.min(west, px);
      east = Math.max(east, px);
      north = Math.min(north, pz);
      south = Math.max(south, pz);
    }
  };
  for (let j = 0; j + 1 < rows.length; j++)
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      face(rows[j][i], rows[j][k], rows[j + 1][i]);
      face(rows[j][k], rows[j + 1][k], rows[j + 1][i]);
    }
  const top = (x: number, z: number) => {
    let high = -Infinity;
    if (x < west || x > east || z < north || z > south) return high;
    for (const [ax, ay, az, ux, uy, uz, vx, vy, vz, area] of faces) {
      const s = ((x - ax) * vz - vx * (z - az)) / area,
        t = (ux * (z - az) - uz * (x - ax)) / area;
      if (s >= 0 && t >= 0 && s + t <= 1) high = Math.max(high, ay + s * uy + t * vy);
    }
    return high;
  };
  return { top, west, east, north, south };
}

/** Fractured glacial rock. Clip the upper and lower edges on planes
 * oblique to the bedding. Exposed bands tilt together even on the back. */
export function stone(
  a: Art,
  c: Tint,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  spin: number,
  moss?: Tint
) {
  const { n, seed, loc } = rock(x, y, z, w, h, d, spin);
  a.grid(
    n,
    STRATA.length - 1,
    (u, v, _i, j) => {
      const t = u * tau,
        [l, r] = STRATA[j];
      return [
        ...loc(t, l, r),
        c,
        (j === 4 ? 0.416 : j === 5 ? 0.776 : 0.594) +
          0.622 * v +
          0.091 * cos(t * 4 + seed + v) * r +
          0.049 * cos(t * 3 - v * 7) * r,
      ];
    },
    true,
    swatch('stone', seed)
  );
  if (!moss) return;
  moss = between(tint(c, 0.762), moss, 0.45);
  const shadow = tint(moss, 0.51);
  const steps = [
    [0.628, 0.966],
    [0.737, 0.912],
    [0.923, 0.716],
    [0.948, 0.648],
    [0.954, 0],
  ];
  a.grid(
    n,
    steps.length - 1,
    (u, v, _i, j) => {
      const t = u * tau,
        [l, r] = steps[j],
        fade = (1 - v) ** 3;
      const slip = cos(t * 3 + seed) + 0.432 * sin(t * 5 + seed * 7);
      const p = loc(t, l + 0.176 * fade * slip, r * (0.962 - 0.089 * slip), 0.005 + v * 0.004);
      return [...p, j ? moss : shadow, 0.913 + 0.275 * v + 0.093 * r * cos(6 * t + v * 3)];
    },
    true,
    swatch('stone', seed + 4)
  );
  if (w > 0.51) {
    if (cos(seed) > 0.04) {
      const p = loc(seed + 0.66, 0.953, 0.239, 0.009);
      for (let i = 0; i < 6; i++) {
        leaf(
          a,
          p,
          w * (0.104 + 0.066 * sin(i * 3.356)),
          0.052,
          seed + 2.42 * i,
          w * (0.147 - i * 0.013),
          i < 2 ? '#bfcb42' : '#6d9839'
        );
      }
    }
  }
}

export function rush(a: Art, x: number, y: number, z: number, dx: number, h: number, dz: number, seedHead: boolean) {
  const t = Math.atan2(dx, dz),
    bend = 0.5 + 0.5 * sin(7.12 * x + 8.91 * z);
  // Two folded blades from the same root, one older tip curving
  // out over the water. Leave a fine light-catching central rib.
  for (const short of [false, true]) {
    const facing = short ? t + 2.37 : t;
    const width = short ? 0.017 : 0.027;
    const span = short ? h * (0.46 + 0.32 * bend) : h;
    a.grid(
      2,
      6,
      (u, v) => {
        const edge = (2 * u - 1) * width * (1 - v ** 2.4);
        const twist = facing + (v - 0.48) * (0.57 + bend);
        const length = (Math.hypot(dx, dz) + 0.082 * bend) * v * v * (short ? 1.25 : 1);
        const rib = u === 0.5 ? 0.011 * (1 - v) : 0;
        const px = x + sin(facing) * length;
        const pz = z + cos(facing) * length;
        return [
          px + edge * cos(twist) + rib * sin(twist),
          y + span * (v + 0.061 * sin(v * pi) - 0.163 * bend * v ** 5) - Math.abs(edge) * 0.38,
          pz - edge * sin(twist) + rib * cos(twist),
          between(short ? '#375734' : '#456638', bend > 0.79 ? '#d7aa47' : '#b9bd55', v * v),
          (0.56 + 0.57 * v) * (u === 0.5 ? 1.16 : u === 1 ? 0.89 : 1),
        ];
      },
      false
    );
  }
  if (!seedHead) return;
  const end: Vec = [x + 0.312 * dx, y + h + 0.215, z + 0.296 * dz];
  stroke(
    a,
    '#647931',
    [
      [x, y, z, 0.018],
      [x + 0.103 * dx, y + h * 0.62, z + 0.103 * dz, 0.013],
      [...end, 0.009],
    ],
    6
  );
  const [px, py, pz] = end;
  a.grid(9, 9, (u, v, _i, j) => {
    const fuzz = sin(tau * 3 * u + j * 2.39) * 0.0016 + cos(tau * 4 * u - j * 2.33) * 0.0013;
    const b = [-0.51, -0.484, -0.44, -0.3, -0.106, 0.131, 0.33, 0.44, 0.485, 0.51][j];
    const r =
      ([0.006, 0.018, 0.023, 0.024, 0.024, 0.023, 0.022, 0.021, 0.017, 0.004][j] + fuzz) * (0.841 + 0.21 * bend);
    return [
      px + sin(u * tau) * r + dx * b * 0.104,
      py + (0.218 + 0.061 * bend) * b,
      pz + cos(tau * u) * r + dz * b * 0.096,
      j > 7 ? '#a96937' : j < 2 ? '#754127' : '#74361c',
      0.714 + v * 0.29 + 0.127 * sin(u * tau * 3 + v * 3.75) + fuzz * 48,
    ];
  });
  a.beam('#dbab64', [px, py + 0.088, pz], [px + dx * 0.079, py + 0.163, pz + dz * 0.073], 0.008, 0.005, 5);
}

/** Each clump has a few bent tips over a dark foot, without intersecting
 * cards or alpha sorting. The base normal faces up for soft meadow light. */
export function grassTip(a: Art, x: number, y: number, z: number, height: number, dx: number, dz: number, tone: Tint) {
  const w = Math.min(0.036, height * 0.254),
    angle = Math.atan2(dx, dz) + 0.252;
  const u = w * cos(angle),
    v = -w * sin(angle);
  const normal: Vec = [-0.595 * sin(angle), 0.805, -0.595 * cos(angle)];
  const l: Vec = [x - u, y, z - v],
    r: Vec = [x + u, y, z + v];
  const end: Vec = [x + dx, y + height, z + dz],
    center: Vec = [x + dx * 0.19, y + height * 0.543, z + dz * 0.14];
  const m: Vec = [center[0] - 0.746 * u, center[1], center[2] - 0.746 * v],
    n: Vec = [center[0] + 0.746 * u, center[1], center[2] + 0.746 * v];
  const base = tint(tone, 0.526);
  a.tri(r, l, n, base, base, tone, normal);
  a.tri(m, n, l, tone, tone, base, normal);
  a.tri(n, m, end, tone, tone, tint(tone, 1.55), normal);
}

/** Light can pass through a blade or a petal. Give both faces some
 * skylight so a thin strip cannot turn black as the camera orbits. */
export function plantLight(shader: import('three').WebGLProgramParametersWithUniforms) {
  surface(shader, 'leaf');
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_begin>',
    `
    #include <normal_fragment_begin>
    vec3 zenith=(viewMatrix*vec4(0.,1.,0.,0.)).xyz;
    normal=normalize(normal*(dot(normal,zenith)<0.?-1.:1.)+.824*zenith);
  `
  );
}
