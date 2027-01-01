import { Art, gold, linen, pi, tint, type Vec } from './art';
import type { Plan } from './plan';

const dyes: Record<string, string> = {
  farmer: '#487451',
  hunter: '#56794a',
  healer: '#378182',
  fisher: '#346f97',
  forager: '#975478',
  carpenter: '#9a4c2f',
  cook: '#c0452c',
  baker: '#b03a32',
  miller: '#416292',
  woodcutter: '#873729',
  miner: '#415768',
  inn: '#266768',
  mill: '#346b8d',
  bakery: '#ab4333',
  workshop: '#924833',
};
export function dye(p: Plan) {
  return dyes[p.trade ?? p.kind] ?? ['#984232', '#487b6c', '#476784', '#8e556f'][p.seed % 4];
}

// A repeated four-pointed star from the door mats and woven coverlets.
function star(a: Art, x: number, y: number, z: number, w: number, c: string) {
  const tip = (i: number): Vec => {
    const t = (i * pi) / 4,
      s = w * (i % 2 ? 0.344 : 1);
    return [x + s * Math.sin(t), y, z + s * Math.cos(t)];
  };
  for (let i = 0; i < 8; i++) a.tri([x, y, z], tip(i), tip(i + 1), c, tint(c, i % 2 ? 1.136 : 0.77), c);
}

export function rug(a: Art, x: number, z: number, w: number, d: number, color: string, y = 0.008) {
  const fringe = Math.round(d / 0.117);
  a.surface('canvas', color, x, y, z, w, 0.015, d);
  for (const side of [-1, 1]) {
    a.box('#ecc880', x, y + 0.012, z + side * d * 0.451, w * 0.954, 0.01, 0.035);
    a.box('#f5dba1', x + side * w * 0.466, y + 0.012, z, 0.033, 0.01, d * 0.913);
    for (let j = 0; j < fringe; j++) {
      const u = z + ((j + 0.5) / fringe - 0.5) * d;
      a.box(linen, x + side * (w * 0.5 + 0.043), y - 0.001, u, 0.118, 0.009, 0.052);
    }
    const points = Math.max(2, Math.floor(w / 0.238));
    for (let j = 0; j < points; j++) {
      const dx = x + ((j + 0.5) / points - 0.5) * w * 0.845;
      a.box(j % 2 ? linen : gold, dx, y + 0.012, z + side * d * 0.344, 0.069, 0.01, 0.069, pi / 4);
    }
    const sx = x + side * w * 0.291;
    a.box('#d59745', sx, y + 0.011, z, d * 0.159, 0.013, d * 0.159, pi / 4);
    a.box(color, sx, y + 0.019, z, d * 0.095, 0.012, d * 0.095, pi / 4);
  }
  const size = Math.min(w, d) * 0.298;
  a.box('#ffcc78', x, y + 0.013, z, size, 0.012, size, pi / 4);
  a.box(tint(color, 0.794), x, y + 0.018, z, size * 0.811, 0.013, size * 0.811, pi / 4);
  star(a, x, y + 0.029, z, size * 0.463, linen);
}

export function inlaidRail(a: Art, x: number, y: number, z: number, w: number, count: number) {
  a.plank('#23665d', x, y, z, w, 0.144, 0.068);
  a.box('#e9a93f', x, y + 0.071, z + 0.038, w, 0.026, 0.025);
  for (let j = 0; j < count; j++) {
    const u = x + ((j + 0.5 - count / 2) * w) / count;
    a.box(j % 2 ? '#e8b557' : linen, u, y, z + 0.036, 0.059, 0.06, 0.027, [0, 0, pi / 4]);
  }
}
