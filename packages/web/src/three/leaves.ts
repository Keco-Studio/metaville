import { surface } from './surface';
import type * as T from 'three';
import { Art, between, pi, seeded, tau, tint, type Vec, type Tint } from './art';
import { bark, bud, bough, willow, pine } from './paint';
import { clamp } from './space';

export const green = ['#245038', '#496b3d', '#698544', '#8fa047', '#aeb65a'];
export const cool = ['#24483b', '#305f4e', '#447860', '#679368', '#99b16c'];
export const amber = ['#884329', '#af5628', '#d5712d', '#d19530', '#e2b949'];
export const lime = ['#40592b', '#6a7c33', '#8c993e', '#b1b94f', '#c9be5b'];

/** Fold the blade along its vein. Colour the two faces separately so even
 * tiny leaves pick up the direction of the sunlight. */
export function leaf(a: Art, from: Vec, length: number, width: number, yaw: number, rise: number, c: Tint) {
  const [x, y, z] = from;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  a.grid(
    2,
    4,
    (u, v) => {
      const k = Math.sin(pi * v),
        e = u - 0.5;
      const dx = -e * width * (0.022 + k ** 0.758);
      return [
        x + sin * length * v + cos * dx,
        y + rise * v + width * k * (0.375 - 0.59 * Math.abs(e)),
        z + cos * length * v - sin * dx,
        c,
        0.692 + 0.427 * v + (0.471 - 0.77 * Math.abs(e)) * k + e * 0.3,
      ];
    },
    false
  );
}
/** A curved spray, growing from a real branch. The bend and the rolled
 * sides are important in low camera views, especially across the river. */
function spray(
  a: Art,
  x: number,
  y: number,
  z: number,
  angle: number,
  width: number,
  length: number,
  rise: number,
  curl: number,
  lean: number,
  colour: Tint,
  map: readonly [number, number],
  fine: boolean,
  ribs?: Vec[]
) {
  const s = Math.sin(angle),
    c = Math.cos(angle);
  const sample = (u: number, v: number): [number, number, number, Tint, number] => {
    const e = 0.5 - u;
    const w = e * width,
      reach = length * v - Math.abs(e) * width * 0.153;
    return [
      x + reach * s + w * c,
      y + v * rise + v * (1 - v) * curl + w * lean - e * e * width * 0.35,
      z + reach * c - w * s,
      colour,
      0.61 + v * 0.611 + e * 0.19,
    ];
  };
  a.grid(fine ? 2 : 1, 2, sample, false, map);
  if (ribs) {
    const [px, py, pz] = sample(0.5, 0.5);
    ribs.push([px, py, pz]);
  }
}
// A branch splits into individual leaf stems. Leave sky between the limbs.
// Colour varies through the crown, particularly beneath an overhang.
// `ribs`, if given, receives the middle of each spray's midrib, where fruit can hang.
export function leaves(
  a: Art,
  x: number,
  y: number,
  z: number,
  s: number,
  pal: string[],
  r: () => number,
  detail = true,
  skinny = 1,
  ribs?: Vec[]
) {
  const h = s * skinny;
  const column = skinny > 1.45;
  const phase = r() * tau;
  const shrub = !detail && s < 0.84;
  const groups = detail ? (column ? 13 : 11) : shrub ? 5 : 8;
  const forks = detail ? (column ? 3 : 4) : 3;
  const count = detail ? 9 : 6;
  const limb = column ? 0.197 : 0.261;
  const core: Vec = [x, y - h * 0.396, z];
  const leader: Vec = [x + 0.061 * s * Math.sin(phase), y + h * 0.638, z + 0.081 * s * Math.cos(phase)];
  if (!shrub) a.beam('#58402c', core, leader, s * (column ? 0.118 : 0.06), 0.016, 6);
  for (let j = 0; j < groups; j++) {
    // Irregular platforms leave the trunk visible between large branches.
    const theta = phase + j * 2.39996;
    const t = (j + r() * 0.47) / groups;
    const basal = column ? -0.59 : -0.47;
    const height = basal + (0.72 - basal) * t;
    const spread = column
      ? 0.717 - 0.388 * Math.pow(t, 2)
      : (0.797 + 0.114 * Math.sin(t * 4.22)) * (1 - 0.593 * Math.pow(t, 3));
    const extent = spread * (0.683 + 0.443 * r());
    const high = height - 0.088 + 0.189 * r();
    const origin: Vec = [x, y + h * Math.max(-0.438, height - 0.366), z];
    const tip: Vec = [x + Math.sin(theta) * s * extent, y + high * h, z + Math.cos(theta) * s * extent];
    if (!shrub) a.beam('#70503b', origin, tip, s * (detail ? 0.034 : 0.027), s * 0.012, detail ? 5 : 3);
    for (let k = 0; k < forks; k++) {
      const angle = theta + (k === 0 ? 0 : (k % 2 ? -1 : 1) * (0.58 + 0.76 * r()));
      const offset = k === 0 ? 0.28 : limb * (0.86 + 0.348 * r());
      const pull = k === 0 ? 0.091 : 0.253 * r();
      const aim: Vec = [
        tip[0] + s * (Math.sin(angle) * offset - pull * Math.sin(theta)),
        tip[1] + h * ((k === 0 ? 0.007 : 0.06) + r() * 0.31 - (k === 1 ? 0.151 : 0.077)),
        tip[2] + s * (Math.cos(angle) * offset - pull * Math.cos(theta)),
      ];
      const f = clamp(3.2 * t + 0.75 * r() + 0.17 * k - 0.45, 0, 3.999),
        tone = Math.floor(f);
      const col = between(pal[tone], pal[tone + 1], f - tone);
      if (detail) a.beam('#685134', tip, aim, 0.014 * s, 0.004 * s, 3);
      for (let i = 0; i < count; i++) {
        const turn = angle + 2.4 * i + r() * 0.71;
        const v = (i + 0.28) / count;
        const r1 = 0.32 + 0.81 * Math.sin(v * pi);
        const length = (shrub ? 0.62 : detail ? 0.584 : 0.675) * s * (0.73 + 0.42 * r()) * r1;
        const rise = (v - 0.288) * h * (shrub ? 0.676 : column ? 0.361 : 0.51) + s * (r() - 0.5) * 0.188;
        const start = i % 2 ? 0.133 : 0.64;
        const shade = tint(col, (0.897 + 0.473 * r()) * (0.94 + 0.689 * v));
        spray(
          a,
          aim[0] + (tip[0] - aim[0]) * start,
          aim[1] + (tip[1] - aim[1]) * start,
          aim[2] + (tip[2] - aim[2]) * start,
          turn,
          length * (i % 4 ? 1.213 : 0.847),
          length,
          rise,
          s * (r() * 0.306 + 0.447),
          (r() - 0.5) * 1.712,
          shade,
          i % 4 ? bough : bud,
          detail && i % 2 === 1,
          ribs
        );
      }
    }
  }
}

