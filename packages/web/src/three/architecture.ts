import { lattice, shutterBoards, vent, gutter, catchment } from './fittings';
import { swatch } from './paint';
import { drape, fanlight, pennantMoon } from './joinery';
import { stroke, type Knot } from './sculpt';
import { tile, ridge } from './roofing';

import { blossom } from './growing';
import * as T from 'three';
import {
  Art,
  joinFacade,
  contact,
  dark,
  gold,
  group,
  linen,
  pi,
  pick,
  seeded,
  split,
  tau,
  timber,
  tint,
  windowLight,
  wood,
  type Vec,
} from './art';
import { blooms, loaf } from './props';
export const reds = ['#884232', '#8f5138', '#843e2d', '#a1593d', '#934932', '#734533'];
export const blues = ['#39424b', '#444d52', '#47555f', '#3c4449', '#4c555e', '#43505a'];
export const honey = ['#79583f', '#82664a', '#907050', '#876744', '#9c754f', '#785b45'];
export const cream = '#cfb896',
  plaster = '#dcc6a1',
  log = '#493428';
export type Rng = () => number;

/** A tiled roof with a raised ridge, rafters and painted gable overhang. */
export function roof(
  root: T.Group,
  w: number,
  d: number,
  y: number,
  h: number,
  palette: string[],
  r: Rng,
  across = false,
  wall = plaster,
  trim = wood,
  porch = false
) {
  const g = group(root, 0, y, 0, across ? pi / 2 : 0),
    a = new Art(),
    e = w * 0.5 + 0.38,
    run = d + 0.86,
    rise = (h * e) / (w * 0.5);
  const angle = Math.atan2(rise, e),
    len = Math.hypot(e, rise);
  const rain = new Art();
  const rows = Math.ceil(len / 0.362),
    tiles = Math.max(5, Math.round(run / 0.393));
  a.plank(dark, 0, -0.065, 0, w + 0.22, 0.13, d + 0.2);
  for (const sign of [-1, 1]) {
    const z = sign * d * 0.5;
    a.tri([-w * 0.5, 0, z], [w * 0.5, 0, z], [0, h, z], wall);
    a.plank(trim, 0, h / 2, z, 0.145, h, 0.168);
    if (w > 3.31 && h > 1.812) vent(a, h * 0.678, z + sign * 0.081, sign);
    for (const u of [-1, 1]) {
      a.beam(trim, [0, 0.03, z], [u * w * 0.25, h * 0.46, z], 0.116, 0.132);
      if (w > 4) a.plank(trim, u * w * 0.25, h * 0.22, z, 0.096, h * 0.48, 0.159);
      a.beam(dark, [0, h, sign * (run / 2 - 0.06)], [u * e, h - rise, sign * (run / 2 - 0.06)], 0.21, 0.184);
      a.beam(
        trim,
        [0, h + 0.08, sign * (run / 2 + 0.015)],
        [u * (e + 0.023), h - rise + 0.062, sign * (run / 2 + 0.015)],
        0.13,
        0.207
      );
      a.beam(
        '#906744',
        [0, h + 0.12, sign * (run / 2 + 0.116)],
        [u * e, h - rise + 0.088, sign * (run / 2 + 0.116)],
        0.04,
        0.042
      );
    }
    // The balcony breaks through the lower roof. Interrupt the eaves
    // here too, or the timbers and the last tiles cross its double doors.
    const notch = porch && sign < 0 ? 1.009 : 0;
    const edge = e - 0.098;
    for (const end of notch ? [-1, 1] : [0]) {
      const n = notch ? run * 0.5 - notch : run,
        cz = end * (run * 0.25 + notch * 0.5);
      if (w > 2.66 && n > 0.481) gutter(rain, sign, e + 0.146, h - rise - 0.037, cz, n);
      a.plank(dark, sign * (e - 0.065), h - rise - 0.016, cz, 0.21, 0.26, n);
      a.plank(trim, sign * e, h - rise + 0.02, cz, 0.16, 0.179, n + 0.03);
      a.plank(dark, sign * e * 0.5, h - rise * 0.5 + 0.008, cz, len + 0.08, 0.154, n, [0, 0, -sign * angle]);
    }
    if (notch)
      a.plank(
        dark,
        sign * edge * 0.5,
        h - edge * Math.tan(angle) * 0.5,
        0,
        edge / Math.cos(angle),
        0.158,
        notch * 2,
        [0, 0, -sign * angle]
      );
    for (let row = 0; row < rows; row++) {
      const t = (row + 0.5) / rows,
        dx = t * e,
        dy = h - rise * t,
        sh = (row % 2) * 0.5;
      for (let j = 0; j < tiles + sh; j++) {
        const left = Math.max(0, j - sh),
          right = Math.min(tiles, j + 1 - sh),
          k = run / tiles;
        const c = pick(palette, r);
        const variation = r();
        const first = k * (left - tiles * 0.5),
          last = k * (right - tiles * 0.5);
        const corners = [first];
        if (notch && row >= rows - 2) for (const u of [-notch, notch]) if (first < u && last > u) corners.push(u);
        corners.push(last);
        for (let m = 1; m < corners.length; m++) {
          const lo = corners[m - 1],
            hi = corners[m],
            mid = (hi + lo) * 0.5;
          if (hi - lo < 0.004) continue;
          tile(
            a,
            tint(c, 1.037 - (0.071 * row) / rows),
            dx + 0.057,
            dy + 0.119 + variation * 0.019,
            mid,
            sign,
            angle,
            Math.max(0.002, hi - lo - 0.006),
            len / rows + 0.129,
            variation,
            left === 0 || right === tiles,
            Math.abs(mid) < notch ? e + 0.01 : Infinity
          );
        }
      }
    }
    for (let j = 0; j < tiles; j += 2) {
      const z = run * ((j + 0.5) / tiles - 0.5);
      if (notch && Math.abs(z) < notch + 0.05) continue;
      a.plank(trim, sign * (e - 0.164), h - rise - 0.086, z, 0.386, 0.163, 0.159);
      a.box('#704831', sign * (e + 0.015), h - rise - 0.112, z, 0.064, 0.125, 0.136);
      a.box('#40332b', sign * (e + 0.044), h - rise - 0.094, z, 0.031, 0.054, 0.053);
    }
  }
  if (w > 2.66) {
    rain.mesh(g);
    const drain = new Art();
    catchment(drain, 1, e + 0.146, y + h - rise - 0.037, -run * 0.5);
    drain.mesh(g).position.y = -y;
    // Rise is in the roof frame, the outlet height is measured from
    // the foundation. Apply the offset to the outlet only.
  }
  ridge(a, h, run, tiles, palette[1], r);
  a.mesh(g).name = 'shingles';
}
export function walls(g: T.Group, w: number, h: number, d: number, r: Rng, second: boolean, color = plaster) {
  const b = new Art();
  b.box('#60594e', 0, 0.182, 0, w + 0.16, 0.64, d + 0.17);
  b.surface('limewash', color, 0, h * 0.5 + 0.189, 0, w, h - 0.378, d);
  for (let y of [0.52, h - 0.092, ...(second ? [2.58] : [])]) {
    b.plank(dark, 0, y - 0.045, 0, w + 0.17, 0.18, d + 0.21);
    b.plank(wood, 0, y + 0.041, 0, w + 0.22, 0.13, d + 0.22);
  }
  for (let u of [-1, 1])
    for (let v of [-1, 1]) {
      b.plank(timber, u * (w / 2 - 0.021), h / 2, v * (d / 2 - 0.014), 0.206, h, 0.21);
      for (let yy of second ? [2.49, h] : [h]) {
        let x = u * (w / 2 - 0.02),
          z = v * (d / 2 - 0.025);
        b.beam(log, [x, yy - 0.79, z], [x - u * 0.79, yy - 0.05, z], 0.153, 0.162);
        b.beam(timber, [x, yy - 0.79, z], [x, yy - 0.06, z - v * 0.8], 0.145, 0.16);
      }
    }
  for (let side of [-1, 1]) {
    for (let n = 0; n < Math.floor(w / 0.55); n++)
      b.surface(
        'stone',
        tint('#847d6e', 0.8 + r() * 0.4),
        ((n + 0.5) / Math.floor(w / 0.55) - 0.5) * w,
        0.279,
        side * d * 0.5,
        w / Math.floor(w / 0.55) - 0.025,
        0.31 + r() * 0.07,
        0.226
      );
    for (let i of [-1, 1]) b.plank(wood, i * w * 0.201, h / 2, (side * d) / 2, 0.146, h, 0.146);
    for (let i = 0; i < Math.floor(d / 0.63); i++)
      b.surface(
        'stone',
        tint('#918778', 0.8 + r() * 0.46),
        (side * w) / 2,
        0.25,
        ((i + 0.5) / Math.floor(d / 0.63) - 0.5) * d,
        0.203,
        0.43,
        d / Math.floor(d / 0.63) - 0.025
      );
    b.plank(wood, (side * w) / 2, h / 2, 0, 0.13, h, 0.145);
  }
  b.mesh(g);
  contact(g, 0, 0.046, 0, w * 1.85, d * 1.82, 0.76);
}
export function pane(
  root: T.Group,
  x: number,
  y: number,
  z: number,
  turn: number,
  r: Rng,
  shutters = true,
  flowers = true,
  shutter = '#37716c',
  scale = 1
) {
  const g = group(root, x, y, z, turn);
  g.scale.setScalar(scale);
  const a = new Art();
  a.box('#473027', 0, 0, 0.046, 1.07, 1.18, 0.138);
  a.box('#242d2b', 0, 0.02, 0.122, 0.89, 0.99, 0.04);
  const light = new Art();
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      a.surface('glass', j > 0 ? '#637575' : '#39434b', i * 0.207, j * 0.228 + 0.012, 0.15, 0.36, 0.396, 0.018);
      light.box(linen, i * 0.207, j * 0.228 + 0.012, 0.164, 0.354, 0.39, 0.016);
      lattice(a, i * 0.207, j * 0.228 + 0.012);
    }
  light.mesh(g, windowLight, false, false);
  if (flowers || shutters) for (const j of [-1, 1]) drape(a, j);
  for (const side of [-1, 1]) {
    a.plank('#614331', 0.466 * side, 0.021, 0.136, 0.089, 1.109, 0.069);
    a.box('#8a6b52', 0.428 * side, 0.012, 0.172, 0.024, 0.991, 0.021);
    a.plank('#684a34', 0, 0.503 * side + 0.017, 0.149, 0.947, 0.069, 0.048);
    a.box('#5a5247', side * 0.467, 0.599, 0.179, 0.074, 0.074, 0.026, [0, 0, pi / 4]);
  }
  a.plank('#715235', 0, 0, 0.176, 0.071, 1.04, 0.074);
  a.plank('#715235', 0, 0.01, 0.177, 0.905, 0.071, 0.072);
  a.plank(dark, 0, -0.574, 0.129, 1.23, 0.14, 0.303);
  a.plank(timber, 0, 0.599, 0.066, 1.21, 0.128, 0.215);
  if (shutters)
    for (const u of [-1, 1]) {
      const gap = 0.054 + 0.089 * (1 + Math.sin(x * 3.7 + y + z * u + u));
      shutterBoards(a, u, shutter, gap);
    }
  if (flowers && Math.abs(Math.cos(x * 11 + z * 4.23 + y * 2)) > 0.474) {
    a.plank(wood, 0, -0.54, 0.307, 1.219, 0.23, 0.335);
    a.plank(split, 0, -0.478, 0.307, 1.27, 0.077, 0.37);
    for (const side of [-1, 1]) {
      a.box('#42443a', side * 0.479, -0.563, 0.477, 0.054, 0.179, 0.05);
      for (const y of [-0.513, -0.609]) a.orb('#f9ba5a', side * 0.479, y, 0.501, 0.039, 0.039, 0.018);
      a.beam('#71462b', [side * 0.443, -0.644, 0.368], [side * 0.443, -0.798, 0.063], 0.074);
    }
    blooms(a, 0, -0.4, 0.31, 0.877, r);
  }
  a.mesh(g);
}
export function door(g: T.Group, x: number, z: number, rot: number, r: Rng, color: string, glass = '#846345') {
  const b = group(g, x, 0, z, rot),
    a = new Art();
  a.box('#492f25', 0, 1.06, 0.079, 1.44, 2.14, 0.218);
  for (let i = 0; i < 6; i++)
    a.plank(tint(color, 0.91 + r() * 0.16), (i - 2.5) * 0.191, 1.017, 0.193, 0.178, 1.98, 0.055);
  for (const k of [-1, 1]) {
    a.plank(timber, k * 0.675, 1.07, 0.201, 0.176, 2.2, 0.185);
    a.box('#483731', -0.377, 0.904 + k * 0.585, 0.243, 0.388, 0.071, 0.054);
    for (let j = 0; j < 3; j++) a.box('#95846f', -0.52 + j * 0.122, 0.904 + k * 0.585, 0.276, 0.036, 0.038, 0.016);
    a.box('#533329', k * 0.676, 0.338, 0.238, 0.198, 0.346, 0.182);
    a.box('#86664a', k * 0.676, 0.509, 0.231, 0.214, 0.045, 0.192);
    a.box('#805e42', k * 0.674, 1.925, 0.216, 0.211, 0.112, 0.264);
  }
  a.plank(wood, 0, 2.129, 0.203, 1.616, 0.213, 0.313);
  fanlight(a, glass);
  a.box('#49362e', 0.39, 0.867, 0.238, 0.131, 0.286, 0.041, [0, 0, 0]);
  a.box(gold, 0.39, 0.775, 0.267, 0.062, 0.063, 0.023, [0, 0, 0.785]);
  a.cyl('#463d32', 0.39, 0.958, 0.28, 0.047, 0.052, 0.041, 10, [pi / 2, 0, 0]);
  stroke(
    a,
    '#8d6d48',
    [
      [0.39, 0.958, 0.288, 0.028],
      [0.39, 0.958, 0.346, 0.027],
      [0.369, 0.956, 0.358, 0.026],
      [0.261, 0.948, 0.358, 0.024],
      [0.243, 0.96, 0.347, 0.022],
    ],
    9,
    2,
    [0, 1, 0]
  );
  a.box('#3c2725', 0.39, 0.777, 0.282, 0.012, 0.039, 0.009);
  a.plank('#4f3727', 0, 0.279, 0.235, 1.056, 0.121, 0.046);
  for (let k = -2; k <= 2; k++) a.orb('#897053', k * 0.213, 0.285, 0.261, 0.035, 0.035, 0.018);
  a.box('#745539', 0, 2.049, 0.359, 1.566, 0.041, 0.025);
  for (const s of [-1, 1]) a.box('#917552', s * 0.659, 2.138, 0.357, 0.084, 0.084, 0.026, [0, 0, pi / 4]);
  a.surface('stone', '#817668', 0, 0.09, 0.331, 1.72, 0.178, 0.679);
  a.surface('stone', '#968774', 0, 0.013, 0.669, 1.96, 0.114, 0.462);
  a.mesh(b);
}
/** Stagger the courses over a recessed mortar core. A stone crown
 * around an actual throat leaves room for smoke, including from above. */
