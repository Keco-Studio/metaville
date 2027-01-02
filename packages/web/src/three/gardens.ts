import { BUSH, type Obstacle } from './paths';
import { stroke, lathe } from './sculpt';
import * as T from 'three';
import { sizeOf, type Terrain } from '@metaville/shared';
import { decorate } from '../decor';
import {
  Art,
  contact,
  dark,
  freeTemplate,
  gold,
  group,
  mat,
  pick,
  pi,
  release,
  seeded,
  split,
  tau,
  template,
  timber,
  tint,
  wood,
} from './art';
import { lantern } from './exterior';
import { butterfly } from './wings';
import { leaves, leaf, trunk } from './leaves';
import { blossom, cabbage, pumpkin } from './growing';
import { foliage, shadeTree, nodeOrigin } from './nature';
import { blooms, keystone } from './props';
import {
  at,
  cell,
  dist,
  lot,
  TILE,
  within,
  type Lot,
  type Point,
  type Position,
  type Things,
  type World,
} from './space';
import type { Stage, Hearth } from './stage';

type Random = () => number;
const green = ['#265931', '#457637', '#629833', '#87b839', '#bacf3b'];
const myrtle = ['#1d503b', '#276742', '#318148', '#5f9d41', '#96bf45'];
const birch = ['#536526', '#7a852e', '#9bb635', '#b7cf3b', '#cfde60'];
const pinks = ['#914652', '#c65a5d', '#e48276', '#fb9f88', '#ffc894'];
const golds = ['#963c1d', '#ce5923', '#de8028', '#f4a321', '#fed53c'];

/** A clipped crown or a flowering tree. Neither resembles a harvestable
 * fruit bush. Trunks and posts stand at tile intersections, off the lanes
 * connecting tile centres. They also take part in the short walking routes. */
function ornamental(g: T.Group, n: number, palette: T.Material) {
  const a = new Art(),
    r = seeded(n * 921557 + 8312);
  const isThin = n % 5 === 0,
    pink = n === 3,
    bark = isThin ? '#f1d9ae' : timber;
  const reach = isThin ? 2.81 : 2.39 + r() * 0.82;
  const colour = pink ? pinks : n === 7 ? golds : pick([green, birch, myrtle], r);
  trunk(a, 0, 0, 0, reach * 1.642, 0.133, n * 2.491, true, bark);
  for (let j = 0; j < 4; j++) {
    const angle = r() * tau;
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    stroke(
      a,
      bark,
      [
        [0, reach * (0.51 + j * 0.087), 0, 0.082],
        [dx * 0.323, reach * (0.636 + j * 0.092), dz * 0.311, 0.064],
        [dx * 0.52, reach * (0.82 + j * 0.091), dz * 0.52, 0.022],
      ],
      9
    );
    if (isThin) a.cyl(timber, 0, 0.29 + j * 0.342, 0, 0.164 - j * 0.011, 0.167 - j * 0.011, 0.069, 7, angle);
  }
  if (n % 2 === 1) blooms(a, 0, 0.128, 0, 0.8, r);
  a.mesh(g).name = 'trunk';
  if (isThin) leaves(a, 0, reach, 0, 0.773, colour, r, false, 2.19);
  else {
    leaves(a, 0, reach, 0, 1.069 + r() * 0.37, colour, r, false);
    for (let j = 0; j < 5; j++) {
      const u = j * 2.4;
      const x = Math.sin(u) * 0.798,
        z = Math.cos(u) * 0.798;
      if (pink || n === 6) {
        for (let k = 0; k < 9; k++)
          blossom(
            a,
            [x * 1.6 + r() * 0.39 - 0.195, reach - 0.396 + r() * 0.82, z * 1.6 + r() * 0.479 - 0.239],
            pink ? '#ff968f' : '#fff1cb',
            0.118,
            r() * tau
          );
      }
    }
  }
  a.mesh(g, palette).name = 'canopy';
  contact(g, 0, 0.041, 0, 3.1, 2.95, 0.558);
}
function lamp(g: T.Group, a: Art, side: number) {
  const x = side * 0.56;
  a.plank(timber, 0, 1.43, 0, 0.171, 2.85, 0.167);
  a.plank('#3c4642', 0, 0.416, 0, 0.211, 0.227, 0.216);
  a.plank(gold, 0, 0.511, 0, 0.216, 0.041, 0.219);
  a.ring('#5f503a', 0, 0.079, 0, 0.286, 0.117, 16);
  a.orb(gold, 0, 2.941, 0, 0.139);
  a.cyl('#5e594f', 0, 0.173, 0, 0.155, 0.258, 0.377, 7);
  a.box(split, 0, 2.819, 0, 0.225, 0.103, 0.235);
  a.plank(wood, x * 0.523, 2.595, 0, 1.041, 0.14, 0.145);
  a.beam(wood, [0, 2.153, 0], [x * 0.703, 2.607, 0], 0.113);
  a.box(dark, x, 2.406, 0, 0.047, 0.388, 0.044);
  a.ring(gold, 0, 2.133, 0, 0.132, 0.079, 8);
  return lantern(g, a, x, 2.063, 0, 1.19);
}

