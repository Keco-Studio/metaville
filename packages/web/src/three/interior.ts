import { stroke, sin, cos, type Knot } from './sculpt';
import { swatch } from './paint';
import * as T from 'three';
import { Art, between, gold, group, pi, split, tau, timber, wood, type Vec } from './art';
import { leaf } from './leaves';
import { dye } from './textiles';
import { UP, type Plan } from './plan';

export function wallpaper(a: Art, x: number, y: number, w: number, h: number, color: string, pattern: number) {
  const count = Math.max(1, Math.round(w / 2.12)),
    panes = Math.max(1, Math.round(h / 2.28));
  const paper = between('#ffeacf', color, 0.148);
  for (let k = 0; k < count; k++)
    for (let j = 0; j < panes; j++) {
      a.grid(
        1,
        1,
        (u, v) => [x + w * ((k + u) / count - 0.5), y + h * (1 - (j + v) / panes), -0.0635, paper, 1.023 - 0.043 * v],
        false,
        [1 + (pattern % 3), 4]
      );
    }
}

/** Interior walls face local -Z. Everything on a wall remains attached to
 * its cutaway so it disappears along with that wall when the camera turns. */
export function casement(a: Art, x: number, y: number, c: string) {
  a.plank('#723f29', x, y, -0.107, 1.244, 1.13, 0.073);
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      a.surface('glass', j > 0 ? '#89c5db' : '#579696', x + 0.259 * i, y + 0.23 * j, -0.156, 0.467, 0.406, 0.043);
      a.box(j > 0 ? '#bce0dd' : '#7aafb2', x + 0.266 * i, y + 0.232 * j + 0.154, -0.187, 0.426, 0.038, 0.014);
    }
  a.plank('#c5804a', x, y, -0.181, 0.079, 1.016, 0.092);
  a.plank('#c5804a', x, y, -0.169, 1.063, 0.059, 0.077);
  a.plank(split, x, y - 0.548, -0.135, 1.471, 0.093, 0.201);
  a.plank(timber, x, y + 0.589, -0.161, 1.53, 0.079, 0.133);
  for (const j of [-1, 1]) {
    const knot = x + j * 0.538;
    a.orb(gold, x + j * 0.761, y + 0.587, -0.16, 0.095, 0.113, 0.094);
    for (let k = 0; k < 4; k++) {
      const u = x + j * (0.29 + 0.119 * k);
      a.ring(gold, u, y + 0.54, -0.207, 0.024, 0.096, 9);
    }
    const fold = (u: number, v: number): Vec => {
      const k = sin(u * 6 * pi + 0.67 * v);
      const width = 0.17 + ((v < 0.31 ? 0.518 : 1) * 0.304 * Math.abs(v - 0.31)) / (v > 0.31 ? 0.69 : 0.31);
      const drape = 0.538 + 0.07 * sin((v - 0.31) * 2.317);
      return [
        x + j * (drape + width * (u - 0.5)),
        y - 0.476 + 1.056 * v + 0.024 * k * (1 - v) ** 7,
        -0.226 - 0.024 * k - 0.034 * sin(pi * u) * Math.abs(v - 0.31),
      ];
    };
    a.grid(
      24,
      8,
      (u, v) => [...fold(u, v), c, 1.203 + 0.194 * sin(u * 6 * pi + 0.67 * v)],
      false,
      swatch('canvas', 0)
    );
    const cord: Knot[] = [];
    for (let l = 0; l <= 10; l++) {
      const u = l / 10;
      cord.push([knot + j * (u - 0.5) * 0.229, y - 0.151 - 0.036 * sin(pi * u), -0.237 - 0.036 * sin(pi * u), 0.018]);
    }
    stroke(a, '#ecb75c', cord, 7, 1);
    const end = knot - 0.076 * j;
    a.orb(gold, end, y - 0.184, -0.279, 0.056);
    a.cyl('#df9b53', end, y - 0.234, -0.274, 0.019, 0.034, 0.073, 9);
  }
}
export function hooks(a: Art, kind: string, x: number, y: number) {
  a.plank(wood, x, y, -0.093, 1.549, 0.133, 0.124);
  for (let i = -2; i <= 2; i++)
    a.beam(gold, [x + i * 0.314, y, -0.139], [x + i * 0.314, y + 0.046, -0.206], 0.024, 0.021, 6);
  if (kind === 'healer' || kind === 'farmer' || kind === 'forager') {
    for (let i = -1; i <= 1; i++) {
      const u = x + i * 0.312;
      a.beam('#af7840', [u, y, -0.193], [u, y - 0.479, -0.191], 0.036);
      for (let j = 0; j < 6; j++) {
        const co = j % 3 === 0 ? '#b4bb61' : '#5e9749';
        leaf(a, [u, y - 0.125 - j * 0.051, -0.192], 0.152, 0.107, j % 2 ? 1.628 : -1.611, -0.176, co);
      }
    }
  } else if (kind === 'bakery' || kind === 'cook' || kind === 'inn' || kind === 'baker') {
    for (const i of [-1, 0, 1]) {
      const u = x + i * 0.321;
      stroke(
        a,
        split,
        [
          [u, y + 0.026, -0.176, 0.036],
          [u, y - 0.064, -0.176, 0.023],
          [u, y - 0.319, -0.179, 0.018],
          [u, y - 0.46, -0.182, 0.026],
        ],
        10
      );
      a.orb('#364341', u, y - 0.377, -0.183, 0.077, 0.056, 0.077);
      a.orb('#52332a', u, y - 0.011, -0.195, 0.028);
      const copper = i < 0 ? '#5d6259' : i > 0 ? '#eda34b' : '#dd743b';
      const rad = i ? 0.091 : 0.16;
      a.grid(24, 7, (v, q, _k, l) => {
        const d = rad * [0, 0.87, 0.982, 1, 0.972, 0.91, 0.68, 0][l],
          z = [-0.145, -0.152, -0.172, -0.218, -0.232, -0.224, -0.173, -0.168][l];
        return [
          u + d * sin(v * tau),
          y - 0.505 + d * cos(v * tau) * (i ? 1.367 : 1),
          z,
          l === 4 ? gold : copper,
          0.679 + 0.42 * q + 0.194 * cos(v * tau * 2.32),
        ];
      });
      if (i === 1)
        for (let k = -1; k < 2; k++) a.orb('#89512d', u + k * 0.028, y - 0.518, -0.182, 0.011, 0.052, 0.01);
    }
  } else if (kind === 'fisher' || kind === 'hunter') {
    const bottom = (i: number): Vec => [x + i * 0.289, y - 0.493 + Math.abs(i) * 0.087, -0.173];
    for (let i = -2; i <= 2; i++) {
      const top: Vec = [x + i * 0.314, y, -0.166];
      a.beam('#eac182', top, bottom(i), 0.014);
      if (i < 2) {
        a.beam('#d7aa6b', bottom(i), bottom(i + 1), 0.021);
        a.beam('#bd8e52', top, bottom(i + 1), 0.017);
      }
      if (i % 2 === 0) a.lump('#ce4d2c', x + i * 0.292, bottom(i)[1], -0.187, 0.092, 0.176, 0.112, 0, 1);
    }
  } else {
    for (const j of [-1, 1]) {
      const u = x + j * 0.31;
      a.plank(split, u, y - 0.207, -0.184, 0.061, 0.497, 0.053);
      a.box('#424649', u, y - 0.474, -0.175, j === 1 ? 0.317 : 0.412, j > 0 ? 0.207 : 0.106, 0.114);
      if (j === 1) a.box('#abb2b2', u + 0.136, y - 0.481, -0.184, 0.091, 0.211, 0.101);
    }
  }
}

