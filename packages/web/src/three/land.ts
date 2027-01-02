import { Ground, paving, STONE } from './ground';
import { waterside } from './shore';
import { material as natural, surface } from './surface';
import { vegetation } from './art';
import { forestFir, green, cool } from './leaves';
import { foliage } from './nature';
import { stone as riverStone, rush, grassTip, plantLight } from './riverbank';
import { groundGrain } from './meadow';
import { blossom, railFlowers } from './growing';
import { kingfisher } from './wings';
import { lily } from './pond';
import { current } from './stream';
import { Pilings, piling } from './pilings';
import * as T from 'three';
import type { RoadView, Terrain } from '@metaville/shared';
import { Footways } from '../footways';
import { Art, group, sightline, mat, pick, pi, release, split, timber, tint, wood, type Vec } from './art';
import { TILE, dist, seeded, within, type Lot, type Point, type Position, type World } from './space';
import { ridge as rocks, type Crag, type Ridge } from './crags';
import type { Stage } from './stage';

const CHUNK = 8;
/** How far a tuft or a flower reaches from its root. */
const TUFT = 0.18;
/** Channels describe paths, water, woodland and soil at tile centers. The
 * fragment shader blends them at the banks. Footways is the original mask
 * between the doors of starter huts, independent of actual paved roads. */
function raster(w: World, paths: Footways) {
  const zones = new Uint8Array(w.width * w.height * 4),
    stride = w.width * 5;
  const tracks = new Uint8Array(stride * w.height * 5);
  for (const [i, kind] of w.terrain.entries()) {
    zones[i * 4] = kind === 'path' ? 255 : 0;
    zones[i * 4 + 1] = kind === 'water' ? 255 : 0;
    zones[i * 4 + 2] =
      kind === 'forest' || kind === 'wall' ? 255 : kind === 'tall_grass' ? 124 : kind === 'hill' ? 72 : 0;
    zones[i * 4 + 3] = kind === 'soil' ? 255 : kind === 'hill' ? 90 : 0;
  }
  for (let z = 0; z < w.height * 5; z++)
    for (let x = 0; x < stride; x++) tracks[z * stride + x] = paths.at((x + 0.5) / 5, (z + 0.5) / 5) * 255;
  const masks = new T.DataTexture(zones, w.width, w.height),
    lanes = new T.DataTexture(tracks, stride, w.height * 5, T.RedFormat);
  for (const m of [masks, lanes]) {
    m.magFilter = m.minFilter = T.LinearFilter;
    m.needsUpdate = true;
  }
  return { masks, lanes };
}

