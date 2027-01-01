import * as T from 'three';
import { Art, group, mat, pi, tau, type Vec } from './art';
import { grasp, reach } from './grip';
import type { Figure } from './figure';

/** Only a bare-handed plot task whose activity is sowing carries seed. */
export const isSowing = (doing: string) => /^sowing\b/.test(doing);

const GRAINS = 20;
/** Broadcast cycles per second. */
const CYCLE = 0.95;
/** Share of one cycle that a kernel stays in the air. */
const FLIGHT = 0.3;
/** Fixed phase for reduced motion: the casting hand rests in the mouth of the bag. */
const REST = 0;
/** Share of a cycle at which the casting hand opens over the soil. */
const RELEASE = 0.42;
/** Bag size in metres: mouth radius, and depth from the mouth to the base. */
const RIM = 0.11,
  DEPTH = 0.23;
/** Bag mouth in body space, for a worker whose casting hand is on +X. Mirrored for the other side. */
const MOUTH_X = -0.05,
  MOUTH_Y = 1,
  MOUTH_Z = 0.34;
/** Bag-hand grip point on the outer rim, measured from the mouth centre. */
const GRIP = -0.115;
/**
 * Casting-hand keys in body space, for a worker whose casting hand is on +X.
 * Each is [phase, x, y, z]. Dip into the mouth, lift clear, swing out wide,
 * open over the soil at RELEASE, then come back for the next dip.
 */
const KEYS: [number, number, number, number][] = [
  [0, MOUTH_X, 0.95, MOUTH_Z],
  [0.16, 0, 1.13, 0.38],
  [0.3, 0.2, 1.16, 0.4],
  [RELEASE, 0.12, 1.02, 0.48],
  [0.72, 0.1, 1, 0.38],
  [1, MOUTH_X, 0.95, MOUTH_Z],
];

// Scratch values, reused every frame so nothing is allocated per frame.
const rest = new T.Vector3(),
  launch = new T.Vector3(),
  land = new T.Vector3(),
  flight = new T.Vector3(),
  hidden = new T.Vector3(0, 0, 0),
  one = new T.Vector3(1, 1, 1),
  identity = new T.Quaternion(),
  quat = new T.Quaternion(),
  euler = new T.Euler(),
  m4 = new T.Matrix4();

const geometries = new Map<string, T.BufferGeometry>();
/** Built once for the whole town. Every worker shares these, so release() leaves them alone. */
function shared(key: string, build: (a: Art) => void) {
  let geo = geometries.get(key);
  if (!geo) {
    const a = new Art();
    build(a);
    geo = a.mesh(new T.Group()).geometry;
    geo.userData.shared = true;
    geometries.set(key, geo);
  }
  return geo;
}

const radius = (th: number, v: number) =>
  RIM * Math.sqrt(Math.sin((pi / 2) * v)) * (1 + 0.05 * Math.sin(3 * th + 2 * v));
/** A point on the bag wall. v=0 is the closed base and v=1 is the open mouth. */
const wall = (th: number, v: number, lift = 0): Vec => {
  const r = radius(th, v) + lift;
  return [r * Math.cos(th), -DEPTH * (1 - v), r * Math.sin(th)];
};
function buildPouch(a: Art) {
  // Warm tan cloth, gathered to a closed base, with light tonal variation across it.
  a.grid(24, 10, (u, v) => {
    const th = tau * u;
    const [x, y, z] = wall(th, v);
    return [x, y, z, '#c79a62', 0.84 + 0.1 * Math.sin(5 * th + 3 * v) + 0.05 * Math.cos(11 * v)];
  });
  // Fat rolled lip around the mouth, built from short tubes so the opening stays clear.
  for (let i = 0; i < 16; i++) {
    const t0 = (tau * i) / 16,
      t1 = (tau * (i + 1)) / 16;
    const p0 = wall(t0, 1, 0.004),
      p1 = wall(t1, 1, 0.004);
    a.beam('#a9784a', [p0[0], -0.006, p0[2]], [p1[0], -0.006, p1[2]], 0.011, 0.011, 8);
  }
  // Two sewn side seams: a raised seam line with a row of stitches either side of it.
  for (const seam of [0.9, 3.7]) {
    a.beam('#8a5f3a', wall(seam, 0.06, 0.002), wall(seam, 0.96, 0.002), 0.0035, 0.0035, 4);
    for (let s = 0; s < 10; s++) {
      const v0 = 0.1 + s * 0.085;
      for (const off of [-0.035, 0.035])
        a.beam('#efe2c2', wall(seam + off, v0, 0.003), wall(seam + off, v0 + 0.05, 0.003), 0.0022, 0.0022, 4);
    }
  }
  // Grain heap inside the mouth, with individual kernels on top. Both stay inside the walls.
  a.lump('#c7973f', 0, -0.035, 0, 0.17, 0.06, 0.17, 0, 2, 0.3);
  const gold = ['#d9ad4b', '#e7c664', '#c99a40'];
  for (let i = 0; i < 18; i++) {
    const ang = i * 2.399,
      rad = 0.075 * Math.sqrt((i * 0.37) % 1);
    a.lump(
      gold[i % 3],
      rad * Math.cos(ang),
      -0.012 - 0.008 * ((i * 0.53) % 1),
      rad * Math.sin(ang),
      0.021,
      0.011,
      0.011,
      ang,
      0,
      0.3
    );
  }
}
/** One kernel: about 21 mm long and 11 mm across. */
function buildGrain(a: Art) {
  a.lump('#d8aa46', 0, 0, 0, 0.021, 0.011, 0.011, 0, 0, 0.3);
}

