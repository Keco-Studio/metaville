import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { at, seeded, type Point } from './landmarks.ts';

export const tau = Math.PI * 2,
  pi = Math.PI;
export type Vec = [number, number, number];
export type Tint = string | T.Color;
export const wood = '#915034',
  dark = '#56352a',
  timber = '#71412b',
  split = '#c08448',
  gold = '#f6bb51',
  linen = '#fff0bd';
export const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
export const glow = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
export const windowLight = new T.MeshBasicMaterial({
  color: 0xffd26a,
  transparent: true,
  opacity: 0.12,
  depthWrite: false,
  side: T.DoubleSide,
});
const ccache = new Map<string, T.Color>();
export function col(t: Tint) {
  if (typeof t !== 'string') return t;
  if (!ccache.has(t)) ccache.set(t, new T.Color(t));
  return ccache.get(t)!;
}
export function tint(t: Tint, v: number) {
  return col(t).clone().multiplyScalar(v);
}
export const between = (a: Tint, b: Tint, w: number) => col(a).clone().lerp(col(b), w);
export const pick = <S>(list: S[], r: () => number) => list[Math.floor(r() * list.length)];
export function group(root: T.Object3D, x = 0, y = 0, z = 0, yaw = 0) {
  const g = new T.Group();
  root.add(g);
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  return g;
}
const box = new T.BoxGeometry(),
  sphere = new T.SphereGeometry(0.5, 12, 9);
const pebble = new T.IcosahedronGeometry(0.5, 0),
  rock = new T.DodecahedronGeometry(0.5, 0);
const ball = new T.IcosahedronGeometry(0.5, 1);
const cyls = new Map<string, T.CylinderGeometry>(),
  round = new Map<string, T.BufferGeometry>();
function cylinder(top: number, bottom: number, n: number) {
  const height = Math.max(top, bottom, 0.00001),
    a = Math.round((100 * top) / height),
    b = Math.round((100 * bottom) / height),
    key = a + ':' + b + ':' + n;
  if (!cyls.has(key)) cyls.set(key, new T.CylinderGeometry(a * 0.01, b * 0.01, 1, n));
  return cyls.get(key)!;
}
const v = new T.Vector3(),
  nc = new T.Matrix3(),
  matrix = new T.Matrix4(),
  pos = new T.Vector3(),
  size = new T.Vector3(),
  euler = new T.Euler(),
  q = new T.Quaternion(),
  up = new T.Vector3(0, 1, 0);
const n1 = new T.Vector3(),
  n2 = new T.Vector3(),
  n3 = new T.Vector3();