function wheel(parent: T.Group, x: number, y: number, r: number, n: number) {
  const a = new Art(),
    root = group(parent, x, y, -0.198);
  root.scale.setScalar(r);
  for (let i = 0; i < n; i++) {
    const t = (i * tau) / n;
    a.plank('#c98946', Math.sin(t) * 0.912, Math.cos(t) * 0.912, 0, 4.041 / n, 0.213, 0.143, [0, 0, -t]);
    const p = (a: number): Vec => [Math.sin(a) * 0.737, Math.cos(a) * 0.737, 0];
    a.beam(wood, p(t), p(t + tau / n), 0.145, 0.184);
    if (i % 3 === 0) a.beam(split, [0, 0, 0], p(t), 0.131, 0.118);
  }
  a.cyl('#71432c', 0, 0, 0, 0.247, 0.247, 0.311, 10, [pi / 2, 0, 0]);
  a.cyl(gold, 0, 0, -0.166, 0.145, 0.151, 0.079, 8, [pi / 2, 0, 0]);
  a.box('#714127', 0, 0, -0.211, 0.123, 0.124, 0.048, [0, 0, 0.785]);
  a.mesh(root);
  return root;
}

export function interior(g: T.Group, a: Art, p: Plan, side: number, w: number, gears: T.Group[]) {
  const c = dye(p),
    job = p.trade ?? p.kind;
  // Low wainscot and pierced brackets beneath the roof line.
  if (side) {
    a.plank(timber, 0, 0.354, -0.062, w, 0.196, 0.031);
    a.plank(split, 0, 0.473, -0.077, w, 0.051, 0.048);
  }
  if (p.two) {
    if (side === 2) {
      casement(a, -w * 0.277, UP + 1.232, c);
      casement(a, w * 0.277, UP + 1.232, c);
    } else if (side !== 0) casement(a, 0, UP + 1.217, c);
  }
  if (side === 2) {
    const hung = p.pieces.includes(3) || p.pieces.includes(4);
    if (p.home && !hung) {
      if (p.two) hooks(a, job, 0, 1.836);
      else casement(a, -0.059, 1.319, c);
    }
    if (p.hut) hooks(a, job, w * 0.32, 1.636);
    return;
  }
  if (side === 0) {
    for (const sign of [-1, 1]) casement(a, sign * w * 0.327, 1.327, c);
    if (p.two) {
      a.plank(wood, 0, 2.171, 0, 1.499, 0.113, 0.16);
      a.box('#f1c78d', 0, 3.34, 0, 1.353, 2.219, 0.106);
      casement(a, 0, UP + 1.122, c);
    }
    return;
  }
  if (side === 1 && job === 'mill' && !p.home) {
    a.plank('#724128', 0, 1.121, -0.081, 3.424, 0.185, 0.076);
    for (let i = -1; i <= 1; i++) a.plank(timber, i * 1.203, 1.103, -0.091, 0.141, 2.006, 0.091);
    gears.push(wheel(g, -0.381, 1.057, 0.792, 18), wheel(g, 0.822, 1.055, 0.528, 12));
  } else if (side === 1 && !p.two) {
    hooks(a, job, -0.91, 1.698);
    casement(a, w * 0.235, 1.342, c);
  } else if (side === 3) {
    casement(a, 0.047, 1.329, c);
    if (w > 5.801) hooks(a, job, w * 0.326, 1.759);
  }
}
