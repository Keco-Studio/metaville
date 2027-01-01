import * as T from 'three';
import {
  Art,
  contact,
  dark,
  gold,
  group,
  linen,
  mat,
  pick,
  pi,
  seeded,
  split,
  tau,
  timber,
  tint,
  windowLight,
  wood,
  type Vec,
} from './art.ts';
import { workshops } from './workshops.ts';
import { ground, local, sites } from './landmarks.ts';
import { VillageSet, barrel, blooms, crate, loaf, sack } from './set.ts';

const reds = ['#c74526', '#d45229', '#bd381e', '#e36531', '#d84d21', '#ad3925'];
const blues = ['#375d78', '#476c87', '#507897', '#33546e', '#436884', '#517e98'];
const honey = ['#ae5922', '#ca7427', '#e8973c', '#db812c', '#f0a443', '#ce762c'];
const cream = '#ffdda1',
  plaster = '#ffe7b4',
  log = '#76391d';
type Rng = () => number;

/** A tiled roof with a raised ridge, rafters and painted gable overhang. */
function roof(
  root: T.Group,
  w: number,
  d: number,
  y: number,
  h: number,
  palette: string[],
  r: Rng,
  across = false,
  wall = plaster,
  trim = wood
) {
  const g = group(root, 0, y, 0, across ? pi / 2 : 0),
    a = new Art(),
    e = w * 0.5 + 0.38,
    run = d + 0.86,
    rise = (h * e) / (w * 0.5);
  const angle = Math.atan2(rise, e),
    len = Math.hypot(e, rise);
  const rows = Math.ceil(len / 0.396),
    tiles = Math.max(5, Math.round(run / 0.427));
  a.box(dark, 0, -0.065, 0, w + 0.22, 0.13, d + 0.2);
  for (const sign of [-1, 1]) {
    const z = sign * d * 0.5;
    a.tri([-w * 0.5, 0, z], [w * 0.5, 0, z], [0, h, z], wall);
    a.box(trim, 0, h / 2, z, 0.145, h, 0.168);
    for (const u of [-1, 1]) {
      a.beam(trim, [0, 0.03, z], [u * w * 0.25, h * 0.46, z], 0.116, 0.132);
      if (w > 4) a.box(trim, u * w * 0.25, h * 0.22, z, 0.096, h * 0.48, 0.159);
      a.beam(dark, [0, h, sign * (run / 2 - 0.06)], [u * e, h - rise, sign * (run / 2 - 0.06)], 0.21, 0.184);
      a.beam(
        trim,
        [0, h + 0.08, sign * (run / 2 + 0.015)],
        [u * (e + 0.023), h - rise + 0.062, sign * (run / 2 + 0.015)],
        0.13,
        0.207
      );
      a.beam(
        '#e5aa60',
        [0, h + 0.12, sign * (run / 2 + 0.116)],
        [u * e, h - rise + 0.088, sign * (run / 2 + 0.116)],
        0.04,
        0.042
      );
    }
    a.box(dark, sign * (e - 0.065), h - rise - 0.016, 0, 0.21, 0.26, run);
    a.box(trim, sign * e, h - rise + 0.02, 0, 0.16, 0.179, run + 0.05);
    a.box(dark, (sign * e) / 2, h - rise / 2 + 0.008, 0, len + 0.08, 0.154, run, [0, 0, -sign * angle]);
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
        a.box(
          tint(c, 1.06 - (row / rows) * 0.091),
          sign * (dx + 0.084),
          dy + 0.155 + r() * 0.022,
          k * ((right + left - tiles) * 0.5),
          len / rows + 0.112,
          0.142,
          k * (right - left) + 0.001,
          [0, 0, -sign * (angle - 0.103)]
        );
      }
    }
  }
  for (let i = 0; i < tiles; i++)
    a.cyl(
      tint(palette[1], r() * 0.23 + 1.05),
      0,
      h + 0.19,
      run * ((i + 0.5) / tiles - 0.5),
      0.171,
      0.19,
      run / tiles + 0.01,
      8,
      [pi / 2, 0, 0]
    );
  for (const z of [-1, 1]) a.orb('#cc8b49', 0, h + 0.154, z * (run / 2 + 0.03), 0.21, 0.21, 0.19);
  a.mesh(g);
}
function walls(g: T.Group, w: number, h: number, d: number, r: Rng, second: boolean, color = plaster) {
  const b = new Art();
  b.box('#736151', 0, 0.182, 0, w + 0.16, 0.64, d + 0.17);
  b.box(color, 0, h * 0.5 + 0.189, 0, w, h - 0.378, d);
  for (let y of [0.52, h - 0.092, ...(second ? [2.58] : [])]) {
    b.box(dark, 0, y - 0.045, 0, w + 0.17, 0.18, d + 0.21);
    b.box(wood, 0, y + 0.041, 0, w + 0.22, 0.13, d + 0.22);
  }
  for (let u of [-1, 1])
    for (let v of [-1, 1]) {
      b.box(timber, u * (w / 2 - 0.021), h / 2, v * (d / 2 - 0.014), 0.206, h, 0.21);
      for (let yy of second ? [2.49, h] : [h]) {
        let x = u * (w / 2 - 0.02),
          z = v * (d / 2 - 0.025);
        b.beam(log, [x, yy - 0.79, z], [x - u * 0.79, yy - 0.05, z], 0.153, 0.162);
        b.beam(timber, [x, yy - 0.79, z], [x, yy - 0.06, z - v * 0.8], 0.145, 0.16);
      }
    }
  for (let side of [-1, 1]) {
    for (let n = 0; n < Math.floor(w / 0.55); n++)
      b.box(
        tint('#ab9273', 0.8 + r() * 0.4),
        ((n + 0.5) / Math.floor(w / 0.55) - 0.5) * w,
        0.279,
        side * d * 0.5,
        w / Math.floor(w / 0.55) - 0.025,
        0.31 + r() * 0.07,
        0.226
      );
    for (let i of [-1, 1]) b.box(wood, i * w * 0.201, h / 2, (side * d) / 2, 0.146, h, 0.146);
    for (let i = 0; i < Math.floor(d / 0.63); i++)
      b.box(
        tint('#998772', 0.8 + r() * 0.46),
        (side * w) / 2,
        0.25,
        ((i + 0.5) / Math.floor(d / 0.63) - 0.5) * d,
        0.203,
        0.43,
        d / Math.floor(d / 0.63) - 0.025
      );
    b.box(wood, (side * w) / 2, h / 2, 0, 0.13, h, 0.145);
  }
  b.mesh(g);
  contact(g, 0, 0.046, 0, w * 1.85, d * 1.82, 0.76);
}
function pane(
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
  a.box('#603322', 0, 0, 0.046, 1.07, 1.18, 0.138);
  a.box('#263437', 0, 0.02, 0.122, 0.89, 0.99, 0.04);
  const light = new Art();
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      a.box(j > 0 ? '#578387' : '#364557', i * 0.207, j * 0.228 + 0.012, 0.15, 0.36, 0.396, 0.018);
      light.box(linen, i * 0.207, j * 0.228 + 0.012, 0.164, 0.354, 0.39, 0.016);
      if (j > 0) a.box('#9ab7aa', i * 0.207, j * 0.228 + 0.16, 0.17, 0.357, 0.043, 0.022);
    }
  light.mesh(g, windowLight, false, false);
  a.box('#dfa064', 0, 0, 0.164, 0.071, 1.04, 0.074);
  a.box('#dfa064', 0, 0.01, 0.164, 0.905, 0.071, 0.072);
  a.box(dark, 0, -0.574, 0.129, 1.23, 0.14, 0.303);
  a.box(timber, 0, 0.599, 0.066, 1.21, 0.128, 0.215);
  if (shutters)
    for (const u of [-1, 1]) {
      a.box(shutter, u * 0.761, 0, 0.082, 0.406, 1.097, 0.085);
      for (let k of [-1, 1]) {
        a.box(tint(shutter, 1.4), u * 0.761, k * 0.366, 0.139, 0.414, 0.106, 0.051);
        a.box('#342f2a', u * 0.616, k * 0.324, 0.163, 0.133, 0.054, 0.034);
      }
      a.beam(tint(shutter, 0.79), [u * 0.592, 0.308, 0.151], [u * 0.923, -0.301, 0.151], 0.067, 0.038);
    }
  if (flowers) {
    a.box(wood, 0, -0.54, 0.307, 1.219, 0.23, 0.335);
    a.box(split, 0, -0.478, 0.307, 1.27, 0.077, 0.37);
    blooms(a, 0, -0.395, 0.308, 1.11, r);
  }
  a.mesh(g);
}
function door(g: T.Group, x: number, z: number, rot: number, r: Rng, color: string) {
  const b = group(g, x, 0, z, rot),
    a = new Art();
  a.box('#492f25', 0, 1.06, 0.079, 1.44, 2.14, 0.218);
  for (let i = 0; i < 6; i++)
    a.box(tint(color, 0.91 + r() * 0.16), (i - 2.5) * 0.191, 1.017, 0.193, 0.178, 1.98, 0.055);
  for (const k of [-1, 1]) {
    a.box(timber, k * 0.675, 1.07, 0.201, 0.176, 2.2, 0.185);
    a.box('#483731', -0.377, 0.904 + k * 0.585, 0.243, 0.388, 0.071, 0.054);
    a.box('#edb671', k * 0.674, 1.925, 0.216, 0.211, 0.112, 0.264);
  }
  a.box(wood, 0, 2.129, 0.203, 1.616, 0.213, 0.313);
  a.box(dark, 0, 1.541, 0.236, 0.683, 0.481, 0.081);
  a.box('#ffb947', 0, 1.54, 0.282, 0.56, 0.342, 0.05);
  for (let i = -1; i < 2; i++) a.box(wood, i * 0.159, 1.54, 0.305, 0.044, 0.371, 0.052);
  a.orb(gold, 0.39, 0.94, 0.269, 0.142);
  a.box('#a7906b', 0, 0.09, 0.331, 1.72, 0.178, 0.679);
  a.box('#cfb688', 0, 0.013, 0.669, 1.96, 0.114, 0.462);
  a.mesh(b);
}
function flue(v: VillageSet, g: T.Group, x: number, z: number, h: number, s = 0.71) {
  const a = new Art(),
    r = seeded(122);
  a.box('#844832', x, h - 1.37, z, s, 2.73, s);
  for (let row = 0; row < 9; row++)
    for (const u of [-1, 1]) {
      const y = h - row * 0.235 - 0.21;
      for (let j = 0; j < 2; j++) {
        const color = tint('#b76748', 0.7 + r() * 0.5);
        a.box(color, x + (j - 0.5) * s * 0.5, y, z + u * s * 0.5, s * 0.482, 0.203, 0.066);
        a.box(color, x + u * s * 0.5, y, z + (j - 0.5) * s * 0.5, 0.067, 0.21, s * 0.474);
      }
    }
  a.box(dark, x, h - 0.11, z, s + 0.129, 0.15, s + 0.129);
  a.box('#db9862', x, h + 0.031, z, s + 0.195, 0.189, s + 0.195);
  a.box('#362921', x, h + 0.127, z, s * 0.78, 0.022, s * 0.78);
  a.mesh(g);
  v.smoke(g, x, h + 0.2, z);
}
function awning(b: Art, x: number, y: number, z: number, w: number, d: number, c: string) {
  const count = Math.ceil(w / 0.39);
  for (let i = 0; i < count; i++) {
    const co = i % 2 ? '#fff2c6' : c,
      u = x + ((i + 0.5) / count - 0.5) * w;
    b.box(co, u, y - 0.15, z + d / 2, w / count, 0.069, Math.hypot(d, 0.32), [Math.atan(0.32 / d), 0, 0]);
    b.box(co, u, y - 0.394, z + d, w / count, 0.193, 0.078);
    b.orb(co, u, y - 0.487, z + d, w / count, 0.237, 0.081);
  }
  for (const j of [-1, 1])
    b.beam(timber, [x + j * (w * 0.5 - 0.12), y - 0.7, z], [x + j * (w * 0.5 - 0.12), y - 0.35, z + d], 0.081);
}
function sign(b: Art, x: number, y: number, z: number, kind: string) {
  b.box(timber, x, y + 0.798, z - 0.47, 0.124, 0.117, 1.13);
  b.beam(timber, [x, y + 0.35, z - 0.99], [x, y + 0.798, z - 0.31], 0.097);
  for (let j of [-1, 1]) b.ring('#523529', x + j * 0.219, y + 0.47, z, 0.019, 0.529, 5);
  const face: Vec = [pi / 2, 0, 0];
  b.cyl(dark, x, y, z, 0.526, 0.526, 0.14, 20, face);
  b.cyl('#ffc45a', x, y, z + 0.08, 0.474, 0.474, 0.038, 20, face);
  b.cyl('#234b48', x, y, z + 0.107, 0.419, 0.419, 0.036, 20, face);
  if (kind === 'bakery') loaf(b, x, y, z + 0.14, 1.28);
  else if (kind === 'inn') {
    b.cyl('#ffca61', x - 0.05, y, z + 0.143, 0.259, 0.259, 0.037, 14, face);
    b.cyl('#234b48', x + 0.038, y + 0.064, z + 0.161, 0.219, 0.219, 0.043, 14, face);
    b.lump(linen, x + 0.188, y + 0.052, z + 0.19, 0.1);
  }
}
function ivy(a: Art, x: number, y: number, z: number, r: Rng, h = 2) {
  for (let k = 0; k < 4; k++) {
    const len = h * r() + 0.45;
    for (let j = 0; j < len; j += 0.16) {
      const u = x + k * 0.206 + Math.sin(j * 5) * 0.083;
      a.lump(
        pick(['#51713a', '#84a544', '#668d36'], r),
        u,
        y - j,
        z + 0.07,
        0.241 + r() * 0.1,
        0.28,
        0.18,
        r() * pi,
        0
      );
      if (r() < 0.24) a.lump('#fb91b4', u, y - j, z + 0.165, 0.125, 0.145, 0.09, 0, 0);
    }
  }
}
function cottage(
  v: VillageSet,
  x: number,
  z: number,
  yaw: number,
  w: number,
  d: number,
  kind: 'inn' | 'bakery' | 'home',
  seed: number,
  palette: string[]
) {
  const inn = kind === 'inn',
    bake = kind === 'bakery',
    main = inn || bake;
  const r = seeded(seed),
    g = kind === 'home' ? group(v.root, x, ground(x, z), z, yaw) : v.place(kind, yaw);
  const h = inn ? 4.69 : bake ? 3.36 : 2.88,
    shutter = inn ? '#396060' : bake ? '#548b81' : '#446876';
  v.paths.rect(x, z, w + 0.31, d + 0.38, yaw);
  walls(g, w, h, d, r, inn, inn ? cream : plaster);
  roof(g, d, w, h, inn ? 2.05 : bake ? 2.06 : 1.8, palette, r, true);
  const a = new Art();
  for (const j of [-1, 1]) {
    for (const i of [-1, 1]) {
      if (!bake || i !== 1 || j !== 1)
        pane(g, j * w * 0.333, 1.551, (i * d) / 2, i === 1 ? 0 : pi, r, w > 4.52, true, shutter, 0.87);
      if (inn) pane(g, j * w * 0.33, 3.65, (i * d) / 2, i === 1 ? 0 : pi, r, true, true, shutter, 0.845);
      pane(g, (j * w) / 2, 1.57, i * d * 0.217, (j * pi) / 2, r, false, main, shutter, 0.82);
    }
    if (inn) pane(g, (j * w) / 2, 3.668, 0, (j * pi) / 2, r, true, true, shutter, 0.94);
  }
  if (inn) {
    const wing = group(g, 0, 0, d * 0.5 - 0.365);
    a.box(cream, 0, h - 0.155, d * 0.5 - 0.345, 2.08, 2.232, 1.57);
    for (let i of [-1, 1]) a.box(wood, i * 0.997, h - 0.122, d * 0.5 + 0.388, 0.154, 2.19, 0.178);
    roof(wing, 2.08, 1.46, h + 0.956, 1.22, palette, r);
    pane(g, 0, 4.812, d * 0.5 + 0.423, 0, r, false, true, '', 1);
    a.box(wood, 0, 3.14, d * 0.5 + 0.22, 2.894, 0.196, 0.76);
    for (let i = -5; i <= 5; i++) a.box(timber, i * 0.242, 3.418, d * 0.5 + 0.53, 0.092, 0.574, 0.095);
    a.box(wood, 0, 3.66, d * 0.5 + 0.53, 2.78, 0.102, 0.14);
    for (let i of [-1, 1]) {
      a.box(wood, i * 1.16, 1.56, d * 0.5 + 0.52, 0.178, 3.13, 0.174);
      a.box(dark, i * 1.16, 0.246, d * 0.5 + 0.52, 0.287, 0.569, 0.257);
    }
  } else if (bake) {
    const dorm = group(g, -0.48, 0, 1.202);
    a.box(plaster, -0.48, h + 0.44, 1.26, 1.56, 1.43, 1.424);
    roof(dorm, 1.575, 1.46, h + 1.27, 0.917, palette, r);
    pane(g, -0.48, h + 0.78, 1.974, 0, r, false, false, '', 0.737);
    awning(a, -1.55, 2.478, d / 2 + 0.05, 1.98, 0.97, '#d0442b');
    a.box(wood, -1.6, 0.841, d * 0.5 + 0.36, 1.739, 0.819, 0.77);
    a.box(split, -1.6, 1.25, d * 0.5 + 0.36, 1.951, 0.124, 0.85);
    for (let i = 0; i < 4; i++) loaf(a, -2.186 + i * 0.391, 1.411, d * 0.5 + 0.537, 1.09, 0.98);
    const p = local(x, z, yaw, -1.55, d * 0.5 + 0.46);
    v.paths.rect(p.x, p.z, 1.91, 0.78, yaw);
  }
  door(g, 0, d * 0.5, 0, r, bake ? '#337471' : inn ? '#ba4421' : '#42636e');
  for (let j of [-1, 1]) v.lamp(g, a, j * (inn ? 1.172 : 0.884), 1.946, d / 2 + (inn ? 0.68 : 0.36), 0.829);
  if (main) sign(a, w * 0.353, bake ? 2.754 : 2.422, d * 0.5 + (bake ? 0.824 : 1.13), kind);
  ivy(a, -w * 0.486, h - 0.32, d * 0.5 + 0.053, r, inn ? 2.9 : 1.65);
  if (inn) ivy(a, w * 0.355, h - 0.21, d * 0.5 + 0.073, r, 1.84);
  flue(v, g, w * 0.3, -0.53, h + (inn ? 2.84 : 2.47), inn ? 0.78 : 0.659);
  a.mesh(g);
  const p = local(x, z, yaw, 0, d / 2 + 1.29);
  if (main) v.light(p.x, g.position.y + 1.98, p.z, 7, 5);
}
export function houses(v: VillageSet) {
  cottage(v, sites.inn.x, sites.inn.z, 0.049, 6.08, 4.34, 'inn', 15, blues);
  cottage(v, sites.bakery.x, sites.bakery.z, 0.295, 5.14, 3.79, 'bakery', 84, reds);
  cottage(v, 14.154, 5.83, -0.52, 4.14, 3.64, 'home', 45, honey);
  cottage(v, 15.68, -10.9, -0.55, 4.61, 3.84, 'home', 88, reds);
  cottage(v, -15.63, 9.5, 0.807, 4.95, 3.56, 'home', 116, blues);
  cottage(v, -5.9, -15.55, 0.576, 4.15, 3.46, 'home', 18, honey);
  cottage(v, 12.57, 16.32, 0.22, 4.29, 4.11, 'home', 892, blues);
  mill(v);
  market(v);
  fountain(v);
  workshops(v);
}

