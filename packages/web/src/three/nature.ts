import { shoal } from './pond';
import { vegetation } from './art';
import { trout } from './provisions';
import { foreground } from './space';
import { wheatEar, straw } from './crops';
import * as T from 'three';
import { own, type ResourceNode, type Look, type Pile } from '@metaville/shared';
import {
  Art,
  sightline,
  contact,
  freeTemplate,
  group,
  mat,
  pick,
  release,
  seeded,
  split,
  tau,
  template,
  timber,
  wood,
  type Vec,
} from './art';
import { at, dist, hash, tile, type Lot, type Point, type Position, type World } from './space';
import type { Streets } from './paths';
import { arrange, CRATE, type Heap, type Sleeper } from './heaps';
import { bedding, lay, put } from './packing';
import { thin, Thinning } from './thinning';
import { crate } from './props';
import { cropWind } from './growing';
import { good } from './goods';
import type { Stage } from './stage';
import type { Cast } from './cast';
import { leaves, trunk, branch, fir, green, cool, amber, lime, rustle } from './leaves';
import { Furrows, soilLevel, soilMesh } from './furrows';

/** Shared by the rendered model and the walkers' obstacle map. */
export function nodeOrigin(n: ResourceNode) {
  const p = tile(n.pos);
  let yaw = 0;
  if (!['field', 'fishing_spot'].includes(n.kind)) {
    const r = seeded(hash(n.id));
    p.x += (r() - 0.5) * 0.354;
    p.z += (r() - 0.5) * 0.354;
    yaw = r() * tau;
  }
  return { ...p, yaw };
}
/** Recolour all the trees together. In a close follow view a tree between the lens and the walker fades. The pines on
 * the ridge are all one, so of them just the leaves before the walker part. */
