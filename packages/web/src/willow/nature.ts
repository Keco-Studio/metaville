import { vegetation } from '../three/art';
import { stone, grassTip, plantLight } from '../three/riverbank';
import { scarecrow } from './scarecrow';
import { material as natural } from '../three/surface';
import { noise } from '../three/strata';
import { wheatEar, straw } from '../three/crops';
import { Float32BufferAttribute, InstancedMesh, Object3D, Group, Color } from 'three';
import { blossom, cabbage, pumpkin, cropWind } from '../three/growing';
import { butterfly } from '../three/wings';
import { apple } from '../three/props';
import { trees, fences, wheat, lamps, cottages } from '../../../shared/src/willow/grounds';
import { Art, group, contact, mat, pick, pi, seeded, split, tau, timber, type Vec } from '../three/art';
import { bank, ground, pathDistance, sites, local, walkY } from '../../../shared/src/willow/landmarks';
import { VillageSet, Patches, hillsideGround } from './set';
import {
  leaves,
  trunk as bark,
  branch,
  fir,
  forestFir,
  green,
  cool,
  lime,
  amber,
  leaf,
  curtains,
} from '../three/leaves';
function forest(v: VillageSet) {
  const r = seeded(42),
    g = v.root;
  function tree(
    x: number,
    z: number,
    s: number,
    pal: string[] = green,
    shape: 'oak' | 'fir' | 'poplar' = 'oak',
    fruit = false,
    detail = true
  ) {
    const trunk = x;
    const nearInn = Math.hypot(x - sites.inn.x, z - sites.inn.z) < 8.94;
    const y = ground(x, z),
      b = new Art();
    const rad = s * 0.043;
    bark(b, x, y, z, s, rad, r() * tau, detail);
    if (detail) contact(g, x, y + 0.035, z, s * 0.966, s * 0.71, 0.54);
    // The branches above the trunk by the guest rooms grow out over
    // the river. Keep them clear of the staircase in the open cutaway.
    if (x > sites.inn.x + 3 && x < sites.inn.x + 5 && Math.abs(z - sites.inn.z) < 2.5) {
      b.beam(timber, [x, y + s * 0.308, z], [x + 0.59, y + s * 0.59, z], rad, rad * 0.7);
      x += 0.59;
    }
    if (shape === 'fir') {
      fir(b, x, y, z, s, pal, r, detail, 0.184);
    } else if (shape === 'poplar') {
      leaves(b, x, y + s * 0.571, z, s * 0.133, pal, r, detail, 2.68);
    } else {
      for (let j = 0; j < 3; j++) {
        branch(b, x, y, z, (tau * j) / 3 + r() * 0.67, s, rad, detail);
      }
      leaves(b, x, y + s * (fruit ? 0.725 : 0.657), z, s * 0.312, pal, r, detail);
    }
    if (detail && !fruit && shape === 'oak' && bank(x, z) < 2.3) curtains(b, x, y, z, s, pal);
    // Keep the trunk as the pivot so the photo lens can move past a
    // whole tree. Loose apples stay attached to their branch.
    const treeRoot = fruit ? group(g) : g;
    if (fruit) {
      // Step around the canopy in a spiral. Keep a gap above the workers'
      // hats on the south side and carry the low fruit on actual branches.
      for (let j = 0; j < 32; j++) {
        const h = 0.502 + (0.401 * (j + 0.38)) / 32;
        const u = j * 2.39996 + r() * 0.15;
        const w = s * 0.363 * Math.sqrt(1 - ((h - 0.65) * 2.72) ** 2);
        const xx = x + Math.cos(u) * w,
          zz = z + Math.sin(u) * w;
        if (h < 0.55 && zz > z + 0.459 && x === sites.orchard.x) continue;
        const scale = 0.393 + 0.136 * (0.5 + 0.5 * Math.sin(j * 27.726));
        const twig: Vec = [xx + 0.014 * scale * (j % 2 ? -1 : 1), y + s * h + 0.176 * scale, zz - 0.021 * scale];
        b.beam('#704524', [x + (xx - x) * 0.69, y + s * h + 0.283, z + (zz - z) * 0.69], twig, 0.025, 0.012, 5);
        apple(b, xx, y + s * h, zz, scale, j, true);
        leaf(b, twig, 0.135, 0.064, u + 0.59, 0.04, '#bcdd4c');
      }
      if (x === sites.orchard.x)
        for (const foot of [sites.orchard.goal, { x: 16.12, z: -2.46 }]) {
          const yaw = Math.atan2(x - foot.x, z - foot.z);
          const apples = [-1, 1].map((side) => {
            // Offset the inward fruit of two neighbouring pickers. Keep
            // the stem ahead of their faces and the apple at arm's reach.
            const inside = (foot.x - x) * side > 0;
            const p = local(foot.x, foot.z, yaw, (inside ? 0.134 : 0.291) * side, inside ? 0.56 : 0.584);
            const h = walkY(foot.x, foot.z) + (inside ? 1.424 : 1.576);
            const anchor: Vec = [p.x + 0.008, h + 0.099, p.z - 0.012];
            b.beam('#623e26', [x, y + 2.207, z], anchor, 0.057, 0.016, 6);
            leaf(b, anchor, 0.212, 0.123, yaw, 0.101, '#88ba3c');
            const item = group(treeRoot, p.x, h, p.z);
            item.userData.place = 'orchard';
            const crop = new Art();
            apple(crop, 0, 0, 0, 0.576, side + 1);
            crop.mesh(item);
            return item;
          });
          v.boughs.push({ x: foot.x, apples });
        }
    }
    const tree = b.mesh(treeRoot, v.foliage);
    tree.geometry.translate(-trunk, -y, -z);
    tree.position.set(trunk, y, z);
    if (fruit) tree.userData.place = 'orchard';
    if (nearInn) v.byInn.push(tree);
    v.backdrop.push({ x: trunk, z, root: fruit ? treeRoot : tree });
  }
  for (const [x, z, s, p, k, fruit] of trees) tree(x, z, s, { green, cool, amber, lime }[p], k, fruit);
  for (let i = 0; i < 257; i++) {
    const x = r() * 63 - 31,
      z = r() * 53 - 26;
    if ((Math.abs(x) < 19 && z > -16 && z < 18.1) || bank(x, z) < 1 || pathDistance(x, z) < 0.8) continue;
    tree(
      x,
      z,
      3.41 + r() * 5.8,
      pick([green, cool, green, green, lime, cool], r),
      r() < 0.59 ? 'fir' : r() < 0.07 ? 'poplar' : 'oak',
      false,
      false
    );
  }
  v.animate.push((t) => {
    v.breeze.value = t;
  });
}
function fence(b: Art, p: [number, number], q: [number, number], n: number, light = false) {
  const [x, z] = p,
    w = (q[0] - x) / n,
    d = (q[1] - z) / n;
  const color = light ? '#cb9b5e' : '#92552e';
  for (let k = 0; k <= n; k++) {
    const a = x + w * k,
      c = z + d * k,
      h = ground(a, c);
    b.plank(color, a, h + 0.451, c, 0.133, 1.058, 0.135);
    b.cyl(split, a, h + 1.026, c, 0.018, 0.094, 0.097, 4, pi / 4);
    b.plank(light ? '#ecc384' : '#b8703a', a, h + 0.942, c, 0.154, 0.051, 0.149);
    for (const j of [-1, 1]) {
      for (const m of [0.321, 0.74])
        b.orb(
          '#48352c',
          a + (0.071 * j * d) / Math.hypot(w, d),
          h + m,
          c - (0.071 * j * w) / Math.hypot(w, d),
          0.048
        );
    }
    if (k > 0)
      for (const m of [0.321, 0.74]) {
        b.beam(
          m > 0.5 ? (light ? '#ddb275' : '#b06d39') : color,
          [a - w, ground(a - w, c - d) + m, c - d],
          [a, h + m, c],
          0.107,
          0.103
        );
      }
  }
}
function farm(v: VillageSet) {
  const r = seeded(952),
    b = new Art(),
    heads = new Art();
  v.place('field');
  const tilled = natural('earth', { vertexColors: true });
  function plot(x: number, z: number, w: number, d: number, main: boolean) {
    const land = new Art();
    // Run long shallow furrows down the slope. The outside ring
    // disappears into the ground, even on the hill below the mill.
    const rows = Math.ceil(w / 0.23),
      steps = rows * 5,
      size = w + 0.24,
      length = d + 0.19;
    const ridge = (u: number, v: number) =>
      0.5 + 0.5 * Math.cos(((u - x + w * 0.5 - 0.09) * tau) / 0.23 + 0.51 * Math.sin(v * 5.7));
    const level = (u: number, v: number) =>
      ground(u, v) + 0.018 + 0.036 * ridge(u, v) + 0.024 * (noise(u * 19, v * 19) - 0.5);
    land.grid(
      steps,
      Math.ceil(d / 0.082),
      (u, v) => {
        const px = x + (u - 0.5) * size + 0.043 * Math.sin(v * d * 9.38 + u * 1.89);
        const pz = z + (0.5 - v) * length + 0.045 * Math.sin(u * w * 15.74 + v * 15.61);
        const edge = Math.min(u * size, (1 - u) * size, v * length, (1 - v) * length);
        const h = level(px, pz) - Math.max(0, 0.118 - edge) * 0.845;
        return [
          px,
          h,
          pz,
          '#855032',
          0.54 + 0.27 * noise(px * 3, pz * 3) + 0.34 * ridge(px, pz) + 0.31 * noise(px * 31, pz * 34),
        ];
      },
      false
    );
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < Math.floor(d / 0.25); j++) {
        const u = x - w * 0.5 + 0.09 + i * 0.23,
          zz = z - d * 0.5 + 0.1 + j * 0.25,
          h = ground(u, zz);
        const fleck = r();
        if (fleck < 0.37) {
          const a = u - 0.108,
            c = zz + 0.076 * Math.sin(fleck * 74),
            y = level(a, c);
          const tone = fleck < 0.1 ? '#c3a783' : '#9d734c';
          land.tri([a - 0.047, y - 0.012, c + 0.018], [a + 0.036, y - 0.012, c + 0.032], [a, y + 0.026, c], tone);
          land.tri([a + 0.036, y - 0.012, c + 0.032], [a + 0.027, y - 0.012, c - 0.064], [a, y + 0.026, c], tone);
          land.tri([a + 0.027, y - 0.012, c - 0.064], [a - 0.047, y - 0.012, c + 0.018], [a, y + 0.026, c], tone);
        }
        const xx = u + r() * 0.188 - 0.086,
          y = h + 0.589 + r() * 0.224,
          slant = 0.154 * r() - 0.083,
          to = zz + 0.153 * r() - 0.081;
        for (let k = 0; k < 3; k++) {
          const q = xx + (k - 1) * 0.074,
            vv = y + (r() - 0.386) * 0.154;
          const co = pick(['#d5871b', '#efb42a', '#ec9d1e', '#e8a321'], r);
          const top: Vec = [q + slant + 0.048 * Math.sin(k * 3 + j), vv, to + 0.068 * Math.cos(i * 2.73 + k * 2.124)];
          straw(b, q, ground(q, zz) - 0.016, zz, top, co, slant * 13 + k, k !== 1 || !main);
          if (main || k === 1) {
            const colour = pick(['#ffc938', '#f5b91d', '#ffe15d', '#ffd34a'], r);
            wheatEar(
              heads,
              ...top,
              top[0] - q,
              top[2] - zz,
              r() * tau,
              colour,
              0.795 + 0.113 * Math.cos(i * 4.3 + j * 9),
              main
            );
          }
        }
      }
    }
    const m = land.mesh(v.root, tilled, false);
    if (main) m.userData.place = 'field';
  }
  for (const p of wheat) plot(...p);
  const waving = vegetation();
  waving.onBeforeCompile = (shader) => {
    cropWind(shader, v.breeze, true);
    shader.uniforms.blades = { value: v.blades };
    shader.uniforms.cutters = v.cutters;
    shader.vertexShader =
      `uniform int cutters;uniform vec3 blades[${v.blades.length}];\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        for(int i=0;i<cutters;i++){
          vec3 blade=blades[i];
          vec2 delta=position.xz-blade.xz;
          float brush=(1.-smoothstep(.14,.667,length(delta)))*smoothstep(.02,.85,stalk);
          transformed.xz+=vec2(delta.x*.271,-.209)*brush;
          transformed.y-=brush*max(0.,position.y-blade.y+.114)*.871;
        }
      `
      );
  };
  for (const mesh of [b.mesh(v.root, waving, false), heads.mesh(v.root, waving, false)]) {
    const p = mesh.geometry.getAttribute('position');
    const stalk = new Float32Array(p.count);
    for (let i = 0; i < stalk.length; i++) stalk[i] = p.getY(i) - ground(p.getX(i), p.getZ(i));
    mesh.geometry.setAttribute('stalk', new Float32BufferAttribute(stalk, 1));
    mesh.userData.place = 'field';
  }
  const guard = new Art();
  for (const f of fences) fence(guard, ...f);
  const xx = -4.763,
    zz = -7.193,
    y = ground(xx, zz);
  v.animate.push(scarecrow(v.root, xx, y, zz));
  for (let k = 0; k < 4; k++) {
    const x = -6.38 + k * 1.202,
      z = 9.45;
    for (let j = 0; j < 6; j++) {
      const xx = x + 0.087 * Math.sin(j * 3),
        zz = z + (j - 2.5) * 0.551,
        base = ground(xx, zz);
      guard.box('#895030', xx, base, zz, 1.092, 0.12, 0.575);
      guard.lump('#a86430', xx, base + 0.062, zz, 1.189, 0.167, 0.562, r() * 0.035, 1);
      for (const sign of [-1, 1]) {
        const px = xx + sign * 0.249,
          pz = zz + 0.041 * Math.sin(k + j);
        if (k < 2) cabbage(guard, px, base + 0.084, pz, 0.83 + r() * 0.177, r() * tau);
        else {
          const stem: Vec = [px - 0.03, base + 0.096, pz - 0.133];
          for (let m = 0; m < 5; m++)
            leaf(
              guard,
              stem,
              0.251 + r() * 0.067,
              0.183,
              m * 1.257 + r() * 0.273,
              0.184 + r() * 0.149,
              m % 2 ? '#619438' : '#44763a'
            );
          pumpkin(guard, px, base + 0.111, pz + 0.098, 0.834 + r() * 0.204, r() * tau);
        }
      }
    }
  }
  guard.mesh(v.root);
  b.mesh(v.root, mat, false);
}
function underFloor(x: number, z: number) {
  return cottages.some(([cx, cz, yaw, w, d]) => {
    const dx = x - cx,
      dz = z - cz;
    if (Math.abs(dx) > 4 || Math.abs(dz) > 4) return false;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    return Math.abs(dx * c - dz * s) < w / 2 + 0.13 && Math.abs(dx * s + dz * c) < d / 2 + 0.13;
  });
}
function meadow(v: VillageSet) {
  const { tufts, random: r } = v.ground;
  const tuftsArt = new Patches(),
    shrubs = new Patches(),
    grass = new Patches();
  for (const { x, z, size: s, shrub, colour, spin } of tufts) {
    if (underFloor(x, z)) continue;
    const a = tuftsArt.at(x, z);
    if (shrub) {
      leaves(
        shrubs.at(x, z),
        x,
        ground(x, z) + s * 0.352,
        z,
        s * 0.587,
        [green, lime, cool, green][colour],
        seeded(Math.floor(87134 * spin)),
        false,
        0.834
      );
    } else {
      stone(
        a,
        ['#aaa289', '#8d8a77', '#aaa587'][colour],
        x,
        ground(x, z) - 0.055,
        z,
        s,
        s * 0.805,
        s * 0.767,
        spin * pi,
        spin > 0.67 ? '#93a445' : undefined
      );
    }
  }
  for (let i = 0; i < 6900; i++) {
    const x = r() * 40 - 20,
      z = r() * 29 - 13,
      y = ground(x, z);
    if (pathDistance(x, z) < 0.141 || bank(x, z) < 0.381) continue;
    const h = r() ** 2 * 0.225 + 0.051,
      co = pick(['#92bc39', '#c3cc59', '#819e32', '#518634', '#799835', '#6d922c', '#abbe3c'], r);
    for (let k = -1; k <= 1; k++) {
      let s = x + k * 0.065,
        l = h * (r() * 0.49 + 0.64);
      if (underFloor(x, z)) continue;
      grassTip(
        grass.at(x, z),
        s,
        y - 0.011,
        z + 0.032 * k,
        l,
        0.087 * k + 0.038 * Math.sin(i * 1.863),
        0.048 * Math.cos(i * 6.089 + k),
        co
      );
    }
  }
  // Anchor the summer visitors at real flower heads, spread out
  // between the orchard, the crops and the edges of the square.
  const beds = [
    [12.63, -3.62],
    [-6.6, 7.16],
    [-0.8, 7.34],
    [5.43, -3.96],
    [-9.87, 0.43],
  ];
  const nearest: (Vec | undefined)[] = [];
  for (let i = 0; i < 288; i++) {
    const x = r() * 40 - 20,
      z = r() * 28 - 13;
    if (pathDistance(x, z) < 0.47 || bank(x, z) < 0.58) continue;
    const petal = pick(['#ffffe0', '#fbcc3c', '#ff8a39', '#ff7059', '#bd9adb', '#fff2c9'], r);
    for (let j = 0; j < 11; j++) {
      const u = x + r() * 0.91 - 0.46,
        w = z + r() * 0.76 - 0.36,
        y = ground(u, w),
        h = 0.122 + r() * 0.154;
      if (pathDistance(u, w) < 0.04) continue;
      const spin = r() * pi;
      if (underFloor(u, w)) continue;
      grass.at(x, z).tri([u - 0.021, y, w], [u + 0.036, y, w], [u, y + h, w + 0.056], '#739326');
      blossom(grass.at(x, z), [u, y + h, w + 0.056], petal, 0.088, spin);
      if (j === 0)
        beds.forEach(([bx, bz], k) => {
          const last = nearest[k];
          if (!last || Math.hypot(u - bx, w - bz) < Math.hypot(last[0] - bx, last[2] - bz))
            nearest[k] = [u, y + h, w + 0.056];
        });
      if (j % 3 === 0) leaf(grass.at(x, z), [u, y + h * 0.31, w + 0.018], 0.096, 0.071, j * 1.83, 0.087, '#689727');
    }
  }
  nearest.forEach((flower, i) => {
    if (flower) v.animate.push(butterfly(v.root, flower, i));
  });
  tuftsArt.plant(v.root);
  shrubs.plant(v.root, true, v.foliage);
  const blooms = vegetation();
  blooms.onBeforeCompile = plantLight;
  grass.plant(v.root, false, blooms);
}
export function nature(v: VillageSet) {
  forest(v);
  farm(v);
  hillside(v);
  for (const [x, z, a] of lamps) {
    // The post by the entry now doubles as the porch support. Its
    // lantern is hung from the loft and leaves with the cutaway.
    if (Math.abs(x - sites.inn.x) < 1.6 && Math.abs(z - sites.inn.z - 3.06) < 0.25) continue;
    v.streetlight(x, z, a);
  }
  meadow(v);
}