/** Balsam fir. Each whorl has a rising central rib and a drooping, rotated
 * fan of needle sprays. The lower, sparse shelves show the wood between. */
export function fir(
  a: Art,
  x: number,
  y: number,
  z: number,
  h: number,
  pal: string[],
  r: () => number,
  detail: boolean,
  base = 0.21
) {
  const tiers = detail ? 11 : 8;
  const spin = r() * tau;
  a.beam('#604132', [x, y + 0.531 * h, z], [x, y + h, z], h * 0.023, h * 0.003, 6);
  for (let j = 0; j < tiers; j++) {
    const level = j / tiers;
    const count = Math.round((detail ? 10 : 8) - 4 * level + r() * 1.71);
    const w = h * (0.275 - 0.245 * level) * (0.883 + r() * 0.23);
    const p = level * 3.43;
    const c = between(pal[Math.floor(p)], pal[Math.floor(p) + 1], p % 1);
    const phase = spin + j * 1.71;
    for (let i = 0; i < count; i++) {
      const turn = phase + (tau * (i + r() * 0.36)) / count;
      const sn = Math.sin(turn),
        cs = Math.cos(turn);
      const length = w * (0.624 + r() * 0.557);
      const b = y + h * (base + (0.97 - base) * level + (r() - 0.4) * 0.052);
      const lift = h * (0.073 * level - 0.043 + r() * 0.054);
      const shade = tint(c, 0.64 + r() * 0.357);
      if (j < 3 && detail)
        a.beam(
          '#694b35',
          [x, b, z],
          [x + sn * length * 0.878, b + lift * 0.78, z + cs * length * 0.878],
          h * 0.0083,
          h * 0.002,
          4
        );
      const n = detail ? 9 : 6;
      for (let k = 0; k < n; k++) {
        const sign = k === 0 ? 0 : k % 2 ? -1 : 1;
        const d = k === 0 ? 0.652 : Math.floor((k - 1) / 2) * 0.19 + 0.086;
        const d1 = length * d;
        const reach = length * (k === 0 ? 0.508 : 0.738 - 0.388 * d);
        const dip = lift * 0.581 - (0.056 + 0.084 * r()) * length;
        const col = tint(shade, 0.97 + d * 0.714 + r() * 0.316);
        spray(
          a,
          x + sn * d1,
          b + d * lift,
          z + cs * d1,
          turn + sign * (0.991 - 0.64 * d + r() * 0.353),
          reach * (detail ? 0.981 : 1.26),
          reach,
          k === 0 ? lift * 0.421 + 0.046 * length : dip,
          0.27 * length,
          sign * (0.387 + 0.621 * r()),
          col,
          pine,
          detail && k % 4 === 0
        );
      }
    }
  }
}