const common = `
varying vec2 groundXY;
uniform sampler2D zones;
uniform vec2 extent;
uniform vec3 season;
float noise2(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float field(vec2 p){
  vec2 base=floor(p),mixing=fract(p);
  mixing=mixing*mixing*(3.-2.*mixing);
  return mix(mix(noise2(base),noise2(base+vec2(1.,0.)),mixing.x),
    mix(noise2(base+vec2(0.,1.)),noise2(base+vec2(1.,1.)),mixing.x),mixing.y);
}
vec2 ripple(vec2 p){
  return vec2(sin(p.y*3.54+p.x*1.18)+sin(p.y*8.4)*.22,
              sin(p.x*3.1-p.y*.68)+cos(p.x*6.8)*.38)*.114;
}
`;
const turf =
  common +
  `
uniform sampler2D trails;
vec3 paint(){
  vec2 p=groundXY,uv=(p+ripple(p))/extent;
  vec4 area=texture2D(zones,uv);
  float n=.04+.53*field(p*.267)+.29*field(p*.883)+.14*field(p*1.713);
  float variation=field(p*.193+vec2(5.8,24.95));
  float dirt=smoothstep(.28,.61,area.r+.135*(n-.5));
  float trail=texture2D(trails,uv).r;
  float shore=smoothstep(.19,.63,area.g);
  float bare=max(dirt,trail*.89);
  vec3 grass=mix(vec3(.097,.259,.038),vec3(.433,.666,.069),smoothstep(.134,.87,n));
  grass=mix(grass,vec3(.044,.221,.076),clamp(.12+.43*variation+area.b*.48+shore*.3,0.,1.));
  grass=mix(grass,vec3(.61,.34,.064),season.y*(.29+.37*n));
  grass=mix(grass,vec3(.64,.433,.103),season.z*.68);
  grass=mix(grass,vec3(.328,.142,.053)*(.84+n*.36),smoothstep(.34,.82,area.a));
  vec3 dust=mix(vec3(.263,.134,.059),vec3(.741,.542,.293),clamp(.188+n*.55+area.r*.218,0.,1.));
  grass*=1.-(.15+.075*variation)*smoothstep(.05,.46,area.r);
  vec3 ground=mix(grass,dust,bare);
  ground=mix(ground,vec3(.344,.227,.085),shore*.7);
  vec3 snow=mix(vec3(.565,.703,.758),vec3(.923,.915,.838),n);
  ground=mix(ground,snow,clamp(season.x*(1.12-max(dirt,trail)*.62-shore*.31),0.,1.));
  ground=pasture(ground,p,max(bare,season.x));
  frontage*=mix(.15,1.,dirt)*(1.-season.x*.71);
  return ground*(.917+.151*variation);
}
`;
const water =
  common +
  `
uniform float waveTime;
vec3 paint(){
  vec2 q=groundXY;
  float bank=1.-texture2D(zones,(q+ripple(q))/extent).g;
  bank+=sin(q.x*.83+q.y*1.35)*.044+sin(q.y*.23)*.06;
  vec3 c=mix(vec3(.009,.211,.311),vec3(.139,.623,.507),smoothstep(-.12,.54,bank));
  c=mix(c,vec3(.53,.883,.719),.69*smoothstep(.37,.56,bank));
  c=mix(c,vec3(.28,.55,.71),season.x*.54);
  return c;
}
`;