/** Little clusters of wildflowers and ferns grow in the verges, with
 * patches of taller flowers or sunflowers around the fields. */
function verge(a: Art, n: number) {
  const r = seeded(71323 + n * 18213),
    wild = n < 6,
    high = n === 7;
  const petal = ['#fff7d6', '#f6b42b', '#fc6a58', '#fcde55', '#ede7d4', '#caa1ef', '#db5639', '#f6bb19'][n];
  let center = 0;
  const count = high ? 3 : wild ? 10 : 7;
  for (let j = 0; j < count; j++) {
    const t = j * 2.399,
      d = 0.792 * Math.sqrt(j / count),
      x = d * Math.cos(t),
      z = d * Math.sin(t);
    const h = (high ? 1.32 : wild ? 0.232 : 0.539) * (0.66 + r() * 0.58);
    if (j === 0) center = h;
    const c = pick(['#458632', '#64882d', '#79ae3f', '#9abf3d'], r);
    // Stems meet their blooms. Let the high plants keep broad lower
    // leaves and one second pair at the shoulder of the stalk.
    const spread = 0.172 + r() * 0.126;
    a.beam('#618a2d', [x, 0, z], [x, h + 0.006, z], high ? 0.023 : 0.012, high ? 0.016 : 0.007, 5);
    for (let k = 0; k < 5; k++) {
      const spin = tau * (k / 5) + r() * 0.73;
      leaf(
        a,
        [x, 0.027 + h * (k % 2) * 0.166, z],
        spread * 0.886,
        0.099 + r() * 0.058,
        spin,
        (high ? 0.313 : 0.416 * h) + 0.066 * Math.cos(k),
        c
      );
    }
    if (high) {
      for (let i = 0; i < 17; i++) {
        const yaw = (i * tau) / 17;
        a.grid(
          4,
          5,
          (u, v) => {
            const w = (u - 0.5) * 0.138 * Math.sin(pi * v) ** 0.718,
              d = 0.07 + 0.201 * v;
            return [
              x + d * Math.sin(yaw) + w * Math.cos(yaw),
              h + d * Math.cos(yaw) - w * Math.sin(yaw),
              z + 0.013 * Math.sin(v * pi) + w * w * 7 + (i % 2 ? 0.017 : 0),
              petal,
              0.61 + 0.78 * v,
            ];
          },
          false
        );
      }
      a.orb('#70371a', x, h, z + 0.025, 0.281, 0.278, 0.1);
      for (let k = 0; k < 37; k++) {
        const d = 0.117 * Math.sqrt(k / 37);
        a.orb(
          k % 3 ? '#a45115' : '#da8721',
          x + d * Math.sin(k * 2.4),
          h + d * Math.cos(k * 2.4),
          z + 0.079 - 0.24 * d,
          0.027
        );
      }
      for (let s of [-1, 1]) leaf(a, [x, h * 0.517, z], 0.256, 0.162, s * 1.4, 0.156, c);
    } else {
      blossom(a, [x, h, z], petal, wild ? 0.103 : 0.155, r() * pi);
      if (j % 3 === 0) leaf(a, [x, h * 0.528, z], 0.143, 0.137, t, 0.134, '#7ca937');
    }
  }
  return center;
}

