import { Art, contact, dark, mat, pick, pi, seeded, split, tau, timber, tint, wood, type Vec } from './art.ts';
import { bank, clamp, ground, pathDistance, sites } from './landmarks.ts';
import { VillageSet } from './set.ts';

const green = ['#285632', '#457632', '#5b982e', '#7fae38', '#a7c93d'];
const cool = ['#1b5140', '#2b6c46', '#3a8d47', '#66ac42', '#9cbb36'];
const amber = ['#88391e', '#be5621', '#da7925', '#f4aa29', '#ffcc37'];
const lime = ['#4f6a23', '#69842b', '#8ca532', '#a1be2a', '#c3d63d'];
const leaves = (
  a: Art,
  x: number,
  y: number,
  z: number,
  s: number,
  pal: string[],
  r: () => number,
  detail = true,
  skinny = 1
) => {
  const h = s * skinny;
  a.lump(pal[1], x, y, z, s * 1.91, h * 1.55, s * 1.8, [0, 2 * r(), 0.036], 2);
  const count = detail ? 22 : 9;
  for (let j = 0; j < count; j++) {
    const u = j * 2.399,
      v = (j + 1) / count,
      d = Math.sqrt(1 - (v - 0.19) ** 2),
      b = s * (0.56 + r() * 0.38);
    const xx = x + Math.cos(u) * d * s * (0.55 + 0.31 * r()),
      yy = y + (v - 0.394) * h * 1.34,
      zz = z + Math.sin(u) * d * s * (0.61 + 0.21 * r());
    const tone = clamp(Math.floor(3.36 * v + r() * 1.36), 0, 4);
    a.lump(
      tint(pal[tone], 0.86 + 0.26 * r()),
      xx,
      yy,
      zz,
      b * 1.21,
      b * skinny,
      b * 1.165,
      [r() * 0.26, u, r() * 0.29],
      detail && j % 3 === 0 ? 2 : 1,
      0.52
    );
    if (detail && j % 2 === 0)
      for (let k = 0; k < 4; k++) {
        const ax = xx + (r() - 0.5) * b * 0.81,
          az = zz + (r() - 0.5) * b * 0.83;
        a.lump(
          pal[Math.min(4, tone + 1)],
          ax,
          yy + b * 0.415 * skinny,
          az,
          b * 0.294,
          b * 0.165,
          b * 0.29,
          r() * pi,
          0
        );
      }
  }
};
function forest(v: VillageSet) {
  const r = seeded(42),
    a = new Art(),
    g = v.root;
  function tree(
    x: number,
    z: number,
    s: number,
    pal: string[] = green,
    shape: 'oak' | 'fir' | 'poplar' = 'oak',
    fruit = false,
    detail = true
  ) {
    const y = ground(x, z),
      b = fruit ? new Art() : a;
    const rad = s * 0.043;
    if (detail) v.paths.circle(x, z, rad + 0.155);
    b.cyl('#6f432e', x, y + s * 0.29, z, rad * 0.626, rad * 1.216, s * 0.626, 8);
    if (detail) {
      contact(g, x, y + 0.035, z, s * 0.966, s * 0.71, 0.54);
      for (let k = 0; k < 4; k++) {
        const t = (tau * k) / 4 + r();
        b.beam(
          timber,
          [x, y + 0.013, z],
          [x + Math.cos(t) * rad * 2.6, y + 0.022, z + Math.sin(t) * rad * 2.6],
          rad,
          0.051,
          6
        );
      }
    }
    if (shape === 'fir') {
      for (let j = 0; j < 4; j++) {
        const h = y + s * (0.316 + 0.154 * j),
          size = s * (0.269 - j * 0.038);
        b.cyl(pal[j], x, h, z, 0.02, size, s * 0.425, 9, j);
        if (detail) {
          for (let k = 0; k < 7; k++) {
            const angle = (tau * k) / 7 + j * 0.3,
              xx = x + Math.sin(angle) * size * 0.59,
              zz = z + Math.cos(angle) * size * 0.59;
            b.cyl(tint(pal[j + 1], 0.78 + r() * 0.26), xx, h - 0.12 * s, zz, 0.015, size * 0.39, s * 0.23, 5, k);
          }
        }
      }
    } else if (shape === 'poplar') {
      leaves(b, x, y + s * 0.571, z, s * 0.133, pal, r, detail, 2.68);
    } else {
      for (let j = 0; j < 3; j++) {
        const u = (tau * j) / 3 + r() * 0.67,
          dx = Math.cos(u) * s * 0.224,
          dz = Math.sin(u) * s * 0.224;
        b.beam(wood, [x, y + s * 0.224, z], [x + dx, y + s * 0.619, z + dz], rad * 0.75, rad * 0.47, 7);
        b.lump(pal[1], x + dx, y + s * 0.544, z + dz, s * 0.304, s * 0.345, s * 0.358, u, 1);
      }
      leaves(b, x, y + s * 0.657, z, s * 0.312, pal, r, detail);
    }
    if (fruit) {
      for (let j = 0; j < 41; j++) {
        const h = 0.431 + r() * 0.47,
          u = tau * r(),
          w = s * (0.359 + r() * 0.028) * Math.sqrt(1 - ((h - 0.65) * 2.76) ** 2);
        const xx = x + Math.cos(u) * w,
          zz = z + Math.sin(u) * w;
        b.orb(j % 3 ? '#df3720' : '#f45122', xx, y + s * h, zz, 0.238, 0.24, 0.238);
        b.lump('#cfdd5c', xx + 0.06, y + s * h + 0.112, zz, 0.119, 0.056, 0.085, u, 0);
      }
      const m = b.mesh(g);
      m.userData.place = 'orchard';
    }
  }
  tree(15.75, -3.71, 4.1, green, 'oak', true);
  tree(18.7, -6.6, 4.45, cool, 'oak', true);
  tree(13.74, -5.87, 3.24, green, 'oak', true);
  const painted: [number, number, number, string[], ('fir' | 'poplar' | 'oak')?][] = [
    [-15.84, -3.87, 5.3, cool],
    [-18.5, -2, 6.27, green],
    [-17, 0.29, 4.51, lime],
    [-14.32, 3.16, 4.91, amber],
    [-13.67, 6.17, 3.08, green, 'poplar'],
    [-13.23, 8.16, 4.13, cool],
    [-12.55, 9.81, 2.86, lime],
    [-11.69, -10.73, 6.39, cool, 'fir'],
    [-8.06, -10.87, 6.99, green, 'poplar'],
    [-15.6, -8.56, 5.97, green],
    [-5.08, -11.95, 4.9, lime],
    [-3.86, -10.42, 4.7, cool, 'poplar'],
    [-3.56, -5.33, 3.14, green, 'poplar'],
    [4.07, -8.25, 4.2, amber],
    [4.03, -10.32, 5.61, cool, 'poplar'],
    [4.29, -6.13, 3.14, green, 'poplar'],
    [11.66, -9.39, 5.62, cool, 'fir'],
    [12.14, -7.88, 4.07, lime],
    [16.87, 1.7, 4.99, green],
    [9.62, 6.46, 3.23, green],
    [15.31, 9.54, 5.11, cool, 'poplar'],
    [9.25, 12.16, 4.69, amber],
    [-8.81, 15.77, 4.54, green],
    [-4.69, 15.49, 3.83, lime],
    [0.25, 14.41, 3.1, cool, 'poplar'],
    [-12.86, -13.44, 5.19, lime],
    [-3.25, -14.88, 5.72, green],
    [-0.61, -13.77, 6.77, cool, 'fir'],
    [2.85, -13.5, 5.29, green],
    [6, -14.77, 6.65, green, 'fir'],
    [18, -10.4, 6.48, cool, 'poplar'],
    [14.1, 12.53, 5.42, lime],
    [-17.3, 3.281, 5.51, lime],
    [-12.7, -0.25, 3.14, cool, 'poplar'],
  ];
  for (const [x, z, s, p, k] of painted) tree(x, z, s, p, k);
  for (let i = 0; i < 257; i++) {
    const x = r() * 63 - 31,
      z = r() * 53 - 26;
    if ((Math.abs(x) < 19 && z > -16 && z < 18.1) || bank(x, z) < 1 || pathDistance(x, z) < 0.8) continue;
    tree(
      x,
      z,
      3.41 + r() * 5.8,
      pick([green, cool, green, green, lime, cool], r),
      r() < 0.59 ? 'fir' : r() < 0.07 ? 'poplar' : 'oak',
      false,
      false
    );
  }
  a.mesh(g);
}
function fence(v: VillageSet, b: Art, p: [number, number], q: [number, number], n: number, light = false) {
  const [x, z] = p,
    w = (q[0] - x) / n,
    d = (q[1] - z) / n;
  const color = light ? '#cb9b5e' : '#92552e';
  for (let k = 0; k <= n; k++) {
    const a = x + w * k,
      c = z + d * k,
      h = ground(a, c);
    b.box(color, a, h + 0.451, c, 0.133, 1.058, 0.135);
    b.cyl(split, a, h + 1.026, c, 0.018, 0.094, 0.097, 4, pi / 4);
    if (k > 0)
      for (const m of [0.321, 0.74]) {
        b.beam(
          m > 0.5 ? (light ? '#ddb275' : '#b06d39') : color,
          [a - w, ground(a - w, c - d) + m, c - d],
          [a, h + m, c],
          0.107,
          0.103
        );
      }
  }
  v.paths.rect((x + q[0]) / 2, (z + q[1]) / 2, Math.hypot(w, d) * n + 0.1, 0.157, -Math.atan2(d, w));
}
function farm(v: VillageSet) {
  const r = seeded(952),
    b = new Art(),
    heads = new Art(),
    s = sites.field;
  v.place('field');
  function plot(x: number, z: number, w: number, d: number, main: boolean) {
    v.paths.rect(x, z, w, d);
    const land = new Art();
    for (let i = 0; i < Math.ceil(w / 0.23); i++) {
      for (let j = 0; j < Math.ceil(d / 0.25); j++) {
        const u = x - w * 0.5 + 0.09 + i * 0.23,
          zz = z - d * 0.5 + 0.1 + j * 0.25,
          h = ground(u, zz);
        land.box(tint('#95532a', r() * 0.34 + 0.77), u, h + 0.015, zz, 0.235, 0.072, 0.26);
        const xx = u + r() * 0.188 - 0.086,
          y = h + 0.589 + r() * 0.224,
          slant = 0.17 * r(),
          to = zz + 0.178 * r();
        for (let k = 0; k < 3; k++) {
          const q = xx + (k - 1) * 0.074,
            vv = y + r() * 0.084;
          const co = pick(['#d5871b', '#efb42a', '#ec9d1e', '#e8a321'], r);
          const top: Vec = [q + slant, vv, to];
          b.tri([q - 0.055, h, zz], [q + 0.055, h, zz], top, co, co, '#ffe461');
          if (main || k === 1)
            heads.lump(
              pick(['#ffc938', '#f5b91d', '#ffe864', '#ffd94a'], r),
              top[0],
              vv,
              to,
              0.106,
              0.324,
              0.113,
              [0.12, r() * 0.4, -slant * 1.39],
              0,
              0.36
            );
        }
      }
    }
    const m = land.mesh(v.root, mat, false);
    if (main) m.userData.place = 'field';
  }
  plot(s.x, s.z, 3.79, 4.01, true);
  plot(-13.49, -5.39, 2.34, 6.47, false);
  plot(-16.93, -10.57, 4.68, 4.06, false);
  const waving = heads.mesh(v.root, mat, false);
  waving.userData.place = 'field';
  v.animate.push((t) => {
    waving.position.x = Math.sin(0.96 * t) * 0.035;
    waving.position.z = Math.sin(t * 0.76) * 0.021;
  });
  const guard = new Art();
  fence(v, guard, [-7.75, -4.63], [-7.75, -8.96], 3, true);
  fence(v, guard, [-7.75, -8.96], [-3.32, -8.96], 3, true);
  fence(v, guard, [-7.75, -4.63], [-6.21, -4.63], 1, true);
  fence(v, guard, [-4.49, -4.63], [-3.55, -4.63], 1, true);
  fence(v, guard, [-15.02, -2.1], [-12.41, -2.1], 2);
  fence(v, guard, [-14.75, 0.62], [-10.75, 0.62], 3);
  fence(v, guard, [11.89, -5.04], [13.45, -4.282], 2);
  fence(v, guard, [5.22, -5.4], [5.76, -3.68], 2);
  fence(v, guard, [-8.21, 8.52], [-4.71, 7.008], 3);
  fence(v, guard, [-4.71, 7.008], [-3.76, 7.2], 1);
  fence(v, guard, [-1.98, 7.4], [0.047, 7.81], 2);
  fence(v, guard, [10.76, 6.37], [9.69, 7.94], 2);
  const xx = -6.57,
    zz = -6.62,
    y = ground(xx, zz);
  b.box(timber, xx, y + 0.967, zz, 0.099, 2.214, 0.092);
  b.box(wood, xx, y + 1.5, zz, 1.471, 0.118, 0.111);
  b.cyl('#387780', xx, y + 1.319, zz, 0.29, 0.37, 0.69, 7);
  b.orb('#dda051', xx, y + 1.835, zz, 0.54, 0.577, 0.543);
  b.ring('#ad5c22', xx, y + 2.031, zz, 0.465, 0.064);
  b.cyl('#edb746', xx, y + 2.144, zz, 0.213, 0.308, 0.27);
  for (const u of [-1, 1]) b.orb(dark, xx + u * 0.107, y + 1.85, zz + 0.239, 0.056);
  for (let k = 0; k < 4; k++) {
    const x = -6.38 + k * 1.202,
      z = 9.45;
    for (let j = 0; j < 6; j++) {
      const xx = x + 0.087 * Math.sin(j * 3),
        zz = z + (j - 2.5) * 0.551,
        base = ground(xx, zz);
      guard.box('#95623b', xx, base, zz, 1.075, 0.128, 0.592);
      for (let u of [-1, 1]) {
        b.lump(k < 2 ? '#689733' : '#518547', xx + u * 0.246, base + 0.221, zz, 0.53, 0.404, 0.513, r() * pi, 1);
        b.lump(k < 2 ? '#9ac949' : '#80b743', xx + u * 0.246, base + 0.329, zz, 0.342, 0.29, 0.36, r() * pi, 1);
        if (k >= 2) b.lump('#ee7919', xx + u * 0.246, base + 0.276, zz + 0.19, 0.311, 0.32, 0.352, u, 1);
      }
    }
  }
  v.paths.rect(-4.61, 9.49, 4.74, 3.45);
  guard.mesh(v.root);
  b.mesh(v.root, mat, false);
}
function meadow(v: VillageSet) {
  const r = seeded(1842),
    a = new Art(),
    blades = new Art(),
    flowers = new Art();
  for (let i = 0; i < 610; i++) {
    const x = r() * 42 - 21,
      z = r() * 30 - 14.9;
    if (pathDistance(x, z) < 0.46 || !v.paths.clear(x, z, 0.63) || bank(x, z) < 0.93 || Math.hypot(x, z) < 6.45)
      continue;
    const s = 0.49 + r() ** 2 * 0.82;
    if (r() < 0.71) {
      a.lump(
        pick(['#56812e', '#638a2b', '#3e7536', '#4b772b'], r),
        x,
        ground(x, z) + 0.22,
        z,
        s * 1.4,
        s,
        s * 1.28,
        r() * tau
      );
      for (let i = 0; i < 3; i++) {
        const u = x + (r() - 0.5) * s * 1.12,
          w = z + (r() - 0.5) * s;
        a.lump(
          pick(['#83b533', '#79912e', '#568739', '#85a634'], r),
          u,
          ground(u, w) + s * 0.387,
          w,
          s * 0.71,
          s * (r() * 0.29 + 0.39),
          s * 0.69,
          r() * pi
        );
      }
    } else
      a.lump(
        pick(['#aaa289', '#8d8a77', '#aaa587'], r),
        x,
        ground(x, z) - 0.055,
        z,
        s,
        s * 0.805,
        s * 0.767,
        r() * pi,
        1
      );
    if (s > 0.8) v.paths.circle(x, z, 0.353 * s);
  }
  for (let i = 0; i < 6900; i++) {
    const x = r() * 40 - 20,
      z = r() * 29 - 13,
      y = ground(x, z);
    if (pathDistance(x, z) < 0.141 || bank(x, z) < 0.381) continue;
    const h = r() ** 2 * 0.225 + 0.051,
      co = pick(['#92bc39', '#c3cc59', '#819e32', '#518634', '#799835', '#6d922c', '#abbe3c'], r);
    for (let k = -1; k <= 1; k++) {
      let s = x + k * 0.065,
        l = h * (r() * 0.49 + 0.64);
      blades.tri(
        [s - 0.037, y - 0.023, z],
        [s + 0.038, y - 0.023, z],
        [s + 0.088 * k, y + l, z + 0.048],
        co,
        co,
        tint(co, 1.4)
      );
    }
  }
  for (let i = 0; i < 288; i++) {
    const x = r() * 40 - 20,
      z = r() * 28 - 13;
    if (pathDistance(x, z) < 0.47 || bank(x, z) < 0.58) continue;
    const petal = pick(['#ffffe0', '#fbcc3c', '#ff8a39', '#ff7059', '#bd9adb', '#fff2c9'], r);
    for (let j = 0; j < 11; j++) {
      const u = x + r() * 0.91 - 0.46,
        w = z + r() * 0.76 - 0.36,
        y = ground(u, w),
        h = 0.122 + r() * 0.154;
      if (pathDistance(u, w) < 0.04) continue;
      blades.tri([u - 0.021, y, w], [u + 0.036, y, w], [u, y + h, w + 0.056], '#739326');
      flowers.lump(petal, u, y + h, w + 0.056, 0.128, 0.101, 0.118, r() * pi, 0);
    }
  }
  a.mesh(v.root);
  blades.mesh(v.root, mat, false);
  flowers.mesh(v.root, mat, false);
}
export function nature(v: VillageSet) {
  forest(v);
  farm(v);
  hillside(v);
  for (let [x, z, a] of [
    [-3.5, 2.06, 0],
    [5.94, -3.463, 0.21],
    [14.093, -0.81, 2.15],
    [-7.25, -2.632, -0.85],
    [5.697, 3.392, -0.94],
    [-0.88, -4.856, 0.02],
  ])
    v.streetlight(x, z, a);
  meadow(v);
}