/** The base swells out into roots. The bend is small enough that chopping
 * and pathfinding can keep their existing tree centres. */
export function trunk(
  a: Art,
  x: number,
  y: number,
  z: number,
  h: number,
  r: number,
  phase: number,
  fine: boolean,
  colour: Tint = '#765948'
) {
  const lean = Math.sin(phase) * r * 0.42;
  a.grid(
    fine ? 18 : 8,
    fine ? 9 : 4,
    (u, v) => {
      const t = u * tau,
        flutes = Math.sin(t * 5 + v * 3.8 + phase);
      const f = (1 - v) ** 8;
      const rad = r * (1 - v * 0.451 + (0.53 + flutes * 0.293) * f + 0.057 * flutes);
      return [
        x + Math.sin(t) * rad + lean * Math.sin(v * 5),
        y + h * (v * 0.647 - 0.031),
        z + Math.cos(t) * rad + r * 0.276 * Math.sin(v * 9),
        colour,
        0.963 + 0.128 * flutes + v * 0.174 - 0.34 * f,
      ];
    },
    false,
    bark
  );
  if (!fine) return;
  for (let j = 0; j < 5; j++) {
    const t = (j * tau) / 5 + phase,
      s = Math.sin(t),
      c = Math.cos(t);
    const len = r * (2.5 + 0.63 * Math.sin(7 * t));
    a.grid(
      8,
      4,
      (u, v) => {
        const b = u * tau,
          d = len * v,
          side = (Math.cos(b) * (0.671 - 0.596 * v) + 0.23 * Math.sin(v * 4)) * r;
        return [
          x + s * d + c * side,
          y + r * ((1 - v) ** 2 * 1.7 - 0.22 + (0.987 - v * 0.816) * Math.sin(b)),
          z + c * d - s * side,
          colour,
          0.778 + 0.24 * Math.sin(b),
        ];
      },
      false,
      bark
    );
  }
}

export function curtains(a: Art, x: number, y: number, z: number, s: number, pal: string[]) {
  const r = seeded(Math.floor(x * 8312 - z * 132));
  // A willow's hanging branch sprays arc out and hang at different lengths.
  for (let i = 0; i < 41; i++) {
    const theta = i * 2.39996;
    const w = s * (0.241 + r() * 0.141);
    const h = s * (0.217 + 0.391 * r());
    const rootY = y + s * (0.648 + r() * 0.136);
    const spin = theta + (r() - 0.5) * 0.97;
    const tint1 = between(pal[1], pal[4], r() * 0.71 + 0.23);
    const dx = Math.sin(theta),
      dz = Math.cos(theta);
    if (i % 2 === 0)
      a.beam(
        '#63452d',
        [x + w * dx * 0.54, rootY - 0.103 * s, z + w * dz * 0.54],
        [x + w * dx, rootY, z + w * dz],
        s * 0.012,
        s * 0.005,
        4
      );
    a.grid(
      2,
      6,
      (u, v) => {
        const angle = spin + 1.4 * v;
        const side = (u - 0.5) * s * (0.136 + 0.121 * v);
        const d = w * (1 + 0.116 * Math.sin(v * 4));
        return [
          x + dx * d + Math.cos(angle) * side,
          rootY - h * v,
          z + dz * d + Math.sin(angle) * side,
          tint1,
          0.92 + 0.457 * Math.cos(4.1 * v + 0.88),
        ];
      },
      false,
      willow
    );
  }
}

