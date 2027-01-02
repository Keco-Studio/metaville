import * as T from 'three';
import { mat } from './art';
import { clamp, type Position } from './space';
import type { Stage } from './stage';
import { surface } from './surface';

/** How long a tree takes to fade away and to come back, and how long it waits before that, in seconds. */
const AWAY = 0.35,
  BACK = 0.6,
  REST = 0.5;
/** How much of what is behind it is still covered by its leaves, and by the trunk before somebody and elsewhere. */
const LEAVES = 0.4,
  BEFORE = 0.16,
  TRUNK = 0.42;
/** How far over the cut of an axe the trunk stays solid, and over how much it thins out from there. */
const OVER = 0.16,
  TAPER = 0.65;
/** From how many points on it can be told what it hides. */
const POINTS = 260;

/** Uneven from one hand's breadth to the next, and always the same at the same place. */
const NOISE = `float speck(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
  float cluster(vec3 p){
    vec3 i=floor(p),f=fract(p);f*=f*(3.-2.*f);
    return mix(
      mix(mix(speck(i),speck(i+vec3(1,0,0)),f.x),mix(speck(i+vec3(0,1,0)),speck(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(speck(i+vec3(0,0,1)),speck(i+vec3(1,0,1)),f.x),mix(speck(i+vec3(0,1,1)),speck(i+vec3(1,1,1)),f.x),f.y),
      f.z);
  }`;

/** The leaves of trees that fade. They go in clusters, the ones before the people first, and not through a hole cut into
 * the crown. The clusters hang on the tree, so nothing flickers when it sways or the camera moves. */