export function flue(g: T.Group, x: number, z: number, h: number, s = 0.71) {
  const a = new Art(),
    r = seeded(122 + Math.floor(477 * x - 262 * z));
  const steps = 15,
    depth = 0.17;
  a.box('#62554b', x, h - depth * steps * 0.5 - 0.126, z, s, depth * steps, s);
  for (let j = 0; j < steps; j++) {
    const count = j % 2 ? 4 : 3;
    const y = h - 0.19 - depth * j;
    for (const sign of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const k = Math.max(0, i - (j % 2) * 0.5);
        const len = (Math.min(1, 3 - k, i === 0 && j % 2 ? 0.5 : 1) * s) / 3;
        const c = (k / 3 - 0.5) * s + len * 0.5;
        const offset = sign * (s * 0.5 + 0.009);
        const tinting = (0.67 + 0.502 * r()) * (j === 0 ? 0.651 : j === 1 ? 0.794 : 1);
        const clay = tint(r() > 0.62 ? '#7d4633' : '#92513e', tinting);
        a.surface('stone', clay, x + c, y, z + offset, len - 0.011, depth - 0.01, 0.061);
        a.surface('stone', clay, x + offset, y, z + c, 0.063, depth - 0.014, len - 0.011);
      }
    }
  }
  a.surface('stone', '#54493d', x, h - 0.111, z, s + 0.127, 0.139, s + 0.127);
  a.surface('stone', '#807062', x, h - 0.04, z, s + 0.194, 0.099, s + 0.194);
  a.box('#181715', x, h + 0.019, z, s * 0.88, 0.021, s * 0.88);
  for (let j = 0; j < 4; j++) {
    const angle = (j * pi) / 2,
      d = s * 0.5 - 0.041;
    for (const v of [-1, 1]) {
      const k = v * s * 0.229 - s * 0.103;
      a.surface(
        'stone',
        tint('#796658', 0.91 + r() * 0.189),
        x + d * Math.sin(angle) + k * Math.cos(angle),
        h + 0.093,
        z + d * Math.cos(angle) - k * Math.sin(angle),
        0.448 * s,
        0.169,
        0.173,
        angle
      );
    }
  }
  a.mesh(g);
}
export function awning(b: Art, x: number, y: number, z: number, w: number, d: number, c: string) {
  const pieces = Math.ceil(w / 0.465);
  for (let i = 0; i < pieces; i++) {
    const co = i === 0 || i === pieces - 1 ? c : '#baa488';
    const point = (u: number, p: number): Vec => [
      x + w * ((i + u) / pieces - 0.5),
      y - 0.328 * p - 0.057 * Math.sin(p * pi) + 0.011 * Math.sin(u * 7) * p,
      z + d * p,
    ];
    const hem = (u: number, p: number): Vec => {
      const [x0, y0, z0] = point(u, 1);
      return [x0, y0 - p * (0.156 + 0.017 * Math.sin(i * 2.128 + u * 1.342)), z0 + 0.036 * p];
    };
    for (let j = 0; j < 5; j++) {
      const u0 = j * 0.2,
        u1 = (j + 1) * 0.2;
      for (let k = 0; k < 4; k++) {
        const p = k * 0.25,
          q = p + 0.25;
        b.cloth(co, point(u0, p), point(u0, q), point(u1, q), point(u1, p), u0, u1, p, q);
      }
      b.quad(tint(co, 0.872), hem(u0, 0), hem(u0, 0.865), hem(u1, 0.865), hem(u1, 0));
      b.quad(c, hem(u0, 0.865), hem(u0, 1), hem(u1, 1), hem(u1, 0.865));
    }
  }
  b.beam(
    dark,
    [x - w / 2 - 0.057, y - 0.365, z + d - 0.053],
    [x + w / 2 + 0.057, y - 0.365, z + d - 0.053],
    0.038,
    0.037,
    8
  );
  for (const j of [-1, 1]) {
    const px = x + j * (w * 0.5 - 0.117);
    b.beam(timber, [px, y - 0.727, z], [px, y - 0.362, z + d - 0.049], 0.068);
    b.beam('#474237', [px, y + 0.11, z], [px, y - 0.301, z + d], 0.016, 0.016, 6);
  }
}

