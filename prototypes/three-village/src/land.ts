import * as T from 'three';
import { Art, between, col, dark, mat, pick, pi, split, tau, tint, timber, wood, type Vec } from './art.ts';
import {
  bank,
  bridge,
  bridgeY,
  clamp,
  ground,
  half,
  jetty,
  pathDistance,
  river,
  seeded,
  sites,
  smooth,
} from './landmarks.ts';
import { VillageSet } from './set.ts';

const grassA = col('#82ac44'),
  grassB = col('#b2c747'),
  dirt = col('#d9aa61'),
  cream = col('#f1d38b');
function patch(x: number, z: number) {
  return (
    0.47 +
    0.19 * Math.sin(x * 0.79 + Math.sin(z * 1.3)) +
    0.16 * Math.sin(z * 1.85 + x * 0.46) +
    0.09 * Math.sin(3 * x - 2 * z) +
    0.14 * Math.sin(z * 0.6 - 0.72 * x)
  );
}
function earth(v: VillageSet) {
  const r = seeded(283),
    geo = new T.BufferGeometry();
  const ps: number[] = [],
    cs: number[] = [],
    indices: number[] = [];
  const grid: number[] = [];
  for (let i = -158; i <= 158; i++)
    grid.push(i * 0.18 + Math.sign(i) * Math.max(0, Math.abs(i) - 109) ** 1.5 * 0.057);
  for (let n = 1; n <= 14; n++) {
    grid.push(grid.at(-1)! + 1.59);
    grid.unshift(-grid.at(-1)!);
  }
  const side = grid.length;
  for (let row = 0; row < side; row++) {
    const z = grid[row];
    for (let j = 0; j < side; j++) {
      const x = grid[j],
        y = ground(x, z);
      const p = patch(x, z),
        d = pathDistance(x, z) + 0.23 * Math.sin(x * 3.1 + z * 1.06) * Math.cos(z * 2.27) + r() * 0.19 - 0.08;
      const lane = smooth(0.26, -0.14, d),
        shore = bank(x, z);
      const grass = between(grassA, grassB, p);
      grass.lerp(
        col('#488554'),
        clamp(
          0.24 -
            0.16 * Math.sin(x * 0.45 + z * 0.32) +
            0.3 * smooth(1.9, 0, shore) +
            0.12 * smooth(12, 21, Math.abs(z)),
          0,
          1
        )
      );
      const base = grass.lerp(between(dirt, cream, p * 0.32 + 0.43 * smooth(0.11, -0.73, d)), lane);
      base.lerp(col('#af8942'), 0.48 * smooth(0.6, 0, shore));
      base.lerp(col('#6d8587'), smooth(0.24, -0.37, shore));
      base.lerp(col('#417552'), 0.7 * smooth(20, 36, Math.hypot(x * 0.87, z)));
      ps.push(x, y, z);
      const shade = (0.94 + r() * 0.095) * (0.9 + 0.13 * smooth(0.08, 0.64, shore));
      cs.push(base.r * shade, base.g * shade, base.b * shade);
      if (row && j) {
        const k = row * side + j;
        indices.push(k - side - 1, k - 1, k, k - side - 1, k, k - side);
      }
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(ps, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(cs, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const meadow = new T.Mesh(geo, mat);
  meadow.receiveShadow = true;
  meadow.name = 'meadow';
  v.root.add(meadow);
  const gravel = new Art();
  for (let i = 0; i < 3200; i++) {
    let x = r() * 40 - 20,
      z = r() * 26 - 12,
      d = pathDistance(x, z);
    if (d > 0.43 || bank(x, z) < 0.6) continue;
    const size = 0.07 + r() ** 2 * 0.23,
      color = pick(['#ebc887', '#cba563', '#e2b46e', '#f3da9b', '#cca469'], r);
    gravel.lump(color, x, ground(x, z) + 0.009, z, size, 0.045, size * (0.41 + r() * 0.47), r() * pi, 0, 0.08);
  }
  for (let k = 0; k < 3; k++) {
    const count = [20, 26, 32][k];
    for (let j = 0; j < count; j++) {
      const a = ((j + 0.5 * k) * tau) / count,
        x = sites.well.x + Math.sin(a) * (1.38 + k * 0.42),
        z = sites.well.z + Math.cos(a) * (1.38 + k * 0.42);
      if (k > 1 && r() < 0.24) continue;
      gravel.cyl(tint('#e5c28b', 0.83 + r() * 0.25), x, ground(x, z) + 0.003, z, 0.212, 0.225, 0.042, 6, a);
    }
  }
  gravel.mesh(v.root, mat, false);
}
function water(v: VillageSet) {
  const r = seeded(2321),
    surface = new Art(),
    time = { value: 0 };
  const shader = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  shader.onBeforeCompile = (sh) => {
    sh.uniforms.waveTime = time;
    sh.vertexShader =
      'varying vec2 riverUV;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n riverUV=position.xz;');
    sh.fragmentShader =
      'uniform float waveTime; varying vec2 riverUV;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 q = riverUV; float t = waveTime * .86;
      float w = sin(q.y*16. + sin(q.x*4.4 + t*1.4)*1.5 + 2.*sin(q.y*4.) - t*2.4)
              * sin(q.x*2.8+q.y*2.3+t);
      float band = sin(q.x*3.+q.y*8.-t + sin(q.x*3.4+q.y*4.) + sin(q.x*5.5-q.y*1.4-t));
      diffuseColor.rgb *= .99 + .065*band + .067*w;
      diffuseColor.rgb += vec3(.66,.83,.69) * (.7*smoothstep(.94,1.,w) * smoothstep(-.1,.86,band)
              + .175*smoothstep(.88,1.,band)*smoothstep(.3,.85,w));`
      );
  };
  const point = (z: number, u: number): Vec => [river(z) + u * (half(z) + 0.08), 0.02, z];
  const deep = col('#167e93'),
    shoal = col('#66d7bc');
  function paint(z: number, u: number) {
    const c = between(deep, shoal, smooth(0.025, 1.08, Math.abs(u) + 0.14 * Math.sin(z * 1.46 + u * 3)));
    c.lerp(col('#b6edcb'), 0.68 * smooth(0.89, 1, Math.abs(u)));
    return c;
  }
  for (let j = -271; j < 271; j++) {
    const z = j * 0.26,
      z1 = z + 0.26;
    for (let i = -12; i < 12; i++) {
      const a = i / 12,
        b = a + 1 / 12;
      surface.tri(point(z, a), point(z1, a), point(z1, b), paint(z, a), paint(z1, a), paint(z1, b), [0, 1, 0]);
      surface.tri(point(z, a), point(z1, b), point(z, b), paint(z, a), paint(z1, b), paint(z, b), [0, 1, 0]);
    }
  }
  surface.mesh(v.root, shader, false);
  const edges = new Art(),
    blades = new Art();
  for (let side of [-1, 1])
    for (let i = 0; i < 147; i++) {
      const z = -23 + 0.326 * i + r() * 0.31,
        x = river(z) + side * (half(z) + r() * 0.28 - 0.17);
      if (Math.abs(z - bridge.z) < 1.43 || Math.abs(z - jetty.z) < 1.03) continue;
      const s = 0.19 + r() ** 1.4 * 0.88;
      edges.lump(
        tint(pick(['#818375', '#9b9476', '#807f78', '#a89f86'], r), r() * 0.26 + 0.82),
        x,
        0.15 + r() * 0.13,
        z,
        s,
        0.22 + s * 0.57,
        s * 1.15,
        [0.18 * r(), r() * pi, 0.22 * r()],
        1
      );
      if (r() < 0.49)
        edges.lump(
          pick(['#7f9c35', '#818b2d', '#749042'], r),
          x,
          0.28 + s * 0.17,
          z,
          s * 0.84,
          0.095 + s * 0.21,
          s * 0.83,
          r() * pi
        );
      if (r() < 0.44) {
        for (let k = 0; k < 9; k++) {
          const a = x - side * (0.1 + r() * 0.45),
            b = z + (r() - 0.5) * 0.86,
            h = 0.22 + r() * 0.69;
          blades.tri(
            [a - 0.05, 0, b],
            [a + 0.05, 0, b],
            [a + 0.22 * (r() - 0.5), h, b + 0.3 * (r() - 0.5)],
            '#457231',
            '#589432',
            '#b5c754'
          );
          if (k === 0 || k === 2) {
            blades.beam('#527727', [a, 0, b], [a, h + 0.23, b], 0.016, 0.012, 4);
            blades.cyl('#874c26', a, h + 0.23, b, 0.037, 0.04, 0.238, 6);
          }
        }
      }
      if (r() < 0.2) {
        const xx = x - side * (0.76 + r() * 0.66);
        for (let k = 0; k < 5; k++) {
          const a = xx + r() * 0.68 - 0.34,
            b = z + r() * 0.94 - 0.47;
          edges.ring(
            pick(['#48904f', '#548f44', '#7da748'], r),
            a,
            0.04 + r() * 0.012,
            b,
            0.105 + r() * 0.115,
            0.011,
            9
          );
          if (k === 1) edges.lump('#ffc2ac', a, 0.102, b, 0.17, 0.14, 0.17);
        }
      }
    }
  edges.mesh(v.root);
  blades.mesh(v.root, mat, false);
  const shine = new Art();
  for (let j = 0; j < 140; j++) {
    const z = r() * 37 - 19,
      x = river(z) + (r() - 0.5) * half(z) * 1.66;
    shine.lump('#c8f9e6', x, 0.044, z, 0.1 + r() * 0.39, 0.008, 0.025 + 0.024 * r(), r() * 0.27, 0, 0.0);
  }
  const glints = shine.mesh(
    v.root,
    new T.MeshBasicMaterial({ color: '#c5ffed', transparent: true, opacity: 0.77 }),
    false,
    false
  );
  v.animate.push((t, night) => {
    time.value = t;
    glints.position.z = 0.23 * Math.sin(t * 0.61);
    glints.material.opacity = (0.57 + 0.16 * Math.sin(t * 1.55)) * (1 - 0.75 * night);
  });
}
function bridgework(v: VillageSet) {
  const b = new Art(),
    r = seeded(455),
    { x, z, width, half: h } = bridge;
  const boards = 25,
    step = (h * 2) / boards;
  for (let i = 0; i < boards; i++) {
    const a = x - h + (i + 0.5) * step,
      y = bridgeY(a),
      slope = Math.atan((bridgeY(a + step / 2) - bridgeY(a - step / 2)) / step);
    b.box(
      tint(i % 3 ? '#bd7540' : '#cd874b', 0.86 + r() * 0.23),
      a,
      y - 0.08,
      z,
      step / Math.cos(slope) - 0.012,
      0.16,
      width + 0.015 + r() * 0.069,
      [0, 0, slope]
    );
    for (const side of [-1, 1]) {
      b.cyl(dark, a, y + 0.001, z + side * 0.92, 0.025, 0.027, 0.013, 6);
      b.box(timber, a, y - 0.29, z + side * 0.85, step + 0.035, 0.37, 0.24, [0, 0, slope]);
    }
  }
  for (const side of [-1, 1]) {
    const zz = z + side * 1.125;
    for (let i = 0; i <= 6; i++) {
      const a = x - h + (h * i) / 3,
        y = bridgeY(a);
      b.box('#77422c', a, y - 0.27, zz, 0.173, 2.16, 0.173);
      b.box('#b57540', a, y + 0.745, zz, 0.24, 0.117, 0.24);
      b.cyl('#dc9e53', a, y + 0.84, zz, 0.068, 0.158, 0.13, 4, pi / 4);
      for (let k = 0; k < 2; k++) b.ring('#c2a573', a, y + 0.48 + 0.049 * k, zz, 0.125, 0.04);
      if (i > 0) {
        for (let rail of [0.265, 0.625]) {
          const c = a - h / 3;
          b.beam(rail > 0.5 ? '#b56b36' : wood, [c, bridgeY(c) + rail, zz], [a, y + rail, zz], 0.113, 0.13);
        }
      }
    }
  }
  b.mesh(v.root);
  const d = v.place('jetty'),
    deck = new Art();
  d.position.y = 0;
  for (let i = 0; i < 13; i++) {
    deck.box(
      i % 3 ? '#ad6e3c' : '#ca8443',
      (jetty.half * (i - 6)) / 6.5,
      0.445,
      0,
      jetty.half / 6.5 - 0.016,
      0.17,
      1.85 + r() * 0.055
    );
  }
  for (const u of [-1, 1])
    for (const w of [-1, 1]) {
      const x = u * 1.81,
        z = w * 0.89;
      deck.ring(wood, x, 0.27, z, 0.148, 1.06, 9);
      deck.ring(split, x, 0.804, z, 0.14, 0.039, 9);
      deck.ring('#eaba74', x, 0.64, z, 0.173, 0.105);
    }
  deck.mesh(d);
}
export function landscape(v: VillageSet) {
  earth(v);
  water(v);
  bridgework(v);
}
