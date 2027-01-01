import * as T from 'three';
import { Art, contact, pi, seeded, tint, type Vec } from '../three/art';
import { Sculpt, sin, cos, stroke, type Knot } from '../three/sculpt';
import { swatch } from '../three/paint';
import { particles } from './particles';
import type { VillageSet } from './set';

const bronze = '#614735',
  copper = '#93704a',
  patina = '#416358',
  wet = '#28433e';
const waterline = 0.722;
const outlet = 0.443;
const impact = 0.792;

// One individually dressed block in an octagonal course. The return
// under the coping is visible in the dark strip above the water.
function block(
  a: Art,
  turn: number,
  rad: number,
  depth: number,
  base: number,
  top: number,
  colour: string,
  index: number,
  bevel: number
) {
  const sn = sin(turn),
    cs = cos(turn);
  const patch = swatch('stone', index);
  const profile = [
    [rad - depth, 0.012],
    [rad - depth + bevel, 0],
    [rad - bevel, 0],
    [rad, bevel],
    [rad, top - base - bevel],
    [rad - bevel, top - base],
    [rad - depth + bevel, top - base],
    [rad - depth, top - base - bevel],
    [rad - depth, 0.012],
  ];
  const edge = (r: number, y: number, u: number): Vec => {
    const w = (u - 0.5) * 2 * (r * Math.tan(pi / 8) - 0.0041);
    return [r * sn + w * cs, base + y, r * cs - w * sn];
  };
  for (let j = 0; j < profile.length - 1; j++) {
    const [r0, y0] = profile[j],
      [r1, y1] = profile[j + 1];
    const shade = j === 7 ? 0.57 : j < 3 ? 0.746 : 1;
    a.grid(1, 1, (u, v) => [...edge(v ? r1 : r0, v ? y1 : y0, u), colour, shade * (v ? 1 : 0.866)], false, patch);
  }
  for (const side of [0, 1]) {
    const [inner, outer] = [rad - depth + 0.003, rad - 0.003];
    a.quad(
      tint(colour, 0.416),
      edge(inner, 0.006, side),
      edge(outer, 0.006, side),
      edge(outer, top - base - 0.006, side),
      edge(inner, top - base - 0.006, side)
    );
  }
}
function stonework(a: Art) {
  const r = seeded(1820);
  const courses: [number, number, number, number, string, number][] = [
    [1.186, 0.417, 0.003, 0.133, '#8a8371', 0.026],
    [1.114, 0.284, 0.135, 0.237, '#746752', 0.012],
    [1.074, 0.225, 0.229, 0.462, '#988b74', 0.007],
    [1.076, 0.235, 0.467, 0.634, '#a79980', 0.013],
    [1.112, 0.287, 0.632, 0.688, '#776c58', 0.008],
    [1.163, 0.343, 0.683, 0.816, '#b2a78d', 0.019],
  ];
  for (const [rad, thick, y, end, colour, bevel] of courses) {
    for (let j = 0; j < 8; j++) {
      const tone = '#' + tint(colour, 0.801 + 0.367 * r()).getHexString();
      block(a, (pi / 4) * j, rad + r() * 0.006, thick, y, end + r() * 0.004, tone, (j + rad * 10) | 0, bevel);
    }
  }
  a.cyl('#5b5244', 0, 0.384, 0, 1.134, 1.134, 0.674, 8, pi / 8);
  // A chamfered stone pier with recessed panels and a cast-iron crown.
  for (const [low, high, r0, r1, col] of [
    [0.637, 0.814, 0.431, 0.431, '#635c51'],
    [0.814, 0.869, 0.437, 0.369, '#a1937d'],
    [0.869, 0.956, 0.368, 0.353, '#928570'],
    [0.956, 0.991, 0.354, 0.299, '#b6aa8c'],
    [0.989, 1.726, 0.301, 0.276, '#9e947f'],
    [1.706, 1.779, 0.299, 0.344, '#867462'],
    [1.778, 1.847, 0.364, 0.366, '#b6ab93'],
    [1.847, 1.884, 0.356, 0.291, '#9e9380'],
    [1.876, 1.968, 0.286, 0.241, '#716957'],
  ] as const)
    a.cyl(col, 0, (low + high) / 2, 0, r1, r0, high - low, 8, pi / 8);
}
function metalwork(a: Sculpt) {
  a.use('brass');
  for (let j = 0; j < 8; j++) {
    const t = (j * pi) / 4,
      s = sin(t),
      c = cos(t);
    if (j % 2) {
      // Recessed flutes, surrounded by a raised arris.
      for (const side of [-1, 1])
        a.line(
          copper,
          [
            [s * 0.29, 1.013, c * 0.29, 0.009],
            [s * 0.287 + side * c * 0.066, 1.119, c * 0.287 - side * s * 0.066, 0.012],
            [s * 0.261 + side * c * 0.062, 1.576, c * 0.261 - side * s * 0.062, 0.009],
            [s * 0.261, 1.696, c * 0.261, 0.009],
          ],
          6,
          1
        );
      continue;
    }
    // A bronze outlet with a hexagonal boss and a dark bore.
    for (const [h, rad, len, tone, n] of [
      [0.268, 0.131, 0.062, bronze, 8],
      [0.299, 0.104, 0.043, copper, 12],
      [0.333, 0.084, 0.056, patina, 12],
      [0.388, 0.054, 0.117, wet, 16],
      [0.421, 0.069, 0.037, copper, 16],
      [0.439, 0.058, 0.01, bronze, 16],
      [0.444, 0.046, 0.005, '#141916', 16],
    ] as const)
      a.cyl(tone, s * h, 1.514, c * h, rad, rad, len, n, [pi / 2, 0, -t]);
    for (const k of [-1, 1])
      a.cyl(bronze, s * 0.312, 1.515 + k * 0.101, c * 0.312, 0.016, 0.021, 0.029, 6, [pi / 2, 0, -t]);
  }
  for (const [y, h, r0, r1, col] of [
    [0.957, 0.026, 0.367, 0.357, bronze],
    [1.704, 0.031, 0.301, 0.311, patina],
    [1.974, 0.038, 0.288, 0.288, bronze],
    [2.014, 0.051, 0.267, 0.264, patina],
    [2.156, 0.249, 0.246, 0.097, wet],
    [2.304, 0.051, 0.103, 0.118, bronze],
    [2.373, 0.116, 0.083, 0.026, copper],
    [2.51, 0.172, 0.046, 0.003, patina],
  ] as const)
    a.cyl(col, 0, y, 0, r1, r0, h, 8, pi / 8);
  for (let i = 0; i < 8; i++) {
    const t = ((i + 0.5) * pi) / 4;
    a.line(
      i % 3 ? patina : copper,
      [
        [sin(t) * 0.258, 2.021, cos(t) * 0.258, 0.011],
        [sin(t) * 0.105, 2.286, cos(t) * 0.105, 0.009],
      ],
      5,
      1
    );
  }
}
/** The same parabola drives the water mesh, surface ripples and droplets. */
function jet(angle: number, t: number): Vec {
  const d = outlet + (impact - outlet) * t;
  return [sin(angle) * d, 1.514 - 0.041 * t - (1.473 - waterline) * t * t, cos(angle) * d];
}

