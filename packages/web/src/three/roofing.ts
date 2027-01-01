import { Art, dark, tint, type Tint, type Vec } from './art';
import { gain, swatch } from './paint';
import { sin, cos } from './sculpt';

/** A hand-split slate. Each stone has its own rake, edge fracture and
 * thickness, but the covered end always reaches under the previous row.
 * The horizontal and vertical texture axes follow the joint and the fall. */
export function tile(
  a: Art,
  color: Tint,
  x: number,
  y: number,
  z: number,
  side: number,
  angle: number,
  width: number,
  length: number,
  seed: number,
  gable: boolean,
  limit = Infinity
) {
  const t = angle - 0.092 + 0.031 * (seed - 0.5),
    c = cos(t),
    s = sin(t);
  const blue = swatch('slate', seed * 194);
  const face = tint(color, gain.slate);
  const depth = 0.031 + 0.014 * seed;
  const split = Math.round(1 + 3 * seed);
  const course = sin(x * 11.3 + z * 0.719);
  const point = (u: number, v: number, under = 0): Vec => {
    const lip = Number(v === 1);
    const corner = u === 0 || u === 1 ? 0.012 + 0.012 * seed : 0;
    const chip = Math.abs(u * 5 - split) < 0.02 && seed > 0.6 ? 0.014 : 0;
    const d =
      (v - 0.5) * length +
      lip * (0.006 * sin(u * 16 + seed * 77) + 0.021 * (seed - 0.5) - chip - corner + 0.007 * course);
    const h =
      depth + 0.006 * seed * v - 0.051 * under + 0.006 * (u - 0.5) * sin(183 * seed) + 0.004 * sin(3 * u + seed * 63);
    return [side * Math.min(limit, x + c * d + s * h), y - s * d + c * h, z + side * (u - 0.5) * width];
  };
  // A sliver of freshly exposed material catches light along a broken edge.
  a.grid(
    5,
    2,
    (u, v) => {
      const l = 0.666 + 0.342 * v + 0.029 * sin(u * 14 + seed * 5);
      return [...point(u, v), face, l];
    },
    false,
    blue
  );
  a.grid(
    5,
    2,
    (u, _v, _i, j) => {
      const h = j === 0 ? 0 : j === 1 ? 0.151 : 1.68;
      const p = point(u, 1, h);
      p[0] += side * (j === 1 ? 0.002 : -0.003 * j);
      return [...p, color, j === 0 ? 1.16 : j === 1 ? 0.79 : 0.383];
    },
    false
  );
  if (gable)
    for (const u of [0, 1])
      a.grid(2, 1, (v, lower) => [...point(u, v, lower * 1.61), color, 0.85 - 0.396 * lower], false);
}
/** A line of folded zinc cappings, individually crimped over the joint. */
export function ridge(a: Art, h: number, run: number, count: number, colour: Tint, r: () => number) {
  const length = run / count;
  const lead = tint(colour, 0.78);
  const profile = [
    [-0.209, -0.028],
    [-0.204, 0.015],
    [-0.061, 0.142],
    [-0.041, 0.18],
    [0.041, 0.18],
    [0.061, 0.142],
    [0.204, 0.015],
    [0.209, -0.028],
  ];
  const y = h + 0.139;
  a.box(dark, 0, h + 0.118, 0, 0.297, 0.141, run + 0.146);
  for (let i = 0; i < count; i++) {
    const z = length * (i - count * 0.5);
    const shade = tint(lead, 0.919 + 0.192 * r());
    a.grid(
      profile.length - 1,
      4,
      (_u, _v, j, k) => {
        const [x, dy] = profile[profile.length - j - 1];
        const raised = k === 1 || k === 2;
        const step = [-0.049, -0.034, -0.013, 0.015, length - 0.047][k];
        return [x, y + dy + (raised ? 0.018 : 0), z + step, shade, [0.587, 1.416, 1.06, 0.721, 0.977][k]];
      },
      false
    );
  }
  for (const side of [-1, 1]) {
    const z = side * (0.5 * run + 0.069);
    const timber = '#554337';
    a.tri([-0.223, y, z], [0.223, y, z], [0, y + 0.192, z], timber);
    a.plank(timber, 0, y - 0.084, z, 0.199, 0.368, 0.131);
    a.box('#423b36', 0, y + 0.043, z + side * 0.079, 0.237, 0.094, 0.041);
    a.box('#9c8059', 0, y + 0.043, z + side * 0.106, 0.051, 0.051, 0.026);
  }
}
/** Taper the flat slates on the octagonal mill cap toward the hub. */
export function roundTile(
  a: Art,
  color: Tint,
  t: number,
  arc: number,
  y: number,
  r: number,
  h: number,
  s: number,
  edge: number
) {
  const face = tint(color, gain.slate);
  const point = (u: number, v: number, lip = 0): Vec => {
    const angle = t + u * arc;
    const w = r - 0.455 * (1 - v) + 0.009 * sin(u * 4 + t);
    const q = (edge + 0.008 * sin(u * 12 + t)) * v + 0.398 * (1 - v) + lip;
    return [sin(angle) * w * s, y + q * s, cos(angle) * w * s];
  };
  a.grid(4, 2, (u, v) => [...point(u, v), face, 0.731 + 0.363 * v], false, swatch('slate', t * 138.61 + h));
  a.grid(4, 1, (u, v) => [...point(u, 1, -0.059 * v), color, 1.069 - 0.681 * v], false);
}