export function foliage(stage: Stage, evergreen = false) {
  const { partner } = stage,
    clock = { value: 0 },
    palette = new T.Vector2(),
    visitor = new T.Vector3();
  const coat = (gone: { value: number }, faint: { value: number }) => {
    const material = vegetation();
    material.alphaTest = 0.41;
    material.customProgramCacheKey = () => (evergreen ? 'ridge pines' : 'trees');
    material.onBeforeCompile = (shader) => {
      rustle(shader, clock);
      shader.uniforms.foliageSeason = { value: palette };
      if (evergreen) sightline(shader, visitor, partner);
      else thin(shader, visitor, partner, gone, faint);
      shader.fragmentShader =
        'uniform vec2 foliageSeason;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec3 c=diffuseColor.rgb;
      float f=smoothstep(.03,.18,c.g-c.b)*step(c.r*.705,c.g);
      vec3 autumn=vec3(.18+c.g*1.67,.053+c.r*.93,.011+c.b*.52);
      diffuseColor.rgb=mix(c,autumn,f*foliageSeason.x*.9);
      // The winter coat covers flowering and russet trees as well as green ones.
      float snow=smoothstep(.05,.61,dot(c,vec3(.48,.90,.32)));
      vec3 cold=mix(vec3(.081,.178,.176),vec3(.818,.916,.994),snow);
      diffuseColor.rgb=mix(diffuseColor.rgb,cold,foliageSeason.y*.94);
    `
        );
    };
    return material;
  };
  const material = coat({ value: 0 }, { value: 1 }),
    // The renderer keeps one shadow material for each of these ids. Leaves that fade cast the same shadow as before.
    thinning = new Thinning(stage, (gone, faint) => Object.assign(coat(gone, faint), { uuid: material.uuid }));
  const update = (stage: Stage, focus?: Position) => {
    clock.value = stage.time;
    palette.set(!evergreen && stage.season === 'autumn' ? 1 : 0, stage.season === 'winter' ? 1 : 0);
    if (focus) visitor.set(focus.x, focus.y + 0.91, focus.z);
    else visitor.set(0, -1000, 0);
  };
  const dispose = () => {
    thinning.dispose();
    material.dispose();
  };
  return { update, material, thinning, dispose };
}
function oak(g: T.Group, r: () => number, material: T.Material, part: number) {
  const b = new Art(),
    a = new Art(),
    s = part === 1 ? 3.9 : 4.79 + r() * 0.98,
    rad = s * 0.052;
  const shape = pick(['oak', 'fir', 'oak', 'poplar', 'oak'], r);
  const pal = pick(shape === 'fir' ? [green, cool, cool] : [green, cool, lime, green, lime, amber], r);
  contact(g, 0, 0.038, 0, s * 0.94, s * 0.74, 0.53);
  trunk(b, 0, 0, 0, s, rad, r() * tau, true);
  if (shape === 'fir') {
    fir(a, 0, 0, 0, s, pal, r, true, 0.318);
  } else if (shape === 'poplar') leaves(a, 0, s * 0.601, 0, s * 0.138, pal, r, true, 2.54);
  else {
    for (let j = 0; j < 3; j++) {
      branch(b, 0, 0, 0, (tau * j) / 3 + r() * 0.66, s, rad, true);
    }
    leaves(a, 0, s * 0.66, 0, s * 0.305, pal, r, true);
  }
  b.mesh(g).name = 'trunk';
  const crown = a.mesh(g, material);
  crown.name = 'canopy';
}
function deposit(a: Art, r: () => number, ore: boolean, part: number) {
  const h = part === 2 ? 1.15 : part === 1 ? 0.79 : 0.3;
  for (let j = 0; j < 10; j++) {
    const ang = j * 2.4,
      rr = Math.sqrt(j / 10) * 0.89;
    const x = Math.sin(ang) * rr,
      z = Math.cos(ang) * rr,
      s = (j < 2 ? 0.91 : 0.54) * (0.79 + r() * 0.49);
    const y = (1 - rr * 0.76) * h;
    a.lump(
      pick(['#75767e', '#8c8589', '#aaa49b', '#69747a'], r),
      x,
      y * 0.21,
      z,
      s,
      y * 1.38,
      s * 0.91,
      [r() * 0.45, ang, r() * 0.18],
      1
    );
    if (ore && part && j % 2 === 0)
      a.lump(pick(['#ce6428', '#774026', '#dd9751'], r), x + 0.09, y * 0.82, z + 0.089, 0.25, 0.196, 0.31, ang, 0);
  }
}
function customPlant(a: Art, look: Look, r: () => number, h: number) {
  const { colour: c, accent: k } = look;
  for (let j = 0; j < 7; j++) {
    const t = j * 2.37,
      d = j ? 0.55 * r() + 0.127 : 0,
      x = Math.sin(t) * d,
      z = Math.cos(t) * d,
      s = (0.56 + r() * 0.56) * h;
    if (look.shape === 'crystal') {
      a.cyl(c, x, 0.43 * s, z, 0.182, 0.217, 0.91 * s, 5, [0.21, t, 0]);
      a.cyl(k, x + 0.096 * s * Math.sin(t), 0.953 * s, z + 0.096 * s * Math.cos(t), 0, 0.182, 0.27 * s, 5, t);
    } else if (look.shape === 'mushroom') {
      a.cyl(k, x, 0.26 * s, z, 0.078, 0.126, 0.57 * s, 7);
      a.cyl(c, x, 0.581 * s, z, 0.083, 0.287, 0.235 * s, 9, t);
      a.lump(k, x + 0.129, 0.61 * s, z + 0.095, 0.069, 0.066, 0.082, t, 1);
    } else if (look.shape === 'stalk') {
      a.beam(c, [x, 0, z], [x, 0.91 * s, z], 0.045);
      a.lump(k, x, 0.94 * s, z, 0.21, 0.316, 0.194, t, 0);
      a.lump(c, x - 0.08, 0.415 * s, z, 0.29, 0.102, 0.12, [0, t, 0.48], 0);
    } else {
      a.lump(c, x, s * 0.34, z, 0.68, s * 0.809, 0.551, t, 1);
      a.lump(k, x, s * 0.689, z, 0.208, 0.186, 0.171, t, 1);
    }
  }
}
/** What can be picked from a plant, in its own frame: where it is, and whether it is ripe or only leaves. What is there
 * when little is left comes first. */
export type Ripe = { x: number; y: number; z: number; ripe: boolean };
function shrub(a: Art, r: () => number, herbs: boolean, part: number): Ripe[] {
  const all: Ripe[] = [];
  if (herbs) {
    for (let j = 0; j < 12; j++) {
      const x = (r() - 0.5) * 1.49,
        z = (r() - 0.5) * 1.31;
      const h = part ? 0.37 + 0.41 * r() : 0.17;
      for (const k of [-1, 1])
        a.lump(
          k < 0 ? '#387043' : '#79b43a',
          x + k * 0.089,
          h * 0.36,
          z,
          0.214,
          h * 0.76,
          0.133,
          [0.1, r(), k * 0.74],
          0
        );
      all.push({ x, y: h, z, ripe: j < part * 5 });
      if (j < part * 5) {
        a.beam('#4b822a', [x, 0, z], [x, h, z], 0.029);
        a.lump('#9562c9', x, h, z, 0.147, 0.324, 0.161, 0, 1);
        a.lump('#e0a1ff', x, h + 0.113, z, 0.12, 0.156, 0.13, 0, 0);
      }
    }
  } else {
    const ribs: Vec[] = [];
    leaves(a, 0, part ? 0.526 : 0.31, 0, part ? 0.721 : 0.458, r() < 0.5 ? cool : green, r, false, 0.82, ribs);
    if (part) for (const [x, y, z] of berries(a, r, ribs, part * 7)) all.push({ x, y, z, ripe: true });
  }
  return all;
}

/** Ripe fruit first, then the few that are still turning. */
const ripe = ['#c4162f', '#a5112c', '#d8263c', '#b81433', '#860f29'],
  turning = ['#dc4a33', '#e0713c', '#b5a650'];

/** Small bunches of berries hung from the leaves, where the sun and the camera can reach them. */
function berries(a: Art, r: () => number, ribs: Vec[], bunches: number) {
  const spots = ribs
    // Keep the fruit off the ground, and off the outermost leaves, which brush against the wheat in a field.
    .filter((p) => p[1] > 0.3 && Math.hypot(p[0], p[2]) < 0.72)
    .map((at) => {
      // Look out and up from the fruit, along the camera's slope, and count the leaves in the way.
      const flat = Math.max(0.05, Math.hypot(at[0], at[2])),
        dir: Vec = [(0.75 * at[0]) / flat, 0.66, (0.75 * at[2]) / flat];
      let hidden = 0;
      for (const p of ribs) {
        const w = [p[0] - at[0], p[1] - at[1], p[2] - at[2]],
          along = w[0] * dir[0] + w[1] * dir[1] + w[2] * dir[2];
        if (along > 0.03)
          hidden += Math.max(0, 1 - Math.sqrt(Math.max(0, w[0] ** 2 + w[1] ** 2 + w[2] ** 2 - along ** 2)) / 0.24);
      }
      return { at, hidden: hidden + 0.3 * r() };
    })
    .sort((p, q) => p.hidden - q.hidden);
  const hung: Vec[] = [];
  for (const { at } of spots) {
    if (hung.length === bunches) break;
    if (hung.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) < 0.19)) continue;
    hung.push(at);
    bunch(a, r, at);
  }
  return hung;
}

function bunch(a: Art, r: () => number, [x, y, z]: Vec) {
  // The stalk arches out past the leaf before the fruit weighs it down.
  const away = 0.075 / Math.max(0.1, Math.hypot(x, z)),
    knot: Vec = [x + x * away, y + 0.055, z + z * away];
  a.beam('#6f7a35', [x, y - 0.006, z], knot, 0.011);
  const count = 5 + Math.floor(r() * 4),
    turn = r() * tau,
    late = r() < 0.25 ? 0.5 : 0.08;
  for (let k = 0; k < count; k++) {
    const t = turn + k * 2.4,
      d = k ? 0.041 + 0.024 * r() : 0,
      s = 0.03 + 0.009 * r();
    const px = knot[0] + d * Math.sin(t),
      py = knot[1] - 0.034 - 0.011 * k - 0.012 * r(),
      pz = knot[2] + d * Math.cos(t);
    const tone = pick(r() < late ? turning : ripe, r);
    const w = 0.005 * Math.cos(t),
      e = 0.005 * Math.sin(t);
    a.tri([knot[0] - w, knot[1], knot[2] + e], [knot[0] + w, knot[1], knot[2] - e], [px, py + s * 0.8, pz], '#7d8a3f');
    // The green of the calyx runs into the top of each berry.
    a.grid(5, 3, (u, v): [number, number, number, string, number] => {
      const q = Math.sin(Math.PI * v) * s,
        b = t + u * tau;
      return [
        px + q * Math.sin(b),
        py - 1.08 * s * Math.cos(Math.PI * v),
        pz + q * Math.cos(b),
        v === 0 ? '#74803a' : tone,
        v === 0 ? 1 : 1.22 - 0.5 * v,
      ];
    });
  }
}

/** Let the wheat bend around a villager's boots. All the fields share a
 * material and geometry. Update a small array of positions once per frame. */
function grain() {
  const feet = Array.from({ length: 8 }, () => new T.Vector2()),
    clock = { value: 0 },
    count = { value: 0 },
    material = vegetation();
  material.onBeforeCompile = (shader) => {
    cropWind(shader, clock);
    shader.uniforms.feet = { value: feet };
    shader.uniforms.footCount = count;
    shader.vertexShader =
      'uniform int footCount; uniform vec2 feet[8];\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec2 point=(modelMatrix*vec4(position,1.)).xz;
      for(int i=0;i<footCount;i++){
        vec2 delta=point-feet[i];
        float r=length(delta);
        float bend=1.-smoothstep(.30,.81,r);
        transformed.xz+=delta*(bend*.45*position.y/max(.09,r));
        transformed.y*=1.-.79*bend;
      }
    `
      );
  };
  const collect = (people: Cast, field: Position) => {
    for (const { travel } of people.residents.values()) {
      if (count.value === feet.length) break;
      const { x, z } = travel.pos;
      if (!travel.visit && Math.abs(x - field.x) < 5.34 && Math.abs(z - field.z - 0.9) < 2.55) {
        feet[count.value++].set(x, z);
      }
    }
  };
  return { material, count, collect, clock };
}

