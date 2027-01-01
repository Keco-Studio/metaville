import { Sculpt, sin, cos } from './sculpt';
import { axe, rivet, haft, sickle, bakerPeel, spade, handsaw, wateringCan, edge, iron, steel } from './handtools';
import { flyRod } from './grip';
import * as T from 'three';
import type { Tool } from '../art/people';
import { Art, dark, gold, group, linen, pi, split, timber, wood, type Vec } from './art';
import { anvil } from './hearth';
import { inProgress } from './room';
import { good } from './goods';
import type { Task } from './tasks';

export function workSurface(parent: T.Group, task: Task, part: number) {
  const p = task.aim!,
    g = group(parent, p.x, p.y, p.z, task.yaw);
  const a = new Art(),
    job = task.object!;
  if (task.fire) {
    for (const u of [-1, 1]) {
      a.box(timber, u * 0.467, -0.341, 0, 0.066, 0.74, 0.086);
    }
    a.box('#403739', 0, -0.045, 0, 1.062, 0.087, 0.678);
  } else if (job === 'plank') {
    for (const u of [-1, 1]) {
      for (const side of [-1, 1])
        a.beam(wood, [0.551 * u, -0.84, 0.342 * side], [0.551 * u, -0.082, 0.046 * side], 0.104, 0.096);
      a.box(timber, u * 0.551, -0.459, 0, 0.107, 0.085, 0.459);
      a.box(split, u * 0.551, -0.055, 0, 0.19, 0.115, 0.686);
    }
  } else {
    const h = job === 'tool' ? p.y - 0.494 : p.y;
    a.cyl(wood, 0, -p.y + h / 2, 0, 0.462, 0.523, h, 10);
    a.cyl('#d79c55', 0, -p.y + h, 0, 0.434, 0.449, 0.048, 10);
    a.ring('#755037', 0, -p.y + h * 0.804, 0, 0.499, 0.057);
    if (job === 'tool') anvil(a, 0, -0.492, 0);
  }
  inProgress(a, job, part, 0, 0, 0);
  a.mesh(g);
  return g;
}
export function arrow(root: T.Object3D) {
  const a = new Sculpt(),
    g = group(root);
  g.userData.moving = true;
  a.use('leather').beam('#ab7c43', [0, 0, 0], [0, 0, 1.016], 0.01, 0.008, 10);
  a.use('brass').beam('#765438', [0, 0, 0.974], [0, 0, 1.013], 0.012, 0.013, 12);
  for (const side of [-1, 1]) {
    const left: Vec = [0.007, 0, 1.01],
      right: Vec = [-0.007, 0, 1.01],
      tip: Vec = [0, 0, 1.104],
      barb: Vec = [0, 0.031 * side, 0.994];
    a.tri(left, tip, barb, iron, steel, edge);
    a.tri(right, tip, barb, iron, steel, edge);
    a.tri(left, barb, right, iron, steel, iron);
  }
  a.use('linen');
  for (let j = 0; j < 3; j++) {
    const t = (j * 2 * pi) / 3;
    a.grid(
      8,
      3,
      (u, v, i) => {
        const r = 0.008 + v * (0.022 - 0.011 * u);
        const angle = t + 0.161 * u;
        return [
          r * sin(angle),
          r * cos(angle),
          0.054 + u * 0.169 + 0.029 * v,
          i < 2 ? '#854432' : '#d4c29f',
          i % 2 ? 0.83 : 1.17,
        ];
      },
      false
    );
  }
  for (const z of [0.053, 0.225]) a.beam('#8e3a28', [0, 0, z - 0.006], [0, 0, z + 0.009], 0.011, 0.011, 10);
  a.mesh(g);
  return g;
}
export function bow(g: T.Group) {
  const a = new Sculpt();
  for (const u of [-1, 1]) {
    a.use('leather').line(
      wood,
      [
        [0, 0, 0.097, 0.033, 0.04],
        [0, 0.138 * u, 0.095, 0.038, 0.041],
        [0, 0.298 * u, 0.061, 0.031, 0.033],
        [0, 0.524 * u, -0.059, 0.027, 0.026],
        [0, 0.679 * u, -0.233, 0.023, 0.022],
        [0, 0.75 * u, -0.253, 0.019, 0.018],
        [0, 0.801 * u, -0.244, 0.004, 0.005],
      ],
      12,
      4,
      [1, 0, 0]
    );
    a.use('brass').line(
      gold,
      [
        [0, 0.138 * u, 0.135, 0.006],
        [0, 0.298 * u, 0.094, 0.005],
        [0, 0.524 * u, -0.024, 0.006],
        [0, 0.679 * u, -0.203, 0.004],
        [0, 0.751 * u, -0.231, 0.003],
      ],
      7,
      4
    );
    a.line(
      gold,
      [
        [0, 0.179 * u, 0.091, 0.043],
        [0, 0.206 * u, 0.087, 0.04],
        [0, 0.215 * u, 0.085, 0.034],
      ],
      12,
      2
    );
    a.oval(gold, 0, 0.723 * u, -0.251, 0.025, 0.032, 0.024, 12);
    a.use('leather').ring(timber, 0, 0.043 * u, 0.097, 0.046, 0.158, 16);
    for (let j = 0; j < 6; j++)
      a.piping('#ab5837', (0.01 + j * 0.021) * u, 0.046, 0.046, 0.006, 0.097, 0, 12, (t) => u * 0.008 * sin(t));
  }
  // Horn shelf supports the arrow on the outside of the grip.
  a.use('leather').box('#574033', 0.046, -0.016, 0.096, 0.071, 0.012, 0.043);
  a.mesh(g);
  const cord = group(g, 0, 0, -0.253);
  for (const side of [-1, 1]) a.beam(linen, [0, side * 0.746, 0], [0.066, 0, -0.46], 0.004, 0.0036, 6);
  a.mesh(cord);
  const shaft = arrow(g);
  shaft.position.set(0.066, 0, -0.713);
  return { shaft, cord };
}
/** Each shaft runs along local +Z from the hand to the striking face.
 * Pose uses that common axis to place the edge on its actual target. */
