import { stroke, type Knot } from './sculpt';
import { Art, dark, gold, pi, split, timber, tint, wood, type Vec } from './art';

/** Tensioned canvas over a timber ridge, with individually sewn, hemmed
 * valances. Front and back have their own fall to expose the front row. */
export function canopy(
  a: Art,
  w: number,
  mid: number,
  front: number,
  back: number,
  red: string,
  cream: string,
  n: number
) {
  const stripe = w / n;
  const height = (x: number, v: number) => 3.274 + 0.14 * (x / (w * 0.5)) ** 2 - 0.653 * v - 0.071 * Math.sin(pi * v);
  // The canvas and frame use the same sag. Even from below, the cloth
  // sits on the rafters all the way out to the brass finials.
  const rail = (z: number, v: number) => {
    const pin = (i: number): Vec => {
      const x = (i * (w * 0.5 - 0.05)) / 3;
      return [x, height(x, v) - (v ? 0.078 : 0.087), z];
    };
    for (let i = -3; i < 3; i++) a.beam(timber, pin(i), pin(i + 1), 0.062, 0.062, 8);
  };
  rail(mid, 0);
  for (const side of [-1, 1]) {
    const z = side > 0 ? front : back;
    rail(z - side * 0.075, 1);
    for (let j = 0; j < n; j++) {
      const co =
          j === 0 || j === n - 1 || Math.abs(j - n * 0.5 + 0.5) < 0.51
            ? red
            : tint(cream, 0.933 + 0.088 * Math.sin(j * 3.64)),
        left = j * stripe - w * 0.5;
      function at(u: number, v: number): Vec {
        const x = left + u * stripe;
        const y = height(x, v) + (0.029 * Math.sin(pi * u) + 0.006 * Math.sin(5 * pi * u)) * (0.64 + 0.48 * v);
        return [x, y, mid + (z - mid) * v];
      }
      for (let k = 0; k < 6; k++) {
        const u0 = k / 6,
          u1 = (k + 1) / 6;
        for (let l = 0; l < 6; l++) {
          const v = l / 6,
            t = (l + 1) / 6;
          a.cloth(co, at(u0, v), at(u0, t), at(u1, t), at(u1, v), u0, u1, v, t);
        }
      }
      function hem(u: number, v: number): Vec {
        const [x, y] = at(u, 1);
        const loose = 0.167 + 0.033 * Math.sin((j + u) * 3.74) + 0.009 * Math.cos(u * 11.5);
        return [x, y - v * loose, z + side * v * (0.047 + 0.025 * Math.sin((j + u) * 4))];
      }
      for (let k = 0; k < 6; k++) {
        const u = k / 6,
          q = (k + 1) / 6;
        a.cloth(co, hem(u, 0), hem(u, 0.78), hem(q, 0.78), hem(q, 0), u, q, 0, 0.78);
        a.quad(tint(red, 0.783), hem(u, 0.78), hem(u, 0.89), hem(q, 0.89), hem(q, 0.78));
        a.quad(tint(co, 0.827), hem(u, 0.89), hem(u, 1), hem(q, 1), hem(q, 0.89));
      }
      a.beam('#694330', hem(0, 0), hem(0, 0.623), 0.009, 0.011, 5);
      if (j === 0 || j === n - 1) {
        const [x, y, v] = hem(j === 0 ? 0.074 : 0.926, 0.044);
        const foot: Vec = [x * 0.91, y - 0.414, v - side * 0.219];
        const line: Knot[] = [
          [x, y, v, 0.013],
          [x * 0.984, y - 0.131, v - side * 0.076, 0.011],
          [...foot, 0.013],
        ];
        stroke(a, '#8a6d48', line, 6, 2);
        a.box('#504637', ...foot, 0.066, 0.094, 0.074);
      }
    }
  }
  for (const s of [-1, 1]) {
    const x = s * (w * 0.5 - 0.066);
    for (const z of [front, back]) {
      const end = (v: number): Vec => [x, height(x, v) - 0.082, mid + (z - mid) * v];
      for (let j = 0; j < 3; j++) a.beam(wood, end(j / 3), end((j + 1) / 3), 0.115);
    }
    a.cyl('#3e5149', x, 3.414, mid, 0.051, 0.107, 0.144, 8);
    a.box(gold, x, 3.489, mid, 0.107, 0.049, 0.102);
  }
}