function vegetables(g: T.Group, n: number) {
  const a = new Art(),
    r = seeded(101 + n);
  a.box('#945929', 0, 0.018, 0, 4.93, 0.062, 3);
  for (let j = 0; j < 4; j++) {
    const z = (j - 1.5) * 0.693;
    a.box(j % 2 ? '#815135' : '#a0592f', 0, 0.066, z, 4.83, 0.086, 0.521);
    for (let k = 0; k < 8; k++) {
      const x = (k - 3.5) * 0.58 + (r() - 0.5) * 0.113;
      const size = 0.766 + r() * 0.221;
      if (j % 2) cabbage(a, x, 0.103, z, size, r() * tau);
      else if (n === 0) pumpkin(a, x, 0.093, z, size, r() * tau);
      else {
        const color = ['#f67a24', '#ecad21', '#c93121', '#a94772'][n];
        for (let side = 0; side < 5; side++) leaf(a, [x, 0.116, z], 0.246, 0.159, side * 1.256, 0.163, '#539231');
        lathe(
          a,
          color,
          [
            [0.091, 0.011],
            [0.135, 0.091],
            [0.207, 0.156],
            [0.274, 0.168],
            [0.347, 0.15],
            [0.404, 0.079],
            [0.39, 0],
          ],
          18,
          (p, t) => {
            p[0] = x + p[0] * (1 + 0.071 * Math.cos(6 * t));
            p[2] = z + p[2] * (1 + 0.071 * Math.cos(6 * t));
          }
        );
        for (let i = 0; i < 4; i++) leaf(a, [x, 0.433, z], 0.119, 0.072, pi * 0.5 * i, -0.066, '#4c872a');
      }
    }
  }
  a.mesh(g, mat, false);
}

function circle(a: Art, x: number, z: number, r: Random) {
  for (let ring = 1; ring <= 6; ring++) {
    const radius = 0.418 * ring + 0.675,
      count = Math.floor((radius * tau) / 0.47);
    for (let j = 0; j < count; j++) {
      if (ring > 4 && r() < 0.27 * (ring - 4)) continue;
      const t = (j * tau) / count + ring * 0.389;
      const stone = pick(['#dfbd85', '#d6ad74', '#ddb789', '#ebc78f', '#e2b674'], r);
      const c = ring === 3 ? tint('#b87648', 0.886 + r() * 0.302) : stone;
      keystone(a, c, x, 0.032 + r() * 0.012, z, radius, 0.396, 0.059, t, tau / count - 0.018 / radius, 0.012);
    }
  }
}
function cobbles(a: Art, x: number, y: number, r: Random, bare: boolean) {
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++) {
      if (r() < (bare ? 0.72 : 0.27)) continue;
      const dx = (col + 0.36 + (row % 2) * 0.29) * 0.451,
        dz = (row + 0.52) * 0.446;
      const color = pick(['#d7b276', '#ecc68e', '#eac38e', '#edcf92', '#cda66d', '#e6bd89'], r);
      a.cyl(color, x + dx, 0.012 + r() * 0.014, y + dz, 0.237, 0.244, 0.041, 6, r() * 0.09);
    }
}

type Plant = { root: T.Group; animated: T.Object3D; seed: number };
type Detail = { x: number; z: number; size: number; angle: number };
type Instance = { tiles: Detail[]; mesh: T.InstancedMesh };

/** A physical dressing pass. A changed footprint, new plot, extended road or
 * snowman retires the old dressing, without disturbing furnishings or stock. */