export function toolModel(
  parent: T.Group,
  name: Tool | 'flute' | 'posy' | 'food',
  item = ''
): { g: T.Group; shaft?: T.Group; cord?: T.Group } {
  const g = group(parent),
    a = new Sculpt();
  if (name === 'bow') return { g, ...bow(g) };
  if (name === 'hands') return { g };
  switch (name) {
    case 'axe':
      axe(a);
      break;
    case 'pick':
      haft(a, 0.862);
      a.use('brass');
      for (const side of [-1, 1]) {
        a.line(
          iron,
          [
            [0, 0, 0.847, 0.079, 0.085],
            [0, side * 0.114, 0.862, 0.061, 0.058],
            [0, side * 0.238, 0.927, 0.046, 0.044],
            [0, side * 0.313, 1.006, 0.031, 0.029],
          ],
          12,
          4,
          [1, 0, 0]
        );
        a.line(
          steel,
          [
            [0, side * 0.286, 0.976, 0.038],
            [0, side * 0.34, 1.048, 0.026],
            [0, side * 0.367, 1.089, 0.003],
          ],
          12,
          3,
          [1, 0, 0]
        );
      }
      a.bevel(iron, 0, 0, 0.844, 0.19, 0.178, 0.176, 0.044);
      for (const side of [-1, 1]) rivet(a, 0.094 * side, 0, 0.844, 0.047);
      break;
    case 'hammer':
      haft(a, 0.963, 0.053);
      a.use('brass').bevel('#424d56', 0, 0, 0.922, 0.224, 0.297, 0.242, 0.039);
      for (const side of [-1, 1]) {
        a.bevel(steel, 0, side * 0.157, 0.922, 0.215, 0.06, 0.227, 0.014);
        rivet(a, side * 0.111, 0, 0.922, 0.062);
        for (const k of [-1, 1]) {
          a.oval(gold, side * 0.112, k * 0.064, 0.858, 0.006, 0.011, 0.011, 10);
          a.oval(gold, side * 0.112, k * 0.064, 0.986, 0.006, 0.011, 0.011, 10);
        }
        a.bevel('#b87c3c', 0, side * 0.101, 0.922, 0.23, 0.021, 0.245, 0.01);
      }
      break;
    case 'saw':
      handsaw(a);
      break;
    case 'rod':
      flyRod(a);
      break;
    case 'spoon':
      a.use('leather').line(
        split,
        [
          [0, 0, -0.455, 0.002],
          [0, 0, -0.395, 0.061],
          [0, 0, -0.253, 0.04],
          [0, 0, 0.291, 0.033],
          [0, 0.005, 0.858, 0.027],
        ],
        12,
        4,
        [1, 0, 0]
      );
      a.grid(22, 10, (u, v) => {
        const t = 2 * pi * u,
          dx = sin(t) * sin(pi * v),
          dz = cos(pi * v);
        return [
          0.099 * dx,
          0.037 * (dx * dx + dz * dz) + 0.019 * cos(t) * sin(pi * v) - 0.018,
          0.912 + 0.14 * dz,
          wood,
          0.93 + 0.062 * sin(16 * dx),
        ];
      });
      break;
    case 'peel':
      bakerPeel(a);
      break;
    case 'sickle':
      sickle(a);
      break;
    case 'hoe':
      haft(a, 0.992);
      a.use('brass').bevel(iron, 0, -0.079, 0.95, 0.291, 0.212, 0.072, 0.023, [0.356, 0, 0]);
      a.bevel(edge, 0, -0.193, 0.905, 0.317, 0.044, 0.029, 0.01, [0.356, 0, 0]);
      for (const sign of [-1, 1]) a.oval(gold, 0.076 * sign, -0.033, 0.997, 0.017, 0.017, 0.008, 10);
      break;
    case 'spade':
    case 'trowel':
      spade(a);
      break;
    case 'can':
      wateringCan(a);
      break;
    case 'flute':
      a.use('leather').beam('#cb7939', [-0.433, 0, 0], [0.457, 0, 0], 0.044, 0.036, 16);
      for (let j = 0; j < 5; j++)
        a.oval(dark, 0.108 * j - 0.252, 0.031, 0.022, 0.021, 0.009, 0.016, 12, [0.54, 0, 0]);
      for (const x of [-0.41, -0.37, -0.325, 0.238, 0.312, 0.413])
        a.use('brass').cyl(gold, x, 0, 0, 0.047, 0.047, 0.014, 16, [0, 0, pi / 2]);
      break;
    case 'posy':
      good(a, 'flowers', 0, 0, 0, 0.826);
      break;
    case 'food':
      const size = item === 'apple' ? 0.31 : 0.466;
      good(a, item, 0, -0.153 * size, 0, size);
      break;
  }
  const implement = a.mesh(g);
  // Keep the length from the grip to the work surface, but turn the
  // stock to match a human grip. Sightlines and attachment points stay
  // in the same coordinate system as the blade.
  if (name === 'flute') implement.scale.set(0.788, 0.45, 0.45);
  else if (name === 'hammer') implement.scale.set(0.57, 0.57, 1);
  else if (['hoe', 'pick', 'axe', 'sickle', 'spade', 'trowel', 'spoon', 'rod'].includes(name))
    implement.scale.set(0.715, 0.715, 1);
  else if (name === 'saw') implement.scale.set(0.91, 0.883, 1);
  // Distances in metres from grip to head, set once, before a swing.
  const lengths: Partial<Record<Tool, number>> = {
    hammer: 0.615,
    sickle: 0.73,
    axe: 1.018,
    pick: 0.899,
    spoon: 0.733,
    peel: 0.803,
    saw: 0.868,
    hoe: 1.227,
    spade: 1.101,
    trowel: 0.868,
    rod: 1.92,
  };
  g.scale.z = name === 'food' || name === 'posy' || name === 'flute' ? 1 : (lengths[name] ?? 1);
  return { g };
}