type Rot = number | Vec | T.Quaternion;
/** Mesh builder. Bake rigid decorations together in the parent's local coordinates. */
export class Art {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  private i: number[] = [];
  private geo(
    shape: T.BufferGeometry,
    t: Tint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: Rot,
    shade = 0
  ) {
    const rot =
      r instanceof T.Quaternion
        ? r
        : q.setFromEuler(typeof r === 'number' ? euler.set(0, r, 0) : euler.set(...r, 'YXZ'));
    matrix.compose(pos.set(x, y, z), rot, size.set(w, h, d));
    nc.getNormalMatrix(matrix);
    const offset = this.p.length / 3,
      verts = shape.getAttribute('position'),
      norms = shape.getAttribute('normal'),
      co = col(t);
    for (let i = 0; i < verts.count; i++) {
      v.fromBufferAttribute(verts, i).applyMatrix4(matrix);
      this.p.push(v.x, v.y, v.z);
      const f = shade ? 1 + shade * ((v.y - y) / h - 0.25) : 1;
      this.c.push(co.r * f, co.g * f, co.b * f);
      v.fromBufferAttribute(norms, i).applyNormalMatrix(nc);
      this.n.push(v.x, v.y, v.z);
    }
    if (shape.index) {
      for (const ix of shape.index.array) this.i.push(offset + ix);
    } else for (let i = 0; i < verts.count; i++) this.i.push(offset + i);
  }
  box(t: Tint, x: number, y: number, z: number, w: number, h: number, d: number, rot: Rot = 0) {
    this.geo(box, t, x, y, z, w, h, d, rot);
  }
  bevel(t: Tint, x: number, y: number, z: number, w: number, h: number, d: number, radius = 0.05, rot: Rot = 0) {
    const key = [w, h, d, radius].join('/');
    if (!round.has(key)) round.set(key, new RoundedBoxGeometry(w, h, d, 1, radius));
    this.geo(round.get(key)!, t, x, y, z, 1, 1, 1, rot);
  }
  orb(t: Tint, x: number, y: number, z: number, w: number, h = w, d = w, r: Rot = 0) {
    this.geo(sphere, t, x, y, z, w, h, d, r, 0.18);
  }
  lump(t: Tint, x: number, y: number, z: number, w: number, h = w, d = w, r: Rot = 0, detail = 1, shade = 0.45) {
    this.geo(detail === 0 ? pebble : detail === 1 ? rock : ball, t, x, y, z, w, h, d, r, shade);
  }
  cyl(t: Tint, x: number, y: number, z: number, rt: number, rb: number, h: number, segments = 12, rot: Rot = 0) {
    const s = Math.max(rt, rb);
    this.geo(cylinder(rt, rb, segments), t, x, y, z, s, h, s, rot);
  }
  ring(t: Tint, x: number, y: number, z: number, r: number, h: number, n = 12) {
    this.cyl(t, x, y, z, r, r, h, n);
  }
  beam(t: Tint, a: Vec, b: Vec, w: number, d = w, n = 0) {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const h = v.length();
    if (h < 0.0001) return;
    const rot = q.setFromUnitVectors(up, v.normalize());
    if (n) this.cyl(t, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, d, w, h, n, rot);
    else this.box(t, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, h, d, rot);
  }
  tri(a: Vec, b: Vec, c: Vec, t: Tint, t2: Tint = t, t3: Tint = t, normal?: Vec) {
    const offset = this.p.length / 3;
    const f = normal
      ? n1.set(...normal)
      : n1
          .set(...b)
          .sub(n2.set(...a))
          .cross(n3.set(...c).sub(n2))
          .normalize();
    for (let j = 0; j < 3; j++) {
      const vertex = j === 0 ? a : j === 1 ? b : c,
        co = col(j === 0 ? t : j === 1 ? t2 : t3);
      this.p.push(...vertex);
      this.n.push(f.x, f.y, f.z);
      this.c.push(co.r, co.g, co.b);
    }
    this.i.push(offset, offset + 1, offset + 2);
  }
  quad(t: Tint, a: Vec, b: Vec, c: Vec, d: Vec) {
    this.tri(a, b, c, t);
    this.tri(a, c, d, t);
  }
  mesh(root: T.Object3D, material: T.Material = mat, cast = true, receive = true) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setIndex(this.i);
    const m = new T.Mesh(g, material);
    root.add(m);
    m.castShadow = cast;
    m.receiveShadow = receive;
    this.p = [];
    this.n = [];
    this.c = [];
    this.i = [];
    return m;
  }
}
export function softTexture(falloff = 2) {
  const size = 64,
    data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const f = Math.max(0, 1 - Math.hypot(((i % size) + 0.5) / 32 - 1, (Math.floor(i / size) + 0.5) / 32 - 1));
    data.set([255, 255, 255, Math.round(255 * (falloff === 0 ? f ** 0.46 : f ** falloff))], i * 4);
  }
  const tex = new T.DataTexture(data, size, size);
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
const shadowTexture = softTexture(1.35);
const shadowPlane = new T.PlaneGeometry(1, 1);
const shadowMaterials = new Map<number, T.MeshBasicMaterial>();
export function contact(root: T.Object3D, x: number, y: number, z: number, w: number, d: number, opacity = 0.55) {
  let material = shadowMaterials.get(opacity);
  if (!material) {
    material = new T.MeshBasicMaterial({
      color: '#2e201b',
      transparent: true,
      depthWrite: false,
      map: shadowTexture,
      opacity,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    shadowMaterials.set(opacity, material);
  }
  const o = new T.Mesh(shadowPlane, material);
  root.add(o);
  o.position.set(x, y, z);
  o.scale.set(w, d, 1);
  o.rotation.x = -pi / 2;
  o.renderOrder = 1;
  return o;
}
export function glowSprite(
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  r: number,
  color: string,
  opacity: number
) {
  const m = new T.SpriteMaterial({
    map: shadowTexture,
    color,
    depthWrite: false,
    transparent: true,
    opacity,
    blending: T.AdditiveBlending,
  });
  const o = new T.Sprite(m);
  o.position.set(x, y, z);
  o.scale.setScalar(r);
  parent.add(o);
  return o;
}
export const mkPoint = (root: T.Object3D, p: Point, y: number) => group(root, p.x, y, p.z);
export { seeded, at };
