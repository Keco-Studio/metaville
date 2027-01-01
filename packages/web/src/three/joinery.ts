import { Art, between, dark, gold, linen, pi, split, tau, wood, type Tint, type Vec } from './art';
import { sin, cos, stroke, type Knot } from './sculpt';

/** A gathered curtain remains behind the frame in both the opaque and
 * lit versions of a window. A narrow tie gathers the same pleats. */
export function drape(a: Art, side: number) {
  for (const end of [-1, 1]) {
    a.grid(
      12,
      4,
      (u, v) => {
        const h = 0.031 + end * v * (end === 1 ? 0.405 : 0.444);
        const w = 0.069 + (0.163 + 0.013 * end) * v ** 1.38;
        const k = cos(u * tau * 2.5 + end * 0.23 * v);
        return [
          side * (0.406 - u * w),
          h + 0.023 * v * v * k,
          0.183 + 0.012 * k * (0.53 + 0.47 * v),
          between('#e8ae6d', linen, 0.62 + 0.22 * k),
          0.92 + 0.117 * k + 0.056 * u,
        ];
      },
      false
    );
  }
  a.box('#ca5839', 0.376 * side, 0.043, 0.197, 0.094, 0.049, 0.024);
  a.orb(gold, 0.345 * side, 0.038, 0.208, 0.041, 0.044, 0.024);
}

export function rosette(a: Art, x: number, y: number, z: number, r: number, c: Tint = gold) {
  a.cyl(dark, x, y, z, r, r, 0.032, 16, [pi / 2, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const t = (tau * i) / 6;
    a.orb(c, x + 0.483 * r * sin(t), y + 0.483 * r * cos(t), z + 0.017, r * 0.282, r * 0.739, r * 0.227, [0, 0, -t]);
  }
  a.orb('#ffda7a', x, y, z + 0.023, r * 0.473, r * 0.468, r * 0.281);
}

/** Leaded sunburst above a wooden panel and a swinging brass knocker. */
export function fanlight(a: Art, glass: Tint) {
  const y = 1.424;
  const point = (t: number, d: number, z: number): Vec => [sin(t) * d, y + cos(t) * d, z];
  a.box('#512f28', 0, y - 0.042, 0.245, 0.839, 0.091, 0.086);
  a.plank(split, 0, y - 0.047, 0.311, 0.852, 0.03, 0.036);
  for (const [r, c] of [
    [0.407, dark],
    [0.354, '#c58847'],
    [0.32, '#54342b'],
  ] as const) {
    const knots: Knot[] = [];
    for (let i = 0; i <= 12; i++)
      knots.push([...point((pi * i) / 12 - pi / 2, r, 0.259), r === 0.407 ? 0.046 : 0.029]);
    stroke(a, c, knots, 8, 2);
  }
  for (let i = 0; i < 7; i++) {
    const left = (i * pi) / 7 - pi / 2;
    a.grid(
      4,
      2,
      (u, v) => {
        const k = left + (u * pi) / 7;
        return [...point(k, v * 0.317, 0.261), between(glass, '#ffeb9d', 0.24 + 0.177 * (i % 2)), 0.682 + 0.523 * v];
      },
      false
    );
    a.beam('#80452b', point(left, 0.038, 0.276), point(left, 0.333, 0.276), 0.018, 0.018, 6);
  }
  a.cyl('#934323', 0, y, 0.289, 0.109, 0.114, 0.043, 18, [pi / 2, 0, 0]);
  a.cyl(gold, 0, y, 0.312, 0.087, 0.078, 0.022, 18, [pi / 2, 0, 0]);
  a.orb('#ffd775', 0, y + 0.01, 0.331, 0.108, 0.109, 0.032);
  const ring: Knot[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = (tau * i) / 20;
    ring.push([0.094 * sin(t), 0.914 + 0.117 * cos(t), 0.291 - 0.017 * cos(t), 0.017 + 0.008 * (1 - cos(t))]);
  }
  a.cyl('#693927', 0, 0.832, 0.239, 0.078, 0.078, 0.038, 12, [pi / 2, 0, 0]);
  a.orb('#ffc960', 0, 0.85, 0.267, 0.103, 0.102, 0.046);
  stroke(a, '#e5a344', ring, 8, 1);
  rosette(a, 0, 1.061, 0.241, 0.091);
  a.beam('#f4b24c', [-0.044, 1.03, 0.29], [0.044, 1.03, 0.29], 0.033, 0.033, 10);
  for (const s of [-1, 1]) {
    a.plank(wood, s * 0.493, 1.06, 0.232, 0.056, 1.691, 0.027);
    a.box('#dc9e56', s * 0.492, 0.68, 0.251, 0.013, 0.89, 0.018);
    a.plank('#773620', s * 0.69, 1.147, 0.289, 0.087, 1.33, 0.074);
    a.plank('#b97438', s * 0.69, 1.169, 0.328, 0.025, 1.311, 0.012);
    for (const h of [0.632, 1.736]) a.box(gold, s * 0.69, h, 0.344, 0.065, 0.065, 0.029, [0, 0, pi / 4]);
  }
}

export function pennantMoon(a: Art, x: number, y: number, z: number) {
  // A true concave edge. There is no circle masking the moon's hollow.
  a.grid(
    8,
    28,
    (u, v) => {
      const t = pi * (v - 0.5);
      const left = -0.237 * cos(t),
        right = 0.087 - 0.207 * cos(t);
      const w = (left + (right - left) * u - 0.082) * cos(t) ** 0.34 + 0.078;
      const h = 0.253 * sin(t);
      const border = sin(pi * u) * cos(t);
      return [
        x + w * 0.855 - h * 0.516,
        y + w * 0.516 + h * 0.855,
        z + 0.026 * border,
        between('#e18729', '#ffe396', u * 0.381 + v * 0.47),
        0.821 + 0.301 * border,
      ];
    },
    false
  );
  function star(dx: number, dy: number, s: number) {
    for (let j = 0; j < 8; j++) {
      const corner = (i: number): Vec => [
        x + dx + s * sin((tau * i) / 8) * (i % 2 ? 0.362 : 1),
        y + dy + s * cos((tau * i) / 8) * (i % 2 ? 0.362 : 1),
        z,
      ];
      a.tri([x + dx, y + dy, z + 0.028], corner(j + 1), corner(j), linen, gold, linen);
    }
  }
  star(0.177, 0.075, 0.096);
  star(0.055, 0.198, 0.043);
  star(0.234, -0.069, 0.041);
}
