import { bracket } from '../three/metalwork';
import { Sculpt } from '../three/sculpt';
import { millCap, millTower, balcony } from '../three/landmarks';
import { fountain } from './fountain';
import { apple, trout, sheaf } from '../three/props';
import { price } from '../../../shared/src/willow/village';
import { canopy, counterTrim, pricePlate } from '../three/canopy';
import { cottages } from '../../../shared/src/willow/grounds';
import * as T from 'three';
import {
  Art,
  joinFacade,
  contact,
  dark,
  gold,
  group,
  pi,
  seeded,
  split,
  tau,
  timber,
  tint,
  wood,
} from '../three/art';
import { workshops } from './workshops';
import { ground, sites } from '../../../shared/src/willow/landmarks';
import { VillageSet, barrel, crate, crates, cup, loaf, sack } from './set';

import {
  sails,
  roof,
  walls,
  pane,
  door,
  flue,
  awning,
  sign,
  ivy,
  reds,
  blues,
  honey,
  cream,
  plaster,
} from '../three/architecture';
function cottage(
  v: VillageSet,
  x: number,
  z: number,
  yaw: number,
  w: number,
  d: number,
  kind: 'inn' | 'bakery' | 'home',
  seed: number,
  palette: string[]
) {
  const inn = kind === 'inn',
    bake = kind === 'bakery',
    main = inn || bake;
  const r = seeded(seed),
    g = kind === 'home' ? group(v.root, x, ground(x, z), z, yaw) : v.place(kind, yaw);
  if (!main) v.backdrop.push({ x, z, root: g, radius: Math.hypot(w, d) * 0.5 });
  const h = inn ? 4.69 : bake ? 3.36 : 2.88,
    shutter = inn ? '#394948' : bake ? '#445853' : '#4a575b';
  walls(g, w, h, d, r, inn, inn ? cream : plaster);
  roof(g, d, w, h, inn ? 2.486 : bake ? 2.349 : 2.039, palette, r, true, plaster, wood, inn);
  const a = new Art();
  for (const j of [-1, 1]) {
    for (const i of [-1, 1]) {
      // Leave the rear bay behind the hearth solid on both storeys.
      const flueWall = inn && i < 0 && j < 0;
      if (!flueWall && (!bake || i !== 1 || j !== 1))
        pane(g, j * w * 0.333, 1.551, (i * d) / 2, i === 1 ? 0 : pi, r, w > 4.52, true, shutter, 0.87);
      if (inn && !flueWall) pane(g, j * w * 0.33, 3.65, (i * d) / 2, i === 1 ? 0 : pi, r, true, true, shutter, 0.845);
      pane(g, (j * w) / 2, 1.57, i * d * 0.217, (j * pi) / 2, r, false, main, shutter, 0.82);
    }
    if (inn) pane(g, (j * w) / 2, 3.668, 0, (j * pi) / 2, r, true, true, shutter, 0.94);
  }
  if (inn) {
    const wing = group(g, 0, 0, d * 0.5 - 0.365);
    roof(wing, 2.08, 1.46, h + 0.844, 1.209, palette, r);
    balcony(g, a, d * 0.5, 2.686, h + 0.844, cream);
  } else if (bake) {
    const dorm = group(g, -0.48, 0, 1.202);
    a.box(plaster, -0.48, h + 0.44, 1.26, 1.56, 1.43, 1.424);
    roof(dorm, 1.575, 1.46, h + 1.27, 0.917, palette, r);
    pane(g, -0.48, h + 0.78, 1.974, 0, r, false, false, '', 0.737);
    awning(a, -1.55, 2.478, d / 2 + 0.05, 1.98, 0.97, '#864530');
    a.plank(wood, -1.6, 0.841, d * 0.5 + 0.36, 1.739, 0.819, 0.77);
    a.plank(split, -1.6, 1.25, d * 0.5 + 0.36, 1.951, 0.124, 0.85);
    const counter = d * 0.5 + 0.744;
    for (const j of [-1, 1]) {
      const x = -1.6 + j * 0.772;
      a.plank(timber, x, 0.609, counter - 0.038, 0.141, 1.286, 0.159);
      a.plank(timber, x, 0.609, counter - 0.552, 0.141, 1.286, 0.159);
      a.box('#df994c', x, 1.127, counter, 0.171, 0.066, 0.157);
      a.plank('#30716c', -1.6, j * 0.286 + 0.827, counter, 1.609, 0.117, 0.089);
      for (let k = 0; k < 3; k++)
        a.lump(
          '#edb751',
          -1.6 + j * (0.132 + k * 0.128),
          0.807,
          counter + 0.056,
          0.169,
          0.082,
          0.044,
          [0, 0, j * 0.559],
          0
        );
    }
    a.plank(timber, -1.6, 0.407, counter - 0.326, 1.745, 0.145, 0.826);
    a.surface('canvas', '#f6dda6', -1.603, 1.326, counter - 0.387, 1.703, 0.029, 0.648);
    for (let i = 0; i < 4; i++) loaf(a, -2.186 + i * 0.391, 1.453, d * 0.5 + 0.507, 1.09, 1.039);
    for (let k = -1; k <= 1; k++) loaf(a, -1.588 + k * 0.388, 1.604, d * 0.5 + 0.329, 0.954, 1.039);
  }
  door(g, 0, d * 0.5, 0, r, bake ? '#374f4d' : inn ? '#713a28' : '#3b4d50', '#ffb947');
  for (const j of [-1, 1]) {
    const x = j * (inn ? 1.172 : 0.884),
      dep = inn ? 1 : 0.36;
    bracket(a, x, 1.946, d / 2 + dep, dep, 0.829);
    const lit = v.lamp(g, a, x, 1.946, d / 2 + dep, 0.829, main ? 3.16 : 0, 4.56);
    if (lit && inn) v.porch.push(lit);
  }
  if (main) sign(a, w * 0.353, bake ? 2.627 : 1.938, d * 0.5 + (bake ? 0.824 : 1.13), kind);
  ivy(a, -w * 0.486, h - 0.32, d * 0.5 + 0.053, r, inn ? 2.9 : 1.65);
  if (inn) ivy(a, w * 0.355, h - 0.21, d * 0.5 + 0.073, r, 1.84);
  const top = h + (inn ? 3.114 : bake ? 3.058 : 2.771);
  const stackX = bake ? 1.74 : inn ? -2.09 : w * 0.3,
    stackZ = bake ? 0.73 : inn ? -1.41 : -0.53;
  flue(g, stackX, stackZ, top, inn ? 0.78 : 0.659);
  v.smoke(g, stackX, top + 0.232, stackZ);
  a.mesh(g);
  joinFacade(g);
}
export function houses(v: VillageSet) {
  for (const [x, z, yaw, w, d, kind, seed, palette] of cottages)
    cottage(v, x, z, yaw, w, d, kind, seed, { reds, blues, honey }[palette]);
  mill(v);
  market(v);
  fountain(v);
  workshops(v);
}

