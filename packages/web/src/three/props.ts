import { swatch } from './paint';
import { leaf } from './leaves';
import { blossom } from './growing';
import { Art, pick, wood, tau, tint, type Vec, type Tint } from './art';
export function barrel(a: Art, x: number, y: number, z: number, s = 1) {
  const stave = ['#9b582e', '#ad6735', '#cb8748', '#c17c42'];
  const radius = (h: number) => 0.278 + 0.053 * Math.sin((h * Math.PI) / 0.787);
  const spot = (t: number, h: number, d: number): Vec => [
    x + s * d * Math.sin(t),
    y + s * h,
    z + s * d * Math.cos(t),
  ];
  a.ring('#5e3526', x, y + 0.394 * s, z, 0.279 * s, 0.76 * s, 28);
  // Bent oak staves, individually chamfered where they meet.
  for (let i = 0; i < 14; i++) {
    a.grid(
      5,
      7,
      (u, v, j) => {
        const h = v * 0.787,
          d = radius(h) - (j === 0 || j === 5 ? 0.012 : 0);
        return [...spot(((i + u) * tau) / 14, h, d), stave[i % 4], j === 0 || j === 5 ? 0.528 : 1.22];
      },
      false,
      swatch('wood', i * 7)
    );
  }
  for (const h of [0.104, 0.591, 0.714]) {
    const r = radius(h) + 0.012;
    const band = h === 0.591 ? 0.045 : 0.062;
    a.cyl(
      '#42403d',
      x,
      y + h * s,
      z,
      (radius(h + band / 2) + 0.01) * s,
      (radius(h - band / 2) + 0.01) * s,
      band * s,
      28
    );
    a.ring('#85715a', x, y + (h + band / 2) * s, z, (radius(h + band / 2) + 0.012) * s, 0.01 * s, 28);
    for (let j = 0; j < 7; j++) a.orb('#c19157', ...spot((j * tau) / 7, h, r), 0.03 * s);
  }
  a.ring('#a16538', x, y + 0.777 * s, z, 0.278 * s, 0.022 * s, 28);
  a.ring('#643822', x, y + 0.789 * s, z, 0.255 * s, 0.011 * s, 28);
  a.ring('#b77b42', x, y + 0.797 * s, z, 0.237 * s, 0.01 * s, 28);
  for (let i = -2; i <= 2; i++) {
    const half = Math.sqrt(0.235 ** 2 - (i * 0.091) ** 2);
    a.plank(
      i % 2 ? '#b47742' : '#cc8d4f',
      x + i * 0.091 * s,
      y + 0.803 * s,
      z,
      0.087 * s,
      0.013 * s,
      1.91 * half * s
    );
  }
  a.ring('#66391e', x + 0.092 * s, y + 0.811 * s, z + 0.051 * s, 0.048 * s, 0.015 * s);
  a.ring('#e2a352', x + 0.092 * s, y + 0.818 * s, z + 0.051 * s, 0.036 * s, 0.016 * s);
}
export function crate(a: Art, x: number, y: number, z: number, w = 1, d = 0.8, h = 0.57) {
  a.box('#73432a', x, y + 0.05, z, w, 0.09, d);
  for (const u of [-1, 1]) {
    for (const v of [-1, 1])
      a.plank(wood, x + u * (w / 2 - 0.051), y + h * 0.5, z + v * (d / 2 - 0.05), 0.105, h, 0.103);
    for (let i = 0; i < 3; i++) {
      a.plank(
        i === 2 ? '#d69650' : '#b36e3c',
        x + u * (w / 2 - 0.018),
        y + ((i + 0.5) * h) / 3,
        z,
        0.042,
        h * 0.26,
        d
      );
      a.plank(
        i === 2 ? '#d69650' : '#be7942',
        x,
        y + ((i + 0.5) * h) / 3,
        z + u * (d / 2 - 0.018),
        w,
        h * 0.26,
        0.045
      );
      for (const sign of [-1, 1]) {
        const hNail = y + ((i + 0.5) * h) / 3;
        a.cyl('#4c3a30', x + sign * (w / 2 - 0.068), hNail, z + u * (d / 2 + 0.006), 0.014, 0.014, 0.013, 6, [
          Math.PI / 2,
          0,
          0,
        ]);
        a.cyl('#4c3a30', x + u * (w / 2 + 0.005), hNail, z + sign * (d / 2 - 0.083), 0.014, 0.014, 0.012, 6, [
          0,
          0,
          Math.PI / 2,
        ]);
      }
    }
  }
}
export { apple, sack, loaf, trout, basket } from './provisions';
export { sheaf } from './crops';

export function blooms(a: Art, x: number, y: number, z: number, w: number, r: () => number) {
  for (let i = 0; i < Math.ceil(w * 9); i++) {
    const u = x + (r() - 0.5) * w,
      h = y + r() * 0.165,
      k = z + (r() - 0.48) * 0.215;
    const shade = pick(['#476932', '#659736', '#71892f'], r);
    a.beam('#3e792e', [u, y - 0.061, k], [u, h + 0.095, k + 0.071], 0.019, 0.016, 5);
    for (let j = 0; j < 6; j++) {
      const side = j * 2.3981 + i * 1.618;
      leaf(a, [u, h - 0.068, k], 0.145, 0.119, side, j % 2 ? 0.151 : 0.049, j % 2 ? shade : '#497537');
    }
    blossom(a, [u, h + 0.109, k + 0.086], pick(['#ee2847', '#ff7a87', '#fffac4', '#e93250'], r), 0.106, i * 0.654);
  }
}

/** Taper the paver in plan so both ends follow the circle. The shoulder
 * catches light even where two blocks meet at almost the same height. */
export function keystone(
  a: Art,
  c: Tint,
  x: number,
  y: number,
  z: number,
  radius: number,
  depth: number,
  h: number,
  t: number,
  arc: number,
  lip: number
) {
  const corners = (y: number, cut: number) => {
    const left = t - arc * 0.5 + cut / radius,
      right = t + arc * 0.5 - cut / radius;
    const corner = (angle: number, r: number): Vec => [x + Math.sin(angle) * r, y, z + Math.cos(angle) * r];
    const front = radius + depth * 0.5 - cut,
      back = radius - depth * 0.5 + cut;
    return [corner(left, front), corner(right, front), corner(right, back), corner(left, back)] as const;
  };
  const face = corners(y, lip),
    edge = corners(y - lip, 0),
    base = corners(y - h, 0);
  a.quad(c, ...face);
  const light = tint(c, 1.12),
    shade = tint(c, 0.918);
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    a.quad(light, face[k], edge[k], edge[j], face[j]);
    a.quad(shade, edge[k], base[k], base[j], edge[j]);
  }
}