/** Where wild berries stand in a field, in steps of GAP_STEP from its centre. Rounding lets fields share templates. */
type Gap = { i: number; j: number };
const GAP_STEP = 0.12;

/** The bushes growing inside a field's 5 x 2 tiles, in a fixed order whatever the order of the nodes. */
function gapsIn(n: ResourceNode, bushes: ResourceNode[]): Gap[] {
  const inside = bushes.filter((b) => {
    const dy = b.pos.y - n.pos.y;
    return Math.abs(b.pos.x - n.pos.x) <= 2 && dy >= 0 && dy <= 1;
  });
  if (!inside.length) return [];
  const at = nodeOrigin(n);
  return inside
    .map((b) => {
      const p = nodeOrigin(b);
      return { i: Math.round((p.x - at.x) / GAP_STEP), j: Math.round((p.z - at.z) / GAP_STEP) };
    })
    .sort((a, b) => a.i - b.i || a.j - b.j);
}

/** The dug soil and corner posts, shared by every crop stage and clearing of a variant. */
function bed(g: T.Group, grass: boolean, variant: number) {
  const a = new Art();
  // Grass stays flat. Dug and sown beds get sculpted soil, built once per template.
  if (!grass) soilMesh(a, variant);
  for (const x of [-4.38, 4.38])
    for (const z of [-0.76, 2.56]) {
      a.box(wood, x, 0.317, z, 0.127, 0.691, 0.129);
      a.box(split, x, 0.68, z, 0.146, 0.1, 0.146);
      a.box('#efc88c', x, 0.513, z, 0.157, 0.066, 0.16);
    }
  a.mesh(g);
}