// A common, lighter model for the unwalkable hills. A patch can be
// culled as a unit. Scale, heading and pigmentation vary per tree.
function hillside(v: VillageSet) {
  const rng = seeded(1126);
  const firs = [1617, 133, 1208].map((seed) => {
    const a = new Art();
    forestFir(a, seed);
    return a.mesh(new Group()).geometry;
  });
  const node = new Object3D(),
    tone = new Color();
  for (let bx = -4; bx < 4; bx++)
    for (let bz = -4; bz < 4; bz++) {
      const grove = new InstancedMesh(firs[Math.abs(bx * 17 + bz) % firs.length], v.foliage, 45);
      grove.count = 0;
      for (let i = 0; i < 45; i++) {
        const x = (bx + rng()) * 16,
          z = (bz + rng()) * 16;
        if ((Math.abs(x) < 24 && Math.abs(z) < 21) || bank(x, z) < 1.23) continue;
        const s = 2.15 + rng() ** 0.79 * 5.3;
        const palette = pick([green, cool, cool, green, green, lime], rng);
        const k = 0.69 + rng() * 0.48;
        node.position.set(x, hillsideGround(x, z) - 0.118, z);
        node.rotation.y = 3.693 * x + z * 7.445;
        node.scale.set(s * (0.91 + 0.199 * Math.sin(x * 1.72)), s, s * (0.922 + 0.186 * Math.cos(z * 3.345)));
        node.updateMatrix();
        grove.setMatrixAt(grove.count, node.matrix);
        grove.setColorAt(grove.count, tone.set(palette[2]).multiplyScalar(k));
        grove.count++;
      }
      if (grove.count) {
        v.root.add(grove);
        v.backdrop.push({ x: 16 * bx + 8, z: 16 * bz + 8, root: grove });
      }
    }
}