/** Smooth interpolation over the casting-hand keys. Writes into `out`. */
function path(p: number, out: T.Vector3) {
  for (let i = 1; i < KEYS.length; i++) {
    if (p <= KEYS[i][0]) {
      const a = KEYS[i - 1],
        b = KEYS[i];
      const s = (p - a[0]) / (b[0] - a[0]),
        k = s * s * (3 - 2 * s);
      return out.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k);
    }
  }
  return out.set(KEYS[0][1], KEYS[0][2], KEYS[0][3]);
}
/** Rig space to body space. The body only pitches about X and is offset, as the hand targets are written. */
function toBody(body: T.Group, v: T.Vector3) {
  return v.sub(body.position).applyAxisAngle(axisX, -body.rotation.x);
}
/** Body space back to rig space. */
function toRig(body: T.Group, v: T.Vector3) {
  return v.applyAxisAngle(axisX, body.rotation.x).add(body.position);
}
const axisX = new T.Vector3(1, 0, 0);

/**
 * A worker broadcasting seed by hand. The bag hangs from its outer rim in one hand,
 * mouth tipped up. The other hand dips into the mouth, lifts clear, swings out and
 * opens over the plot. Kernels fly from the release point to the aimed soil.
 * Everything is a pure function of the phase, so a paused throw stays frozen.
 */
export class Sower {
  private readonly pouch: T.Group;
  private readonly grains: T.InstancedMesh;
  constructor(parent: T.Group) {
    this.pouch = group(parent);
    const bag = new T.Mesh(shared('pouch', buildPouch), mat);
    bag.castShadow = bag.receiveShadow = true;
    this.pouch.add(bag);
    this.grains = new T.InstancedMesh(shared('grain', buildGrain), mat, GRAINS);
    this.grains.castShadow = this.grains.receiveShadow = false;
    this.grains.frustumCulled = false;
    for (let i = 0; i < GRAINS; i++) this.grains.setMatrixAt(i, m4.compose(hidden, identity, hidden));
    parent.add(this.grains);
  }
  /** Free the instance buffer. Shared geometry stays for the next worker. */
  dispose() {
    this.grains.dispose();
    this.grains.removeFromParent();
  }
  /**
   * Pose both arms, the bag and any kernels in the air for one frame.
   * `distance` is the aim ahead, in rig units. `floor` gives the soil height under a
   * rig-space point, also in rig units, so each kernel lands on the soil it meets.
   */
  work(
    rig: Figure,
    side: number,
    distance: number,
    floor: (x: number, z: number) => number,
    t: number,
    still: boolean
  ) {
    const { body, arms } = rig;
    const castIdx = side > 0 ? 1 : 0,
      bagIdx = 1 - castIdx;
    const p = still ? REST : (((t * CYCLE) % 1) + 1) % 1;

    // The bag is set before its grip is read, so the hand always closes on the rim.
    this.pouch.position.set(MOUTH_X * side, MOUTH_Y, MOUTH_Z);
    this.pouch.rotation.set(0.15, 0, -0.3 * side);

    const c = path(p, rest);
    c.x *= side;
    reach(arms[castIdx], c.x, c.y, c.z);
    grasp(arms[bagIdx], this.pouch, GRIP * side, 'x');

    // Reduced motion shows the still pose with no grain in the air.
    this.grains.visible = !still;
    if (still) return;

    // Kernels leave the hand at the release key, mirrored for this side.
    path(RELEASE, launch);
    launch.x *= side;
    toRig(body, launch);
    for (let i = 0; i < GRAINS; i++) {
      const f = (((p - RELEASE - (i % 4) * 0.011) % 1) + 1) % 1;
      if (f < FLIGHT) {
        const s = f / FLIGHT;
        // A block of ground 0.5 m wide and 0.2 m deep around the aim. Each kernel lands on the soil under it.
        land.set((((i * 0.618) % 1) - 0.5) * 0.5, 0, distance + (((i * 0.381) % 1) - 0.5) * 0.2);
        land.y = floor(land.x, land.z) + 0.004;
        flight.lerpVectors(launch, land, s);
        // A fan at release that closes as the kernel falls, and a low arc.
        const fall = 1 - s;
        flight.x += (((i * 0.733) % 1) - 0.5) * 0.05 * fall;
        flight.y += 0.02 * ((i * 0.29) % 1) * fall;
        flight.z += (((i * 0.51) % 1) - 0.5) * 0.03 * fall;
        flight.y += 4 * (0.12 + 0.06 * ((i * 0.7) % 1)) * s * fall;
        toBody(body, flight);
        quat.setFromEuler(euler.set(f * 6 + i, f * 4, f * 2.5));
        m4.compose(flight, quat, one);
      } else {
        m4.compose(hidden, identity, hidden);
      }
      this.grains.setMatrixAt(i, m4);
    }
    this.grains.instanceMatrix.needsUpdate = true;
  }
}