function mill(v: VillageSet) {
  const g = v.place('mill', 0.123),
    a = new Art(),
    r = seeded(15);
  millTower(a, plaster, true);
  for (let i = 0; i < 20; i++) {
    const u = (tau * (i + 0.5)) / 20,
      base = i % 2 ? '#a99175' : '#9a876c';
    for (let k = 0; k < 2; k++) {
      let t = u + (k * pi) / 20;
      if (Math.cos(t) > 0.9) continue;
      a.surface(
        'stone',
        tint(base, 0.81 + r() * 0.28),
        1.888 * Math.sin(t),
        k * 0.332 + 0.078,
        1.888 * Math.cos(t),
        0.591,
        0.312,
        0.226,
        t
      );
    }
  }
  millCap(a, 5.795, 1, blues);
  for (const side of [-1, 1]) {
    pane(g, side * 1.82, 1.516, 0, (side * pi) / 2, r, false, true, '', 0.733);
    pane(g, side * 1.518, 3.563, 0, (side * pi) / 2, r, false, false, '', 0.658);
  }
  pane(g, 0, 3.706, 1.573, 0, r, false, false, '', 0.586);
  door(g, 0, 1.854, 0, r, '#863d22', '#ffb947');
  bracket(a, -0.932, 1.79, 1.86, 0.382, 0.875);
  v.lamp(g, a, -0.932, 1.79, 1.86, 0.875, 3.9, 4.73);
  barrel(a, 1.8, 0.086, 0.87, 0.99);
  sack(a, 1.61, 0.009, 1.344, 1.285);
  a.cyl(timber, 0, 5.411, 1.993, 0.234, 0.264, 1.53, 12, [pi / 2, 0, 0]);
  a.mesh(g);
  contact(g, 0, 0.094, 0, 7.3, 7.16, 0.7);
  joinFacade(g);
  const blades = group(g, 0, 5.411, 2.61),
    b = new Art();
  v.windmill = blades;
  blades.scale.setScalar(0.884);
  sails(blades, b);
  v.animate.push((t) => (blades.rotation.z = 0.586 - t * 0.205));
}
function market(v: VillageSet) {
  const g = v.place('market', -0.137),
    a = new Art(),
    r = seeded(4793);
  contact(g, 0, 0.042, 0, 6.73, 4, 0.8);
  for (let sign of [-1, 1]) {
    for (let end of [-1, 1]) {
      a.plank(wood, 1.997 * sign, 1.329, end * 0.86, 0.139, 2.668, 0.157);
      a.plank(dark, 1.997 * sign, 0.215, end * 0.86, 0.19, 0.473, 0.186);
      a.beam(timber, [1.995 * sign, 2.01, end * 0.86], [1.45 * sign, 2.55, end * 0.86], 0.117);
    }
    a.plank(timber, 0, 2.478, 0.823 * sign, 4.251, 0.117, 0.117);
    a.plank(timber, 2 * sign, 2.968, -0.118, 0.109, 0.802, 0.161);
    a.plank(timber, sign * 1.99, 2.66, 0, 0.122, 0.135, 1.854);
    a.box(gold, sign * 1.997, 2.437, 0.86, 0.16, 0.066, 0.174);
  }
  canopy(a, 4.71, -0.118, 0.927, -1.29, '#813c2d', '#c8b699', 11);
  counterTrim(a, 4.04, 1.202);
  for (let j = 0; j < 16; j++)
    a.plank(tint(wood, 0.84 + r() * 0.38), 0.251 * (j - 7.5), 0.427, 0.777, 0.242, 0.874, 0.77);
  a.plank(dark, 0, 0.783, 0.799, 4.065, 0.176, 0.831);
  a.plank(split, 0, 0.935, 0.8, 4.253, 0.16, 0.933);

  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.821;
    crate(a, x, 1.018, 0.824, 0.794, 0.789, 0.249);
    pricePlate(a, x, 1.035, 1.277, price[crates[i]]);
    a.beam('#4f4638', [cup.x(i), cup.y + 0.012, 1.24], [cup.x(i), cup.y + 0.012, cup.z], 0.024);
    a.cyl('#c29953', cup.x(i), cup.y, cup.z, 0.062, 0.046, 0.092, 18);
    a.ring('#fbe07b', cup.x(i), cup.y + 0.046, cup.z, 0.061, 0.014, 18);
    a.cyl('#5d3d22', cup.x(i), cup.y + 0.044, cup.z, 0.053, 0.053, 0.008, 18);
    const stack: T.Mesh[] = [];
    // Pack by shape. Bread and fish lie on their sides. Apples nest
    // between those below. Upright sheaves and sacks stand three abreast in
    // two tiers, no higher than an arm reaches, and always fill up from the
    // back, so that the last of them is never behind another.
    const upright = i < 2;
    for (let q = 0; q < 12; q++) {
      const layer = Math.floor(q / (upright ? 6 : 4));
      const item = new Sculpt(),
        boards = new Sculpt(),
        xx = x + (upright ? (q % 6 < 3 ? (q % 3) - 1 : 1 - (q % 3)) * 0.232 : ((q % 2) - 0.5) * 0.317);
      const zz = upright ? 0.75 + Math.floor((q % 6) / 3) * 0.25 : 0.99 - Math.floor((q % 4) / 2) * 0.324;
      const pitch = [0.444, 0.327, 0.149, 0.12, 0][i];
      const y = 1.112 + layer * pitch;
      if (upright && layer && q % 3 === 0) {
        for (const side of [-1, 1])
          for (const end of [-1, 1]) {
            boards.box(wood, x + side * 0.372, y - pitch * 0.5, zz + end * 0.1, 0.03, pitch, 0.036);
            boards.box(gold, x + side * 0.372, y - 0.045, zz + end * 0.1, 0.036, 0.018, 0.042);
          }
        boards.box('#bd8048', x, y - 0.017, zz, 0.774, 0.022, 0.246);
        boards.box('#a7582c', x, y - 0.022, zz + 0.116, 0.78, 0.03, 0.018);
      }
      const home = new T.Vector3(xx, y, zz);
      let turn = 0;
      switch (crates[i]) {
        case 'grain':
          sheaf(item, 0, 0, 0, 0.56);
          break;
        case 'flour':
          sack(item, 0, 0, 0, 0.44);
          break;
        case 'bread':
          home.set(xx, y + 0.071, zz);
          turn = (layer % 2 ? 0.076 : 1.443) + r() * 0.076;
          loaf(item, 0, 0, 0, 0.66, turn);
          break;
        case 'apple': {
          const tier = q < 6 ? 0 : q < 10 ? 1 : 2;
          const col = q < 6 ? q % 3 : q < 10 ? (q - 6) % 2 : 0;
          const slot = q < 6 ? q < 3 : q < 10 ? q < 8 : q === 10;
          home.set(x + (col - 1 + tier * 0.5) * 0.234, 1.214 + tier * 0.184, 0.825 + (slot ? 0.135 : -0.135));
          apple(item, 0, 0, 0, 0.78, q);
          break;
        }
        case 'fish':
          home.set(xx, y + 0.044, zz);
          turn = -1.006 + r() * 0.081;
          trout(item, 0, 0, 0, 0.624, turn);
          break;
      }
      const piece = item.mesh(g);
      piece.position.copy(home);
      piece.userData.home = home;
      piece.userData.turn = turn;
      stack.push(piece);
      if (upright && layer && q % 3 === 0) v.boards.push({ board: boards.mesh(g), piece });
    }
    v.stock.set(crates[i], stack);
  }
  for (const i of [-1, 1]) {
    a.plank(wood, 2.019 * i, 2.323, 0.86, 0.391, 0.099, 0.113);
    a.beam('#624133', [2.145 * i, 2.317, 0.86], [2.145 * i, 1.96, 0.86], 0.022);
    v.lamp(g, a, i * 2.145, 1.881, 0.86, 0.82, 1.94, 3.45);
  }
  balance(a, -1.53, 0.735, -0.423);

  barrel(a, 1.561, 0.04, -0.422, 0.928);
  crate(a, -1.53, 0.01, -0.423, 0.755, 0.71, 0.72);
  a.mesh(g);
}
function balance(a: Art, x: number, y: number, z: number) {
  const iron = '#29434a';
  a.plank(wood, x, y + 0.043, z, 0.78, 0.085, 0.715);
  a.cyl(iron, x, y + 0.123, z, 0.184, 0.248, 0.166, 10);
  a.ring(gold, x, y + 0.212, z, 0.144, 0.067);
  a.ring(iron, x, y + 0.601, z, 0.044, 0.845, 9);
  a.orb(gold, x, y + 1.016, z, 0.137);
  a.beam(iron, [x - 0.442, y + 0.924, z], [x + 0.442, y + 0.924, z], 0.05);
  for (const s of [-1, 1]) {
    const v = x + 0.409 * s;
    a.orb(gold, v, y + 0.936, z, 0.077);
    for (const i of [-1, 1]) a.beam('#c29953', [v, y + 0.923, z], [v + i * 0.213, y + 0.493, z], 0.014);
    a.cyl('#cf8c34', v, y + 0.448, z, 0.222, 0.122, 0.092, 12);
    a.ring('#fbe07b', v, y + 0.498, z, 0.221, 0.018);
  }
}