export function rustle(shader: T.WebGLProgramParametersWithUniforms, clock: { value: number }) {
  surface(shader, 'leaf');
  shader.uniforms.breeze = clock;
  shader.vertexShader =
    'uniform float breeze;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vec3 root=(modelMatrix*vec4(position,1.)).xyz;
    float phase=.68*root.x+.313*root.z;
    float sway=sin(1.26*breeze+phase)+.32*sin(2.64*breeze+.68*phase+root.y);
    float h=smoothstep(.57,4.21,position.y);
    transformed.x+=h*(.066*sway+.018*sin(breeze*4.+phase*4.1+root.y*2.5));
    transformed.z+=h*.028*sin(2.3*breeze+.65*root.z);
  `
    );
}

/** The first fork leaves a grain ridge at the collar and bends out
 * before turning back toward the light. */
export function branch(
  a: Art,
  x: number,
  y: number,
  z: number,
  angle: number,
  h: number,
  rad: number,
  fine: boolean
) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  function fork(j: number) {
    const theta = angle + j * 0.811,
      cs = Math.cos(theta),
      sn = Math.sin(theta);
    const origin = j ? 0.588 : 0;
    const width = j ? 0.387 : 0.74,
      length = j ? 0.163 : 0.243;
    a.grid(
      fine ? 9 : 6,
      fine ? 6 : 3,
      (u, v) => {
        const t = u * tau;
        const k = v * 0.827 + 0.208 * Math.sin(v * 2.86);
        const d = length * h * k;
        const f = rad * (width - v * 0.254 + 0.128 * Math.exp(-v * 16)) * (1 + 0.088 * Math.sin(t * 4 + v));
        const h1 = 0.219 + origin * 0.367 + (j ? 0.124 : 0.384) * v;
        return [
          x + cs * d + c * origin * 0.27 * h + f * Math.sin(t),
          y + h1 * h + f * 0.352 * Math.sin(t),
          z + sn * d + s * origin * 0.27 * h + f * Math.cos(t),
          '#805a41',
          0.897 + 0.183 * k + 0.142 * Math.sin(t),
        ];
      },
      false,
      bark
    );
  }
  fork(0);
  if (fine) fork(angle % 2 > 1 ? -1 : 1);
}

/** A lower canopy for the instanced forest beyond the paths. Three
 * drooping sprays share each branch. The lower whorls are ragged and
 * open, and the upright leader extends beyond the last fork. */
export function forestFir(a: Art, seed: number) {
  const r = seeded(seed);
  a.cyl('#bd9572', 0, 0.447, 0, 0.006, 0.026, 0.931, 7);
  const sway = 0.039 * r() - 0.021;
  for (let i = 0; i < 9; i++) {
    const h = i / 9;
    const count = 8 - Math.floor(h * 3);
    const w = 0.29 - 0.227 * h;
    for (let j = 0; j < count; j++) {
      const t = (tau * (j + r() * 0.38)) / count + i * 1.756;
      const y = 0.202 + h * 0.757 + r() * 0.071;
      const reach = w * (0.627 + 0.639 * r());
      const rise = 0.097 * h - 0.079 + 0.071 * r();
      const shade = tint('#e4eee5', (0.433 + 0.88 * h + r() * 0.29) * (j % 3 === 2 ? 0.74 : 1));
      const x = sway * h;
      spray(a, x, y, 0, t, reach * 1.16, reach * 1.17, rise, reach * 0.387, r() * 0.36 - 0.18, shade, pine, false);
      if (i === 8) continue;
      for (const sign of [-1, 1]) {
        const l = reach * (0.191 + r() * 0.25);
        spray(
          a,
          x + Math.sin(t) * l,
          y + rise * 0.231,
          Math.cos(t) * l,
          t + sign * (0.601 + r() * 0.54),
          reach * 0.664,
          reach * 0.732,
          rise * 0.62 - 0.24 * reach,
          0.247 * reach,
          sign * (0.463 + r() * 0.646),
          tint(shade, 0.784 + r() * 0.476),
          pine,
          false
        );
      }
    }
  }
  for (let j = 0; j < 4; j++)
    spray(a, sway, 0.872, 0, j * 1.57, 0.098, 0.038, 0.169, 0.037, 0.381, '#f1efc4', pine, false);
}
