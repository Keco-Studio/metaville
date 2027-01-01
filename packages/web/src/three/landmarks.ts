import { swatch, gain } from './paint';
import { rosette } from './joinery';
import { roundTile } from './roofing';
import * as T from 'three';
import { Art, dark, gold, linen, pi, seeded, split, tau, timber, tint, wood } from './art';

import { blooms } from './props';

/** A projecting loft and a covered porch share the same supports. The sill
 * and walkable surface of the balcony line up with the inn's upper floor. */
export function balcony(g: T.Group, a: Art, z: number, floor: number, top: number, wall: string) {
  const light = new Art(),
    sill = z + 0.472,
    front = z + 1.384;
  const h = top - floor,
    mid = floor + h * 0.5;
  a.box(wall, 0, mid, z - 0.314, 2.079, h, 1.527);
  a.plank(timber, 0, floor - 0.124, z + 0.649, 2.871, 0.197, 1.578);
  a.plank('#6b4a34', 0, floor - 0.069, front, 2.906, 0.139, 0.148);
  for (let i = -5; i <= 5; i++) a.plank(split, i * 0.251, floor - 0.021, z + 0.899, 0.241, 0.046, 1.011);

  rosette(a, 0, floor + 2.435, sill + 0.018, 0.136);
  for (const j of [-1, 1]) {
    for (let m = 0; m < 3; m++) {
      const y = floor + 0.993 + m * 0.359;
      for (const side of [-1, 1]) a.plank('#e7b363', j * 0.294 + side * 0.207, y, sill + 0.163, 0.023, 0.344, 0.039);
      a.box('#9ac6ae', j * 0.294, y + 0.121, sill + 0.181, 0.37, 0.019, 0.011);
    }
    a.box('#ca8c40', j * 0.295, floor + 0.455, sill + 0.203, 0.131, 0.131, 0.024, [0, 0, pi / 4]);
    a.box('#216263', j * 0.295, floor + 0.455, sill + 0.22, 0.071, 0.071, 0.012, [0, 0, pi / 4]);
  }
  a.plank(dark, 0, floor + 1.028, sill, 1.307, 2.189, 0.157);
  a.plank(wood, 0, floor + 2.183, sill, 1.565, 0.161, 0.254);
  a.box('#e7af64', 0, floor + 2.117, sill + 0.147, 1.489, 0.049, 0.038);
  for (const j of [-1, 1]) {
    a.plank(timber, j * 0.975, mid, sill, 0.157, h, 0.173);
    a.plank('#2b6968', j * 0.291, floor + 1.013, sill + 0.085, 0.564, 2.005, 0.074);
    a.plank('#205551', j * 0.296, floor + 0.441, sill + 0.136, 0.416, 0.54, 0.062);
    a.plank('#388481', j * 0.296, floor + 0.441, sill + 0.175, 0.327, 0.424, 0.047);
    for (let i = 0; i < 3; i++) {
      const y = floor + 0.993 + i * 0.359;
      a.surface('glass', i ? '#668d92' : '#345369', 0.294 * j, y, sill + 0.124, 0.395, 0.299, 0.037);
      light.box(linen, 0.294 * j, y, sill + 0.152, 0.383, 0.297, 0.024);
    }
    a.orb(gold, 0.073 * j, floor + 0.936, sill + 0.194, 0.078);
    // Braced porch posts below and a returned rail above.
    const px = j * 1.175;
    a.plank(wood, px, floor * 0.49, z + 0.78, 0.179, floor, 0.187);
    a.plank(dark, px, 0.223, z + 0.78, 0.27, 0.564, 0.243);
    for (const y of [0.541, floor - 0.368]) a.plank(split, px, y, z + 0.78, 0.254, 0.093, 0.247);
    a.beam(timber, [px, floor - 0.599, z + 0.78], [px, floor - 0.171, front], 0.12, 0.13);
    a.beam(timber, [px, floor - 0.602, z + 0.78], [px * 0.627, floor - 0.151, z + 0.78], 0.121);
    const x = j * 1.319;
    a.plank(wood, x, floor + 0.366, front, 0.122, 0.869, 0.136);
    a.cyl('#eaa64e', x, floor + 0.809, front, 0.061, 0.104, 0.116, 4, pi / 4);
    a.orb('#ffc65a', x, floor + 0.898, front, 0.128, 0.145, 0.13);
    a.box('#714026', x, floor + 0.069, z + 0.853, 0.09, 0.104, 0.983);
    a.orb(gold, x, floor + 0.099, front + 0.108, 0.071);
    a.plank(timber, x, floor + 0.651, z + 0.761, 0.123, 0.106, 1.26);
    for (let k = 0; k < 4; k++) a.plank(timber, x, floor + 0.333, z + 0.529 + k * 0.215, 0.072, 0.643, 0.072);
    for (const direction of [-1, 1])
      a.beam(
        '#745237',
        [j * 0.662 + direction * 0.603, floor + 0.091, front],
        [j * 0.662 - direction * 0.603, floor + 0.616, front],
        0.081,
        0.089
      );
    a.box(gold, j * 0.662, floor + 0.358, front + 0.044, 0.119, 0.119, 0.049, [0, 0, pi / 4]);
    const planter = j * 1.054;
    a.plank('#424a3d', planter, floor + 0.391, front + 0.111, 0.649, 0.246, 0.22);
    a.plank('#816540', planter, floor + 0.497, front + 0.111, 0.696, 0.057, 0.249);
    blooms(a, planter, floor + 0.523, front + 0.151, 0.604, seeded(41 + j));
  }
  a.plank(timber, 0, floor + 0.082, front, 2.689, 0.107, 0.108);
  a.plank(wood, 0, floor + 0.668, front, 2.769, 0.118, 0.113);
  a.plank(split, 0, floor + 0.744, front, 2.782, 0.039, 0.139);
  a.plank(wood, 0, floor + 0.334, front, 0.133, 0.676, 0.108);
  // Tie the cross beam into the posts with paired iron gussets.
  for (const s of [-1, 1]) {
    const p = s * 1.162;
    a.box('#454034', p, floor - 0.036, front + 0.042, 0.129, 0.246, 0.037);
    for (const k of [-1, 1]) {
      a.box('#927454', p, floor - 0.034 + 0.077 * k, front + 0.072, 0.039, 0.039, 0.031);
      if (k === 1)
        a.beam('#443527', [p, floor - 0.552, front - 0.193], [p - 0.421 * s, floor - 0.124, front - 0.147], 0.079);
    }
  }
}

