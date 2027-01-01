import { Art, gold, linen, tau, tint, type Tint } from './art';
import { lathe, stroke, cos, sin, type Section, Sculpt } from './sculpt';

export function thrown(a: Art, c: Tint, x: number, y: number, z: number, s: number, shape: Section[], n = 20) {
  lathe(a, c, shape, n, (p) => {
    p[0] = x + s * p[0];
    p[1] = y + s * p[1];
    p[2] = z + s * p[2];
  });
}

export function mug(a: Art, x: number, y: number, z: number, c: string, s = 1, water = false) {
  if (a instanceof Sculpt) a.use('lacquer');
  thrown(a, c, x, y, z, s, [
    [0, 0.062],
    [0.006, 0.078],
    [0.031, 0.082],
    [0.072, 0.091],
    [0.141, 0.098],
    [0.178, 0.098],
    [0.19, 0.096],
    [0.194, 0.091],
    [0.193, 0.084],
    [0.183, 0.081],
    [0.126, 0.079],
    [0.037, 0.065],
  ]);
  a.ring(tint(c, 0.73), x, y + 0.012 * s, z, 0.079 * s, 0.009 * s, 18);
  // Gild the outside, leaving the surface of the drink visible.
  thrown(a, '#efad4a', x, y, z, s, [
    [0.165, 0.099],
    [0.174, 0.1],
    [0.182, 0.0985],
  ]);
  thrown(a, '#ffde79', x, y, z, s, [
    [0.177, 0.1],
    [0.182, 0.1],
  ]);
  a.ring(water ? '#79ccd3' : '#87412a', x, y + 0.162 * s, z, 0.084 * s, 0.013 * s, 20);
  a.orb(
    water ? '#d1f2e2' : '#d69b5e',
    x - 0.036 * s,
    y + 0.169 * s,
    z + 0.018 * s,
    0.014 * s,
    0.003 * s,
    0.051 * s,
    -0.58
  );
  if (!water) {
    stroke(
      a,
      c,
      [
        [x + 0.089 * s, y + 0.149 * s, z, 0.021 * s],
        [x + 0.129 * s, y + 0.151 * s, z, 0.024 * s],
        [x + 0.15 * s, y + 0.125 * s, z, 0.022 * s],
        [x + 0.142 * s, y + 0.078 * s, z, 0.018 * s],
        [x + 0.085 * s, y + 0.047 * s, z, 0.019 * s],
      ],
      8,
      3
    );
  }
  for (const t of [0, 2.86, -1.28]) {
    const px = x + 0.092 * s * sin(t),
      pz = z + 0.092 * s * cos(t);
    a.orb(gold, px, y + 0.099 * s, pz, 0.036 * s, 0.052 * s, 0.011 * s, t);
    a.orb(linen, px, y + 0.128 * s, pz, 0.016 * s, 0.016 * s, 0.015 * s);
  }
}

export function plate(a: Art, x: number, y: number, z: number, s = 1) {
  thrown(
    a,
    '#ffeece',
    x,
    y,
    z,
    s,
    [
      [0, 0.119],
      [0.009, 0.129],
      [0.033, 0.163],
      [0.055, 0.194],
      [0.067, 0.197],
      [0.072, 0.19],
      [0.07, 0.166],
      [0.038, 0.124],
      [0.034, 0.107],
      [0.034, 0],
    ],
    24
  );
  for (const [d, w, h, col] of [
    [0.196, 0.191, 0.069, '#c99a49'],
    [0.172, 0.164, 0.069, '#317e79'],
  ] as const) {
    thrown(
      a,
      col,
      x,
      y,
      z,
      s,
      [
        [h, d],
        [h + 0.005, d - 0.001],
        [h + 0.005, w],
        [h, w - 0.001],
      ],
      24
    );
  }
  for (let i = 0; i < 9; i++) {
    const t = (i * tau) / 9;
    a.orb('#ce8f3b', x + 0.18 * s * sin(t), y + 0.072 * s, z + 0.18 * s * cos(t), 0.017 * s, 0.006 * s, 0.011 * s, t);
  }
}

export function bottle(a: Art, x: number, y: number, z: number, c: string, s: number) {
  thrown(
    a,
    c,
    x,
    y,
    z,
    s,
    [
      [0, 0.073],
      [0.014, 0.092],
      [0.15, 0.106],
      [0.211, 0.102],
      [0.24, 0.087],
      [0.263, 0.056],
      [0.281, 0.038],
      [0.319, 0.04],
      [0.326, 0.048],
      [0.344, 0.05],
      [0.348, 0.03],
    ],
    16
  );
  for (const h of [0.042, 0.219, 0.333]) a.ring(gold, x, y + h * s, z, (h > 0.3 ? 0.051 : 0.102) * s, 0.014 * s, 17);
  a.ring('#86522b', x, y + 0.363 * s, z, 0.036 * s, 0.043 * s, 12);
  a.orb(linen, x, y + 0.134 * s, z + 0.105 * s, 0.114 * s, 0.154 * s, 0.009 * s);
  a.orb(c, x, y + 0.135 * s, z + 0.111 * s, 0.057 * s, 0.091 * s, 0.009 * s, 0.377);
}
