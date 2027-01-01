import { Art, between, dark, timber, tint, type Tint, type Vec } from './art';
import { sin, cos, stroke, type Knot } from './sculpt';

const black = '#342f29',
  iron = '#4c473d',
  tin = '#706555',
  lead = '#514c45';
/** A pair of strap hinges, a pintle and an iron stay keep each leaf
 * slightly away from the limewash. Rotate all the fittings on its pin. */
export function shutterBoards(a: Art, side: number, paint: Tint, opening: number) {
  const s = side,
    angle = -s * opening;
  const at = (x: number, h: number, z: number): Vec => [
    s * (0.531 + x * cos(opening) - z * sin(opening)),
    h,
    0.127 + x * sin(opening) + z * cos(opening),
  ];
  const wood = between(paint, '#624930', 0.161);
  for (let k = 0; k < 3; k++) {
    const x = 0.081 + 0.14 * k;
    a.plank(tint(wood, k === 1 ? 1.036 : 0.915), ...at(x, 0, 0), 0.137, 1.061, 0.056, angle);
  }
  a.beam(tint(wood, 0.72), at(0.069, 0.332, 0.036), at(0.38, -0.328, 0.036), 0.046, 0.031);
  for (const v of [-1, 1]) {
    const y = v * 0.358;
    a.plank(tint(wood, 1.12), ...at(0.219, y, 0.039), 0.426, 0.076, 0.036, angle);
    a.box(black, ...at(0.172, y, 0.061), 0.344, 0.042, 0.023, angle);
    a.box(iron, ...at(0.344, y, 0.063), 0.041, 0.041, 0.021, [0, angle, 0.785]);
    a.box(tin, ...at(0.129, y, 0.077), 0.022, 0.021, 0.015, angle);
    a.cyl(iron, ...at(-0.012, y, 0.026), 0.018, 0.019, 0.121, 8);
    a.box(black, ...at(-0.025, y, 0.018), 0.067, 0.065, 0.024, angle);
  }
  const end = at(0.332, -0.606, 0.034);
  a.beam(iron, [end[0], end[1], 0.014], end, 0.018, 0.021, 6);
  a.box(tin, end[0], -0.569, end[2], 0.029, 0.123, 0.046, [0, angle, 0.22 * s]);
}

/** The lead network sits in front of the glass and its lit counterpart,
 * so the pattern holds through sunrise. */
export function lattice(a: Art, x: number, y: number) {
  for (const s of [-1, 1]) {
    a.beam(lead, [x - 0.17, y - 0.191 * s, 0.178], [x + 0.17, y + 0.191 * s, 0.178], 0.014, 0.012);
    for (const p of [-1, 1]) a.beam(lead, [x, y + 0.193 * p, 0.178], [x + 0.176 * s, y, 0.178], 0.013, 0.014);
  }
}

export function vent(a: Art, y: number, z: number, face: number) {
  a.plank(dark, 0, y, z, 0.511, 0.411, 0.066);
  for (let i = -2; i <= 2; i++) {
    a.plank(i % 2 ? timber : '#604431', 0, y + i * 0.077, z + 0.057 * face, 0.462, 0.049, 0.122, [
      face * 0.391,
      0,
      0,
    ]);
  }
  for (const s of [-1, 1]) {
    a.plank(timber, s * 0.239, y, z + 0.066 * face, 0.052, 0.475, 0.137);
    a.plank(timber, 0, y + s * 0.209, z + 0.066 * face, 0.586, 0.063, 0.147);
  }
}

export function gutter(a: Art, side: number, x: number, y: number, z: number, run: number) {
  const span = run / 2,
    metal = '#4f5146';
  const px = x * side;
  // The zinc trough is open above. The outlet sits lower than the rim.
  a.grid(
    7,
    1,
    (u, v) => {
      const angle = (u - 0.5) * Math.PI * 1.077;
      return [
        px + 0.092 * sin(angle),
        y - 0.089 * cos(angle),
        z - span + run * v,
        metal,
        0.52 + 0.56 * Math.abs(sin(angle)),
      ];
    },
    false
  );
  for (const s of [-1, 1])
    a.beam(lead, [px + s * 0.091, y + 0.004, z - span], [px + s * 0.091, y + 0.004, z + span], 0.012, 0.012, 6);
  const n = Math.ceil(run / 1.48);
  for (let i = 0; i <= n; i++) {
    const at = z + (i / n - 0.5) * (run - 0.169);
    a.box(black, side * (x - 0.079), y - 0.106, at, 0.344, 0.031, 0.041);
    a.box(iron, side * (x + 0.095), y - 0.046, at, 0.028, 0.117, 0.04);
  }
  for (const end of [-1, 1]) a.box(iron, px, y - 0.034, z + end * span, 0.178, 0.099, 0.022);
}
export function catchment(a: Art, side: number, eave: number, height: number, back: number) {
  const x = eave * side,
    z = back + 0.53;
  if (height < 1.89) return;
  const line: Knot[] = [
    [x, height - 0.044, z, 0.069],
    [x, height - 0.21, z, 0.055],
    [x - 0.032 * side, height - 0.281, z, 0.053],
    [x - 0.242 * side, height - 0.402, z, 0.055],
    [x - 0.28 * side, height - 0.478, z, 0.053],
    [x - 0.28 * side, 0.399, z, 0.054],
    [x - 0.315 * side, 0.234, z, 0.053],
    [x - 0.446 * side, 0.113, z, 0.059],
  ];
  stroke(a, '#5b574b', line, 10, 3, [0, 0, 1]);
  for (const v of [0.44, height * 0.471, height - 0.67]) {
    a.box(iron, side * (eave - 0.34), v, z, 0.157, 0.034, 0.04);
    a.ring('#4a4036', side * (eave - 0.28), v, z, 0.065, 0.062, 12);
  }
  a.surface('stone', '#776957', x - 0.431 * side, 0.038, z, 0.384, 0.081, 0.369);
}