/** One plant of a field: its part of the mesh, and how far it reaches with all its leaves. */
type Stalk = Lot & { from: number; to: number };
/** How far the wind moves the leaves. */
const SWAY = 0.05;
/** The same crop without what would grow through these crates. Nothing else in the field changes. */
function trim(crop: T.BufferGeometry, crates: readonly Lot[]): T.BufferGeometry {
  const gone = new Uint8Array(crop.attributes.position.count);
  for (const s of crop.userData.stalks as Stalk[])
    if (
      crates.some((c) => Math.abs(s.x - c.x) < (s.w + c.w) / 2 + SWAY && Math.abs(s.z - c.z) < (s.d + c.d) / 2 + SWAY)
    )
      gone.fill(1, s.from, s.to);
  const g = crop.clone(),
    all = crop.index!.array,
    left: number[] = [];
  for (let i = 0; i < all.length; i += 3) if (!gone[all[i]]) left.push(all[i], all[i + 1], all[i + 2]);
  g.setIndex(left);
  // It belongs to one field alone and goes with it.
  g.userData = {};
  return g;
}

function crop(g: T.Group, r: () => number, part: number, material: T.Material, variant: number, gaps: Gap[]) {
  // A bush is up to 0.8 m across its leaves from the middle. Nobody sows right up to it, and the rim is ragged.
  const clear = (x: number, z: number, rim: number) =>
    gaps.some((p) => Math.hypot(x - p.i * GAP_STEP, z - p.j * GAP_STEP) < rim);
  const corn = new Art(),
    starts: number[] = [];
  for (let j = 0; j < 14; j++)
    for (let i = 0; i < 34; i++) {
      const x = (i - 16.5) * 0.251 + r() * 0.136,
        z = 0.9 + (j - 6.5) * 0.242 + r() * 0.086;
      const s = (0.71 + r() * 0.39) * (part === 2 ? 1.03 : part ? 0.59 : 0.21),
        v = r() * 0.147;
      const c = part === 2 ? pick(['#f5b32b', '#ffc637', '#ffcc59', '#d28c27'], r) : '#86ab46';
      // Skip only after the random draws, so the rest of the field grows exactly as it would without a bush.
      // Grown stalks hold their leaves and ears out about 0.2 m, so they stand further back than shoots.
      const rim = (part ? 1.02 : 0.91) + 0.06 * Math.sin(i * 2.7 + j * 4.3);
      if (gaps.length && (clear(x, z, rim) || clear(x + v + 0.05, z, rim))) continue;
      // Stems root a little below the soil they grow in, so each one rises from the furrow under it.
      const ground = Math.max(0, soilLevel(variant, x, z));
      starts.push(corn.vertices);
      const p: Vec = [x + v, s + ground, z + 0.056];
      straw(corn, x, ground - 0.02, z, p, c, i * 2.412 + j * 1.12, !!part);
      if (part) {
        wheatEar(corn, ...p, v, 0.056, i + j, c, part === 2 ? 1 : 0.642);
        if (part === 2 && (i + j) % 2 === 0) {
          const head: Vec = [x + v + 0.107, s - 0.127 + ground, z - 0.076];
          straw(corn, x + 0.071, ground - 0.025, z - 0.064, head, '#e8a72b', j * 1.31, false);
          wheatEar(corn, ...head, v, -0.016, j, '#ffcd48', 0.81, false);
        }
      }
    }
  const end = corn.vertices,
    mesh = corn.mesh(g, material, false),
    at = mesh.geometry.attributes.position;
  mesh.name = 'wheat';
  mesh.geometry.userData.stalks = starts.map((from, k): Stalk => {
    const to = starts[k + 1] ?? end;
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      x0 = Math.min(x0, at.getX(i));
      x1 = Math.max(x1, at.getX(i));
      z0 = Math.min(z0, at.getZ(i));
      z1 = Math.max(z1, at.getZ(i));
    }
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, from, to };
  });
}

