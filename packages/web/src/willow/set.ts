import { vegetation } from '../three/art';
import { cast, type Good } from '../../../shared/src/willow/village';
import { casing, panes } from '../three/metalwork';
import * as T from 'three';
import { Art, group, windowLight, glowSprite, mat, wood, dark, gold, pi, type Vec } from '../three/art';
import { fractal } from '../three/strata';
import { bank, ground, smooth, sites, type Place } from '../../../shared/src/willow/landmarks';
import { meadow } from '../../../shared/src/willow/grounds';

/** Beyond the paths, the hills drain toward a wider bed of broken
 * rock. Keep the banks, rocks and instanced trees on one surface. */
export function hillsideGround(x: number, z: number) {
  const y = ground(x, z);
  const fade = smooth(18.5, 25, Math.abs(z));
  if (!fade) return y;
  const d = bank(x, z);
  const ridge = fractal(x * 0.134, z * 0.17);
  const slope = smooth(0.049, 3.28 + ridge * 3.49, d);
  const cut = (1 - slope) * Math.max(0, y - 0.516);
  return y + fade * (slope * (ridge - 0.5) * 1.64 - cut);
}
/** The crates on the stall from west to east, each before the lane of whoever brings or needs that good. */
export const crates: Good[] = ['grain', 'flour', 'bread', 'fish', 'apple'];
/** A brass cup for the coins hangs to the left of every crate. */
export const cup = { x: (crate: number) => (crate - 2) * 0.821 - 0.41, y: 0.87, z: 1.345 };
export class VillageSet {
  root = new T.Group();
  foliage = vegetation();
  breeze = { value: 0 };
  blades = cast.map(() => new T.Vector3());
  cutters = { value: 0 };
  backdrop: { x: number; z: number; root: T.Object3D; radius?: number }[] = [];
  byInn: T.Mesh[] = [];
  working = new Set<string>();
  filling = { value: 0 };
  ground = meadow();
  paths = this.ground.paths;
  spots = new Map<Place, T.Group>();
  lamps: T.Sprite[] = [];
  fires: T.PointLight[] = [];
  porch: T.PointLight[] = [];
  chimney: { origin: Vec; shell: T.Object3D }[] = [];
  windmill!: T.Group;
  quern?: { stone: T.Group; knobs: T.Group[]; kernels: T.Group };
  boughs: { x: number; apples: T.Group[] }[] = [];
  /** The goods on the stall in the order in which they are piled up, with their place in `userData.home`. */
  stock = new Map<string, T.Object3D[]>();
  /** Boards between the layers, each under one piece. */
  boards: { board: T.Object3D; piece: T.Object3D }[] = [];
  animate: ((t: number, night: number) => void)[] = [];
  place(id: Place, yaw = 0) {
    const { x, z } = sites[id];
    // A separate parent keeps the near-camera cutaway independent of
    // the inn's own open/shut state while composing a photograph.
    const radius = id === 'inn' ? 3.735 : id === 'bakery' ? 3.452 : id === 'market' ? 2.578 : id === 'mill' ? 2.251 : 0;
    const parent = radius ? group(this.root) : this.root;
    if (radius) this.backdrop.push({ x, z, root: parent, radius });
    const g = group(parent, x, ground(x, z), z, yaw);
    g.userData.place = id;
    g.name = id;
    this.spots.set(id, g);
    return g;
  }
  lamp(g: T.Group, a: Art, x: number, y: number, z: number, s = 1, power = 0, reach = 4.4) {
    casing(a, x, y, z, s);
    panes(a, x, y, z, s, 0.964);
    const light = new Art();
    panes(light, x, y, z, s);
    light.mesh(g, windowLight, false, false);
    this.lamps.push(glowSprite(g, x, y, z, 2.9 * s, '#ffac38', 0.18));
    if (power > 0) {
      // The light survives a facade cutaway. Let the inn re-use the
      // same sources indoors without growing the GPU light array.
      const p = g.localToWorld(new T.Vector3(x, y, z));
      const source = this.light(p.x, p.y, p.z, power, reach);
      this.animate.push(() => {
        let concealed = !g.visible;
        g.traverseAncestors((o) => {
          if (!o.visible) concealed = true;
        });
        source.userData.concealed = concealed;
      });
      return source;
    }
  }
  streetlight(x: number, z: number, yaw = 0) {
    const g = group(this.root, x, ground(x, z), z, yaw),
      b = new Art();
    b.plank(wood, 0, 1.25, 0, 0.135, 2.6, 0.135);
    b.plank(dark, 0, 0.27, 0, 0.2, 0.59, 0.2);
    b.plank(wood, 0.21, 2.4, 0, 0.9, 0.13, 0.18);
    b.beam(wood, [0, 2, 0], [0.39, 2.4, 0], 0.089);
    b.plank(dark, 0.55, 2.31, 0, 0.028, 0.32, 0.035);
    b.cyl(gold, 0, 2.62, 0, 0.032, 0.13, 0.18, 4, pi / 4);
    this.lamp(g, b, 0.55, 1.91, 0, 0.98, 5.42, 5.17);
    b.mesh(g);
  }
  light(x: number, y: number, z: number, strength: number, reach: number) {
    const o = new T.PointLight('#ffab4e', strength, reach, 1.55);
    o.userData.power = strength;
    o.position.set(x, y, z);
    this.root.add(o);
    this.fires.push(o);
    return o;
  }
  smoke(g: T.Object3D, x: number, y: number, z: number) {
    this.chimney.push({ origin: g.localToWorld(new T.Vector3(x, y, z)).toArray(), shell: g });
  }
}
export { barrel, crate, sack, loaf } from '../three/props';

// Keep nearby scenery in one draw per patch. A close camera and its
// shadow pass need not submit every tree, stone and flower in the valley.
export class Patches {
  private cells = new Map<number, Art>();
  constructor(private width = 11) {}
  at(x: number, z: number) {
    const k = Math.floor(x / this.width) + Math.floor(z / this.width) * 256;
    let art = this.cells.get(k);
    if (!art) this.cells.set(k, (art = new Art()));
    return art;
  }
  plant(g: T.Group, cast = true, material: T.Material = mat) {
    for (const a of this.cells.values()) a.mesh(g, material, cast);
    this.cells.clear();
  }
}
