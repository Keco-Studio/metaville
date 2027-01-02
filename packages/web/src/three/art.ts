import { material as physicallyLit } from './surface';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { at, seeded, type Point } from './space';
import { paintSheet, swatch, uvAt, gain, type Finish } from './paint';

export const tau = Math.PI * 2,
  pi = Math.PI;
export type Vec = [number, number, number];
export type Tint = string | T.Color;
export const wood = '#745038',
  dark = '#392d27',
  timber = '#503729',
  split = '#a77549',
  gold = '#b78a47',
  linen = '#ede2c6';
export const mat = physicallyLit('building', { vertexColors: true, side: T.DoubleSide, map: paintSheet() });
export const vegetation = () => physicallyLit('leaf', { vertexColors: true, side: T.DoubleSide, map: mat.map });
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
  sphere = new T.SphereGeometry(0.5, 12, 9),
  bead = new T.SphereGeometry(0.5, 8, 6);
// Each box corner has three vertices, one for each face. Pull the
// corners back along the faces, then bridge each edge and cap the eight
// openings. Interpolating the face normals gives a rounded highlight.
// The index buffer is independent of the dimensions and the bevel width.
function joinEdges() {
  const position = box.getAttribute('position');
  const points: T.Vector3[] = [],
    ids: number[][] = [];
  for (let i = 0; i < position.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(position, i);
    const axis = Math.floor(i / 8);
    const corner = Number(p.x > 0) + 2 * Number(p.y > 0) + 4 * Number(p.z > 0);
    (ids[corner] ??= [])[axis] = i;
    const q = p.clone().multiplyScalar(0.76);
    q.setComponent(axis, p.getComponent(axis));
    points.push(q);
  }
  const result = Array.from(box.index!.array);
  const face = (i: number, j: number, k: number) => {
    const a = points[i],
      b = points[j],
      c = points[k];
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.dot(a) > 0) result.push(i, j, k);
    else result.push(i, k, j);
  };
  for (const [i, corner] of ids.entries()) {
    face(corner[0], corner[1], corner[2]);
    for (let axis = 0; axis < 3; axis++) {
      const end = i ^ (1 << axis);
      if (end < i) continue;
      const a = (axis + 1) % 3,
        b = (axis + 2) % 3,
        other = ids[end];
      face(corner[a], corner[b], other[a]);
      face(corner[b], other[b], other[a]);
    }
  }
  return result;
}
const chamfers = joinEdges();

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
  private uv: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  private i: number[] = [];
  get vertices() {
    return this.p.length / 3;
  }

  /** Indexed surface with the U seam welded. Shared tangents keep the
   * highlight continuous on curved profiles and at grazing angles. */
  grid(
    slices: number,
    steps: number,
    sample: (u: number, v: number, column: number, row: number) => [number, number, number, Tint, number?],
    loop = true,
    patch?: readonly [number, number]
  ) {
    const start = this.vertices,
      stride = loop ? slices : slices + 1;
    if (patch) while (this.uv.length < start * 2) this.uv.push(0, 0);
    for (let j = 0; j <= steps; j++) {
      for (let k = 0; k < stride; k++) {
        if (patch) this.uv.push(uvAt(patch[0], k / slices), uvAt(patch[1], j / steps));
        const [x, y, z, tone, brightness = 1] = sample(k / slices, j / steps, k, j);
        const color = col(tone);
        this.p.push(x, y, z);
        this.c.push(color.r * brightness, color.g * brightness, color.b * brightness);
      }
    }
    const p = this.p;
    function direction(v: T.Vector3, i: number, j: number) {
      v.set(p[3 * i] - p[3 * j], p[3 * i + 1] - p[3 * j + 1], p[3 * i + 2] - p[3 * j + 2]);
    }
    for (let j = 0; j <= steps; j++) {
      for (let k = 0; k < stride; k++) {
        const i = start + j * stride + k;
        const left = k ? i - 1 : loop ? i + stride - 1 : i;
        const right = k < stride - 1 ? i + 1 : loop ? i - stride + 1 : i;
        const up = j === steps ? i : i + stride;
        const down = j ? i - stride : i;
        direction(n1, right, left);
        if (n1.lengthSq() < 1e-15) {
          const delta = j ? -stride : stride;
          direction(n1, right + delta, left + delta);
        }
        direction(n2, up, down);
        n3.crossVectors(n1, n2).normalize();
        this.n.push(n3.x, n3.y, n3.z);
        if (j < steps && k < slices) {
          this.i.push(i, right, up, right, right + stride, up);
        }
      }
    }
  }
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
    shade = 0,
    bevel = 0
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
      v.fromBufferAttribute(verts, i);
      if (bevel > 0) {
        if (i >= 8) v.x *= 1 - (2 * bevel) / w;
        if (i < 8 || i >= 16) v.y *= 1 - (2 * bevel) / h;
        if (i < 16) v.z *= 1 - (2 * bevel) / d;
      }
      v.applyMatrix4(matrix);
      this.p.push(v.x, v.y, v.z);
      const f = shade ? 1 + shade * ((v.y - y) / h - 0.25) : 1;
      this.c.push(co.r * f, co.g * f, co.b * f);
      v.fromBufferAttribute(norms, i).applyNormalMatrix(nc);
      this.n.push(v.x, v.y, v.z);
    }
    if (shape.index) {
      for (const ix of bevel > 0 ? chamfers : shape.index.array) this.i.push(offset + ix);
    } else for (let i = 0; i < verts.count; i++) this.i.push(offset + i);
  }
  box(t: Tint, x: number, y: number, z: number, w: number, h: number, d: number, rot: Rot = 0) {
    const size = Math.min(w, h, d);
    this.geo(box, t, x, y, z, w, h, d, rot, 0, size > 0.057 ? Math.min(0.016, size * 0.124) : 0);
  }
  /** Project brushwork along the long axis of each board in local space.
   * One atlas serves rotated boxes within the same draw, even after batching. */
  surface(
    kind: Finish,
    t: Tint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rot: Rot = 0,
    reverse = false
  ) {
    const [sx, sy] = swatch(kind, x * 119.3 + y * 46.9 + z * 197.73);
    const first = this.p.length / 3;
    const size = Math.min(w, h, d);
    const edge = Math.min(
      kind === 'slate' ? 0.037 : kind === 'stone' ? 0.041 : 0.024,
      size * (kind === 'slate' ? 0.22 : 0.161)
    );
    this.geo(box, tint(t, gain[kind]), x, y, z, w, h, d, rot, 0, edge);
    while (this.uv.length < first * 2) this.uv.push(0, 0);
    const pos = box.getAttribute('position');
    for (let j = 0; j < pos.count; j++) {
      const a = pos.getX(j),
        b = pos.getY(j),
        c = pos.getZ(j);
      const side = j < 8,
        top = j >= 8 && j < 16;
      let u = side ? c : a,
        v = top ? c : -b;
      const across = side ? d : w,
        tall = top ? d : h;
      if (kind === 'wood' && across < tall) [u, v] = [v, u];
      if (kind === 'slate' && top) [u, v] = [c, reverse ? -a : a];
      if (kind === 'canvas' && top && reverse) v = -v;
      this.uv.push(uvAt(sx, u + 0.5), uvAt(sy, v + 0.5));
    }
  }
  plank(t: Tint, x: number, y: number, z: number, w: number, h: number, d: number, rot: Rot = 0) {
    this.surface('wood', t, x, y, z, w, h, d, rot);
  }
  bevel(t: Tint, x: number, y: number, z: number, w: number, h: number, d: number, radius = 0.05, rot: Rot = 0) {
    const key = [w, h, d, radius].join('/');
    if (!round.has(key)) round.set(key, new RoundedBoxGeometry(w, h, d, 1, radius));
    this.geo(round.get(key)!, t, x, y, z, 1, 1, 1, rot);
  }
  orb(t: Tint, x: number, y: number, z: number, w: number, h = w, d = w, r: Rot = 0) {
    this.geo(Math.max(w, h, d) < 0.32 ? bead : sphere, t, x, y, z, w, h, d, r, 0.18);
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
  cloth(t: Tint, a: Vec, b: Vec, c: Vec, d: Vec, u0: number, u1: number, v0: number, v1: number) {
    const [x, y] = swatch('canvas', 0);
    while (this.uv.length < (this.p.length / 3) * 2) this.uv.push(0, 0);
    this.quad(t, a, b, c, d);
    for (const [u, v] of [
      [u0, v0],
      [u0, v1],
      [u1, v1],
      [u0, v0],
      [u1, v1],
      [u1, v0],
    ])
      this.uv.push(uvAt(x, u), uvAt(y, v));
  }
  mesh(root: T.Object3D, material: T.Material = mat, cast = true, receive = true) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    if (this.uv.length) {
      const coords = new Uint16Array((this.p.length / 3) * 2);
      coords.set(this.uv);
      g.setAttribute('uv', new T.BufferAttribute(coords, 2, true));
      this.uv = [];
    }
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

/** Shared palettes, shadows and model templates live as long as the town.
 * Geometry baked for a single resident, pile or home retires with that object. */
export function release(root: T.Object3D) {
  root.removeFromParent();
  root.traverse((o) => {
    if (o instanceof T.Sprite) o.material.dispose();
    if (o instanceof T.Mesh && o.geometry !== shadowPlane && !o.geometry.userData.shared) o.geometry.dispose();
  });
}
export function template<TModel extends T.Object3D>(model: TModel): TModel {
  model.traverse((o) => {
    if (o instanceof T.Mesh) o.geometry.userData.shared = true;
  });
  return model;
}
export function freeTemplate(model: T.Object3D) {
  model.traverse((o) => {
    if (o instanceof T.Mesh && o.geometry !== shadowPlane) o.geometry.dispose();
  });
}

/** Part just the scenery between a followed person, or their partner, and the camera. The
 * small feather at the rim keeps hard pixels from flickering on movement. */
export function sightline(
  shader: T.WebGLProgramParametersWithUniforms,
  visitor: T.Vector3,
  partner: T.Vector4,
  work = visitor
) {
  shader.uniforms.visitor = { value: visitor };
  shader.uniforms.workSpot = { value: work };
  shader.uniforms.partner = { value: partner };
  shader.vertexShader =
    'uniform vec3 visitor, workSpot; uniform vec4 partner; varying vec3 viewOffset, workOffset, partnerOffset;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
    #include <project_vertex>
    viewOffset=mvPosition.xyz-(viewMatrix*vec4(visitor,1.)).xyz;
    workOffset=mvPosition.xyz-(viewMatrix*vec4(workSpot,1.)).xyz;
    partnerOffset=mvPosition.xyz-(viewMatrix*vec4(partner.xyz,1.)).xyz;
  `
    );
  shader.fragmentShader =
    'uniform vec4 partner; varying vec3 viewOffset, workOffset, partnerOffset;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    if(max(max(viewOffset.z,workOffset.z),partner.w>0.0?partnerOffset.z:0.0)>0.0){
      vec2 p=viewOffset.xy*vec2(1.14,.78);
      float edge=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      if(viewOffset.z>0.0&&dot(p,p)<1.15+edge*.087)discard;
      if(workOffset.z>0.0&&dot(workOffset.xy,workOffset.xy)<.89+edge*.087)discard;
      vec2 q=partnerOffset.xy*vec2(1.14,.78);
      if(partnerOffset.z>0.0&&dot(q,q)<(1.15+edge*.087)*partner.w)discard;
    }
    #include <color_fragment>
  `
    );
}