export class Landscape {
  root: T.Group;
  private ridgePines: ReturnType<typeof foliage>;
  private wave = { value: 0 };
  private wet = { value: 0 };
  private season = { value: new T.Vector3() };
  private zones: ReturnType<typeof raster>;
  private materials: T.Material[] = [];
  private details: { root: T.Group; point: Point; tufts: Tuft[]; mesh: T.Mesh }[] = [];
  /** The crates on the meadow, and how high everything stood that is under them now. */
  private crates: readonly Lot[] = [];
  private under = new Map<Tuft, Float32Array>();
  private roadKey = '';
  private road?: T.Group;
  private posts = new Pilings();
  private ground: Ground;
  private visitors: { x: number; z: number; fly: ReturnType<typeof kingfisher> }[] = [];
  private occupied: T.DataTexture;
  private visitor = new T.Vector3();
  constructor(
    private stage: Stage,
    private world: World
  ) {
    this.ridgePines = foliage(stage, true);
    this.root = group(stage.scene);
    const { width, height, terrain } = world;
    this.ground = new Ground(world);
    this.occupied = new T.DataTexture(new Uint8Array(width * height), width, height, T.RedFormat);
    const paths = new Footways(terrain, width, height, world);
    this.zones = raster(world, paths);
    this.base();
    const mirror = stage.finish.mirror;
    mirror.water.length = 0;
    mirror.height = -0.181;
    // Retain reflections where the water plane continues past the map.
    for (let i = 0; i < 4; i++) {
      const x = (width * TILE) / 2,
        z = (height * TILE) / 2,
        sign = i % 2 ? 1 : -1;
      if (i < 2) mirror.add(x + sign * (x + 48), z, 48, z + 96);
      else mirror.add(x, z + sign * (z + 48), x, 48);
    }
    const large = new Art(),
      banks = new Art(),
      ridge = new Art(),
      { crags, stones } = rocks(world),
      pines = crags.flatMap(pine);
    for (const c of [...crags, ...stones]) boundary(ridge, c);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const kind = this.kind(x, y);
        if (kind === 'path') this.crossing(large, x, y);
      }
    // Mark every deck first. The quays stop at both ends of the bridge.
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (this.kind(x, y) === 'water') {
          this.bank(banks, x, y);
          mirror.add((x + 0.5) * TILE, (y + 0.5) * TILE, TILE * 0.674, TILE * 0.674);
        }
      }
    const stone = mat.clone();
    stone.onBeforeCompile = (shader) => {
      surface(shader);
      sightline(shader, this.visitor, stage.partner);
    };
    this.materials.push(stone, this.ridgePines.material);
    treeline(this.root, this.ridgePines.material, pines);
    ridge.mesh(this.root, stone);
    large.mesh(this.root);
    banks.mesh(this.root, mat, false);
    this.plant(paths);
    this.roads(world.road);
  }
  private kind(x: number, y: number): Terrain | undefined {
    return this.ground.kind(x, y);
  }
  private paint(stream: boolean) {
    const m = natural(stream ? 'stream' : 'earth');
    const { width, height } = this.world;
    const uniforms = {
      extent: { value: new T.Vector2(width * TILE, height * TILE) },
      season: this.season,
      waveTime: this.wave,
      zones: { value: this.zones.masks },
      trails: { value: this.zones.lanes },
    };
    m.customProgramCacheKey = () => (stream ? 'river' : 'meadow');
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        'varying vec2 groundXY;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n groundXY=position.xz;');
      shader.fragmentShader =
        (stream ? water : turf) +
        shader.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=paint();');
      if (stream) current(shader, 'groundXY', 'smoothstep(.22,.625,diffuseColor.g)', this.posts);
      else {
        surface(shader, 'earth');
        groundGrain(shader, this.wet);
      }
    };
    this.materials.push(m);
    return m;
  }
  private base() {
    const { width, height } = this.world;
    const a = new T.PlaneGeometry(width * TILE, height * TILE, width * 2, height * 2);
    a.rotateX(-pi / 2);
    a.translate((width * TILE) / 2, 0, (height * TILE) / 2);
    const p = a.getAttribute('position');
    for (let j = 0; j < p.count; j++) p.setY(j, this.ground.corner(p.getX(j) / TILE, p.getZ(j) / TILE));
    a.computeVertexNormals();
    const meadow = new T.Mesh(a, this.paint(false));
    meadow.receiveShadow = true;
    this.root.add(meadow);
    const plane = new T.PlaneGeometry(width * TILE + 240, height * TILE + 240);
    plane.rotateX(-pi / 2);
    plane.translate((width * TILE) / 2, -0.181, (height * TILE) / 2);
    const river = new T.Mesh(plane, this.paint(true));
    river.receiveShadow = true;
    this.root.add(river);
  }
  private bank(a: Art, x: number, y: number) {
    const { stones, rushes, quays, r } = waterside(this.ground, x, y);
    for (const { u, v } of quays) quay(a, x, y, u, v);
    for (const s of stones)
      riverStone(
        a,
        s.colour,
        s.x,
        -0.108,
        s.z,
        s.size,
        0.14 + s.size * 0.51,
        s.size * 1.1,
        s.turn,
        s.moss ? '#7d9832' : undefined
      );
    for (const s of rushes) rush(a, s.x, -0.205, s.z, s.lean, s.h, s.bend, s.first);
    if (r() < 0.15)
      for (let k = 0; k < 4; k++) {
        const dx = (x + 0.2 + r() * 0.63) * TILE,
          dz = (y + 0.2 + r() * 0.63) * TILE,
          s = 0.09 + r() * 0.095;
        lily(a, dx, -0.165, dz, s, k % 2 ? '#8eac3f' : '#74af59', !k);
      }
  }
  private crossing(a: Art, x: number, y: number) {
    const way = this.ground.across(x, y);
    if (way) {
      const { u, v, l, r } = way;
      const px = (x + 0.5) * TILE,
        pz = (y + 0.5) * TILE;
      for (let j = -2; j <= 2; j++) {
        a.plank(
          j % 2 ? '#ae6b35' : '#bd8048',
          px + v * j * 0.36,
          0.021,
          pz + u * j * 0.36,
          1.801,
          0.077,
          0.348,
          (v * pi) / 2
        );
      }
      for (const side of [-1, 1]) {
        if ((side === -1 ? l : r) !== 1) continue;
        const ox = px + u * side * 0.82,
          oz = pz + v * side * 0.82;
        if (side < 0 && this.visitors.length < 6 && this.visitors.every((p) => Math.hypot(p.x - ox, p.z - oz) > 24)) {
          const perch = (s: number): Vec => [ox + v * s * 0.64, 0.9775, oz + u * s * 0.64];
          this.visitors.push({ x: ox, z: oz, fly: kingfisher(this.root, perch(-1), perch(1), v ? 1 : -1) });
        }
        // Stringers carry the planks just above the wet bank.
        a.plank(timber, ox, -0.056, oz, 0.154, 0.181, TILE, (v * pi) / 2);
        for (let k = -2; k <= 2; k++)
          a.ring(
            '#4b372d',
            ox - u * side * 0.183 + v * k * 0.36,
            0.062,
            oz - v * side * 0.183 + u * k * 0.36,
            0.026,
            0.011,
            6
          );
        if ((x + y) % 2 === 0) railFlowers(a, ox, 0.519, oz, !!v, side);
        else {
          // Chevron braces fill the alternating bays of the handrail.
          for (const j of [-1, 1])
            a.beam(timber, [ox + v * j * 0.587, 0.333, oz + u * j * 0.587], [ox, 0.678, oz], 0.061);
        }
        a.plank(wood, ox, 0.68, oz, 0.117, 0.118, TILE, (v * pi) / 2);
        a.plank(timber, ox, 0.34, oz, 0.071, 0.082, TILE, (v * pi) / 2);
        for (const j of [-1, 1]) {
          for (let k = 0; k < 2; k++)
            a.ring(k ? '#eaba74' : '#cd8e48', ox + v * j * 0.64, 0.524 + k * 0.044, oz + u * j * 0.64, 0.108, 0.041, 8);
          a.box('#3e5151', ox + v * j * 0.64, 0.161, oz + u * j * 0.64, 0.171, 0.122, 0.17);
          a.cyl('#e1a451', ox + v * j * 0.64, 0.939, oz + u * j * 0.64, 0.105, 0.134, 0.077, 4, pi * 0.25);
          const footX = ox + v * j * 0.64,
            footZ = oz + u * j * 0.64;
          this.posts.add(footX, footZ, 0.07);
          piling(a, wood, footX, footZ, -0.181, 0.865, 0.07);
          a.plank(split, ox + v * j * 0.64, 0.86, oz + u * j * 0.64, 0.19, 0.09, 0.19);
        }
      }
    }
  }
  // Gardens tracks every lot, field and road, including new construction.
  // Reuse its mask to clear wild grass without rebuilding the meadow meshes.
  clearLots(occupied: Uint8Array) {
    this.occupied.image.data!.set(occupied);
    this.occupied.needsUpdate = true;
  }
  /** What grows under a crate is pressed down, and up again when the crate is gone. Only those few tufts are touched. */
  private cover(crates: readonly Lot[]) {
    this.crates = crates;
    for (const { point, tufts, mesh } of this.details) {
      const near = crates.filter((c) => dist(c, point) < CHUNK * TILE);
      const p = mesh.geometry.attributes.position as T.BufferAttribute,
        all = p.array as Float32Array;
      for (const t of tufts) {
        const was = this.under.get(t),
          down = near.some((c) => within(t, c, TUFT));
        if (down === !!was) continue;
        if (was) {
          for (const [i, y] of was.entries()) all[(t.from + i) * 3 + 1] = y;
          this.under.delete(t);
        } else {
          const n = t.to - t.from;
          this.under.set(
            t,
            Float32Array.from({ length: n }, (_, i) => all[(t.from + i) * 3 + 1])
          );
          for (let i = t.from; i < t.to; i++) all[i * 3 + 1] = -0.15;
        }
        p.addUpdateRange(t.from * 3, (t.to - t.from) * 3);
        p.needsUpdate = true;
      }
    }
  }
  private plant(paths: Footways) {
    const { width, height } = this.world;
    const verge = vegetation();
    verge.onBeforeCompile = (shader) => {
      plantLight(shader);
      shader.uniforms.occupied = { value: this.occupied };
      shader.uniforms.span = { value: new T.Vector2(width * TILE, height * TILE) };
      shader.vertexShader =
        'uniform sampler2D occupied; uniform vec2 span;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        if(texture2D(occupied,position.xz/span).r>0.) transformed.y=-.15;
      `
        );
    };
    this.materials.push(verge);
    for (let row = 0; row < height; row += CHUNK)
      for (let col = 0; col < width; col += CHUNK) {
        const a = new Art(),
          r = seeded(31354 + row * width + col),
          all: Tuft[] = [];
        let any = false;
        for (let i = 0; i < CHUNK * CHUNK; i++) {
          const x = col + (i % CHUNK),
            y = row + Math.floor(i / CHUNK),
            k = this.kind(x, y);
          if (!k || k === 'wall' || k === 'water' || k === 'soil' || this.ground.bridged(x, y)) continue;
          any = true;
          tufts(a, x, y, k, paths, r, all);
        }
        if (any) {
          const root = group(this.root);
          const mesh = a.mesh(root, verge, false);
          this.details.push({
            root,
            mesh,
            tufts: all,
            point: { x: (col + CHUNK / 2) * TILE, z: (row + CHUNK / 2) * TILE },
          });
        }
      }
  }
  roads(road?: RoadView) {
    const key = JSON.stringify(road ?? {});
    if (key === this.roadKey) return;
    this.roadKey = key;
    if (this.road) release(this.road);
    if (!road) return;
    const g = (this.road = group(this.root)),
      a = new Art(),
      worn = new Set(road.worn);
    const paved = new Set(road.laid);
    for (const i of new Set([...road.laid, ...road.coming])) {
      const x = ((i % this.world.width) + 0.5) * TILE,
        z = (Math.floor(i / this.world.width) + 0.5) * TILE;
      // On a bank the bed reaches down to the soil all round.
      const col = i % this.world.width,
        row = Math.floor(i / this.world.width),
        soil = Math.min(...[0, 0.5, 1].flatMap((u) => [0, 0.5, 1].map((v) => this.ground.corner(col + u, row + v)))),
        deep = soil < -0.002 && !this.ground.bridged(col, row) ? 0.05 - soil : 0.03;
      a.box(paved.has(i) && !worn.has(i) ? '#78716b' : '#aa6233', x, 0.028 - deep / 2, z, TILE, deep, TILE);
      if (!paved.has(i)) {
        if (i % 2 === 0) {
          a.plank(wood, x + 0.68, 0.2, z + 0.51, 0.097, 0.42, 0.116);
          a.plank(split, x + 0.68, 0.404, z + 0.51, 0.12, 0.069, 0.141);
        }
        continue;
      }
      for (const o of paving(i, worn.has(i)))
        a.box(tint('#adaaa5', o.shade), x + o.x, STONE, z + o.z, 0.573, o.h, 0.42, o.turn);
    }
    if (road.laid.length || road.coming.length) a.mesh(g, mat, false);
  }
  update(focus?: Position) {
    const { stage } = this;
    if (this.crates !== stage.crates) this.cover(stage.crates);
    if (focus) this.visitor.set(focus.x, focus.y + 0.91, focus.z);
    else this.visitor.set(0, -1000, 0);
    this.ridgePines.update(stage, focus);
    this.wave.value = stage.time;
    for (const p of this.visitors) {
      const on = stage.weather !== 'storm' && !stage.lens.high && stage.lens.sees(p, 3);
      p.fly(stage.time + ((p.x + p.z) % 9), on ? stage.night : 1);
    }
    this.wet.value = stage.weather === 'storm' ? 1 : stage.weather === 'rain' ? 0.876 : 0;
    this.season.value.set(
      stage.season === 'winter' ? 1 : 0,
      stage.season === 'autumn' ? 1 : 0,
      stage.weather === 'drought' ? 1 : 0
    );
    for (const { root, point } of this.details)
      root.visible = stage.season !== 'winter' && stage.lens.scale > 14 && stage.lens.sees(point, 11);
  }
  dispose() {
    this.root.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    release(this.root);
    this.posts.dispose();
    this.occupied.dispose();
    this.zones.masks.dispose();
    this.zones.lanes.dispose();
    for (const m of this.materials) m.dispose();
  }
}

/** Low, non-blocking detail on land that can still be walked on. The trees
 * that can be felled are separate models driven by the resource list. */
/** A low edge along paved water, with the ropes tied off on the
 * water side. Footpaths and the approach to each deck stay clear. */
function quay(a: Art, x: number, y: number, u: number, v: number) {
  const r = seeded(x + 453 * y + 213 * u + 67 * v + 511);
  const px = (x + 0.5 + 0.5 * u) * TILE,
    pz = (y + 0.5 + 0.5 * v) * TILE,
    angle = (u * pi) / 2;
  a.surface('stone', '#777260', px + 0.118 * u, -0.129, pz + 0.118 * v, TILE, 0.278, 0.328, angle);
  for (let n = -1; n <= 1; n++) {
    const xx = px + n * 0.6 * v,
      zz = pz + n * 0.6 * u,
      d = 0.389 + 0.043 * r();
    a.surface(
      'stone',
      pick(['#b2a28d', '#d7bc91', '#c4b097', '#c99f76'], r),
      xx + u * 0.109,
      -0.021 + r() * 0.012,
      zz + v * 0.109,
      0.578,
      0.132,
      d,
      angle + (r() - 0.5) * 0.037
    );
    if (r() < 0.61) {
      const size = 0.082 + r() * 0.081;
      a.lump('#819637', xx - u * 0.083, -0.04, zz - v * 0.083, size, 0.106, size * 1.44, r() * pi, 0);
    }
    if (r() < 0.66) a.lump('#cfb287', xx + 0.45 * u, -0.047, zz + 0.451 * v, 0.149, 0.027, 0.081, angle + 0.2 * r(), 0);
  }
  if ((x + y) % 2) return;
  const xx = px - 0.101 * u,
    zz = pz - 0.101 * v;
  a.cyl(timber, xx, 0.012, zz, 0.11, 0.134, 0.674, 9);
  a.ring('#45392f', xx, 0.139, zz, 0.12, 0.111, 9);
  for (let j = 0; j < 3; j++) a.ring(j === 1 ? '#c78c49' : '#e7b567', xx, 0.21 + 0.036 * j, zz, 0.129, 0.03, 9);
  a.ring(split, xx, 0.36, zz, 0.13, 0.041, 9);
  a.ring('#e1a365', xx, 0.383, zz, 0.08, 0.013, 9);
}

/** One of them: where it grows, and which corners of the mesh are its own. */
type Tuft = Point & { from: number; to: number };
function tufts(a: Art, x: number, y: number, k: Terrain, paths: Footways, r: () => number, all: Tuft[]) {
  const tall = k === 'tall_grass' || k === 'forest',
    lane = k === 'path';
  const n = lane ? 7 : tall ? 10 : 4;
  const flowers = !lane && r() < 0.108;
  const hue = pick(['#ffcc32', '#fff5cc', '#fc7561', '#f5d181', '#ad88e2'], r);
  for (let i = 0; i < n; i++) {
    const cx = x + 0.1 + r() * 0.8,
      cz = y + 0.1 + r() * 0.8,
      px = cx * TILE,
      pz = cz * TILE;
    if (lane || paths.at(cx, cz) > 0.26) {
      const s = 0.034 + r() ** 2 * 0.154,
        c = pick(['#ebc887', '#cba563', '#e2b46e', '#f4d59b', '#d8b074'], r);
      const p: Vec = [px, 0.016, pz],
        u: Vec = [px - s, 0.013, pz],
        v: Vec = [px + 0.042, 0.013, pz + s * 0.46],
        w: Vec = [px + s * 0.61, 0.01, pz - s * 0.25];
      a.tri(u, v, p, c);
      a.tri(v, w, p, c);
      a.tri(w, u, p, tint(c, 0.92));
      continue;
    }
    const h = (tall ? 0.21 : 0.11) * (0.55 + r() * 1.07);
    const show = flowers && i % 2 === 0,
      from = a.vertices;
    for (let j = -1; j <= 1; j++) {
      const dx = px + j * 0.046;
      grassTip(
        a,
        dx,
        -0.005,
        pz,
        h * (j ? 0.73 : 1),
        j * 0.116 + 0.021 * Math.sin(i * 1.18),
        -0.077 * Math.cos(4.11 * i + j),
        show ? '#769834' : '#83a034'
      );
    }
    if (show) blossom(a, [px, h + 0.006, pz - 0.052], hue, 0.101, i * 3.17);
    all.push({ x: px, z: pz, from, to: a.vertices });
  }
}
type Pine = { x: number; y: number; z: number; height: number };
function boundary(a: Art, { x, z, w, d, rise, tone, turn }: Crag) {
  const stone = pick(['#72816b', '#536762', '#94927b', '#75776f'], () => tone);
  a.lump(stone, x, rise * 0.31, z, w, rise * 1.42, d, turn, 0, 0.75);
}
/** A fir on top of a large rock. */
function pine({ x, z, w, rise, r }: Ridge['crags'][number]): Pine[] {
  if (r() >= 0.696) return [];
  const height = 2.69 + r() ** 1.35 * 4.811 + 1.09 * Math.sin(x * 0.156 + z * 0.153);
  // Near the middle of a smaller one.
  const aside = () => ((r() - 0.5) * w) / 3.88;
  return [{ x: x + aside(), y: rise * 0.638, z: z + aside(), height }];
}

// Group the ridge by location. Each camera sees just the stands inside
// its frustum. Needles, trunks, and leader shoots share three meshes.
function treeline(root: T.Group, material: T.Material, pines: Pine[]) {
  const stands = new Map<string, Pine[]>();
  for (const p of pines) {
    const key = Math.floor(p.x / 18) + ',' + Math.floor(p.z / 18);
    if (!stands.has(key)) stands.set(key, []);
    stands.get(key)!.push(p);
  }
  const firs = new Map<number, T.BufferGeometry>();
  const tree = new T.Object3D(),
    tone = new T.Color(),
    r = seeded(8416);
  for (const stand of stands.values()) {
    const seed = pick([421, 361, 558], r);
    if (!firs.has(seed)) {
      const a = new Art();
      forestFir(a, seed);
      firs.set(seed, a.mesh(new T.Group()).geometry);
    }
    const trees = new T.InstancedMesh(firs.get(seed)!, material, stand.length);
    trees.castShadow = trees.receiveShadow = true;
    stand.forEach(({ x, y, z, height: h }, i) => {
      tree.position.set(x, y, z);
      tree.rotation.y = r() * 2 * pi;
      const radius = h * (0.65 + r() * 0.42);
      tree.scale.set(radius, h, radius);
      tree.updateMatrix();
      trees.setMatrixAt(i, tree.matrix);
      trees.setColorAt(i, tone.set(pick([green, cool, cool], r)[2]).multiplyScalar(0.53 + 0.639 * r()));
    });
    root.add(trees);
  }
}