export function counterTrim(a: Art, w: number, front: number) {
  for (const s of [-1, 1]) {
    const x = s * (w * 0.5 - 0.113);
    a.plank('#785239', x, 0.485, front, 0.162, 0.773, 0.108);
    for (const y of [0.251, 0.722]) {
      a.box('#4f4638', x, y, front + 0.039, 0.176, 0.092, 0.076);
      a.orb('#937557', x, y, front + 0.091, 0.046);
    }
  }
  a.plank(split, 0, 0.166, front, w, 0.108, 0.112);
  a.plank('#533723', 0, 0.827, front, w, 0.137, 0.097);
  a.plank('#384338', 0, 0.579, front, w - 0.431, 0.374, 0.054);
  const n = Math.max(2, Math.round((w - 0.543) / 0.79));
  const d = (w - 0.522) / n;
  for (let j = 0; j < n; j++) {
    const x = (j + 0.5 - n * 0.5) * d;
    a.plank(tint('#484836', 0.886 + 0.14 * Math.sin(j * 4)), x, 0.592, front + 0.031, d - 0.016, 0.297, 0.019);
    for (const side of [-1, 1]) {
      a.box('#4d4036', x + side * (d * 0.5 - 0.034), 0.576, front + 0.046, 0.044, 0.412, 0.05);
      for (const k of [-1, 1])
        a.box('#957554', x + side * (d * 0.5 - 0.034), 0.576 + 0.167 * k, front + 0.076, 0.022, 0.022, 0.017);
    }
  }
}

