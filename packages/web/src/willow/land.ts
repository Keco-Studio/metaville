import { material as natural } from '../three/surface';
import { vegetation } from '../three/art';
import { stone, rush, plantLight } from '../three/riverbank';
import { valleyFloor } from '../three/meadow';
import { railFlowers } from '../three/growing';
import { kingfisher } from '../three/wings';
import { lily } from '../three/pond';
import { current } from '../three/stream';
import { Pilings, piling } from '../three/pilings';
import * as T from 'three';
import { Art, between, col, dark, mat, pick, pi, split, tau, tint, timber, wood, type Vec } from '../three/art';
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
} from '../../../shared/src/willow/landmarks';
import { VillageSet, Patches, hillsideGround } from './set';

const grassA = col('#629242'),
  grassB = col('#aeb359'),
  dirt = col('#ac8455'),
  cream = col('#d9bc8c');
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
        y = hillsideGround(x, z);
      const p = patch(x, z),
        d = pathDistance(x, z) + 0.23 * Math.sin(x * 3.1 + z * 1.06) * Math.cos(z * 2.27) + r() * 0.19 - 0.08;
      const lane = smooth(0.26, -0.14, d),
        shore = bank(x, z);
      const grass = between(grassA, grassB, p);
      grass.lerp(
        col('#477949'),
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
  // Compute normals once across the entire valley, then share the same
  // attributes with smaller tiles. Adjacent banks have identical edge normals.
  const material = valleyFloor();
  const bounds = [0, 69, 121, 173, 225, 277, grid.length - 1];
  for (const x0 of bounds.slice(0, -1))
    for (const z0 of bounds.slice(0, -1)) {
      const x1 = bounds[bounds.indexOf(x0) + 1],
        z1 = bounds[bounds.indexOf(z0) + 1];
      const tile = new T.BufferGeometry(),
        b = new T.Box3(),
        p = new T.Vector3(),
        ids: number[] = [];
      for (const key of ['position', 'color', 'normal']) tile.setAttribute(key, geo.getAttribute(key));
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) b.expandByPoint(p.fromArray(ps, (z * side + x) * 3));
        if (z < z1) {
          const start = (z * (side - 1) + x0) * 6;
          ids.push(...indices.slice(start, start + (x1 - x0) * 6));
        }
      }
      tile.setIndex(ids);
      tile.boundingSphere = b.getBoundingSphere(new T.Sphere());
      const meadow = new T.Mesh(tile, material);
      meadow.receiveShadow = true;
      meadow.name = 'meadow';
      v.root.add(meadow);
    }
  const gravel = new Art();
  for (let i = 0; i < 3200; i++) {
    let x = r() * 40 - 20,
      z = r() * 26 - 12,
      d = pathDistance(x, z);
    if (d > 0.43 || bank(x, z) < 0.6 || Math.hypot(x - sites.well.x, z - sites.well.z) < 2.36) continue;
    const size = 0.07 + r() ** 2 * 0.23,
      color = pick(['#cead78', '#9b7948', '#9d8355', '#cdb489', '#a0875b'], r);
    gravel.lump(color, x, ground(x, z) + 0.009, z, size, 0.045, size * (0.41 + r() * 0.47), r() * pi, 0, 0.08);
  }
  // A worn apron of limestone pavers around the well. Keep the piers
  // and stone joints aligned, even where the soil buries the far edges.
  for (let j = 0; j < 8; j++) {
    const theta = j * pi * 0.25,
      sn = Math.sin(theta),
      cs = Math.cos(theta);
    for (let k = 0; k < 3; k++) {
      const d = 1.36 + 0.327 * k,
        n = 3 + k;
      const w = (2 * d * Math.tan(pi / 8) - 0.061) / n;
      for (let i = 0; i < n; i++) {
        if (k === 2 && r() < 0.312) continue;
        const u = (i - 0.5 * (n - 1)) * w;
        const x = sites.well.x + d * sn + u * cs,
          z = sites.well.z + d * cs - u * sn;
        gravel.surface(
          'stone',
          tint(pick(['#807762', '#8d7d66', '#ac9a7e', '#897861'], r), 0.816 + 0.38 * r()),
          x,
          ground(x, z) - 0.049 + 0.021 * r(),
          z,
          w - 0.011,
          0.112,
          0.309,
          theta + 0.044 * (r() - 0.5)
        );
      }
    }
  }
  gravel.mesh(v.root, mat, false);
}
function water(v: VillageSet, posts: Pilings) {
  const r = seeded(2321),
    stream = new Patches(14),
    time = { value: 0 };
  const shader = natural('stream', { vertexColors: true, side: T.DoubleSide });
  shader.onBeforeCompile = (sh) => {
    sh.uniforms.waveTime = time;
    sh.vertexShader =
      'varying vec2 riverUV;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n riverUV=position.xz;');
    sh.fragmentShader = 'uniform float waveTime; varying vec2 riverUV;\n' + sh.fragmentShader;
    current(sh, 'riverUV', 'smoothstep(.216,.697,vColor.g)', posts);
  };
  const point = (z: number, u: number): Vec => [
    river(z) + u * (half(z) + 0.08 + 0.473 * smooth(21, 49, Math.abs(z))),
    0.02,
    z,
  ];
  const deep = col('#126e89'),
    shoal = col('#51d3b4');
  function paint(z: number, u: number) {
    const c = between(deep, shoal, smooth(0.025, 1.08, Math.abs(u) + 0.14 * Math.sin(z * 1.46 + u * 3)));
    c.lerp(col('#b6edcb'), 0.68 * smooth(0.89, 1, Math.abs(u)));
    return c;
  }
  for (let j = -271; j < 271; j++) {
    const z = j * 0.26,
      surface = stream.at(0, z),
      z1 = z + 0.26;
    for (let i = -12; i < 12; i++) {
      const a = i / 12,
        b = a + 1 / 12;
      surface.tri(point(z, a), point(z1, a), point(z1, b), paint(z, a), paint(z1, a), paint(z1, b), [0, 1, 0]);
      surface.tri(point(z, a), point(z1, b), point(z, b), paint(z, a), paint(z1, b), paint(z, b), [0, 1, 0]);
    }
  }
  stream.plant(v.root, false, shader);
  const shoreline = new Patches(),
    rushes = new Patches();
  for (let side of [-1, 1])
    for (let i = 0; i < 147; i++) {
      const z = -23 + 0.326 * i + r() * 0.31,
        x = river(z) + side * (half(z) + r() * 0.28 - 0.17);
      if (Math.abs(z - bridge.z) < 1.43 || (side < 0 && Math.abs(z - jetty.z) < 1.03)) continue;
      const s = 0.19 + r() ** 1.4 * 0.88,
        edges = shoreline.at(0, z),
        blades = rushes.at(0, z);
      const colour = tint(pick(['#818375', '#9b9476', '#807f78', '#a89f86'], r), r() * 0.26 + 0.82),
        h = 0.15 + r() * 0.13,
        turn = 0.18 * r() + r() * pi + 0.22 * r();
      const moss = r() < 0.49 ? pick(['#7f9c35', '#818b2d', '#749042'], r) : undefined;
      stone(edges, colour, x, h, z, s, 0.22 + s * 0.57, s * 1.15, moss ? turn + r() * pi : turn, moss);
      if (r() < 0.44) {
        for (let k = 0; k < 9; k++) {
          const a = x - side * (0.1 + r() * 0.45),
            b = z + (r() - 0.5) * 0.86,
            h = 0.22 + r() * 0.69;
          rush(blades, a, 0, b, 0.364 * (r() - 0.5), h, 0.39 * (r() - 0.5), k === 0 || k === 2);
        }
      }
      if (r() < 0.2) {
        const xx = x - side * (0.76 + r() * 0.66);
        for (let k = 0; k < 5; k++) {
          const a = xx + r() * 0.68 - 0.34,
            b = z + r() * 0.94 - 0.47;
          const c = pick(['#48904f', '#548f44', '#7da748'], r);
          lily(blades, a, 0.04 + r() * 0.012, b, 0.105 + r() * 0.115, c, k === 1);
        }
      }
    }
  // The headwaters have larger outcrops than the village landing.
  // Lower gravel shelves break the silhouettes along the high banks.
  for (const end of [-1, 1])
    for (const side of [-1, 1]) {
      for (let k = 0; k < 61; k++) {
        const z = end * (20.1 + k * 0.69 + r() * 0.47);
        const x = river(z) + side * (half(z) + r() * 0.71);
        const b = shoreline.at(0, z);
        const turn = 0.35 * Math.sin(0.72 * z) + r() * 0.78;
        const rock = pick(['#707665', '#7a7c72', '#787973', '#666d68'], r);
        const depth = 0.45 + 1.108 * r();
        stone(b, rock, x, 0.16, z, depth * 0.991, 0.551 + r() * 0.56, depth * 1.317, turn);
        if (k % 3 === 0) {
          const h = x + side * (1.109 + 1.16 * r());
          const size = 1.63 + 1.84 * r();
          stone(b, rock, h, hillsideGround(h, z) - 0.35, z, size, size * 0.94, size * 1.24, turn, '#607144');
        }
      }
    }
  shoreline.plant(v.root);
  const pads = vegetation();
  pads.onBeforeCompile = plantLight;
  rushes.plant(v.root, false, pads);
  v.animate.push((t) => (time.value = t));
}
function bridgework(v: VillageSet, posts: Pilings) {
  const b = new Art(),
    r = seeded(455),
    { x, z, width, half: h } = bridge;
  const boards = 25,
    step = (h * 2) / boards;
  for (let i = 0; i < boards; i++) {
    const a = x - h + (i + 0.5) * step,
      y = bridgeY(a),
      slope = Math.atan((bridgeY(a + step / 2) - bridgeY(a - step / 2)) / step);
    b.plank(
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
      b.plank(timber, a, y - 0.29, z + side * 0.85, step + 0.035, 0.37, 0.24, [0, 0, slope]);
    }
  }
  for (const side of [-1, 1]) {
    const zz = z + side * 1.125;
    for (let i = 0; i <= 6; i++) {
      const a = x - h + (h * i) / 3,
        y = bridgeY(a);
      posts.add(a, zz, 0.0865);
      piling(b, '#77422c', a, zz, 0.02, y + 0.794, 0.0865);
      b.box('#b57540', a, y + 0.745, zz, 0.24, 0.117, 0.24);
      b.cyl('#dc9e53', a, y + 0.84, zz, 0.105, 0.158, 0.13, 4, pi / 4);
      for (let k = 0; k < 2; k++) b.ring('#c2a573', a, y + 0.48 + 0.049 * k, zz, 0.125, 0.04);
      b.box('#3e5151', a, y + 0.131, zz, 0.191, 0.12, 0.19);
      b.cyl('#edb452', a, y + 0.137, zz + side * 0.101, 0.039, 0.039, 0.038, 8, [pi / 2, 0, 0]);
      if (i > 0) {
        const from = a - h / 3,
          base = bridgeY(from);
        for (const j of [-1, 1]) {
          const start = j === 1 ? from : a,
            end = j === 1 ? a : from;
          b.beam(
            timber,
            [start, bridgeY(start) - 0.684, zz],
            [start + (end - start) * 0.42, (bridgeY(start) + bridgeY(end)) * 0.5 - 0.23, zz],
            0.117
          );
        }
        // The window boxes hang off the outside of the handrail.
        if (i === 2 || i === 5) railFlowers(b, (a + from) * 0.5, (y + base) * 0.5 + 0.469, zz, true, side);
        for (let rail of [0.265, 0.625]) {
          const c = a - h / 3;
          b.beam(rail > 0.5 ? '#b56b36' : wood, [c, bridgeY(c) + rail, zz], [a, y + rail, zz], 0.113, 0.13);
        }
      }
    }
  }
  b.mesh(v.root);
  const post = (offset: number): Vec => [x + offset, bridgeY(x + offset) + 0.905, z - 1.125];
  v.animate.push(kingfisher(v.root, post(-h / 3), post(h / 3), 1));
  const d = v.place('jetty'),
    deck = new Art();
  d.position.y = 0;
  for (let i = 0; i < 13; i++) {
    deck.plank(
      i % 3 ? '#795334' : '#946945',
      (jetty.half * (i - 6)) / 6.5,
      0.445,
      0,
      jetty.half / 6.5 - 0.016,
      0.17,
      1.85 + r() * 0.055
    );
  }
  for (const s of [-1, 1]) {
    deck.plank(timber, 0, 0.293, s * 0.75, 3.764, 0.203, 0.203);
    for (let k = 0; k < 13; k++)
      deck.cyl('#5e4532', (jetty.half * (k - 6)) / 6.5, 0.534, s * 0.746, 0.024, 0.027, 0.012, 6);
  }
  for (const u of [-1, 1])
    for (const w of [-1, 1]) {
      const x = u * 1.81,
        z = w * 0.89;
      posts.add(d.position.x + x, d.position.z + z, 0.148, true);
      piling(deck, wood, x, z, 0.02, 0.8, 0.148, true);
      deck.ring(split, x, 0.804, z, 0.14, 0.039, 9);
      deck.ring('#533b31', x, 0.356, z, 0.164, 0.096, 9);
      deck.ring('#93613c', x, 0.827, z, 0.097, 0.01, 9);
      deck.ring('#d7984e', x, 0.833, z, 0.075, 0.011, 9);
      for (let i = 0; i < 3; i++) deck.ring(i % 2 ? '#be8751' : '#c29a66', x, 0.602 + i * 0.043, z, 0.168, 0.039, 12);
    }
  // Loops of mooring line and two painted floats hung over the edge.
  for (const s of [-1, 1]) {
    const point = (u: number): Vec => [
      -1.8 + u * 3.61,
      0.631 - 0.403 * Math.sin(u * pi),
      s * (0.927 + 0.081 * Math.sin(u * pi)),
    ];
    for (let k = 0; k < 16; k++) deck.beam('#deb16c', point(k / 16), point((k + 1) / 16), 0.03, 0.03, 6);
    for (let j = 0; j < 2; j++) {
      const x = -1.33 + j * 0.207;
      deck.beam('#e6b66e', [x, 0.517, s * 0.871], [x, 0.368, s * 1.056], 0.022, 0.022, 6);
      deck.orb('#eb522b', x, 0.338, s * 1.059, 0.154, 0.352, 0.174);
      deck.ring('#fff3d0', x, 0.344, s * 1.061, 0.081, 0.098, 9);
    }
  }
  const coil = (i: number): Vec => {
    const r = 0.218 - (0.141 * i) / 44,
      t = (tau * i) / 14;
    return [-1.42 + r * Math.sin(t), 0.552 + i * 0.00053, 0.592 + r * Math.cos(t)];
  };
  for (let j = 0; j < 44; j++) deck.beam(j % 2 ? '#937043' : '#c1a276', coil(j), coil(j + 1), 0.027, 0.027, 6);
  deck.beam('#c1a276', [-1.786, 0.664, 0.742], coil(0), 0.029, 0.029, 6);
  deck.mesh(d);
}
export function landscape(v: VillageSet) {
  earth(v);
  const posts = new Pilings();
  water(v, posts);
  bridgework(v, posts);
}