/** Plaster panels follow the taper of the mill. Every strut is
 * seated against its upright and the underside of the cap ring. */
export function millTower(a: Art, plaster: string, freestanding: boolean) {
  const h = freestanding ? 5.795 : 3.321;
  const foot = freestanding ? -0.15 : -0.26;
  const base = freestanding ? 1.958 : 1.578;
  const top = freestanding ? 1.327 : 1.367;
  const belt = freestanding ? 2.39 : 1.3;
  const ledge = freestanding ? 1.832 : 1.579;
  const axle = freestanding ? 5.411 : 2.52;
  const radius = (y: number) => base + ((top - base) * (y - foot)) / (h - foot);
  const tone = tint(plaster, gain.limewash);
  const tilt = Math.atan2(top - base, h - foot);
  const r = seeded(7352);
  const bays = 12,
    arc = tau / bays;
  const mid = freestanding ? belt : foot;
  for (let i = 0; i < bays; i++) {
    const t = arc * (i + 0.5);
    const x = Math.sin(t),
      z = Math.cos(t);
    const build = (lo: number, hi: number) => {
      a.grid(
        6,
        9,
        (u, v) => {
          const theta = t + arc * u,
            y = lo + (hi - lo) * v;
          const r = radius(y);
          return [
            r * Math.sin(theta),
            y,
            r * Math.cos(theta),
            tone,
            0.897 + 0.089 * Math.sin(v * pi) + 0.051 * Math.sin(pi * u),
          ];
        },
        false,
        swatch('limewash', i)
      );
    };
    build(foot, belt);
    build(belt, h);
    const side = (radius(mid) + top) / 2 + 0.024;
    const colour = tint(wood, 0.781 + 0.337 * r());
    a.plank(colour, x * side, (mid + h) * 0.5, z * side, 0.121, (h - mid) / Math.cos(tilt), 0.135, [tilt, t, 0]);
    const y = h - 0.83;
    const pin = radius(y) + 0.059,
      lip = ledge - 0.095;
    const reach = lip - pin,
      rise = h - 0.144 - y,
      at = (lip + pin) * 0.5;
    a.plank(timber, x * at, y + rise * 0.5, z * at, 0.108, Math.hypot(reach, rise) + 0.07, 0.13, [
      Math.atan2(reach, rise),
      t,
      0,
    ]);
    a.plank(colour, x * lip, h - 0.155, z * lip, 0.163, 0.159, 0.248, t);
    for (const [level, depth] of [
      [y - 0.06, pin + 0.037],
      [h - 0.197, lip + 0.131],
      [belt + 0.019, radius(belt) + 0.129],
    ]) {
      a.cyl('#47352a', x * depth, level, z * depth, 0.044, 0.044, 0.021, 8, [pi / 2, t, 0]);
      a.cyl('#907755', x * (depth + 0.013), level, z * (depth + 0.013), 0.025, 0.025, 0.019, 6, [pi / 2, t, 0]);
    }
  }
  const middle = radius(belt);
  a.ring(wood, 0, belt, 0, middle + 0.097, 0.162, 36);
  for (const dy of [-0.069, 0.069]) a.ring(dark, 0, belt + dy, 0, middle + 0.121, 0.027, 36);
  a.ring(dark, 0, h - 0.049, 0, ledge, 0.211, 36);
  a.ring(split, 0, h - 0.118, 0, ledge + 0.019, 0.033, 36);
  a.ring(timber, 0, h - 0.182, 0, ledge - 0.053, 0.071, 36);

  // The wind shaft runs through an oak bearing block strapped in iron.
  const z = radius(axle);
  a.plank(wood, 0, axle, z, 0.86, 0.614, 0.331);
  for (const i of [-1, 1]) {
    a.plank(dark, 0.337 * i, axle, z + 0.169, 0.076, 0.607, 0.041);
    for (const j of [-1, 1])
      a.cyl('#9e8154', 0.337 * i, axle + 0.207 * j, z + 0.197, 0.027, 0.032, 0.036, 6, [pi / 2, 0, 0]);
  }
  for (const [d, b] of [
    [0.196, 0.295],
    [0.243, 0.267],
  ]) {
    a.cyl('#392e28', 0, axle, z + d, b, b + 0.021, 0.067, 24, [pi / 2, 0, 0]);
  }
}