export function fountain(v: VillageSet) {
  const g = v.place('well'),
    pier = new Art(),
    caps = new Sculpt();
  contact(g, 0, 0.05, 0, 3.72, 3.72, 0.696);
  stonework(pier);
  metalwork(caps);
  pier.mesh(g);
  caps.mesh(g);
  const water = new Art();
  const pool = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.314,
    metalness: 0.066,
  });
  const clock = { value: 0 };
  water.cyl('#42655c', 0, waterline - 0.02, 0, 0.927, 0.927, 0.04, 8, pi / 8);
  for (let j = 0; j < 4; j++) {
    const t = (j * pi) / 2,
      path: Knot[] = [];
    for (let k = 0; k <= 14; k++) path.push([...jet(t, k / 14), 0.036 - 0.022 * Math.sqrt(k / 14)]);
    stroke(water, '#82a49a', path, 9, 2, [cos(t), 0, -sin(t)]);
  }
  pool.onBeforeCompile = (shader) => {
    shader.uniforms.streamTime = clock;
    shader.uniforms.filling = v.filling;
    const pos = 'varying vec3 pointOnFountain;\n';
    shader.vertexShader =
      pos +
      shader.vertexShader.replace('#include <begin_vertex>', 'pointOnFountain=position;\n#include <begin_vertex>');
    shader.fragmentShader =
      'uniform float streamTime, filling;\n' +
      pos +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      vec2 p=pointOnFountain.xz;
      float level=pointOnFountain.y;
      vec2 sector=abs(p);
      if(sector.x>sector.y)sector=sector.yx;
      vec2 point=sector-vec2(0.,${impact});
      float d=length(point);
      float w=sin(76.*d-10.6*streamTime+.758*sin(p.x*21.+p.y*19.+streamTime*3.7));
      float ripple=1.-smoothstep(.028,.352,d);
      float jet=step(${waterline + 0.002},level);
      float capture=p.y>.58 && abs(p.x)<.25?filling:0.;
      if(jet>.5&&level<${waterline}+.337*capture)discard;
      float splash=(1.-capture)*(1.-jet)*ripple*(.424*smoothstep(.763,1.,w)+1.-smoothstep(.0,.06,d));
      float striation=sin(91.*level+streamTime*19.462+13.*p.x);
      normal=normalize(normal+.041*(.19+.922*ripple)*vec3(w,cos(14.*p.y+w),.0)+jet*.183*vec3(striation,w,.0));
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
       float fresnel=pow(1.-abs(normal.z),2.4);
       outgoingLight+=sqrt(outgoingLight)*vec3(.731,.928,1.02)*(splash+.24*fresnel+jet*(.61*fresnel+.22*striation));
       #include <opaque_fragment>`
        );
  };
  water.mesh(g, pool, false);
  const drops = particles(g, 84, 'spray');
  v.animate.push((time, night) => {
    clock.value = time;
    for (let i = 0; i < 84; i++) {
      const r = (time * (1.706 + (i % 5) * 0.119) + i * 0.619) % 1;
      const arc = ((i % 4) * pi) / 2;
      const falling = i < 20;
      const inCup = i % 4 === 0 ? v.filling.value : 0;
      const [x, y, z] = jet(arc, (falling ? r : 1) * (1 - 0.254 * inCup));
      const turn = i * 12.71,
        drift = falling ? 0 : 0.133 * r * (1 - 0.612 * inCup);
      const rise = falling ? 0 : 0.011 + (0.27 + (i % 7) * 0.086) * r * (1 - r) * (1 - 0.652 * inCup);
      drops.set(
        i,
        x + sin(turn) * drift,
        y + rise,
        z + cos(turn) * drift,
        0.014 + (i % 5) * 0.006,
        (0.763 - 0.568 * night) * sin(pi * r)
      );
    }
    drops.draw();
  });
}
