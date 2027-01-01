import * as T from 'three';
import { Art, gold, linen, split, tau, wood, type Vec } from './art';
import { medicine, pie, bouquet, bowl, cutlet, coins } from './pantry';
import { stone } from './riverbank';
import { sin, cos, stroke, Sculpt } from './sculpt';
import { apple, sheaf, loaf, sack, trout } from './props';
import { hash } from './space';
import { laidOut } from '../art/rooms';

/** All goods fit in a 0.65 unit space, with the origin on the surface they
 * rest on. One design follows an item from workbench to counter to buyer. */
export function good(a: Art, item: string, x: number, y: number, z: number, s = 1) {
  switch (item) {
    case 'coin':
    case 'coins':
      coins(a, x, y, z, s);
      return;
    case 'bread':
      loaf(a, x, y + 0.135 * s, z, s * 1.12, 0.22);
      return;
    case 'flour':
      sack(a, x, y, z, s);
      return;
    case 'grain':
    case 'wheat':
      sheaf(a, x, y, z, s * 1.033, true);
      return;
    case 'wood':
    case 'log':
      firewood(a, x, y, z, s);
      return;
    case 'plank':
    case 'boards':
      for (let i = 0; i < 3; i++)
        a.plank(
          [split, wood, '#dda15b'][i],
          x,
          y + s * (i + 0.5) * 0.082,
          z,
          0.616 * s,
          0.077 * s,
          0.266 * s,
          i * 0.09 - 0.08
        );
      return;
    case 'medicine':
    case 'potion':
      medicine(a, x, y, z, s);
      return;
    case 'fish':
      trout(a, x, y + 0.073 * s, z, s);
      return;
    case 'apple':
      apple(a, x, y + 0.191 * s, z, 1.414 * s);
      return;
    case 'meal':
    case 'stew':
    case 'soup':
    case 'berries':
    case 'berry':
      bowl(a, x, y, z, s, item === 'berries' || item === 'berry');
      return;
    case 'meat':
      cutlet(a, x, y, z, s);
      return;
    case 'ore':
    case 'stone':
    case 'iron':
      for (let j = 0; j < 4; j++) {
        const t = (j * tau) / 3,
          u = j === 3 ? 0 : 0.146 * s;
        stone(
          a,
          j === 3 && item !== 'stone' ? '#856357' : ['#928881', '#7c8188', '#b4b3a7'][j % 3],
          x + Math.sin(t) * u,
          y + s * (j === 3 ? 0.263 : 0.106),
          z + Math.cos(t) * u,
          0.293 * s,
          0.244 * s,
          0.246 * s,
          t
        );
      }
      if (item !== 'stone') {
        // Expose triangular faces of the vein through the rough host rock.
        if (a instanceof Sculpt) a.use('brass');
        for (let j = 0; j < 12; j++) {
          const t = 2.4 * j,
            k = j % 3,
            small = j > 6;
          const xx = x + s * (small ? 0.179 : 0.096) * sin(t),
            zz = z + s * (small ? 0.177 : 0.076) * cos(t);
          const h = small ? 0.143 : 0.287;
          const lift = s * (0.067 + 0.019 * cos(t * 3));
          const radius = s * (small ? 0.039 : 0.049 + 0.02 * sin(t * 4.88));
          for (let i = 0; i < 5; i++) {
            const p = (i: number): Vec => [
              xx + radius * cos(t + (i * tau) / 5),
              y + s * h,
              zz + radius * sin(t + (i * tau) / 5),
            ];
            const q = (i: number): Vec => [
              xx + radius * 0.813 * cos(t + 0.154 + (i * tau) / 5),
              y + s * h + lift,
              zz + radius * 0.813 * sin(t + 0.154 + (i * tau) / 5),
            ];
            const top: Vec = [xx + radius * 0.265, y + s * h + lift * 1.568, zz + radius * 0.288];
            const hue = ['#a34929', '#d67942', '#ffc578', '#b95a32', '#eaa055'][(i + k) % 5];
            a.tri(p(i), p(i + 1), q(i), hue);
            a.tri(q(i), p(i + 1), q(i + 1), hue);
            a.tri(q(i), q(i + 1), top, hue, '#f1b058', '#ffdc8e');
          }
        }
      }
      return;
    case 'herbs':
    case 'flowers':
      bouquet(a, x, y, z, s, item === 'flowers');
      return;
    case 'tool':
    case 'hammer':
    case 'axe':
    case 'pick':
      hardware(a, item, x, y, z, s);
      return;
    case 'pie':
      pie(a, x, y, z, s);
      return;
    default: {
      const c = ['#377e84', '#ac592e', '#86499f', '#ba404d', '#4a8c58', '#cea343'][hash(item) % 6];
      a.box(c, x, y + 0.18 * s, z, 0.461 * s, 0.36 * s, 0.368 * s);
      a.box(linen, x, y + 0.185 * s, z, 0.067 * s, 0.372 * s, 0.382 * s);
      a.box(linen, x, y + 0.182 * s, z, 0.468 * s, 0.373 * s, 0.06 * s);
    }
  }
}