// A second belt of simpler pines covers the hills beyond the playable ground.
// Chunking it avoids submitting the whole forest in a close view.
function hillside(v: VillageSet) {
  const rng = seeded(1126);
  for (let bx = -4; bx < 4; bx++)
    for (let bz = -4; bz < 4; bz++) {
      const a = new Art();
      for (let i = 0; i < 45; i++) {
        const x = (bx + rng()) * 16,
          z = (bz + rng()) * 16;
        if ((Math.abs(x) < 24 && Math.abs(z) < 21) || bank(x, z) < 1.23) continue;
        const h = ground(x, z),
          s = 2.15 + rng() ** 0.79 * 5.3;
        const palette = pick([green, cool, cool, green, green, lime], rng);
        const k = 0.59 + rng() * 0.38;
        a.cyl('#523527', x, h + 0.141 * s, z, 0.04 * s, 0.061 * s, 0.62 * s, 5);
        for (let j = 0; j < 3; j++) {
          a.cyl(
            tint(palette[j], k),
            x,
            h + s * (0.34 + 0.18 * j),
            z,
            0.024 * s,
            (0.336 - 0.069 * j) * s,
            0.552 * s,
            7,
            0.35 * j
          );
        }
      }
      a.mesh(v.root, mat, false, false);
    }
}