/** Batch rigid timberwork and window glass per building. Keep the roof in
 * its own local space for snow, and leave moving parts and glow sprites alone. */
export function joinFacade(root: T.Group, moving?: T.Group) {
  const walls: T.Mesh[] = [],
    glass: T.Mesh[] = [];
  function collect(o: T.Object3D) {
    if (o === moving) return;
    if (o instanceof T.Mesh && !o.name) {
      if (o.material === mat && o.castShadow) walls.push(o);
      if (o.material === windowLight) glass.push(o);
    }
    o.children.forEach(collect);
  }
  collect(root);
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(),
    local = new T.Matrix4();
  for (const parts of [walls, glass]) {
    if (parts.length < 2) continue;
    if (parts.some((o) => o.geometry.hasAttribute('uv'))) {
      for (const { geometry } of parts)
        if (!geometry.hasAttribute('uv'))
          geometry.setAttribute(
            'uv',
            new T.BufferAttribute(new Uint16Array(geometry.getAttribute('position').count * 2), 2, true)
          );
    }
    const batch = mergeGeometries(
      parts.map((o) => o.geometry.applyMatrix4(local.multiplyMatrices(inv, o.matrixWorld)))
    );
    const m = new T.Mesh(batch, parts[0].material);
    m.castShadow = m.receiveShadow = parts === walls;
    root.add(m);
    for (const o of parts) {
      o.removeFromParent();
      o.geometry.dispose();
    }
  }
}