export type Rack = {
  x: number;
  y: number;
  z: number;
  places: number;
  items?: string[];
  spacing: number;
  scale: number;
};
export type Stock = { item: string; qty: number }[];
export function fill(g: T.Group, racks: Rack[], stock: Stock) {
  const all = stock.map((s) => s.item),
    a = new Sculpt();
  const stores = racks.map((rack, i) => ({
    items: rack.items ?? all,
    at: Array.from({ length: rack.places }, (_, k): [number, number] => [i, k]),
  }));
  const goods = laidOut(stock, stores);
  for (const {
    item,
    at: [i, k],
  } of goods) {
    const rack = racks[i];
    good(a, item, rack.x + (k - (rack.places - 1) / 2) * rack.spacing, rack.y, rack.z, rack.scale);
  }
  if (goods.length) a.mesh(g);
  return goods;
}

function firewood(a: Art, x: number, y: number, z: number, s: number) {
  if (a instanceof Sculpt) a.use('leather');
  for (let i = -1; i <= 1; i++) {
    const h = y + (i ? 0.108 : 0.292) * s,
      d = z + 0.106 * s * i;
    const radius = (t: number, v: number) =>
      s *
      (0.107 +
        0.002 * cos(4 * t + v * 5) +
        0.005 * sin(t * 3 + i) +
        0.003 * cos(9 * t) +
        0.0015 * cos(t * 15 + v * 11));
    a.grid(36, 12, (u, v, j) => {
      const t = u * tau + 0.032 * sin(7 * v - tau * u) + 0.033 * cos(v * 13 + 6 * tau * u),
        fissure = j % 3 === 1;
      const r = radius(t, v) * (fissure ? 0.917 : 1);
      return [
        x + (v - 0.5) * 0.56 * s,
        h + cos(t) * r,
        d + sin(t) * r,
        i ? '#8d4b2c' : '#76422b',
        0.987 +
          0.143 * sin(5 * t + v) +
          0.136 * cos(3 * t + v * 4) +
          0.07 * cos(v * 7 + j * 4.9) +
          (fissure ? -0.253 : 0),
      ];
    });
    // Cut rings are a single off-centre surface, with a bark lip,
    // a pale band of sapwood and fine radial splits on the exposed end.
    for (const sign of [-1, 1]) {
      const centre = x + sign * 0.281 * s;
      const bands = [1, 0.96, 0.902, 0.857, 0.783, 0.739, 0.55, 0.523, 0.371, 0.337, 0.19, 0.153, 0];
      a.grid(36, bands.length - 1, (u, v, j, k) => {
        const end = Number(sign > 0);
        const t = tau * u + 0.032 * sin(7 * end - tau * u) + 0.033 * cos(end * 13 + 6 * tau * u),
          r = radius(t, end) * bands[k] * (k === 0 && j % 3 === 1 ? 0.917 : 1);
        const tone = k < 2 ? '#693621' : k % 2 ? '#cc8052' : '#ffca85';
        return [
          k === 0 ? x + sign * 0.28 * s : centre + sign * s * (k < 2 ? 0.002 : 0.0003),
          h + r * cos(t) - 0.015 * s * v,
          d + r * sin(t) + s * 0.012 * v,
          tone,
          0.936 + 0.081 * sin(t * 4 + i),
        ];
      });
      for (let k = 0; k < 2; k++) {
        const t = i * 3.123 + sign * 1.24 + 2.419 * k;
        const end = 0.043 + 0.024 * k;
        stroke(
          a,
          '#743724',
          [
            [centre + sign * 0.002 * s, h + 0.098 * s * cos(t), d + 0.098 * s * sin(t), 0.0036 * s],
            [centre + sign * 0.002 * s, h + 0.074 * s * cos(t - 0.11), d + 0.074 * s * sin(t - 0.11), 0.002 * s],
            [centre + sign * 0.002 * s, h + end * s * cos(t), d + end * s * sin(t), 0.0004 * s],
          ],
          4,
          1,
          [1, 0, 0]
        );
      }
    }
    if (i >= 0) {
      // A broken branch and the raised collar of bark round its base.
      const t = i ? 0.987 : -0.661,
        xx = x + s * (i ? -0.061 : 0.047);
      const towards = (v: number): Vec => [xx + v * 0.19 * s, h + cos(t) * v * s, d + sin(t) * v * s];
      a.beam('#6b3820', towards(0.09), towards(0.114), 0.048 * s, 0.026 * s, 11);
      a.beam('#91502f', towards(0.11), towards(0.139), 0.027 * s, 0.022 * s, 10);
      a.beam('#f4b765', towards(0.139), towards(0.142), 0.02 * s, 0.019 * s, 10);
    }
  }
  for (const side of [-1, 1]) {
    const xx = x + side * 0.157 * s;
    if (a instanceof Sculpt) a.use('straw');
    if (side > 0) {
      a.orb('#ae7139', xx, y + 0.124 * s, z + 0.224 * s, 0.062 * s, 0.057 * s, 0.052 * s);
      for (const end of [-1, 1]) {
        stroke(
          a,
          '#d99440',
          [
            [xx, y + 0.131 * s, z + 0.229 * s, 0.011 * s],
            [xx + 0.04 * s * end, y + 0.147 * s, z + 0.237 * s, 0.011 * s],
            [xx + 0.064 * s * end, y + 0.117 * s, z + 0.233 * s, 0.01 * s],
            [xx, y + 0.121 * s, z + 0.243 * s, 0.01 * s],
            [xx + 0.052 * s * end, y + 0.066 * s, z + 0.213 * s, 0.009 * s],
          ],
          6,
          3
        );
      }
    }
    for (const offset of [-1, 1]) {
      const cord: [number, number][] = [
        [-0.203, 0.049],
        [-0.219, 0.109],
        [-0.201, 0.166],
        [-0.098, 0.349],
        [-0.056, 0.388],
        [0, 0.405],
        [0.056, 0.388],
        [0.098, 0.349],
        [0.201, 0.166],
        [0.219, 0.109],
        [0.203, 0.049],
        [0.15, 0.007],
        [0.112, 0.003],
        [-0.112, 0.003],
        [-0.15, 0.007],
        [-0.203, 0.049],
      ];
      stroke(
        a,
        offset < 0 ? '#d2964a' : '#c58745',
        cord.map(([d, h]) => [xx + offset * s * 0.009, y + s * h, z + s * d, s * 0.012]),
        8,
        2,
        [1, 0, 0]
      );
    }
  }
}
function hardware(a: Art, item: string, x: number, y: number, z: number, s: number) {
  const p = (u: number, v: number, w: number): Vec => [
    x + s * (0.95 * u + 0.312 * w),
    y + v * s,
    z + s * (0.95 * w - 0.312 * u),
  ];
  const shaft = (u: number) => p(u, 0.077 + 0.126 * u, 0);
  a.beam(split, shaft(-0.294), shaft(0.182), 0.044 * s, 0.036 * s, 12);
  if (a instanceof Sculpt) a.use('brass');
  for (let i = 0; i < 6; i++) {
    const u = -0.292 + i * 0.029;
    a.beam(i % 5 ? '#ae5326' : gold, shaft(u), shaft(u + 0.028), 0.052 * s, 0.051 * s, 12);
  }
  a.beam(gold, shaft(0.024), shaft(0.084), 0.051 * s, 0.048 * s, 12);
  const metal = '#465160',
    edge = '#b9c4cc';
  const face = (w: number, d: number, c: string, r: number) => {
    a.bevel(c, ...p(0.162, 0.092, w), s * r, s * r, d * s, 0.015 * s, 0.318);
  };
  face(0, 0.217, metal, 0.176);
  a.ring('#25323f', ...p(0.162, 0.184, 0), s * 0.049, s * 0.012, 15);
  a.ring(gold, ...p(0.162, 0.198, 0), s * 0.033, s * 0.023, 14);
  for (const side of [-1, 1]) {
    if (item === 'pick') {
      stroke(
        a,
        metal,
        [
          [...p(0.16, 0.091, 0.04 * side), 0.073 * s],
          [...p(0.13, 0.077, 0.155 * side), 0.034 * s],
          [...p(0.042, 0.049, 0.274 * side), 0.001 * s],
        ],
        10,
        3
      );
    } else if (item === 'axe' && side > 0) {
      a.grid(22, 6, (u, v) => {
        const d = sin(u * tau),
          h = 0.051 * (1 - 0.96 * v) * cos(u * tau);
        return [
          ...p(0.141 + d * (0.086 + 0.048 * v), 0.085 + h, 0.071 + 0.166 * v - 0.035 * d * d * v),
          v > 0.78 ? edge : metal,
        ];
      });
    } else {
      face(0.121 * side, 0.062, metal, 0.152);
      face(0.156 * side, 0.021, gold, 0.169);
      face(0.177 * side, 0.047, edge, 0.185);
    }
  }
}
