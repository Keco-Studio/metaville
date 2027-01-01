import { surface } from './surface';
import type * as T from 'three';
import { Art, between, pi, tau, type Tint, type Vec } from './art';
import { sin, cos, stroke, type Knot } from './sculpt';
import { leaf } from './leaves';

/** Turn each petal on its own shallow cup. The colour deepens where
 * the petals meet and a low dome of pollen catches the light. */
export function blossom(a: Art, base: Vec, c: Tint, size: number, turn = 0) {
  const [x, y, z] = base,
    n = 5 + Number(Math.sin(turn * 7) > 0.448);
  const rim = between(c, '#fff8e0', 0.142),
    large = size > 0.098;
  for (let i = 0; i < n; i++) {
    const t = (i * tau) / n + turn,
      s = sin(t),
      w = cos(t);
    const len = 0.91 + 0.134 * cos(i * 4.96 + turn),
      rise = 0.248 + 0.211 * sin(i * 2.18 + turn);
    a.grid(
      large ? 4 : 2,
      large ? 5 : 3,
      (u, v) => {
        const k = sin(pi * v),
          j = (u - 0.5) * 2;
        const d = v * len + 0.045 * (1 - v);
        const e = j * (0.408 * k ** 0.533 + 0.039);
        return [
          x + (d * s + e * w) * size,
          y + size * (v * rise + 0.137 * j * j * k + 0.046 * d ** 3),
          z + (d * w - e * s) * size,
          v > 0.72 ? rim : c,
          0.561 + 0.591 * v + 0.16 * Math.abs(j),
        ];
      },
      false
    );
  }
  a.grid(large ? 11 : 7, 3, (u, v) => {
    const r = size * 0.321 * cos(pi * 0.5 * v);
    return [
      x + r * sin(u * tau),
      y + size * (0.049 + sin(pi * 0.5 * v) * 0.249),
      z + r * cos(u * tau),
      v < 0.53 ? '#ec8417' : '#ffcd28',
      0.779 + 0.406 * v,
    ];
  });
  if (large)
    for (let j = 0; j < 5; j++) {
      const t = (j * tau) / 5 + turn;
      const px = x + 0.152 * size * sin(t),
        pz = z + 0.152 * size * cos(t);
      a.tri(
        [px - size * 0.062, y + 0.211 * size, pz],
        [px + 0.062 * size, y + 0.213 * size, pz],
        [px, y + 0.379 * size, pz + 0.062 * size],
        '#e5820c',
        '#fcaa18',
        '#ffed72',
        [0, 1, 0]
      );
    }
}

export function cabbage(a: Art, x: number, y: number, z: number, s: number, yaw: number) {
  for (let j = 0; j < 13; j++) {
    const t = yaw + 2.398 * j,
      p = j / 12,
      st = sin(t),
      ct = cos(t);
    const c = between('#327251', '#c1dd52', 0.067 + 0.867 * p),
      pale = between(c, '#f2ffb2', 0.314);
    const point = (u: number, v: number): Vec => {
      const w = (u - 0.5) * 2;
      const r = sin(pi * v) ** 0.66;
      const edge = (0.012 + 0.164 * r) * w * (1 - 0.603 * p);
      const spread = 0.315 - 0.22 * p,
        reach = spread * v + (0.036 + 0.107 * p) * r - 0.097 * p * v ** 4;
      const rim = v * v * (0.024 * sin(18 * u + j) + 0.018 * cos(13 * u + 7 * v));
      const h = 0.167 * p + (0.138 + p * 0.143) * v + 0.067 * w * w * r - 0.056 * v ** 3 + rim;
      return [x + s * (reach * st + edge * ct), y + s * h, z + s * (reach * ct - edge * st)];
    };
    a.grid(
      6,
      6,
      (u, v, i) => [...point(u, v), i === 3 || v > 0.98 ? pale : c, 0.671 + 0.424 * v + 0.143 * sin(u * 28 + j)],
      false
    );
    if (j < 9) {
      const line: Knot[] = [];
      for (let i = 0; i <= 4; i++) line.push([...point(0.5, i * 0.24), s * (0.012 - 0.0024 * i)]);
      stroke(a, pale, line, 4, 1);
    }
  }
  a.orb('#a4c650', x, y + 0.235 * s, z, 0.281 * s, 0.248 * s, 0.292 * s, yaw);
}
export function pumpkin(a: Art, x: number, y: number, z: number, s: number, yaw: number) {
  a.grid(35, 11, (u, v) => {
    const lat = (v - 0.5) * pi,
      t = tau * u + yaw,
      rib = cos(7 * t + yaw);
    const r = 0.176 * s * cos(lat) ** 0.771 * (1 + 0.091 * rib);
    const h = sin(lat) * (0.147 - 0.037 * v ** 10) + 0.004 * rib;
    return [
      x + sin(t) * r,
      y + s * (0.151 + h),
      z + cos(t) * r,
      between('#dc4710', '#ff901b', v * v),
      0.877 + 0.129 * rib + 0.092 * sin(t * 14),
    ];
  });
  stroke(
    a,
    '#61742f',
    [
      [x, y + 0.25 * s, z, 0.044 * s],
      [x + 0.008 * s, y + 0.317 * s, z, 0.026 * s],
      [x + 0.056 * s, y + 0.354 * s, z - 0.022 * s, 0.024 * s],
      [x + 0.055 * s, y + 0.381 * s, z - 0.044 * s, 0.022 * s],
    ],
    8,
    2,
    [1, 0, 0],
    4
  );
  leaf(a, [x, y + 0.312 * s, z], 0.163 * s, 0.109 * s, yaw, -0.031 * s, '#669937');
}