// Shared strokes for enamel price and quantity tags on the two counters.
const numerals: Record<number, number[][]> = {
  0: [
    [0.21, 0.012],
    [0.02, 0.239],
    [0.02, 0.772],
    [0.211, 0.998],
    [0.541, 0.998],
    [0.741, 0.766],
    [0.741, 0.211],
    [0.545, 0.012],
    [0.21, 0.012],
  ],
  1: [
    [0.072, 0.736],
    [0.396, 0.981],
    [0.396, 0],
    [0.086, 0],
    [0.706, 0],
  ],
  4: [
    [0.59, 0],
    [0.59, 1],
    [0.013, 0.347],
    [0.788, 0.347],
  ],
  7: [
    [0, 1],
    [0.742, 1],
    [0.18, 0],
  ],
  8: [
    [0.374, 0.507],
    [0.033, 0.698],
    [0.033, 0.881],
    [0.203, 1],
    [0.535, 1],
    [0.699, 0.835],
    [0.699, 0.665],
    [0.374, 0.507],
    [0.018, 0.329],
    [0.018, 0.104],
    [0.194, 0],
    [0.548, 0],
    [0.741, 0.126],
    [0.741, 0.329],
    [0.374, 0.507],
  ],
  9: [
    [0.075, 0.032],
    [0.457, 0.032],
    [0.716, 0.271],
    [0.716, 0.781],
    [0.562, 0.989],
    [0.213, 0.989],
    [0.02, 0.823],
    [0.02, 0.64],
    [0.218, 0.482],
    [0.563, 0.482],
    [0.716, 0.586],
  ],
  2: [
    [0, 0.8],
    [0.16, 1],
    [0.58, 1],
    [0.76, 0.83],
    [0.75, 0.64],
    [0, 0],
    [0.78, 0],
  ],
  3: [
    [0, 0.93],
    [0.49, 1],
    [0.73, 0.83],
    [0.63, 0.61],
    [0.25, 0.55],
    [0.65, 0.48],
    [0.77, 0.2],
    [0.53, 0.01],
    [0.02, 0.06],
  ],
  5: [
    [0.73, 1],
    [0.06, 1],
    [0.01, 0.58],
    [0.5, 0.6],
    [0.75, 0.43],
    [0.73, 0.18],
    [0.52, 0],
    [0.05, 0.05],
  ],
  6: [
    [0.65, 0.99],
    [0.33, 0.96],
    [0.071, 0.72],
    [0, 0.32],
    [0.13, 0.064],
    [0.49, 0],
    [0.742, 0.16],
    [0.71, 0.388],
    [0.51, 0.56],
    [0.276, 0.56],
    [0.018, 0.39],
  ],
};
export function pricePlate(a: Art, x: number, y: number, z: number, price: number) {
  if (!numerals[price]) return;
  const pitch = -0.294,
    c = Math.cos(pitch),
    s = Math.sin(pitch);
  const p = (u: number, h: number, w: number): Vec => [x + u, y + h * c - w * s, z + h * s + w * c];
  a.bevel(dark, ...p(0, 0, 0.003), 0.466, 0.287, 0.061, 0.026, [pitch, 0, 0]);
  a.bevel('#c98b49', ...p(0, 0, 0.028), 0.431, 0.253, 0.039, 0.018, [pitch, 0, 0]);
  a.bevel('#ffe4a1', ...p(0, 0, 0.041), 0.411, 0.233, 0.031, 0.014, [pitch, 0, 0]);
  for (const side of [-1, 1])
    for (const end of [-1, 1]) a.orb('#91482a', ...p(0.187 * side, 0.091 * end, 0.056), 0.014, 0.014, 0.015);
  a.cyl('#ae541a', ...p(-0.096, 0, 0.064), 0.081, 0.081, 0.016, 24, [pi / 2 + pitch, 0, 0]);
  a.cyl('#ffbf34', ...p(-0.096, 0, 0.073), 0.069, 0.069, 0.011, 24, [pi / 2 + pitch, 0, 0]);
  a.box('#fff7c2', ...p(-0.096, 0.001, 0.081), 0.055, 0.055, 0.011, [pitch, 0, pi / 4]);
  const points = numerals[price].map(
    ([u, v]): Knot => [...p(0.032 + u * 0.152, (v - 0.5) * 0.157, 0.061), 0.016, 0.011]
  );
  const ink = '#4c251a';
  const path: Knot[] = [points[0]];
  for (let j = 1; j < points.length; j++) {
    const [x0, y0, z0] = points[j - 1],
      [x1, y1, z1] = points[j];
    const m = Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 0.035);
    for (let k = 1; k <= m; k++) {
      const f = k / m;
      path.push([x0 + f * (x1 - x0), y0 + f * (y1 - y0), z0 + f * (z1 - z0), 0.0165, 0.008]);
    }
  }
  stroke(a, ink, path, 6, 2);
  for (const [x0, y0, z0] of points) a.orb(ink, x0, y0, z0, 0.033, 0.032, 0.016, [pitch, 0, 0]);
}
// Riverside can have several sellers for the same item. A count refers
// to their combined stock and deliberately carries no currency symbol.
export function stockTag(a: Art, x: number, y: number, z: number, qty: number, width: number, depth: number) {
  if (!Number.isSafeInteger(qty) || qty < 1) return;
  const str = String(qty),
    scale = Math.min(1, width / 0.485, depth / 0.495);
  const w = Math.min(width * 0.84, (0.191 + str.length * 0.122) * scale);
  const h = 0.176 * scale;
  const pitch = -0.52,
    s = Math.sin(pitch),
    c = Math.cos(pitch);
  const at = (u: number, v: number, d: number): Vec => [x + u, y + c * v - s * d, z + s * v + c * d];
  a.box('#d9953a', x, y, z, w + 0.021 * scale, h + 0.021 * scale, 0.027 * scale, [pitch, 0, 0]);
  a.box('#15443f', ...at(0, 0, 0.013 * scale), w, h, 0.023 * scale, [pitch, 0, 0]);
  const size = Math.min(0.113 * scale, w / (1.24 + str.length * 1.06));
  const offset = -(str.length * 1.06 + 1) * size * 0.5;
  const point = (u: number, v: number) => at(offset + u * size, (v - 0.5) * size, 0.036 * scale);
  const stroke = (p: Vec, q: Vec) => a.beam('#fff3c7', p, q, size * 0.209, size * 0.187);
  for (const sign of [-1, 1]) stroke(point(0.44 + 0.256 * sign, 0.242), point(0.44 - 0.256 * sign, 0.751));
  for (let i = 0; i < str.length; i++) {
    const n = numerals[Number(str[i])];
    for (let j = 1; j < n.length; j++) {
      const u = 1.12 + i * 1.06;
      stroke(point(u + n[j - 1][0], n[j - 1][1]), point(u + n[j][0], n[j][1]));
    }
  }
}
