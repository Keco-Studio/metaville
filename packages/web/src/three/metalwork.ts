import { Art, between, gold, pi, tau, type Tint, type Vec } from './art';
import { cos, sin, lathe, stroke, type Knot, type Section } from './sculpt';

const black = '#28353a',
  verdigris = '#344640',
  brass = '#a46d3e';

/** Two turning profiles and six ribs. Every lantern, including those in
 * the open rooms, has the same fitting that meets the hook on the bracket. */
export function casing(a: Art, x: number, y: number, z: number, s: number) {
  const lathed = (c: Tint, sections: number[][], n = 12, flutes = 0) =>
    lathe(
      a,
      c,
      sections.map(([h, r]): Section => [y + s * h, r * s, r * s, z, x]),
      n,
      (p, t) => {
        p[4] = 0.91 + 0.132 * cos(t * 6 + 0.156);
        if (flutes) {
          p[0] += sin(t) * s * flutes * cos(6 * t);
          p[2] += cos(t) * s * flutes * cos(6 * t);
        }
      }
    );
  lathed(black, [
    [-0.298, 0.003],
    [-0.257, 0.065],
    [-0.239, 0.142],
    [-0.216, 0.166],
    [-0.193, 0.151],
    [-0.181, 0.155],
    [-0.174, 0.131],
  ]);
  lathed(brass, [
    [-0.239, 0.137],
    [-0.222, 0.169],
    [-0.216, 0.17],
    [-0.209, 0.153],
  ]);
  lathed(black, [
    [0.178, 0.175],
    [0.191, 0.199],
    [0.208, 0.221],
    [0.22, 0.216],
    [0.243, 0.161],
  ]);
  lathed(
    verdigris,
    [
      [0.204, 0.221],
      [0.221, 0.222],
      [0.252, 0.157],
      [0.283, 0.103],
      [0.322, 0.057],
      [0.341, 0.038],
    ],
    24,
    0.006
  );
  lathed(gold, [
    [0.191, 0.209],
    [0.201, 0.226],
    [0.213, 0.224],
  ]);
  lathed(brass, [
    [0.324, 0.051],
    [0.339, 0.068],
    [0.354, 0.057],
    [0.369, 0.03],
    [0.383, 0.019],
  ]);
  a.orb(gold, x, y - 0.278 * s, z, 0.038 * s, 0.042 * s, 0.038 * s);
  for (let j = 0; j < 6; j++) {
    const t = (j * tau) / 6 + pi / 6;
    const rod = (h: number, r: number, k = 0): Vec => [x + s * r * sin(t + k), y + s * h, z + s * r * cos(t + k)];
    a.beam(black, rod(-0.201, 0.144), rod(0.194, 0.181), 0.013 * s, 0.016 * s, 6);
    a.orb(gold, ...rod(0.134, 0.178), 0.021 * s, 0.028 * s, 0.02 * s);
    for (const sign of [-1, 1]) {
      a.beam(brass, rod(0.136, 0.175), rod(0.058, 0.148, (sign * pi) / 6), 0.007 * s, 0.006 * s, 4);
      a.beam(black, rod(-0.098, 0.152), rod(-0.189, 0.143, 0.358 * sign), 0.009 * s, 0.01 * s);
    }
  }
  a.grid(12, 5, (u, v) => {
    const b = v * tau,
      t = u * tau,
      w = s * (0.061 + 0.011 * cos(b));
    return [x + w * sin(t), y + s * 0.389 + w * cos(t), z + s * 0.011 * sin(b), black];
  });
}

export function panes(a: Art, x: number, y: number, z: number, s: number, radius = 1) {
  a.grid(12, 4, (u, v, j) => {
    const t = tau * u + pi / 6,
      h = (0.144 + 0.031 * v) * (j % 2 ? 0.87 : 1) * s * radius;
    const shade =
      radius < 1
        ? between('#5e655c', '#c1b8a4', 0.176 + 0.605 * sin(pi * v))
        : between('#da6b21', '#ffeca4', 0.36 + 0.625 * sin(pi * v));
    return [x + h * sin(t), y + s * (v - 0.5) * 0.405, z + h * cos(t), shade, j % 2 ? 1.03 : 0.807];
  });
}

/** A cast scroll and riveted backplate support the projected lantern. */
export function bracket(a: Art, x: number, y: number, z: number, depth: number, s: number) {
  const root = z - depth;
  a.plank('#693725', x, y + 0.173, root + 0.018, 0.148, 0.481, 0.079);
  const arm: Knot[] = [
    [x, y + 0.266, root, 0.036],
    [x, y + 0.301, root + 0.49 * depth, 0.03],
    [x, y + 0.344, z, 0.022],
    [x, y + 0.305, z + 0.073, 0.017],
    [x, y + 0.271, z + 0.031, 0.014],
  ];
  for (const p of arm) p[1] = y + (p[1] - y) * s;
  stroke(a, black, arm, 7, 3);
  stroke(
    a,
    brass,
    [
      [x, y, root, 0.021],
      [x, y + 0.16, root + 0.143 * depth, 0.018],
      [x, y + 0.199, root + 0.424 * depth, 0.016],
      [x, y + 0.142, root + 0.518 * depth, 0.014],
      [x, y + 0.111, root + 0.406 * depth, 0.009],
    ],
    6,
    3
  );
  a.beam(black, [x, y + 0.36 * s, root + 0.391 * depth], [x, y + 0.176, root + 0.397 * depth], 0.012, 0.012, 6);
  for (const k of [0, 0.346]) a.orb(gold, x, y + k, root + 0.059, 0.046);
}