export class Gardens {
  private plants: Plant[] = [];
  private hedges: Instance[] = [];
  private lights: Hearth[] = [];
  private butterflies: { bed: Point; flutter: ReturnType<typeof butterfly> }[] = [];
  private signature = '';
  private crowns: ReturnType<typeof foliage>;
  private root: T.Group;
  private reusable: T.Group[] = [];
  private matrix = new T.Matrix4();
  private point = new T.Vector3();
  private rotation = new T.Quaternion();
  private size = new T.Vector3();
  private up = new T.Vector3(0, 1, 0);
  solids: Obstacle[] = [];
  occupied = new Uint8Array();
  constructor(
    private stage: Stage,
    private world: World
  ) {
    this.crowns = foliage(stage);
    this.root = group(stage.scene);
  }
  sync(s: Things) {
    const { world: w } = this;
    const key = JSON.stringify([
      s.buildings.map((b) => [b.id, b.kind, b.pos, b.size, !!b.site, b.condition > 0, b.garden?.at, b.snowman?.at]),
      s.nodes.map((n) => [n.id, n.kind, n.pos]),
      s.road?.laid,
      s.road?.coming,
    ]);
    if (key === this.signature) return false;
    this.signature = key;
    this.clear();
    const g = (this.root = group(this.stage.scene)),
      lots = s.buildings.map((b) => lot(w.sizes, b));
    const { terrain: t, width, height } = w;
    const taken = (this.occupied = new Uint8Array(t.length));
    const mark = (x: number, y: number, w = 1, h = 1) => {
      for (let j = Math.max(0, y); j < Math.min(height, y + h); j++)
        for (let i = Math.max(0, x); i < Math.min(width, x + w); i++) taken[j * width + i] = 1;
    };
    for (const b of s.buildings) {
      const { w: dx, h: dz } = sizeOf(w.sizes, b);
      mark(b.pos.x, b.pos.y, dx, dz);
      if (b.garden) mark(b.garden.at.x, b.garden.at.y, 3, 2);
      if (b.snowman) mark(b.snowman.at.x, b.snowman.at.y);
    }
    for (const n of s.nodes) {
      if (n.kind === 'field') mark(n.pos.x - 2, n.pos.y, 5, 2);
      else mark(n.pos.x, n.pos.y);
      if (n.kind === 'tree' || n.kind === 'rock' || n.kind === 'ore_vein') {
        const side = n.kind === 'tree' ? 0.578 : 1.232;
        this.solids.push({ ...nodeOrigin(n), w: side, d: side });
      }
    }
    for (const i of s.road?.laid ?? []) taken[i] = 1;
    for (const i of s.road?.coming ?? []) taken[i] = 1;
    const stones = new Art(),
      r = seeded(50091);
    const wells = s.buildings
      .filter((b) => b.kind === 'well' && !b.site && b.condition > 0)
      .map((b) => lot(w.sizes, b));
    for (const well of wells) if (t[cell(well).y * width + cell(well).x] === 'path') circle(stones, well.x, well.z, r);
    const beds = decorate({ ...w, nodes: s.nodes, buildings: s.buildings });
    for (const b of beds) {
      const x = b.x * TILE,
        z = b.y * TILE,
        i = Math.floor(b.y) * width + Math.floor(b.x);
      if (taken[i]) continue;
      if (b.kind === 'cobbles' && !wells.some((p) => dist(p, at(x, z)) < 3.87)) {
        cobbles(stones, x - TILE * 0.5, z - TILE * 0.5, r, !!b.sides?.some(Boolean));
      }
      if (b.kind === 'garden') {
        const u = Math.floor(b.x) - 1,
          v = Math.floor(b.y) - 1;
        if ([0, 1, 2].some((a) => taken[u + a + width * v] || taken[u + a + width * (v + 1)])) continue;
        mark(u, v, 3, 2);
        vegetables(group(g, x, 0, z), b.v);
      }
    }
    stones.mesh(g, mat, false);
    this.grow(
      t,
      width,
      height,
      taken,
      lots,
      lots.filter((_, i) => s.buildings[i].kind === 'market')
    );
    // The town lets people through them, so they only keep clear where there is room. Nothing grows differently for it.
    for (const n of s.nodes)
      if (n.kind === 'berry_bush') this.solids.push({ ...nodeOrigin(n), w: 2 * BUSH, d: 2 * BUSH, soft: true });
    return true;
  }
  private grow(terrain: Terrain[], width: number, height: number, taken: Uint8Array, lots: Lot[], stalls: Lot[]) {
    const { root: g } = this;
    const spots: Detail[][] = Array.from({ length: 8 }, () => []);
    const near = (x: number, y: number) => [
      y * width + x,
      y * width + x - 1,
      (y - 1) * width + x,
      (y - 1) * width + x - 1,
    ];
    const settled = !Object.hasOwn(this.world.sizes, 'hut');
    const lights: Point[] = [];
    for (let y = 1; y < height; y++)
      for (let x = 1; x < width; x++) {
        const ids = near(x, y);
        if (ids.some((i) => taken[i])) continue;
        const kinds = ids.map((i) => terrain[i]);
        if (kinds.includes('wall')) continue;
        const path = kinds.filter((k) => k === 'path').length,
          water = kinds.filter((k) => k === 'water').length;
        const crop = kinds.includes('soil'),
          field = kinds.includes('tall_grass'),
          woods = kinds.includes('forest');
        if (path === 4 || water > 0 || kinds.every((k) => k === 'soil')) continue;
        const p = at(x * TILE, y * TILE),
          r = seeded(Math.imul(x, 31743133) ^ Math.imul(y, 872363717));
        const nearPath = path > 0;
        const free = !lots.some((l) => within(p, l, 0.73));
        const screen =
          stalls.some((l) => Math.abs(l.x - p.x) < l.w * 0.5 + 0.53 && p.z > l.z && p.z - l.z < 4.718) ||
          lots.some((l) => Math.abs(l.x - p.x) < 1.65 && p.z > l.z && p.z - l.z < l.d / 2 + 3.39);
        if (settled && nearPath && free && !screen && r() < 0.25 && lights.every((q) => dist(q, p) > 10.91)) {
          const frame = group(g, p.x, 0, p.z),
            a = new Art();
          const side = r() > 0.5 ? 1 : -1;
          this.lights.push(lamp(frame, a, side));
          a.mesh(frame);
          this.solids.push({ ...p, w: 0.24, d: 0.24 });
          lights.push(p);
          blooms(a, 0, 0.128, 0, 0.817, r);
          a.mesh(frame, mat, false);
          continue;
        }
        const close = lots.some((l) => within(p, l, 6.57));
        const bank = near(x + 1, y)
          .concat(near(x - 1, y), near(x, y - 1), near(x, y + 1))
          .some((i) => terrain[i] === 'water');
        // On wild land, open meadows and riverbanks double as work sites.
        // Group ornamental trees in the forest and along the village edge.
        const thick = woods
          ? 0.285
          : crop
            ? 0.005
            : nearPath && path > 1
              ? 0.034
              : bank && settled
                ? 0.385
                : close
                  ? settled
                    ? 0.302
                    : 0.123
                  : field
                    ? 0.034
                    : settled
                      ? 0.04
                      : 0;
        if (
          !screen &&
          free &&
          path < 3 &&
          r() < thick &&
          !this.solids.some((q) => dist(p, q) < (woods ? 1.77 : 2.39)) &&
          !lots.some((l) => within(p, l, 1.37))
        ) {
          const n = Math.floor(r() * 11);
          if (!this.reusable[n]) {
            const tree = new T.Group();
            ornamental(tree, n, this.crowns.material);
            this.reusable[n] = template(tree);
          }
          const root = this.reusable[n].clone();
          root.position.set(p.x, 0, p.z);
          root.rotation.y = r() * tau;
          root.scale.setScalar(0.79 + r() * 0.413);
          g.add(root);
          this.plants.push({ root, animated: root.getObjectByName('canopy')!, seed: n });
          this.solids.push({ ...p, w: 0.335, d: 0.335 });
        } else if (r() < (nearPath || bank || crop ? 0.57 : woods ? 0.4 : close ? 0.38 : field ? 0.207 : 0.125)) {
          const n = crop && r() < 0.43 ? 7 : bank && r() < 0.51 ? 6 : Math.floor(r() * 6);
          spots[n].push({
            x: p.x + (r() - 0.5) * 0.52,
            z: p.z + (r() - 0.5) * 0.52,
            size: 0.633 + r() * 0.573,
            angle: r() * tau,
          });
        }
      }
    for (const [n, tiles] of spots.entries()) {
      if (!tiles.length) continue;
      const a = new Art();
      const center = verge(a, n),
        heart = stalls[0] ?? lots[0];
      if (heart && n < 6) {
        let best: Detail | undefined;
        for (const p of tiles) {
          if (best && dist(p, heart) > dist(best, heart)) continue;
          if (this.butterflies.every(({ bed }) => dist(p, bed) > 6)) best = p;
        }
        if (best) this.butterflies.push({ bed: best, flutter: butterfly(g, [best.x, center * best.size, best.z], n) });
      }
      const geo = a.mesh(new T.Group()).geometry;
      const mesh = new T.InstancedMesh(geo, mat, tiles.length);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      g.add(mesh);
      this.hedges.push({ tiles, mesh });
    }
  }
  /** `dt` is the time of the camera, which goes on while the town is paused. */
  update(focus: Position | undefined, dt: number) {
    const { stage } = this,
      { lens, season } = stage;
    const { thinning } = this.crowns;
    this.crowns.update(stage, focus);
    thinning.begin(dt);
    for (const plant of this.plants) shadeTree(plant.root, plant.animated, stage, focus, plant.seed, thinning);
    thinning.end();
    for (const lamp of this.lights) lamp.show(stage, true);
    const warm = season !== 'winter' && !['rain', 'storm', 'snow'].includes(stage.weather);
    for (const { bed, flutter } of this.butterflies)
      flutter(stage.time, warm && !lens.high && lens.sees(bed, 2) ? stage.night : 1);
    for (const { tiles, mesh } of this.hedges) {
      mesh.visible = season !== 'winter' && lens.scale > 10;
      if (!mesh.visible) continue;
      let count = 0;
      for (const p of tiles) {
        if (!lens.sees(p, 2)) continue;
        this.point.set(p.x, 0, p.z);
        this.size.setScalar(p.size);
        this.rotation.setFromAxisAngle(this.up, p.angle);
        this.matrix.compose(this.point, this.rotation, this.size);
        mesh.setMatrixAt(count++, this.matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  private clear() {
    for (const { mesh } of this.hedges) mesh.dispose();
    release(this.root);
    this.lights = [];
    this.hedges = [];
    this.butterflies = [];
    this.plants = [];
    this.solids = [];
  }
  dispose() {
    this.clear();
    for (const g of this.reusable) if (g) freeTemplate(g);
    this.crowns.dispose();
  }
}