/** A cedar trough with wrought iron straps hanging outside the rail.
 * In plan the long axis follows the bridge, even across north-south rivers. */
export function railFlowers(a: Art, x: number, y: number, z: number, alongX: boolean, side: number) {
  const loc = (u: number, h: number, v: number): Vec => [
    x + (alongX ? u : v * side),
    y + h,
    z + (alongX ? v * side : u),
  ];
  const plank = (c: string, u: number, h: number, v: number, w: number, height: number, d: number) =>
    a.plank(c, ...loc(u, h, v), w, height, d, alongX ? 0 : Math.PI / 2);
  plank('#884523', 0, 0, 0.189, 1.076, 0.211, 0.281);
  plank('#c08448', 0, 0.103, 0.189, 1.126, 0.068, 0.331);
  for (const t of [-1, 1]) {
    plank('#2e514e', t * 0.394, 0, 0.189, 0.049, 0.265, 0.36);
    plank('#2e514e', t * 0.394, 0.063, 0, 0.046, 0.308, 0.076);
    a.lump('#f9bd59', ...loc(t * 0.394, 0.008, 0.372), 0.042, 0.043, 0.044, 0, 0);
  }
  for (let n = 0; n < 11; n++) {
    const p = loc((n - 5) * 0.093, 0.168 + 0.035 * Math.cos(n * 2.38), 0.189 + 0.074 * Math.sin(n * 2.84));
    for (const i of [-1, 1])
      leaf(
        a,
        p,
        0.139,
        0.093,
        1.6 + n * 1.21 + i * 1.04,
        n % 2 === 1 ? 0.087 : -0.031,
        i < 0 ? '#3e762d' : '#689433'
      );
    a.orb('#437b38', ...p, 0.119, 0.14, 0.147);
    leaf(a, p, 0.166, 0.092, n * 2.154, 0.123, '#76ab38');
    blossom(a, [p[0], p[1] + 0.087, p[2] + 0.043], n % 3 ? '#fa5b49' : '#fff0bd', 0.109, n * 0.913);
  }
}

/** Ripple across the whole field with a smaller flutter on individual
 * ears. A per-vertex height keeps roots still on the mill hillside. */
export function cropWind(shader: T.WebGLProgramParametersWithUniforms, clock: { value: number }, onHill = false) {
  surface(shader, 'leaf');
  shader.uniforms.cropTime = clock;
  shader.vertexShader =
    'uniform float cropTime;\n' +
    (onHill ? 'attribute float stalk;\n' : '') +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vec2 field=(modelMatrix*vec4(position,1.)).xz;
    float k=smoothstep(.042,.863,${onHill ? 'stalk' : 'position.y'});
    float gust=sin(dot(field,vec2(.96,.43))+1.75*cropTime);
    float wave=sin(dot(field,vec2(2.53,1.67))+cropTime*3.72);
    transformed.x += k*(.062*gust+.023*wave+.025*gust*gust);
    transformed.z += k*(.042*sin(dot(field,vec2(1.13,-.74))+cropTime*2.3));
    transformed.y -= k*.016*(gust*gust+.372*wave*wave);
    `
    );
}
