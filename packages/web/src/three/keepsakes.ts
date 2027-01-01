/** Small domestic objects. All wall furniture here faces +Z and is
 * mounted on the cutaway panel, in its own coordinates. */
import { Art, between, gold, linen, pi, split, tau, timber, wood, type Tint, type Vec } from './art';
import { thrown } from './ceramics';
import { blossom } from './growing';
import { leaf } from './leaves';
import { cos, sin, stroke } from './sculpt';

export function bindings(a: Art, x: number, y: number, z: number, w: number, n = 11) {
  const colors = ['#a7372a', '#2d615b', '#b45a2c', '#52793c', '#663959', '#365171', '#86302b'];
  a.plank(timber, x, y, z, w + 0.106, 0.093, 0.351);
  a.plank(split, x, y + 0.016, z + 0.168, w + 0.112, 0.063, 0.042);
  const pitch = w / n;
  for (let j = 0; j < n; j++) {
    const h = 0.254 + ((j * 3) % 7) * 0.029,
      cx = x - w * 0.5 + pitch * (j + 0.5),
      c = colors[j % colors.length],
      base = y + 0.048,
      rz = 0.128 + 0.016 * cos(j * 2.88),
      r = pitch * 0.46;
    a.box('#ffdb9b', cx, base + h * 0.5, z, pitch * 0.722, h - 0.022, rz * 1.6);
    for (const dir of [-1, 1]) a.box(c, cx + dir * (r - 0.008), base + h * 0.5, z, 0.016, h, rz * 1.86);
    // Each spine curls around the edge of the pages.
    const edge = (u: number, l: number, d = 0): Vec => [
      cx + r * sin(u * pi - pi * 0.5),
      base + h * l,
      z + rz * 0.855 + (0.036 + d) * sin(pi * u),
    ];
    a.grid(7, 1, (u, v) => [...edge(1 - u, v), c], false);
    for (const s of [0.149, 0.826]) {
      a.grid(6, 1, (u, v) => [...edge(1 - u, s + v * 0.041, 0.0025), gold], false);
    }
    a.box(j % 3 === 0 ? gold : linen, cx, base + 0.611 * h, z + rz * 0.855 + 0.038, 0.035, 0.029, 0.008, [
      0,
      0,
      pi / 4,
    ]);
  }
}

export function watercolour(a: Art, y: number) {
  for (const s of [-1, 1]) {
    a.plank(timber, 0, y + 0.455 * s, 0.13, 1.188, 0.081, 0.113);
    a.plank(timber, 0.553 * s, y, 0.129, 0.082, 0.923, 0.114);
    a.box(gold, s * 0.505, y, 0.165, 0.024, 0.875, 0.038);
    a.box(gold, 0, y + s * 0.409, 0.165, 1.022, 0.029, 0.038);
    a.orb(gold, s * 0.553, y + 0.455, 0.19, 0.039);
  }
  a.grid(1, 1, (u, v) => [u - 0.5, y + (v - 0.5) * 0.803, 0.134, v ? '#68b6d1' : '#fff0be'], false);
  a.cyl('#ffdc7b', 0.24, y + 0.201, 0.15, 0.109, 0.109, 0.018, 26, [pi / 2, 0, 0]);
  for (const k of [-1, 0, 1])
    a.orb('#fff2d7', -0.189 + k * 0.093, y + 0.248 - 0.03 * k * k, 0.141, 0.251, 0.092, 0.016);
  // The hill profiles overlap like successive brush strokes.
  const hill = (z: number, c: Tint, h: (u: number) => number) => {
    a.grid(32, 1, (u, v) => [u - 0.5, y - 0.393 + (h(u) + 0.394) * v, z, between(c, linen, 0.168 * v)], false);
  };
  hill(0.146, '#538787', (u) => 0.075 + 0.052 * cos(9 * u) + 0.029 * sin(23 * u));
  hill(0.152, '#628744', (u) => -0.047 + 0.131 * sin(u * 6.82));
  const hut = (x: number, v: number) => {
    a.box('#ffe599', x, y + v, 0.159, 0.112, 0.095, 0.009);
    a.box('#664731', x + 0.021, y + v - 0.012, 0.168, 0.022, 0.077, 0.004);
    a.tri([x - 0.085, y + v + 0.038, 0.169], [x + 0.078, y + v + 0.038, 0.169], [x, y + v + 0.115, 0.169], '#ae3026');
  };
  hut(-0.229, 0.06);
  hut(0.129, -0.036);
  hill(0.17, '#9cbc48', (u) => -0.128 + 0.067 * sin(u * 7 + 2.81));
  hill(0.177, '#2b7987', (u) => -0.223 + 0.009 * cos(11 * u));
  for (let j = -3; j <= 3; j++)
    a.orb(
      '#acdcb6',
      j * 0.123,
      y - 0.317 + 0.039 * sin(j * 2),
      0.181,
      0.109 + 0.069 * cos(j * 2),
      0.011,
      0.006,
      0.019
    );
}