// Two opposite banks of the shoal. The local +Z axis always points
// snout-first along the tangent, as it does in the free-swimming rig.
function pool(g: T.Group, part: number, material: T.Material) {
  if (!part) return;
  const swimmers = group(g, 0, -0.172, 0);
  swimmers.name = 'fish';
  for (let j = 0; j < part; j++) {
    const a = new Art();
    trout(a, 0, 0, 0, j ? 0.89 : 1.084);
    const fish = a.mesh(swimmers, material, false);
    fish.geometry.rotateX(Math.PI / 2).rotateY(-Math.PI / 2);
    fish.position.x = j ? 0.277 : -0.277;
    fish.rotation.y = j ? Math.PI : 0;
  }
}
export type NodeModel = {
  key: string;
  root: T.Group;
  node: ResourceNode;
  animated?: T.Object3D;
  seed: number;
  lod?: T.Object3D;
  /** A field with crates in it shows its crop without what would grow through them. */
  trimmed?: { key: string; full: T.BufferGeometry };
};
export class Resources {
  readonly furrows = new Furrows();
  root: T.Group;
  models = new Map<string, NodeModel>();
  private piles = new Map<string, { key: string; root: T.Group; pile: Pile; heap: Heap }>();
  /** Where the crates with things left on the ground stand. */
  crates: readonly Heap[] = [];
  /** The crates the fields have made room for. */
  private swept?: readonly Heap[];
  /** Some have been brought or taken away since they were last arranged. */
  private loose = false;
  private templates = new Map<string, T.Group>();
  private foliage: ReturnType<typeof foliage>;
  private grain = grain();
  private shoal = shoal();
  constructor(
    private stage: Stage,
    private world: World
  ) {
    this.foliage = foliage(stage);
    this.root = group(stage.scene);
    stage.crates = this.crates;
  }
  /** A copy of the model under `key`, built on first use. Each template owns its geometry alone. */
  private stock(key: string, build: (g: T.Group) => void) {
    let g = this.templates.get(key);
    if (!g) {
      build((g = new T.Group()));
      this.templates.set(key, template(g));
    }
    return g.clone();
  }
  /** Soil and wheat are kept apart, so that every crop stage and clearing can stand on the same bed. */
  private plot(n: ResourceNode, variant: number, part: number, gaps: Gap[]) {
    const grass = n.tilled === 'grass',
      g = this.stock(['bed', variant, grass].join('/'), (g) => bed(g, grass, variant));
    if (n.tilled) return g;
    const key = ['wheat', variant, part, ...gaps.map((p) => `${p.i},${p.j}`)].join('/');
    const wheat = this.stock(key, (g) =>
      crop(g, seeded(variant * 42179 + 23490), part, this.grain.material, variant, gaps)
    );
    return g.add(...wheat.children);
  }
  private craft(n: ResourceNode, key: string, variant: number, part: number, gaps: Gap[]) {
    if (n.kind === 'field') return this.plot(n, variant, part, gaps);
    return this.stock(key, (g) => this.build(g, n, variant, part));
  }
  private build(g: T.Group, n: ResourceNode, variant: number, part: number) {
    const r = seeded(variant * 42179 + 23490);
    const look = own(this.world.looks.nodes, n.kind);
    if (n.kind === 'fishing_spot') pool(g, part, this.shoal.material);
    else if (!look && n.kind === 'tree' && part) oak(g, r, this.foliage.material, part);
    else {
      const a = new Art();
      if (look) customPlant(a, look, r, part ? 0.72 + 0.216 * part : 0.25);
      else if (n.kind === 'tree') {
        a.cyl(timber, 0, 0.221, 0, 0.276, 0.346, 0.445, 9);
        a.ring('#e5ab67', 0, 0.456, 0, 0.224, 0.027, 9);
        for (let i = 0; i < 4; i++)
          a.beam(wood, [0, 0.19, 0], [Math.cos(i * 1.56) * 0.46, 0.034, Math.sin(i * 1.56) * 0.46], 0.098, 0.074, 5);
      } else if (n.kind === 'rock' || n.kind === 'ore_vein') deposit(a, r, n.kind === 'ore_vein', part);
      else g.userData.ripe = shrub(a, r, n.kind === 'herb_patch', part);
      contact(g, 0, 0.024, 0, 2.42, 1.98);
      const bush = !look && n.kind === 'berry_bush',
        mesh = a.mesh(g, bush ? this.foliage.material : mat);
      if (bush) mesh.name = 'bush';
    }
  }
  sync(nodes: ResourceNode[], piles: Pile[]) {
    const ids = new Set(nodes.map((n) => n.id));
    for (const [id, m] of this.models)
      if (!ids.has(id)) {
        release(m.root);
        this.models.delete(id);
        this.furrows.drop(id);
        this.swept = undefined;
      }
    const bushes = nodes.filter((n) => n.kind === 'berry_bush');
    for (const n of nodes) {
      const seed = hash(n.id),
        part = n.amount === 0 ? 0 : n.amount < 4 ? 1 : 2,
        variant = seed % (n.kind === 'tree' ? 17 : n.kind === 'field' ? 2 : 5);
      // Only a standing crop has to make room, so bare beds and other fields keep their plain templates.
      const gaps = n.kind === 'field' && !n.tilled ? gapsIn(n, bushes) : [];
      const key = [n.kind, variant, part, n.tilled, ...gaps.map((p) => `${p.i},${p.j}`)].join('/');
      const was = this.models.get(n.id);
      if (was && was.key === key && was.node.pos.x === n.pos.x && was.node.pos.y === n.pos.y) {
        was.node = n;
        continue;
      }
      if (was) release(was.root);
      const p = nodeOrigin(n),
        g = this.craft(n, key, variant, part, gaps);
      this.root.add(g);
      g.position.set(p.x, 0, p.z);
      g.rotation.y = p.yaw;
      // Footing reads the live set of beds. Grass and removed fields drop out here.
      if (n.kind === 'field' && n.tilled !== 'grass') this.furrows.set(n.id, n.pos, variant);
      else if (was?.node.kind === 'field') this.furrows.drop(n.id);
      const animated = g.getObjectByName('canopy') ?? g.getObjectByName('fish') ?? g.getObjectByName('wheat');
      this.models.set(n.id, { node: n, key, root: g, animated, seed });
      if (n.kind === 'field') this.swept = undefined;
    }
    const found = new Set(piles.map((p) => p.id));
    let moved = false;
    for (const [id, p] of this.piles)
      if (!found.has(id)) {
        release(p.root);
        this.piles.delete(id);
        moved = true;
      }
    for (const p of piles) {
      const key = JSON.stringify(p),
        old = this.piles.get(p.id);
      if (old?.key === key) continue;
      moved = true;
      const home = tile(p.pos);
      // It stays where it has been put, whatever is added to it or taken out.
      const heap = old?.heap ?? { id: p.id, ...home, ...CRATE, home, put: false };
      this.pack(p, heap, key);
    }
    if (moved) {
      this.loose = true;
      this.stack();
    }
    this.sweep();
  }
  /** A crate in a field stands on top of the furrows, and no crop grows through it. Once it is gone the field is full again. */
  private sweep() {
    if (this.swept === this.crates) return;
    let lifted = false;
    for (const p of this.piles.values()) {
      const { heap } = p,
        y = this.level(heap);
      if (y === (heap.y ?? 0)) continue;
      p.heap = { ...heap, y };
      p.root.position.y = y;
      lifted = true;
    }
    if (lifted) this.stack();
    this.swept = this.crates;
    for (const m of this.models.values()) {
      const { root, animated } = m;
      if (m.node.kind !== 'field' || animated?.name !== 'wheat' || !(animated instanceof T.Mesh)) continue;
      const { x, z } = root.position;
      const here = this.crates
        .filter((c) => Math.abs(c.x - x) < 5.6 && Math.abs(c.z - z - 0.9) < 2.9)
        .map((c) => ({ x: c.x - x, z: c.z - z, w: c.w, d: c.d }));
      const key = here.map((c) => [c.x, c.z, c.w, c.d].map((v) => v.toFixed(3)).join()).join(' ');
      if (key === (m.trimmed?.key ?? '')) continue;
      const full = m.trimmed?.full ?? animated.geometry;
      if (m.trimmed) animated.geometry.dispose();
      animated.geometry = key ? trim(full, here) : full;
      m.trimmed = key ? { key, full } : undefined;
    }
  }
  /** Its boards rest on the tops of the furrows under it, pressed in a little. */
  private level(c: Lot) {
    let top = 0;
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 8; j++)
        top = Math.max(top, this.furrows.groundAt(c.x + (i / 8 - 0.5) * c.w, c.z + (j / 8 - 0.5) * c.d));
    return Math.max(0, top - 0.03);
  }
  private pack(pile: Pile, heap: Heap, key: string) {
    const old = this.piles.get(pile.id);
    if (old) release(old.root);
    const { w, d } = heap,
      root = group(this.root, heap.x, heap.y ?? 0, heap.z),
      a = new Art();
    crate(a, 0, 0.02, 0, w, d, 0.39);
    bedding(a, w, d);
    // As long as the crate keeps its size they do too, and their places.
    const things = lay(pile.items, w, d, old?.heap.w === w && old.heap.d === d ? heap.things : []);
    heap.things = things;
    for (const t of things) put(a, root, t);
    a.mesh(root);
    contact(root, 0, 0.029, 0, w + 0.85, d + 0.6);
    this.piles.set(pile.id, { key, root, pile, heap });
  }
  private stack() {
    this.stage.crates = this.crates = [...this.piles.values()].map((p) => p.heap);
  }
  /** Several things can lie on the same tile, or where somebody lies. Each gets a place of its own. */
  arrange(streets: Streets, asleep: readonly Sleeper[], standing: readonly Point[]) {
    if (this.crates.length && (this.loose || asleep.length)) this.place(streets, asleep, standing);
    this.sweep();
  }
  private place(streets: Streets, asleep: readonly Sleeper[], standing: readonly Point[]) {
    this.loose = false;
    const nodes = [...this.models.values()].map((m) => m.node);
    const moved = arrange(this.crates, streets, nodes, asleep, standing);
    for (const heap of moved) {
      const p = this.piles.get(heap.id)!;
      if (p.heap.w !== heap.w || p.heap.d !== heap.d) this.pack(p.pile, heap, p.key);
      else {
        p.heap = heap;
        p.root.position.set(heap.x, heap.y ?? 0, heap.z);
      }
    }
    if (moved.length) this.stack();
  }
  /** `dt` is the time of the camera, which goes on while the town is paused. */
  update(people: Cast, focus: Position | undefined, aim: Position | undefined, dt: number) {
    this.grain.count.value = 0;
    this.grain.clock.value = this.stage.time;
    this.shoal.clock.value = this.stage.time;
    const { stage } = this,
      { lens, time } = stage;
    const { thinning } = this.foliage;
    this.foliage.update(stage, focus);
    thinning.begin(dt);
    // Who is at work on a tree, and at what height.
    const cuts = new Map<string, number>();
    for (const [id, v] of people.views) {
      const walk = v.felling && !v.felling.rock ? people.residents.get(id)?.travel : undefined,
        task = walk?.settled ? walk.destination?.task : undefined;
      if (task?.felling && task.aim) cuts.set(v.felling!.tree, task.aim.y);
    }

    for (const { node, root, animated, seed } of this.models.values()) {
      root.visible = lens.sees(root.position, 8);
      if (root.visible && node.kind === 'berry_bush') {
        // Whoever picks from a bush is meant to be seen doing it.
        const leaves = root.children.find((m) => m instanceof T.Mesh && m.name === 'bush') as T.Mesh | undefined;
        if (leaves && !(aim && dist(aim, root.position) < 1.1)) thinning.look(root, leaves, undefined, focus, true);
      }
      if (!root.visible || !animated) continue;
      const t = time + (seed % 30);
      if (animated.name === 'canopy') {
        shadeTree(root, animated, stage, focus, seed, thinning, cuts.get(node.id));
      } else if (animated.name === 'fish') {
        animated.rotation.y = 0.14 * Math.sin(t * 2.19) + t * 0.56;
      } else {
        this.grain.collect(people, root.position);
      }
    }
    thinning.end();
  }
  dispose() {
    release(this.root);
    this.furrows.clear();
    for (const g of this.templates.values()) freeTemplate(g);
    this.foliage.dispose();
    this.grain.material.dispose();
    this.shoal.material.dispose();
  }
}