export function thin(
  shader: T.WebGLProgramParametersWithUniforms,
  visitor: T.Vector3,
  partner: T.Vector4,
  gone: { value: number },
  faint: { value: number }
) {
  Object.assign(shader.uniforms, { visitor: { value: visitor }, partner: { value: partner }, gone, faint });
  shader.vertexShader =
    'uniform vec3 visitor; uniform vec4 partner; varying vec2 fromVisitor, fromPartner; varying vec3 onTree;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
    #include <project_vertex>
    onTree=position;
    fromVisitor=mvPosition.xy-(viewMatrix*vec4(visitor,1.)).xy;
    fromPartner=mvPosition.xy-(viewMatrix*vec4(partner.xyz,1.)).xy;
  `
    );
  shader.fragmentShader =
    `
    uniform vec4 partner; uniform float gone, faint; varying vec2 fromVisitor, fromPartner; varying vec3 onTree;
    ${NOISE}
    float nearPeople(){
      float d=length(fromVisitor*vec2(1.,.8));
      return partner.w>0.?min(d,mix(9.,length(fromPartner*vec2(1.,.8)),partner.w)):d;
    }
  ` +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `
      if(gone>0.&&.55*cluster(onTree*2.3+40.)+.45*min(nearPeople()/3.5,1.)<gone*1.01)discard;
      #include <color_fragment>
    `
      )
      .replace(
        '#include <alphatest_fragment>',
        `
      #include <alphatest_fragment>
      if(faint<1.)diffuseColor.a*=faint*mix(.3,1.,smoothstep(.5,2.4,nearPeople()));
    `
      );
}

/** The bark of a tree that fades. While somebody works on it, it stays solid to a little over the `cut`, and thins out
 * unevenly from there. `base` is for a mesh with just the solid part. */
function rind(
  shader: T.WebGLProgramParametersWithUniforms,
  firm: { value: number },
  cut: { value: number },
  base: { value: number }
) {
  surface(shader);
  Object.assign(shader.uniforms, { firm, cut, base });
  shader.vertexShader =
    'varying vec3 onTrunk;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nonTrunk=(modelMatrix*vec4(transformed,1.)).xyz;'
    );
  shader.fragmentShader =
    `uniform float firm, cut, base; varying vec3 onTrunk;
  ${NOISE}
  ` +
    shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `
      #include <alphatest_fragment>
      if(firm>0.){
        float solid=firm*(1.-smoothstep(cut,cut+${TAPER},onTrunk.y+.3*cluster(onTrunk*vec3(9.,4.,9.))-.1));
        if(base>0.&&solid<.99)discard;
        diffuseColor.a=mix(diffuseColor.a,1.,solid);
      }
    `
    );
}

/** One set of leaves and bark that can fade, for one tree at a time. */
type Coat = {
  gone: { value: number };
  faint: { value: number };
  crown: T.Material;
  ghost: T.Material;
  bark: T.Material;
  stump: T.Material;
  firm: { value: number };
  cut: { value: number };
};
type Faded = {
  coat: Coat;
  crown: T.Mesh;
  trunk?: T.Mesh;
  ghost: T.Mesh;
  /** The solid part of the trunk while somebody works on it. */
  stump?: T.Mesh;
  before: T.Material;
  level: number;
  bark: number;
  firm?: number;
  rest: number;
  seen: boolean;
};
/** How far to both sides, and up and down, of the middle of somebody it must not reach. */
type Room = [side: number, up: number];
const ENTER: Room = [0.65, 1.2],
  LEAVE: Room = [0.9, 1.45];

/** Points all over a crown. All trees of a kind share them, as they share their leaves. */
function outline(mesh: T.Mesh): Float32Array {
  const { geometry: g } = mesh;
  if (!g.userData.outline) {
    const p = g.attributes.position,
      step = Math.max(1, Math.floor(p.count / POINTS)),
      out: number[] = [];
    for (let i = 0; i < p.count; i += step) out.push(p.getX(i), p.getY(i), p.getZ(i));
    g.userData.outline = new Float32Array(out);
  }
  return g.userData.outline;
}

/** How much one layer of leaves may cover so that a dense fir gets as faint as a light poplar. */
function layer(mesh: T.Mesh): number {
  const { geometry: g } = mesh;
  if (!g.userData.layer) {
    const p = g.attributes.position,
      index = g.index!,
      [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    let area = 0;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(p, index.getX(i));
      b.fromBufferAttribute(p, index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(p, index.getX(i + 2)).sub(a);
      area += b.cross(c).length() / 2;
    }
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!,
      wide = (max.x - min.x + max.z - min.z) / 2;
    // Leaves point all ways, so about half of them is seen. A crown fills a good half of the box around it.
    const layers = area / 2 / (0.6 * wide * (max.y - min.y));
    g.userData.layer = 1 - (1 - LEAVES) ** (1 / Math.max(1, layers));
  }
  return g.userData.layer;
}

/** A tree before the followed person, or before whom they are busy with, fades as a whole and keeps its shadow.
 * All the others stay as they are and cost nothing. */
export class Thinning {
  private faded = new Map<T.Object3D, Faded>();
  private spare: Coat[] = [];
  private coats: Coat[] = [];
  private samples: T.Mesh[] = [];
  private dt = 0;
  private right = new T.Vector3();
  private up = new T.Vector3();
  private eye = new T.Vector3();
  constructor(
    private stage: Stage,
    private leaves: (gone: { value: number }, faint: { value: number }) => T.Material
  ) {}
  /** Before any tree is looked at in this frame. The camera moves on while the town is paused, and so do the trees. */
  begin(dt: number) {
    const { lens, still } = this.stage,
      c = Math.cos(lens.yaw),
      s = Math.sin(lens.yaw),
      low = Math.cos(lens.pitch),
      high = Math.sin(lens.pitch);
    this.dt = still ? Infinity : dt;
    this.right.set(c, 0, -s);
    this.up.set(-s * high, low, -c * high);
    this.eye.set(s * low, high, c * low);
    for (const f of this.faded.values()) f.seen = false;
  }
  /** How many points of the crown are between the camera and the surroundings of somebody. */
  private hides(root: T.Object3D, crown: T.Mesh, p: { x: number; y: number; z: number }, [w, h]: Room) {
    const { right, up, eye } = this,
      size = root.scale.x,
      dx = root.position.x - p.x,
      dy = root.position.y - p.y,
      dz = root.position.z - p.z;
    // Most trees are nowhere near.
    const side = right.x * dx + right.z * dz;
    if (Math.abs(side) > 5 || eye.x * dx + eye.z * dz < -3) return 0;
    const all = outline(crown),
      c = Math.cos(root.rotation.y) * size,
      s = Math.sin(root.rotation.y) * size;
    let n = 0;
    for (let i = 0; i < all.length; i += 3) {
      const x = dx + all[i] * c + all[i + 2] * s,
        y = dy + all[i + 1] * size,
        z = dz - all[i] * s + all[i + 2] * c;
      const u = (right.x * x + right.z * z) / w,
        v = (up.x * x + up.y * y + up.z * z) / h;
      if (u * u + v * v < 1 && eye.x * x + eye.y * y + eye.z * z > 0.15) n++;
    }
    return n;
  }
  /** `low` ones, as bushes, may hide boots and knees. `bare` means it has to go for another reason. */
  look(root: T.Object3D, crown: T.Mesh, trunk: T.Mesh | undefined, focus?: Position, low = false, bare = false) {
    if (!this.coats.length) this.prepare(crown, trunk);
    let f = this.faded.get(root);
    const { partner } = this.stage,
      room = f ? LEAVE : ENTER,
      least = f ? 0 : 1;
    const before = (x: number, y: number, z: number) =>
      this.hides(root, crown, low ? { x, y: y + 0.45, z } : { x, y, z }, low ? [room[0] * 0.7, room[1] * 0.4] : room) >
      least;
    const hides =
      bare ||
      (!!focus &&
        !this.stage.lens.whole &&
        (before(focus.x, focus.y + 0.91, focus.z) || (partner.w > 0 && before(partner.x, partner.y, partner.z))));
    if (!f) {
      if (!hides) return;
      this.faded.set(root, (f = this.dress(crown, trunk)));
    }
    f.seen = true;
    f.rest = hides ? REST : f.rest - this.dt;
    const way = f.rest > 0 ? 1 / AWAY : -1 / BACK;
    f.level = clamp(f.level + Math.sign(way) * Math.min(1, Math.abs(way) * this.dt), 0, 1);
    if (!f.level) return this.restore(root, f);
    const t = f.level ** 2 * (3 - 2 * f.level);
    f.coat.gone.value = t;
    f.coat.faint.value = layer(f.crown) * t;
  }
  /** The bark is fainter where it stands right before somebody. `cut` is where somebody works on it. */
  bark(root: T.Object3D, before: boolean, cut?: number) {
    const f = this.faded.get(root);
    if (!f) return;
    const step = Math.min(1, this.dt / AWAY),
      { coat } = f;
    f.bark = clamp(f.bark + (before ? step : -step), 0, 1);
    coat.bark.opacity = 1 - f.level * (1 - TRUNK + (TRUNK - BEFORE) * f.bark);
    // It does not get faint first if they were already at it.
    f.firm = f.firm === undefined ? +!!cut : clamp(f.firm + (cut ? step : -step), 0, 1);
    if (cut) coat.cut.value = cut + OVER;
    coat.firm.value = f.firm;
    if (f.stump) f.stump.visible = f.firm === 1;
  }
  /** Those that were not looked at are out of sight or have been felled. */
  end() {
    for (const [root, f] of this.faded) if (!f.seen) this.restore(root, f);
  }
  /** The first coat is made before it is needed, and its shaders with it. */
  private prepare(crown: T.Mesh, trunk?: T.Mesh) {
    const coat = this.coat();
    this.spare.push(coat);
    // A bush has no trunk, but the first tree will.
    this.samples = [new T.Mesh(crown.geometry, coat.ghost), new T.Mesh((trunk ?? crown).geometry, coat.bark)];
    for (const mesh of this.samples) this.stage.ahead?.add(mesh);
  }
  private dress(crown: T.Mesh, trunk?: T.Mesh): Faded {
    const coat = this.spare.pop() ?? this.coat();
    const ghost = new T.Mesh(crown.geometry, coat.ghost);
    ghost.renderOrder = 6;
    ghost.receiveShadow = crown.receiveShadow;
    crown.add(ghost);
    const before = crown.material as T.Material;
    crown.material = coat.crown;
    let stump: T.Mesh | undefined;
    if (trunk) {
      trunk.material = coat.bark;
      stump = new T.Mesh(trunk.geometry, coat.stump);
      stump.visible = false;
      stump.receiveShadow = trunk.receiveShadow;
      // Before all else that can be seen through.
      stump.renderOrder = -1;
      trunk.add(stump);
    }
    return { coat, crown, trunk, ghost, stump, before, level: 0, bark: 0, rest: 0, seen: true };
  }
  private coat(): Coat {
    const gone = { value: 0 },
      faint = { value: 0 },
      firm = { value: 0 },
      cut = { value: 0 },
      bark = this.rind(firm, cut),
      stump = this.rind(firm, cut, 1),
      ghost = this.leaves({ value: 0 }, faint);
    for (const m of [bark, stump, ghost]) {
      m.transparent = true;
      // What is seen through it keeps its own depth, for the shade in corners and the focus of the camera.
      m.depthWrite = false;
      m.forceSinglePass = true;
    }
    // This one is as solid as any trunk.
    stump.depthWrite = true;
    const coat = { gone, faint, crown: this.leaves(gone, { value: 1 }), ghost, bark, stump, firm, cut };
    this.coats.push(coat);
    return coat;
  }
  private rind(firm: { value: number }, cut: { value: number }, base = 0) {
    const m = mat.clone();
    m.onBeforeCompile = (shader) => rind(shader, firm, cut, { value: base });
    m.side = T.FrontSide;
    // Its shadow stays just as it was.
    m.shadowSide = T.DoubleSide;
    return m;
  }
  private restore(root: T.Object3D, f: Faded) {
    f.ghost.removeFromParent();
    f.stump?.removeFromParent();
    f.crown.material = f.before;
    if (f.trunk) f.trunk.material = mat;
    this.faded.delete(root);
    this.spare.push(f.coat);
  }
  dispose() {
    this.stage.ahead?.drop(this.samples);
    for (const [root, f] of this.faded) this.restore(root, f);
    for (const { crown, ghost, bark, stump } of this.coats) for (const m of [crown, ghost, bark, stump]) m.dispose();
  }
}