export function sign(b: Art, x: number, y: number, z: number, kind: string) {
  const iron = '#353230',
    bronze = '#977347';
  b.plank(timber, x, y + 0.798, z - 0.492, 0.102, 0.096, 1.257);
  b.beam(iron, [x, y + 0.317, z - 1.047], [x, y + 0.751, z - 0.307], 0.064, 0.033);
  b.plank(timber, x, y + 0.798, z, 0.964, 0.079, 0.098);
  // Two forged eyes on the rail carry the sign on short links.
  for (const j of [-1, 1]) {
    const u = x + 0.334 * j;
    b.box(iron, u, y + 0.802, z, 0.069, 0.115, 0.135);
    for (let k = 0; k < 4; k++) {
      const loop: Knot[] = [];
      for (let i = 0; i <= 10; i++) {
        const angle = (tau * i) / 10;
        loop.push([
          u + (k % 2 ? 0.033 : 0) * Math.sin(angle),
          y + 0.695 - 0.078 * k + 0.062 * Math.cos(angle),
          z + (k % 2 ? 0 : 0.033) * Math.sin(angle),
          0.0103,
        ]);
      }
      stroke(b, iron, loop, 5, 1);
    }
  }
  // Overlapping boards, clipped at the corners with a tapered tail.
  const paint = kind === 'bakery' ? '#633729' : kind === 'healer' ? '#435345' : '#2b4243';
  for (let j = 0; j < 5; j++) {
    const w = j === 0 ? 0.899 : j === 4 ? 0.792 : 1.059;
    b.plank(dark, x, y + 0.338 - j * 0.169, z, w, 0.172, 0.17);
    b.plank(tint(paint, j % 2 ? 0.89 : 1.09), x, y + 0.338 - j * 0.169, z + 0.088, w - 0.028, 0.157, 0.041);
  }
  for (const s of [-1, 1]) {
    b.box(iron, x + 0.423 * s, y + 0.026, z + 0.103, 0.067, 0.678, 0.042);
    b.box(bronze, x + 0.423 * s, y + 0.251, z + 0.138, 0.036, 0.039, 0.032);
    b.box(bronze, x + 0.423 * s, y - 0.192, z + 0.138, 0.036, 0.039, 0.032);
    b.plank(bronze, x, y + s * 0.371, z + 0.113, 0.737, 0.019, 0.017);
  }
  if (kind === 'bakery') {
    loaf(b, x, y - 0.012, z + 0.119, 1.053, 0.071);
    for (const v of [-1, 1]) {
      b.beam(bronze, [x - 0.183, y + v * 0.169, z + 0.124], [x + 0.183, y + v * 0.169, z + 0.124], 0.011);
    }
  } else if (kind === 'inn') pennantMoon(b, x, y, z + 0.132);
}
export function ivy(a: Art, x: number, y: number, z: number, r: Rng, h = 2) {
  for (let k = 0; k < 4; k++) {
    const len = h * r() + 0.45;
    for (let j = 0; j < len; j += 0.16) {
      const u = x + k * 0.206 + Math.sin(j * 5) * 0.083;
      const shade = pick(['#32683c', '#759637', '#4b863f'], r);
      const angle = (k + j) * 3.27;
      const len = 0.209 + r() * 0.07,
        turn = r() * pi;
      const from: Vec = [u, y - j, z + 0.098];
      if (j > 0)
        a.beam(
          '#547536',
          from,
          [x + k * 0.206 + Math.sin((j - 0.16) * 5) * 0.083, y - j + 0.162, z + 0.098],
          0.013,
          0.011,
          5
        );
      for (const side of [-1, 1]) {
        a.grid(
          6,
          5,
          (s, v) => {
            const w = s - 0.5,
              e = Math.sin(pi * v) ** 0.629,
              width = w * 0.243 * e;
            const d = len * (v - 0.056 * e);
            return [
              u + d * side * (0.33 + 0.24 * Math.cos(angle)) + width,
              y - j - d * 0.705 + width * side * 0.666 + 0.078 * e * Math.cos(6 * s),
              z + 0.103 + d * 0.218 + e * (0.065 - 0.055 * Math.abs(w)) + 0.013 * Math.sin(turn * 3 + s * 5),
              shade,
              0.661 + 0.472 * v + 0.188 * s + (s === 0.5 ? 0.146 : 0),
            ];
          },
          false
        );
      }
      if (r() < 0.24) blossom(a, [u, y - j + 0.038, z + 0.176], '#ff87ac', 0.106, angle);
    }
  }
}