/** A miniature embroidery hoop. The dyed field and the raised threads
 * are both geometry so they keep a readable edge from either doorway. */
export function sampler(a: Art, x: number, y: number, job: string, c: string) {
  const ring = (t: Tint, r: number, z: number, d: number) => a.cyl(t, x, y, z, r, r, d, 32, [pi / 2, 0, 0]);
  ring(wood, 0.351, 0.111, 0.094);
  ring('#db9655', 0.332, 0.163, 0.036);
  ring(c, 0.309, 0.185, 0.023);
  for (const s of [-1, 1]) {
    a.beam(timber, [x + s * 0.219, y + 0.276, 0.132], [x, y + 0.452, 0.102], 0.012, 0.012, 5);
  }
  a.orb(gold, x, y + 0.451, 0.11, 0.063, 0.064, 0.039);
  for (let i = 0; i < 24; i++) {
    const t = (i * tau) / 24;
    a.orb(linen, x + 0.284 * sin(t), y + 0.284 * cos(t), 0.198, 0.038, 0.013, 0.011, [0, 0, -t]);
  }
  const stitch = (d: number, h: number, w: number, l: number, t: number, tone: Tint = linen) => {
    a.orb(tone, x + d, y + h, 0.208, w, l, 0.019, [0, 0, t]);
  };
  const stem = (a0: number, b0: number, a1: number, b1: number, tone: Tint = linen, d = 0.013) => {
    a.beam(tone, [x + a0, y + b0, 0.202], [x + a1, y + b1, 0.208], d, d, 6);
  };
  if (job === 'fisher') {
    stitch(0.017, 0, 0.311, 0.166, 0.078);
    for (const side of [-1, 1]) stitch(-0.16, side * 0.041, 0.054, 0.127, side * 0.732, gold);
    stitch(0.049, -0.121, 0.072, 0.122, -1.34, gold);
    a.orb('#15394e', x + 0.108, y + 0.024, 0.222, 0.036, 0.04, 0.015);
    for (const i of [0, 1, 2]) stitch(0.162 - 0.049 * i, 0.127 + 0.036 * i, 0.033, 0.033, 0);
  } else if (job === 'baker' || job === 'miller' || job === 'farmer') {
    for (const s of [-1, 1]) {
      const u = s * 0.084;
      stem(0.017 * s, -0.206, u, 0.143, gold);
      for (let k = 0; k < 3; k++) {
        const cx = u * (0.62 + 0.193 * k);
        for (const d of [-1, 1]) stitch(cx + 0.021 * d, -0.066 + k * 0.071, 0.035, 0.094, 0.564 * d, gold);
      }
      stitch(u, 0.154, 0.041, 0.093, -s * 0.3);
    }
  } else if (job === 'woodcutter' || job === 'hunter' || job === 'carpenter') {
    stem(0, -0.196, 0, 0.119, gold, 0.019);
    for (let j = 0; j < 3; j++)
      for (const side of [-1, 1]) {
        const dx = 0.154 - j * 0.04,
          dy = j * 0.103 - 0.122;
        stem(0, dy + 0.128, dx * side, dy, linen, 0.024);
        stem(dx * side, dy, 0, dy + 0.028, linen, 0.014);
      }
    for (const u of [-0.137, 0.137]) stitch(u, 0.111, 0.029, 0.062, 0, gold);
  } else if (job === 'miner') {
    for (let j = 0; j < 6; j++) {
      const t = (j * tau) / 6;
      stem(0.182 * sin(t), 0.182 * cos(t), 0.182 * sin(t + tau / 6), 0.182 * cos(t + tau / 6));
      stem(0, 0, 0.164 * sin(t), 0.164 * cos(t), gold);
    }
  } else {
    const n = job === 'forager' ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const t = (i * tau) / n;
      stitch(0.131 * sin(t), 0.131 * cos(t), 0.069, 0.138, -t);
    }
    stitch(0, 0, 0.102, 0.102, 0, gold);
  }
}