/** A high canopy should neither conceal the followed resident nor vanish as
 * though felled. Nor should it conceal a partner they are busy with. Test a
 * view-space corridor up from their boots. */
export function shadeTree(
  root: T.Group,
  crown: T.Object3D,
  stage: Stage,
  focus: Position | undefined,
  seed: number,
  thinning: Thinning,
  cut?: number
) {
  const { lens } = stage;
  const dx = root.position.x - lens.center.x,
    dz = root.position.z - lens.center.z;
  root.visible =
    lens.sees(root.position, 7) &&
    (!lens.photo?.active || dx * Math.sin(lens.yaw) + dz * Math.cos(lens.yaw) < foreground(lens.span, lens.pitch));
  if (!root.visible) return;
  crown.rotation.z = Math.sin((stage.time + (seed % 30)) * 1.74) * 0.014;
  let trunk = false,
    bars = false;
  if (focus && !lens.whole) {
    const c = Math.cos(lens.yaw),
      s = Math.sin(lens.yaw);
    const hides = (x: number, y: number, z: number) => {
      const dx = root.position.x - x,
        dz = root.position.z - z;
      const side = Math.abs(dx * c - dz * s),
        forward = dx * s + dz * c;
      const above = forward * Math.tan(lens.pitch) + y;
      return side < 0.805 && forward > -0.216 && above < 3.07;
    };
    const { partner: p } = stage;
    trunk = hides(focus.x, focus.y, focus.z) || (p.w > 0.5 && hides(p.x, p.y - 0.91, p.z));
    // From low down what an axe is at could stand before the hands of somebody behind it.
    const blocks = (x: number, y: number, z: number) => {
      const dx = root.position.x - x,
        dz = root.position.z - z;
      const forward = dx * s + dz * c;
      return (
        Math.abs(dx * c - dz * s) < 0.5 && forward > 0 && (cut ?? 0) + 0.3 - forward * Math.tan(lens.pitch) > y + 0.75
      );
    };
    bars = !!cut && (blocks(focus.x, focus.y, focus.z) || (p.w > 0 && blocks(p.x, p.y - 0.91, p.z)));
  }
  const wood = root.getObjectByName('trunk') as T.Mesh | undefined,
    covers = stage.covers(root.position, 3.1, 3.1, 5.7);
  thinning.look(root, crown as T.Mesh, wood, focus, false, covers);
  const inside = covers && stage.covers(root.position, 0.82, 0.82, 3.2);
  thinning.bark(root, trunk || inside, bars || inside ? undefined : cut);
}