export function millCap(a: Art, y: number, s: number, colors: string[]) {
  const r = seeded(621);
  // Stagger and slightly flare the lower edges of the slate courses.
  for (let j = 0; j < 6; j++) {
    const outside = 2.032 - j * 0.313,
      inside = outside - 0.455,
      base = y + j * 0.311 * s;
    const count = 31 - j * 4;
    a.cyl(
      '#42382f',
      0,
      base + 0.147 * s,
      0,
      Math.max(0.035, inside - 0.022) * s,
      (outside - 0.035) * s,
      0.358 * s,
      count
    );
    for (let i = 0; i < count; i++) {
      const t = ((i + j * 0.51) * tau) / count,
        u = t + tau / count;
      const color = tint(colors[(i + 3 * j) % colors.length], 0.838 + r() * 0.27);
      roundTile(a, color, t, u - t, base, outside, j, s, r() * 0.013);
    }
  }
  const h = y + 1.894 * s;
  const iron = '#383732',
    copper = '#815636',
    green = '#445b4e';
  a.cyl(green, 0, h, 0, 0.121 * s, 0.447 * s, 0.296 * s, 14);
  a.ring(copper, 0, h + 0.134 * s, 0, 0.149 * s, 0.041 * s, 14);
  a.cyl(iron, 0, h + 0.594 * s, 0, 0.019 * s, 0.041 * s, 1.013 * s, 10);
  // Iron wind vane with a pierced tail and fixed compass arms below.
  const y0 = h + 0.807 * s;
  const blade = (x: number, d: number, z = 0): [number, number, number] => [x * s, y0 + d * s, z * s];
  a.beam(iron, blade(-0.784, 0), blade(0.671, 0), 0.047 * s, 0.047 * s);
  for (const d of [-1, 1]) {
    a.tri(blade(-0.868, 0), blade(-0.537, d * 0.138), blade(-0.606, 0), copper, iron, green);
    a.quad(green, blade(0.238, 0), blade(0.471, d * 0.172), blade(0.794, d * 0.172), blade(0.629, 0));
    for (let i = 0; i < 3; i++)
      a.beam(
        copper,
        blade(0.263 + i * 0.165, 0, 0.014 * d),
        blade(0.467 + i * 0.158, 0.172 * d, 0.014 * d),
        0.019 * s,
        0.018 * s
      );
    a.beam(copper, blade(0.468, d * 0.174), blade(0.784, d * 0.174), 0.026 * s, 0.015 * s);
    a.beam(iron, blade(0.353 * d, -0.452), blade(0.0, -0.452, 0.36 * d), 0.016 * s, 0.016 * s);
    a.beam(iron, blade(0.353 * d, -0.452), blade(0.0, -0.452, -0.36 * d), 0.016 * s, 0.016 * s);
  }
  for (let j = 0; j < 4; j++) {
    const x = Math.sin(j * pi * 0.5),
      z = Math.cos(j * pi * 0.5);
    a.beam(iron, blade(0, -0.452), blade(x * 0.477, -0.452, z * 0.477), 0.028 * s, 0.031 * s);
    a.cyl(copper, x * 0.477 * s, y0 - 0.414 * s, z * 0.477 * s, 0.003 * s, 0.042 * s, 0.138 * s, 5);
  }
  for (const u of [0.36, 0.701, 0.914]) a.ring(copper, 0, h + s * u, 0, 0.061 * s, 0.062 * s, 12);
  a.cyl(green, 0, h + 1.101 * s, 0, 0.002 * s, 0.067 * s, 0.197 * s, 6);
}