export function posy(a: Art, x: number, y: number, z: number, s: number, c: string, flower: string) {
  thrown(a, c, x, y, z, s, [
    [0, 0.073],
    [0.019, 0.098],
    [0.067, 0.132],
    [0.147, 0.138],
    [0.207, 0.108],
    [0.238, 0.071],
    [0.264, 0.074],
    [0.277, 0.091],
    [0.294, 0.073],
    [0.29, 0.058],
    [0.249, 0.057],
  ]);
  a.ring(gold, x, y + 0.108 * s, z, 0.138 * s, 0.014 * s, 22);
  a.ring(gold, x, y + 0.246 * s, z, 0.077 * s, 0.009 * s, 22);
  a.ring('#442d28', x, y + 0.255 * s, z, 0.058 * s, 0.012 * s, 20);
  for (let j = 0; j < 5; j++) {
    const t = j * 2.397,
      d = s * (j ? 0.142 : 0.019),
      top: Vec = [x + d * sin(t), y + s * (j ? 0.459 + 0.062 * cos(t) : 0.592), z + d * cos(t)];
    stroke(
      a,
      '#58712d',
      [
        [x, y + 0.254 * s, z, 0.008 * s],
        [x + 0.034 * s * sin(t), y + 0.326 * s, z + 0.034 * s * cos(t), 0.009 * s],
        [...top, 0.006 * s],
      ],
      6,
      2
    );
    leaf(a, [x, y + 0.311 * s, z], 0.175 * s, 0.103 * s, t - 0.374, 0.057 * s, '#668934');
    blossom(a, top, j % 3 ? flower : '#fff3bc', 0.084 * s, t);
  }
}

export function geranium(a: Art, x: number, z: number) {
  thrown(a, '#bf5937', x, 0, z, 1, [
    [0, 0.186],
    [0.037, 0.207],
    [0.395, 0.279],
    [0.416, 0.314],
    [0.499, 0.315],
    [0.517, 0.296],
    [0.499, 0.267],
    [0.332, 0.24],
  ]);
  a.ring('#df8755', x, 0.301, z, 0.267, 0.027, 20);
  a.ring('#503522', x, 0.451, z, 0.268, 0.025, 20);
  for (let j = 0; j < 10; j++) {
    const t = j * 2.398,
      h = 0.686 + 0.324 * (1 - j / 10),
      side = sin(t) * 0.176,
      depth = cos(t) * 0.181;
    const at = (f: number): Vec => [x + side * f, 0.453 + f * (h - 0.453), z + depth * f];
    stroke(
      a,
      '#37682f',
      [
        [...at(0.0), 0.017],
        [...at(0.76), 0.014],
        [...at(1), 0.01],
      ],
      6,
      2
    );
    for (const dir of [-1, 1]) {
      const angle = t + 0.982 * dir;
      leaf(a, at(0.44), 0.241, 0.259, angle, 0.056, dir === 1 ? '#60862e' : '#4d7d44');
      leaf(a, at(0.723), 0.193, 0.211, angle * 0.95, 0.083, dir === 1 ? '#578e37' : '#6f9a3e');
    }
    if (j < 6)
      for (let k = 0; k < 4; k++) {
        const v = k * 2.158;
        blossom(
          a,
          [x + side + 0.067 * cos(v), h + (k ? 0.0 : 0.07), z + depth + 0.067 * sin(v)],
          j % 2 ? '#dc2136' : '#ff5454',
          0.085,
          v
        );
      }
  }
}