function mill(v: VillageSet) {
  const g = v.place('mill', 0.123),
    a = new Art(),
    r = seeded(15);
  v.paths.circle(sites.mill.x, sites.mill.z, 2.12);
  a.cyl(plaster, 0, 2.84, 0, 1.327, 1.958, 5.98, 20);
  for (let i = 0; i < 20; i++) {
    const u = (tau * (i + 0.5)) / 20,
      base = i % 2 ? '#a99175' : '#9a876c';
    for (let k = 0; k < 2; k++) {
      let t = u + (k * pi) / 20;
      a.box(
        tint(base, 0.81 + r() * 0.28),
        1.888 * Math.sin(t),
        k * 0.332 + 0.078,
        1.888 * Math.cos(t),
        0.591,
        0.312,
        0.226,
        t
      );
    }
    if (i % 2 === 0)
      a.beam(
        wood,
        [1.65 * Math.sin(u), 2.34, 1.65 * Math.cos(u)],
        [1.327 * Math.sin(u), 5.89, 1.327 * Math.cos(u)],
        0.128,
        0.13
      );
    if (i % 3 === 0)
      a.beam(
        timber,
        [1.41 * Math.sin(u), 4.36, 1.41 * Math.cos(u)],
        [1.72 * Math.sin(u), 5.04, 1.72 * Math.cos(u)],
        0.126
      );
  }
  a.ring(wood, 0, 2.39, 0, 1.747, 0.154, 20);
  a.ring(dark, 0, 5.755, 0, 1.827, 0.241, 20);
  for (let k = 0; k < 5; k++) {
    a.cyl(tint(reds[k], 1.05), 0, 5.993 + k * 0.344, 0, 1.611 - 0.324 * k, 2.011 - 0.324 * k, 0.438, 16);
    a.cyl('#a03921', 0, 5.796 + k * 0.344, 0, 2.036 - 0.324 * k, 2.041 - 0.324 * k, 0.071, 16);
  }
  a.ring(dark, 0, 7.837, 0, 0.045, 0.866);
  a.orb(gold, 0, 8.19, 0, 0.187);
  a.tri([0, 8.106, 0], [1.003, 7.96, 0.079], [0, 7.793, 0], '#dc4525');
  for (const side of [-1, 1]) {
    pane(g, side * 1.82, 1.516, 0, (side * pi) / 2, r, false, true, '', 0.733);
    pane(g, side * 1.518, 3.563, 0, (side * pi) / 2, r, false, false, '', 0.658);
  }
  pane(g, 0, 3.706, 1.573, 0, r, false, false, '', 0.586);
  door(g, 0, 1.776, 0, r, '#863d22');
  v.lamp(g, a, -0.932, 1.79, 1.814);
  barrel(a, 1.8, 0.086, 0.87, 0.99);
  sack(a, 1.61, 0.009, 1.344, 1.285);
  a.cyl(timber, 0, 5.411, 1.993, 0.234, 0.264, 1.53, 12, [pi / 2, 0, 0]);
  a.mesh(g);
  contact(g, 0, 0.094, 0, 7.3, 7.16, 0.7);
  const blades = group(g, 0, 5.411, 2.61),
    b = new Art();
  v.windmill = blades;
  blades.scale.setScalar(0.884);
  for (let j = 0; j < 4; j++) {
    const part = group(blades);
    part.rotation.z = (j * pi) / 2;
    b.box('#5c3626', 0, 1.788, 0, 0.138, 3.568, 0.157);
    b.box('#cd8045', 0.021, 1.878, 0.058, 0.064, 3.28, 0.091);
    b.box(wood, 0.852, 2.103, 0, 0.062, 2.593, 0.064);
    for (let i = 0; i < 7; i++) {
      const y = 0.853 + i * 0.425;
      b.box(wood, 0.437, y, 0.017, 0.939, 0.052, 0.067);
      if (i < 6)
        b.box(i === 5 ? '#cc5432' : i % 2 ? linen : '#fff7d5', 0.428, y + 0.216, -0.021, 0.832, 0.436, 0.064);
    }
    b.mesh(part);
  }
  b.cyl(wood, 0, 0, 0.117, 0.365, 0.364, 0.28, 12, [pi / 2, 0, 0]);
  b.cyl(gold, 0, 0, 0.286, 0.177, 0.265, 0.151, 12, [pi / 2, 0, 0]);
  b.mesh(blades);
  v.animate.push((t) => (blades.rotation.z = 0.586 - t * 0.205));
}
function market(v: VillageSet) {
  const g = v.place('market', -0.137),
    a = new Art(),
    r = seeded(4793);
  v.paths.rect(sites.market.x, sites.market.z, 4.38, 2.55, -0.137);
  contact(g, 0, 0.042, 0, 6.73, 4, 0.8);
  for (let sign of [-1, 1]) {
    for (let end of [-1, 1]) {
      a.box(wood, 1.997 * sign, 1.329, end * 0.86, 0.139, 2.668, 0.157);
      a.box(dark, 1.997 * sign, 0.215, end * 0.86, 0.19, 0.473, 0.186);
      a.beam(timber, [1.995 * sign, 2.01, end * 0.86], [1.45 * sign, 2.55, end * 0.86], 0.117);
    }
    a.box(timber, 0, 2.478, 0.875 * sign, 4.455, 0.117, 0.162);
    a.box(timber, 2 * sign, 2.791, 0, 0.109, 0.786, 0.161);
    for (let j = 0; j < 11; j++) {
      const co = j % 2 ? '#fff5cc' : '#d64031',
        x = (j - 5) * 0.428,
        off = (j - 5) ** 2 * 0.004;
      a.box(co, x, 2.726 + off, sign * 0.687, 0.428, 0.059, 1.532, [sign * 0.451, 0, 0]);
      a.box(co, x, 2.296 + off, sign * 1.364, 0.428, 0.249, 0.093);
      a.orb(co, x, 2.178 + off, sign * 1.364, 0.427, 0.306, 0.086);
      a.box(tint(co, 0.83), x, 2.345 + off, sign * 1.413, 0.428, 0.035, 0.028);
    }
    a.orb(gold, sign * 2, 3.208, 0, 0.15);
  }
  for (let j = 0; j < 16; j++)
    a.box(tint(wood, 0.84 + r() * 0.38), 0.251 * (j - 7.5), 0.427, 0.777, 0.242, 0.874, 0.77);
  a.box(dark, 0, 0.783, 0.799, 4.065, 0.176, 0.831);
  a.box(split, 0, 0.935, 0.8, 4.253, 0.16, 0.933);
  a.box(split, 0, 0.148, 1.156, 4.033, 0.12, 0.129);
  const goods = ['grain', 'flour', 'bread', 'apple', 'fish'];
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.821;
    crate(a, x, 1.018, 0.824, 0.794, 0.789, 0.249);
    const stack: T.Mesh[] = [];
    // Four goods to a layer. Fill the front row first, then stack the surplus.
    for (let q = 0; q < 12; q++) {
      const layer = Math.floor(q / 4);
      const item = new Art(),
        xx = x + ((q % 2) - 0.5) * (0.312 - 0.018 * layer);
      const zz = 0.999 - Math.floor((q % 4) / 2) * 0.342 - 0.024 * layer;
      const lift = layer * [0.15, 0.224, 0.17, 0.213, 0.152][i],
        y = 1.231 + lift;
      switch (i) {
        case 0:
          for (let j = 0; j < 3; j++)
            item.lump(
              pick(['#d68218', '#ffe06b', '#e6a334'], r),
              xx + r() * 0.14 - 0.079,
              y + 0.089,
              zz + r() * 0.117,
              0.151,
              0.43,
              0.178,
              [0.38, 0, r() * 0.42 - 0.195],
              0
            );
          break;
        case 1:
          sack(item, xx, 1.109 + lift, zz, 0.624);
          break;
        case 2:
          loaf(item, xx, y, zz, 0.861, 1.327);
          break;
        case 3:
          item.orb(q % 3 ? '#d62627' : '#ff4931', xx, y + 0.035, zz, 0.291, 0.271, 0.284);
          item.lump('#5c9e34', xx + 0.032, y + 0.18, zz, 0.122, 0.067, 0.072, 0.3, 0);
          break;
        case 4:
          item.orb('#77acaf', xx, y, zz, 0.15, 0.171, 0.36, 0.44);
          item.lump('#3b6880', xx - 0.082, y + 0.019, zz - 0.173, 0.215, 0.127, 0.12, 0.44, 0);
          break;
      }
      stack.push(item.mesh(g));
    }
    v.stock.set(goods[i], stack);
  }
  v.lamp(g, a, -2.061, 1.78, 0.995, 0.82);
  v.light(3.53, 1.88, 1.75, 5, 4.5);
  barrel(a, 1.561, 0.04, -0.422, 0.928);
  crate(a, -1.53, 0.01, -0.423, 0.755, 0.71);
  a.mesh(g);
}
function fountain(v: VillageSet) {
  const g = v.place('well'),
    a = new Art();
  v.paths.circle(sites.well.x, sites.well.z, 1.135);
  contact(g, 0, 0.05, 0, 3.77, 3.77, 0.66);
  a.ring('#917d64', 0, 0.108, 0, 1.266, 0.207, 16);
  a.ring('#998569', 0, 0.394, 0, 0.966, 0.741, 16);
  a.ring('#34baca', 0, 0.629, 0, 0.903, 0.346, 24);
  for (let i = 0; i < 16; i++) {
    const arc = (tau * i) / 16,
      s = Math.sin(arc),
      c = Math.cos(arc);
    a.box(i % 2 ? '#978c7b' : '#a69780', s, 0.409, c, 0.374, 0.523, 0.223, arc);
    a.box(i % 2 ? '#e9d2a4' : '#dac097', s, 0.725, c, 0.397, 0.206, 0.345, arc);
  }
  a.cyl('#ccad7b', 0, 1.065, 0, 0.161, 0.26, 0.794, 12);
  a.cyl('#ba976e', 0, 1.43, 0, 0.547, 0.193, 0.275, 12);
  a.ring('#efe0b4', 0, 1.582, 0, 0.567, 0.121, 12);
  a.ring('#59ccd0', 0, 1.647, 0, 0.481, 0.046, 12);
  a.cyl('#467d75', 0, 1.832, 0, 0.081, 0.126, 0.386, 8);
  a.orb(gold, 0, 2.035, 0, 0.301);
  const spray = new Art();
  for (let i = 0; i < 6; i++) {
    const u = (tau * i) / 6;
    const p = (t: number): Vec => [
      Math.cos(u) * (0.407 + 0.348 * t),
      1.674 + 0.06 * t - 0.92 * t * t,
      Math.sin(u) * (0.407 + 0.348 * t),
    ];
    for (let j = 0; j < 5; j++) a.beam('#92e6df', p(j / 5), p((j + 1) / 5), 0.024, 0.034, 5);
    const [x, , z] = p(1);
    spray.lump('#ddffed', x, 0.812, z, 0.18, 0.053, 0.125, 0, 0);
  }
  a.mesh(g);
  const fizz = spray.mesh(g, mat, false);
  v.animate.push((t) => {
    fizz.rotation.y = Math.sin(t * 4) * 0.084;
    fizz.position.y = 0.021 * Math.sin(t * 9);
  });
}
