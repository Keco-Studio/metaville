import * as T from 'three';
import { Art, group, glowSprite, pick, wood, dark, gold, split, pi, tau, type Vec } from './art.ts';
import { ground, sites, type Place } from './landmarks.ts';
import { Trails } from './navigation.ts';

export class VillageSet {
  root = new T.Group();
  working = new Set<string>();
  paths = new Trails();
  spots = new Map<Place, T.Group>();
  lamps: T.Sprite[] = [];
  fires: T.PointLight[] = [];
  chimney: Vec[] = [];
  windmill!: T.Group;
  stock = new Map<string, T.Object3D[]>();
  animate: ((t: number, night: number) => void)[] = [];
  place(id: Place, yaw = 0) {
    const { x, z } = sites[id];
    const g = group(this.root, x, ground(x, z), z, yaw);
    g.userData.place = id;
    g.name = id;
    this.spots.set(id, g);
    return g;
  }
  lamp(g: T.Group, a: Art, x: number, y: number, z: number, s = 1) {
    a.box(dark, x, y + 0.21 * s, z, 0.33 * s, 0.05 * s, 0.33 * s);
    a.box(dark, x, y - 0.22 * s, z, 0.32 * s, 0.06 * s, 0.32 * s);
    a.cyl('#31494a', x, y + 0.29 * s, z, 0.065 * s, 0.28 * s, 0.15 * s, 4, pi / 4);
    for (const u of [-1, 1])
      for (const v of [-1, 1])
        a.box('#49352b', x + u * 0.124 * s, y, z + v * 0.124 * s, 0.025 * s, 0.42 * s, 0.025 * s);
    const light = new Art();
    light.box('#ffd67a', x, y, z, 0.237 * s, 0.405 * s, 0.237 * s);
    light.mesh(g, new T.MeshBasicMaterial({ color: 0xffda76 }), false, false);
    this.lamps.push(glowSprite(g, x, y, z, 3.3 * s, '#ffb336', 0.2));
  }
  streetlight(x: number, z: number, yaw = 0) {
    const g = group(this.root, x, ground(x, z), z, yaw),
      b = new Art();
    b.box(wood, 0, 1.25, 0, 0.135, 2.6, 0.135);
    b.box(dark, 0, 0.27, 0, 0.2, 0.59, 0.2);
    b.box(wood, 0.21, 2.4, 0, 0.9, 0.13, 0.18);
    b.beam(wood, [0, 2, 0], [0.39, 2.4, 0], 0.089);
    b.box(dark, 0.55, 2.31, 0, 0.028, 0.32, 0.035);
    b.cyl(gold, 0, 2.62, 0, 0.032, 0.13, 0.18, 4, pi / 4);
    this.lamp(g, b, 0.55, 1.91, 0, 0.98);
    b.mesh(g);
    this.paths.circle(x, z, 0.14);
  }
  light(x: number, y: number, z: number, strength: number, reach: number) {
    const o = new T.PointLight('#ffab4e', strength, reach, 1.55);
    o.userData.power = strength;
    o.position.set(x, y, z);
    this.root.add(o);
    this.fires.push(o);
  }
  smoke(g: T.Object3D, x: number, y: number, z: number) {
    this.chimney.push(g.localToWorld(new T.Vector3(x, y, z)).toArray());
  }
}
export function barrel(a: Art, x: number, y: number, z: number, s = 1) {
  const stave = ['#9b582e', '#ad6735', '#cb8748', '#c17c42'];
  a.cyl(wood, x, y + 0.21 * s, z, 0.32 * s, 0.285 * s, 0.42 * s, 12);
  a.cyl(split, x, y + 0.58 * s, z, 0.29 * s, 0.33 * s, 0.36 * s, 12);
  for (let j = 0; j < 12; j++) {
    const t = (j * tau) / 12;
    a.box(
      stave[j % 4],
      x + 0.303 * s * Math.sin(t),
      y + 0.4 * s,
      z + 0.303 * s * Math.cos(t),
      0.155 * s,
      0.74 * s,
      0.035 * s,
      t
    );
  }
  for (const h of [0.13, 0.62]) a.ring('#514a3b', x, y + h * s, z, 0.334 * s, 0.063 * s);
  a.ring('#633e29', x, y + 0.765 * s, z, 0.297 * s, 0.04 * s);
  a.ring('#bc824b', x, y + 0.789 * s, z, 0.252 * s, 0.015 * s);
}
export function crate(a: Art, x: number, y: number, z: number, w = 1, d = 0.8, h = 0.57) {
  a.box('#73432a', x, y + 0.05, z, w, 0.09, d);
  for (const u of [-1, 1]) {
    for (const v of [-1, 1])
      a.box(wood, x + u * (w / 2 - 0.051), y + h * 0.5, z + v * (d / 2 - 0.05), 0.105, h, 0.103);
    for (let i = 0; i < 3; i++) {
      a.box(i === 2 ? '#d69650' : '#b36e3c', x + u * (w / 2 - 0.018), y + ((i + 0.5) * h) / 3, z, 0.042, h * 0.26, d);
      a.box(i === 2 ? '#d69650' : '#be7942', x, y + ((i + 0.5) * h) / 3, z + u * (d / 2 - 0.018), w, h * 0.26, 0.045);
    }
  }
}
export function loaf(a: Art, x: number, y: number, z: number, s = 1, r = 0) {
  a.orb('#d67b23', x, y, z, 0.52 * s, 0.223 * s, 0.26 * s, r);
  a.orb('#f4ad43', x, y + 0.048 * s, z, 0.456 * s, 0.17 * s, 0.225 * s, r);
  for (let i = -1; i <= 1; i++)
    a.orb(
      '#ffe790',
      x + i * 0.115 * s * Math.cos(r),
      y + 0.121 * s - Math.abs(i) * 0.012 * s,
      z - i * 0.115 * s * Math.sin(r),
      0.048 * s,
      0.025 * s,
      0.15 * s,
      r + 0.33
    );
}
export function sack(a: Art, x: number, y: number, z: number, s = 1) {
  a.orb('#ecc48a', x, y + 0.26 * s, z, 0.49 * s, 0.59 * s, 0.439 * s);
  a.ring('#774029', x, y + 0.516 * s, z, 0.109 * s, 0.043 * s, 8);
  a.cyl('#ffe2ae', x, y + 0.58 * s, z, 0.16 * s, 0.075 * s, 0.105 * s, 8);
}
export function blooms(a: Art, x: number, y: number, z: number, w: number, r: () => number) {
  for (let i = 0; i < Math.ceil(w * 9); i++) {
    const u = x + (r() - 0.5) * w,
      h = y + r() * 0.165,
      k = z + (r() - 0.48) * 0.215;
    a.lump(pick(['#476932', '#659736', '#71892f'], r), u, h, k, 0.28, 0.225, 0.23);
    a.lump(pick(['#f1444d', '#fc7875', '#fff7c2', '#de2651'], r), u, h + 0.114, k + 0.073, 0.145, 0.14, 0.144, 0, 0);
  }
}