/** A reefable common sail. The leading board is fixed to the stock and
 * the canvas bows between the open lattice on the trailing edge. */
export function sails(blades: T.Group, b: Art) {
  blades.userData.moving = true;
  const iron = '#393632',
    brass = '#926031',
    oak = '#613d27',
    ash = '#876246';
  const rot: Vec = [pi / 2, 0, 0];
  const r = seeded(477);
  for (let j = 0; j < 4; j++) {
    const part = group(blades);
    part.rotation.z = (j * pi) / 2;
    b.plank(oak, 0, 1.789, 0, 0.167, 3.577, 0.155);
    b.plank('#785237', 0, 2.024, 0.071, 0.117, 3.023, 0.046);
    b.plank('#4b3a29', -0.17, 2.188, 0.035, 0.179, 2.704, 0.041, [0, -0.201, 0]);
    b.plank('#503325', -0.256, 2.184, 0.052, 0.034, 2.75, 0.047);
    for (const x of [0.298, 0.561, 0.836]) {
      b.plank(ash, x, 2.212, -x * 0.122 - 0.025, 0.036, 2.613, 0.037);
    }
    const steps = 11,
      low = 0.937,
      pitch = 0.231;
    const end = low + pitch * steps;
    for (let i = 0; i <= steps; i++) {
      const y = low + i * pitch;
      b.beam(i % 2 ? ash : '#795135', [-0.19, y, 0], [0.887, y, -0.117], 0.038, 0.036);
      for (const x of [-0.22, 0, 0.84]) {
        b.cyl(iron, x, y, x < 0 ? 0.047 : x === 0 ? 0.094 : -0.074, 0.014, 0.017, 0.016, 6, rot);
      }
      if (i % 3 === 0) {
        b.beam('#ac8e61', [0.805, y - 0.026, -0.131], [0.86, y + 0.038, -0.063], 0.007, 0.007, 5);
        b.beam('#705332', [0.815, y + 0.042, -0.134], [0.864, y - 0.029, -0.071], 0.006, 0.006, 5);
      }
    }
    // The bottom sail is tied back one bay to reveal the hemlines,
    // tensioning ropes and bare battens. The leading and trailing seams
    // follow the cloth all the way through the turn.
    const base = low + pitch;
    const turn = (u: number, v: number): Vec => {
      const y = base + v * (end - base);
      const pull = Math.sin(pi * v * 10);
      const sag = Math.sin(u * pi) * (0.031 + 0.029 * pull * pull);
      return [
        0.08 + 0.729 * u,
        y + 0.014 * Math.sin(pi * u) * Math.cos(pi * v),
        0.032 - u * 0.105 + sag + 0.009 * Math.sin(21 * u + 8 * v),
      ];
    };
    const cloth = tint('#e4d6af', 0.849 + 0.134 * r());
    b.grid(
      12,
      40,
      (u, v) => {
        const seam = Math.pow(Math.max(0, Math.cos(tau * v * 10)), 5);
        const stain = 0.424 * Math.exp(-11 * v) + 0.147 * Math.sin(u * 24 + v * 1.04);
        return [...turn(u, v), cloth, 1.111 - 0.179 * seam - 0.304 * stain];
      },
      false,
      swatch('canvas', j)
    );
    for (const u of [0.018, 0.617, 0.968]) {
      const hem: Knot[] = [];
      for (let i = 0; i <= 40; i++) {
        const [x, y, z] = turn(u, i / 40);
        hem.push([x, y, z + 0.004, u === 0.617 ? 0.0045 : 0.008]);
      }
      stroke(b, u === 0.617 ? '#bba781' : '#aa8157', hem, 4, 1);
    }
    for (const y of [base, end]) {
      b.beam(ash, [0.048, y, 0.065], [0.868, y, -0.043], 0.026, 0.021);
    }
    const cord: Knot[] = [];
    for (let k = 0; k < 30; k++) {
      const d = k / 29;
      cord.push([
        0.071 + d * 0.735,
        base + 0.009 * Math.sin(d * pi),
        0.007 - 0.094 * d,
        0.029 + 0.009 * Math.cos(15 * d),
      ]);
    }
    stroke(b, '#b4a586', cord, 8, 1);
    for (const d of [0.13, 0.193, 0.538, 0.843]) {
      b.beam(
        '#826343',
        [0.071 + d * 0.735, base - 0.044, 0.029 - 0.094 * d],
        [0.086 + d * 0.735, base + 0.051, 0.047 - 0.094 * d],
        0.011,
        0.01,
        6
      );
    }
    b.beam('#6d583c', [0.841, base - 0.018, -0.091], [0.068, 0.626, 0.052], 0.011, 0.009, 6);
    for (const y of [0.392, 0.478, 0.842, 3.528]) {
      b.box(iron, 0, y, 0.008, 0.189, 0.053, 0.197);
      b.cyl(brass, 0, y, 0.114, 0.021, 0.023, 0.02, 6, rot);
    }
    b.mesh(part);
  }
  for (const [h, r1, r2, d, c, n] of [
    [0.036, 0.352, 0.36, 0.299, oak, 8],
    [0.19, 0.331, 0.362, 0.052, iron, 8],
    [0.232, 0.298, 0.314, 0.071, '#704b2f', 12],
    [0.287, 0.261, 0.281, 0.058, iron, 16],
    [0.334, 0.126, 0.158, 0.052, brass, 12],
    [0.399, 0.091, 0.097, 0.091, iron, 6],
  ] as const)
    b.cyl(c, 0, 0, h, r1, r2, d, n, rot);
  for (let j = 0; j < 8; j++) {
    const t = (j * pi) / 4;
    b.cyl('#8e8272', Math.sin(t) * 0.212, Math.cos(t) * 0.212, 0.328, 0.026, 0.031, 0.039, 6, rot);
  }
  b.mesh(blades);
  joinFacade(blades);
}
