import * as T from 'three';
import { group, pi, tau, tint, between, type Tint } from './art';
import { Sculpt, sin, cos, shape, ramp, type Section } from './sculpt';
import { attire, brass, flax, rawhide, sole, wide } from './wardrobe';
import { heel, hip, hipWidth, lowerArm, strideLength, upperArm } from './anatomy';
import { mix, smooth } from './space';
import type { Outfit } from './figure';

function openHand(a: Sculpt, skin: string, side: number) {
  // The palm faces in. Each finger has its own two bends, tapering
  // towards the little finger. The thumb opposes the forefinger.
  a.use('skin').form(
    skin,
    [
      [-0.029, 0.012, 0.039],
      [-0.012, 0.022, 0.047],
      [0.015, 0.024, 0.046],
      [0.043, 0.023, 0.038],
      [0.068, 0.025, 0.033],
      [0.092, 0.027, 0.03],
    ],
    20,
    (p, t) => {
      p[0] += 0.004 * side * sin(2 * t);
    }
  );
  for (let j = 0; j < 4; j++) {
    const z = 0.033 - j * 0.021,
      y = -0.102 + 0.009 * Math.abs(j - 1) + 0.008 * Number(j === 3);
    const knuckle = 0.017 * side;
    a.line(
      tint(skin, 0.992 - 0.019 * j),
      [
        [knuckle, -0.004, z, 0.009],
        [knuckle * 0.83, -0.026, z, 0.012],
        [0.013 * side, -0.053, z - 0.001, 0.0109],
        [0.002 * side, y + 0.017, z - 0.003, 0.0097],
        [-0.012 * side, y, z - 0.008, 0.0083],
        [-0.017 * side, y - 0.003, z - 0.009, 0.0007],
      ],
      9,
      2
    );
    if (a.fine)
      a.use('lip').oval(between(skin, '#f4d8bc', 0.16), 0.001 * side, y + 0.003, z - 0.006, 0.003, 0.009, 0.006, 8, [
        0.16,
        -side * 0.17,
        -side * 0.64,
      ]);
    a.use('skin');
  }
  a.line(
    skin,
    [
      [-0.008 * side, 0.041, 0.022, 0.013],
      [-0.019 * side, 0.013, 0.036, 0.019],
      [-0.028 * side, -0.008, 0.049, 0.014],
      [-0.033 * side, -0.028, 0.049, 0.012],
      [-0.034 * side, -0.039, 0.048, 0.001],
    ],
    11,
    2
  );
}

export function sleeve(a: Sculpt, look: Outfit, side: number, arm: T.Group) {
  const { skin, hurt, job } = look;
  const { layer, leather, apron } = attire(look);
  const roll = apron || job === 'field' || job === 'orchard' || job === 'logs';
  const cloth = job === 'craft' ? look.cloth : layer;
  const width = wide(look) ? 1.034 : job === 'bakery' ? 0.987 : job === 'orchard' ? 0.871 : 0.911;
  a.use('wool').form(
    cloth,
    [
      [-0.414, 0],
      [-0.404, 0.034],
      [-0.387, 0.054],
      [-0.379, 0.067],
      [-0.339, 0.07],
      [-0.313, 0.065],
      [-0.297, 0.072],
      [-0.287, 0.068],
      [-0.247, 0.073],
      [-0.225, 0.082],
      [-0.207, 0.074],
      [-0.161, 0.083],
      [-0.11, 0.087],
      [-0.064, 0.086],
      [-0.014, 0.084],
      [0.015, 0.069],
      [0.029, 0.055],
      [0.038, 0.036],
      [0.041, 0.017],
      [0.042, 0],
    ],
    24,
    (p, t, v) => {
      const gathering = job === 'orchard' || job === 'bakery' ? ramp(0.521, 0.718, v) * ramp(0.91, 0.755, v) : 0;
      const ripple =
        shape(v) * (0.0057 * cos(t * 7 + v * 2) + 0.005 * cos(3 * t + v * 22)) +
        gathering * (0.009 + 0.004 * cos(13 * t + v * 5));
      p[0] = (p[0] + sin(t) * ripple) * width - 0.021 * side * v * v;
      p[2] = (p[2] + 0.008 * shape(v) + cos(t) * ripple) * width;
      p[1] += 0.008 * sin(t + 3 * v) * shape(v) - side * 0.022 * sin(t) * ramp(0.55, 0.866, v) * ramp(1, 0.908, v);
      p[4] = 0.867 + 0.136 * v + 13 * ripple - 0.117 * Math.max(0, -side * sin(t));
    }
  );
  if (hurt && side < 0) {
    for (let j = 0; j < 3; j++) {
      const y = -0.184 + 0.033 * j;
      a.use('linen').form(
        j === 1 ? '#aa7455' : flax,
        [
          [y - 0.022, 0.091],
          [y - 0.018, 0.104],
          [y + 0.018, 0.104],
          [y + 0.02, 0.088],
        ],
        20,
        (p, t) => {
          p[1] += 0.01 * cos(t + j);
          p[2] += 0.006;
        }
      );
    }
  }
  const upper = a.mesh(arm);
  const elbow = group(arm, 0, -upperArm);
  const sleeveProfile: Section[] = [
    [-0.301, 0.017, 0.029],
    [-0.287, 0.031, 0.034],
    [-0.248, 0.037, 0.039],
    [-0.226, 0.039, 0.041],
    [-0.194, 0.044, 0.045],
    [-0.139, 0.052, 0.054],
    [-0.104, 0.056, 0.057],
    [-0.074, 0.06, 0.062],
    [-0.029, 0.059, 0.058],
    [0.017, 0.058],
    [0.044, 0.046],
    [0.055, 0.018],
  ];
  // Stop bare skin under the cuff even at the tightest elbow angle.
  if (roll) sleeveProfile.splice(8, 4, [-0.05, 0.042, 0.045], [-0.049, 0, 0]);
  a.use(roll ? 'skin' : 'wool').form(roll ? skin : cloth, sleeveProfile, 22, (p, t, v) => {
    const f = roll ? 0.002 * cos(t * 2 - 2 * v) : 0.011 + 0.004 * sin(7 * t + v * 3.71);
    p[0] += f * sin(t) + side * 0.006 * shape(v);
    p[2] += f * cos(t) - 0.005 * v;
    p[4] = 0.93 + 0.053 * sin(4 * t + v) - 0.073 * v;
  });
  const band = roll ? tint(cloth, 1.16) : leather;
  const y = roll ? -0.073 : -0.244,
    r = roll ? 0.076 : 0.057;
  a.use(roll ? 'linen' : 'leather').form(
    band,
    [
      [y - 0.047, r * 0.76],
      [y - 0.041, r * 0.976],
      [y - 0.029, r],
      [y + 0.012, r + 0.003],
      [y + 0.021, r - 0.005],
      [y + 0.025, r + 0.007],
      [y + 0.047, r + 0.006],
      [y + 0.05, r - 0.008],
    ],
    24,
    (p, t, v) => {
      p[1] += 0.012 * cos(t + 1.03 * v);
      p[4] = 0.84 - 0.105 * cos(v * 14.2) + 0.075 * v;
    }
  );
  a.piping(tint(band, 0.73), y - 0.03, r, 0.002 + r, 0.0026, 0, 0, 22, (t) => 0.012 * cos(t));
  if (!roll) a.use('brass').oval(brass, side * (r + 0.006), y, 0.004, 0.005, 0.009, 0.009, 9);
  // Leave the wrist bare even with a long bracer.
  a.use('skin').form(
    skin,
    [
      [-0.333, 0.018, 0.021],
      [-0.305, 0.026, 0.035],
      [-0.281, 0.029, 0.033],
      [-0.255, 0.028, 0.034],
    ],
    15
  );
  const forearm = a.mesh(elbow);
  openHand(a, skin, side);
  const palm = a.mesh(elbow);
  palm.position.y = -lowerArm;
  const wrist = group(elbow, 0, -lowerArm);
  wrist.visible = false;
  elbow.rotation.x = -0.182;
  return Object.assign(arm, { upper, elbow, forearm, palm, wrist, skin, handSide: side });
}
export type Arm = ReturnType<typeof sleeve>;

function boot(a: Sculpt, hide: Tint) {
  a.use('leather');
  // The sole turns up at the toe. Keep the heel and the ball of the foot
  // flat on the ground, even with the camera down at street level.
  a.form(
    sole,
    [
      [-heel, 0, 0, 0.061],
      [-heel, 0.051, 0.14, 0.061],
      [-0.106, 0.063, 0.159, 0.067],
      [-0.086, 0.064, 0.158, 0.067],
      [-0.08, 0.059, 0.153, 0.067],
    ],
    26,
    (p, t) => {
      p[1] += 0.024 * Math.max(0, cos(t)) ** 8;
      p[0] *= 0.94 + 0.141 * cos(t);
    }
  );
  a.form(
    hide,
    [
      [-0.087, 0.061, 0.151, 0.069],
      [-0.07, 0.064, 0.154, 0.071],
      [-0.055, 0.063, 0.151, 0.069],
      [-0.035, 0.058, 0.134, 0.055],
      [-0.016, 0.057, 0.105, 0.027],
      [0.022, 0.054, 0.074, -0.002],
      [0.041, 0.051, 0.059, 0],
      [0.063, 0.033, 0.042, 0],
      [0.069, 0.009, 0.01, 0],
    ],
    26,
    (p, t, v) => {
      p[0] *= 0.991 + 0.22 * cos(t) * (1 - v);
      p[1] += 0.018 * (1 - v) * Math.max(0, cos(t)) ** 6;
      p[4] = 0.793 + 0.187 * v + 0.08 * cos(3 * t + 2 * v);
    }
  );
  // Waxed laces crossing the instep, with a small brass keeper.
  if (a.fine) {
    for (let k = 0; k < 4; k++) {
      const z = 0.105 - 0.014 * k + 0.001 * k * k,
        y = -0.013 + 0.018 * k;
      for (const d of [-1, 1]) {
        a.line(
          rawhide,
          [
            [0.027 * d, y - 0.004, z - 0.013, 0.003],
            [0, y + 0.006, z + 0.004, 0.003],
            [d * -0.029, y + 0.019, z - 0.022, 0.0026],
          ],
          6,
          2
        );
        a.use('brass').oval(brass, 0.027 * d, y - 0.004, z - 0.013, 0.004, 0.004, 0.003, 7);
        a.use('leather');
      }
    }
  }
}
export function leg(a: Sculpt, parent: T.Group, side: number, look: Outfit) {
  const thigh = group(parent, side * hipWidth, hip);
  const knee = group(thigh, 0, -0.5 * strideLength);
  const ankle = group(knee, 0, -0.5 * strideLength);
  const pants: Tint =
    look.job === 'field' ? '#554538' : look.job === 'orchard' ? '#493336' : look.job === 'logs' ? '#403329' : '#373335';
  a.use('wool').form(
    pants,
    [
      [-0.446, 0.018],
      [-0.426, 0.057],
      [-0.398, 0.068],
      [-0.367, 0.071],
      [-0.337, 0.075],
      [-0.318, 0.081],
      [-0.304, 0.073],
      [-0.292, 0.076],
      [-0.24, 0.085],
      [-0.18, 0.093],
      [-0.081, 0.106],
      [-0.024, 0.108],
      [0.07, 0.095],
    ],
    21,
    (p, t, v) => {
      const fold = shape(v) * (0.0049 * cos(t * 5 + 3 * v) + 0.0036 * sin(t * 4 + 23 * v));
      p[0] += sin(t) * fold - side * 0.015 * v;
      p[2] += fold * cos(t) + 0.008 * shape(v);
      p[4] = 0.89 + 13 * fold + 0.087 * cos(21 * v);
    }
  );
  const lap = a.mesh(thigh);
  a.use('wool').form(
    tint(pants, 0.92),
    [
      [-0.323, 0.048],
      [-0.286, 0.056],
      [-0.236, 0.057],
      [-0.196, 0.062],
      [-0.153, 0.066],
      [-0.123, 0.068],
      [-0.083, 0.066],
      [-0.04, 0.068],
      [0, 0.065],
      [0.038, 0.051],
      [0.051, 0.022],
    ],
    20,
    (p, t, v) => {
      p[2] -= 0.013 * shape(v);
      p[4] = 0.974 + 0.047 * cos(t * 3 + v * 4);
    }
  );
  const gaiter = look.job === 'river' || look.job === 'hunt';
  for (let i = 0; i < (gaiter ? 7 : 4); i++) {
    const y = -0.303 + i * 0.029,
      z = -0.012 + cos(1.51 * i) * 0.002,
      r = 0.063 + 0.002 * i;
    a.use(gaiter ? 'leather' : 'wool').form(
      gaiter ? '#513528' : tint('#635243', 0.81 + 0.132 * cos(i * 3.4)),
      [
        [y - 0.02, r - 0.006, r - 0.005, z],
        [y - 0.017, r, r, z],
        [y + 0.017, r + 0.001, r + 0.001, z],
        [y + 0.019, r - 0.002, r - 0.002, z],
      ],
      16,
      (p, t) => {
        p[1] += cos(t + i * 0.76) * 0.012;
        p[4] = 0.851 + 0.122 * cos(i + t);
      }
    );
  }
  // The cuff turns with the shin. A flexible overlap around the joint
  // keeps the front of the boot closed even in a low crouch.
  const hide = attire(look).leather;
  const heelTop = -0.5 * strideLength;
  a.use('leather').form(
    hide,
    [
      [heelTop - 0.036, 0.043, 0.059],
      [heelTop - 0.019, 0.054, 0.067],
      [heelTop + 0.037, 0.056, 0.068],
      [heelTop + 0.107, 0.056, 0.068],
      [heelTop + 0.118, 0.051, 0.063],
    ],
    21
  );
  a.form(
    between(hide, '#996946', 0.178),
    [
      [heelTop + 0.071, 0.057, 0.067],
      [heelTop + 0.079, 0.062, 0.072],
      [heelTop + 0.108, 0.063, 0.073],
      [heelTop + 0.114, 0.06, 0.069],
    ],
    23
  );
  a.piping(sole, heelTop + 0.084, 0.062, 0.072, 0.0036);
  a.use('brass').box(brass, 0.062 * side, heelTop + 0.091, 0.008, 0.006, 0.018, 0.031);
  const calf = a.mesh(knee);
  boot(a, hide);
  a.mesh(ankle);
  /** Of the step they take with it: which one it is, and how far from the middle of it this foot and the next land.
   * Also how high the foot was over a stone, and by how much it still has to come down after they stop there. */
  const pace: { n: number; here?: number; next?: number; lift?: number; over: number } = { n: NaN, over: 0 };
  return Object.assign(thigh, { lap, calf, knee, ankle, pace });
}
type Leg = ReturnType<typeof leg>;

function links(leg: Leg, length: number) {
  leg.knee.position.y = leg.ankle.position.y = -0.5 * length;
  leg.lap.scale.y = leg.calf.scale.y = length / strideLength;
}
/** The sole lies on the ground like a board: how high the ankle is above its thickness, and how it tilts. */
type Tread = { up: number; along: number; across: number; firm: boolean; low?: number };
type Floor = (x: number, z: number) => number;
const TILT = 0.466;
function tread(floor: Floor, x: number, z: number): Tread {
  // Two rows under the heel and two under the toes, so that a joint between two stones does not count.
  const rows = [-0.09, -0.02, 0.05, 0.12, 0.19].map((d) => [d, floor(x - 0.057, z + d), floor(x + 0.057, z + d)]),
    ends = (side: number) => [Math.max(rows[0][side], rows[1][side]), Math.max(rows[3][side], rows[4][side])],
    [lh, lt] = ends(1),
    [rh, rt] = ends(2),
    heels = Math.max(lh, rh),
    toes = Math.max(lt, rt);
  const along = T.MathUtils.clamp((toes - heels) / 0.21, -TILT, TILT),
    across = T.MathUtils.clamp((rh + rt - lh - lt) / 0.228, -TILT, TILT);
  let up = -Infinity;
  for (const [d, l, r] of rows) up = Math.max(up, l - along * d + across * 0.057, r - along * d - across * 0.057);
  // Only the tip, the heel or a narrow joint may have nothing beneath it.
  const hang = rows.filter(([d, l, r]) => up + along * d - Math.max(l, r) > 0.028).length;
  return { up, along, across, firm: hang < 2, low: Math.min(...rows.flatMap(([, l, r]) => [l, r])) };
}
/** How much sooner or later somebody puts a foot down so as not to tread half on an edge. */
function adjust(floor: Floor, x: number, z: number, standing = false) {
  const straight = tread(floor, x, z);
  if (straight.firm) return 0;
  // Who stands with only the toes on an edge can as well take them off it.
  const least = standing ? straight.low! - 0.03 : straight.up - 0.1;
  for (const d of [0.04, 0.08, 0.12, 0.16])
    for (const s of [-d, d]) {
      const there = tread(floor, x, z + s);
      // Rather a shorter step than a longer one, and rather back onto the edge than down from it, which may be into the water.
      if (there.firm && there.up > least) return s;
    }
  return 0;
}
/** Both feet of somebody who stands there with nothing to do: on an edge, or beside it. Returns
 * how high the lower one is. They keep their footing for as long as it holds, unless it has to be found
 * `afresh`: without motion the same place always gives the same stance. */
export function stand(legs: Leg[], bare: Floor, afresh: boolean) {
  let low = Infinity;
  for (const { position, pace } of legs) {
    if (afresh || pace.n !== Infinity || !tread(bare, position.x, pace.here!).firm)
      pace.here = adjust(bare, position.x, 0, true);
    pace.n = Infinity;
    low = Math.min(low, tread(bare, position.x, pace.here!).up);
  }
  return low;
}
/** Whoever stops with a foot over a stone puts it down, rather than having it there at once. */
function landing({ pace }: Leg, lift: number) {
  if (pace.lift !== undefined) pace.over = Math.max(0, pace.lift - lift);
  pace.lift = undefined;
  return pace.over;
}
/** Two-link gait. The contact patch travels backwards with the ground.
 * Lean and roll about ground level move the hip, never the planted heel. */
export function step(
  legs: Leg[],
  phase: number | null,
  body: T.Group,
  pace = 5.86,
  stance = 0,
  floor?: Floor,
  /** The ground as it is drawn, for who walks over it. */
  bare?: Floor,
  /** There are stones underfoot, so the whole sole counts and not just a few spots of it. */
  rough = false
) {
  for (const [i, leg] of legs.entries()) {
    const { knee, ankle } = leg;
    let under: Tread | undefined;
    const pitch = body.rotation.x,
      roll = body.rotation.z;
    const h = hip * cos(roll) + leg.position.x * sin(roll);
    const advance = body.position.z + h * sin(pitch);
    const height = body.position.y + h * cos(pitch) - heel;
    // Hold the same footprint throughout a working stroke. The weight
    // moves towards the leading foot while the rear heel stays planted.
    let z = stance === 0 ? 0 : Math.abs(stance) * ((i === 1) === stance > 0 ? 1 : -0.473),
      lift = 0,
      lean = 0;
    if (phase === null && bare && leg.pace.n === Infinity) under = tread(bare, leg.position.x, (z = leg.pace.here!));
    else if (phase === null || !bare) leg.pace.n = NaN;
    if (phase !== null) {
      const turn = phase / tau + 0.25 + 0.5 * i,
        n = Math.floor(turn),
        v = turn - n;
      const step = Math.min(0.403, (pi * 0.5) / pace);
      z = step * (v < 0.5 ? 1 - 4 * v : -cos((v - 0.5) * tau));
      lift = v < 0.5 ? 0 : 0.138 * sin((v - 0.5) * tau);
      lean = lift * 1.96 * sin(v * tau * 2);
      if (bare) {
        const { pace } = leg,
          x = body.position.x + leg.position.x * cos(roll) - hip * sin(roll);
        // Once a foot is down it stays, also while somebody turns.
        if (pace.n !== n) {
          pace.here = pace.n === n - 1 ? pace.next : undefined;
          pace.next = undefined;
          pace.n = n;
        }
        const last = step * (1 - 4 * v),
          next = step * (5 - 4 * v);
        pace.here ??= adjust(bare, x, last);
        if (v < 0.5) under = tread(bare, x, (z += pace.here));
        else {
          // While they turn, where it will come down still changes.
          pace.next = adjust(bare, x, next);
          // From one foothold to the next, and over whatever lies between them.
          const k = (1 - cos((v - 0.5) * tau)) / 2,
            a = tread(bare, x, last + pace.here),
            b = tread(bare, x, next + pace.next);
          z += T.MathUtils.lerp(pace.here, pace.next, k);
          const over = tread(bare, x, z);
          let high = 0;
          if (rough)
            // Over a stone in one arc for the whole step, and not only once the foot is above it.
            for (const w of [0.57, 0.63, 0.69, 0.75, 0.81, 0.87, 0.93]) {
              const way = (1 - cos((w - 0.5) * tau)) / 2,
                arc = sin((w - 0.5) * tau),
                there = tread(bare, x, step * (4 * (w - v) - cos((w - 0.5) * tau)) + mix(pace.here, pace.next, way));
              high = Math.max(high, (there.up - mix(a.up, b.up, way)) / arc - 0.138);
            }
          under = {
            up: Math.max(T.MathUtils.lerp(a.up, b.up, k) + high * sin((v - 0.5) * tau), over.up - lift),
            along: T.MathUtils.lerp(a.along, b.along, k),
            across: T.MathUtils.lerp(a.across, b.across, k),
            firm: true,
          };
        }
      }
    }
    if (!under && floor && rough)
      under = tread(floor, body.position.x + leg.position.x * cos(roll) - hip * sin(roll), z);
    ankle.rotation.z = 0;
    if (under) {
      const { up, along, across } = under,
        slope = Math.atan(along);
      lift += up + heel * (Math.hypot(1, across, along) - 1);
      lean -= slope;
      ankle.rotation.z = Math.atan(across * cos(slope));
    } else if (floor) {
      // A single body can straddle two boards on the arched bridge.
      // Sample the slope at each planted foot and set the ankle a
      // sole's thickness off that plane, measured along its normal.
      const x = body.position.x + leg.position.x * cos(roll) - hip * sin(roll);
      const dx = T.MathUtils.clamp((floor(x + 0.057, z) - floor(x - 0.057, z)) / 0.114, -0.466, 0.466);
      const dz = T.MathUtils.clamp((floor(x, z + 0.139) - floor(x, z - 0.063)) / 0.202, -0.466, 0.466);
      const slope = Math.atan(dz);
      lift += floor(x, z) + heel * (Math.hypot(1, dx, dz) - 1);
      lean -= slope;
      ankle.rotation.z = Math.atan(dx * cos(slope));
    }
    if (phase !== null) {
      leg.pace.lift = rough ? lift : undefined;
      leg.pace.over = 0;
    } else lift += landing(leg, lift);
    const front = advance - z,
      vertical = height - lift,
      length = Math.hypot(vertical, front);
    const swing = Math.atan2(front, vertical);
    const bend = Math.acos(Math.min(1, length / strideLength));
    links(leg, Math.max(strideLength, length));
    leg.rotation.set(swing - bend - pitch, 0, -roll, 'ZXY');
    knee.rotation.x = 2 * bend;
    ankle.rotation.x = lean - swing - bend;
  }
}
/** How high the hips are of somebody on both knees who sits back a little, and how far back. */
const KNEES = { back: 0.1, thigh: 0.72 };
export function kneeling(legs: Leg[], floor: (x: number, z: number) => number) {
  const half = strideLength / 2,
    z = half * sin(KNEES.thigh) - KNEES.back;
  // The knees rest on the higher side of a bank that falls away sideways.
  const ground = Math.max(...legs.map((leg) => floor(leg.position.x, z)));
  return { ground, z: -KNEES.back, y: ground + 0.075 + half * cos(KNEES.thigh) };
}
/** From both feet (0) down onto the knees (1), one after the other. The hips are at `y` and `z`, and
 * the body bends over by `pitch` from there. Until a knee goes down its foot stays where it is. */
export function kneel(
  legs: Leg[],
  down: number,
  y: number,
  z: number,
  pitch: number,
  ground: number,
  floor: (x: number, z: number) => number
) {
  const half = strideLength / 2;
  for (const [i, leg] of legs.entries()) {
    const x = leg.position.x,
      k = i ? smooth(0.1, 0.8, down) : smooth(0.35, 1, down);
    // Standing: thigh, shin and foot, each as it is turned in the world.
    const vertical = Math.max(0.05, y - heel - floor(x, 0) - landing(leg, floor(x, 0))),
      length = Math.hypot(vertical, z),
      swing = Math.atan2(z, vertical),
      bend = Math.acos(Math.min(1, length / strideLength)),
      slope = Math.atan((floor(x, 0.139) - floor(x, -0.063)) / 0.202);
    // On the knees the shins lie along the ground behind them, with the toes out.
    const knee = z + half * sin(KNEES.thigh),
      rise = ground - floor(x, knee - half) - 0.035,
      shin = Math.acos(Math.max(-0.5, Math.min(0.5, rise / half)));
    links(leg, Math.max(strideLength, length * (1 - k)));
    const thigh = mix(swing - bend, -KNEES.thigh, k),
      foot = mix(-slope, shin + 0.85, k);
    let calf = mix(swing + bend, shin, k);
    // The foot tips over its toes on the way: fold the knee far enough for them to clear the ground.
    const sunk = (angle: number) => {
      const up = y - half * (cos(thigh) + cos(angle)),
        ahead = z - half * (sin(thigh) + sin(angle));
      const low = (along: number, sole: number) =>
        floor(x, ahead + along * cos(foot) - sole * sin(foot)) - (up - along * sin(foot) - sole * cos(foot));
      return (
        Math.max(low(0.225, 0.07), low(0.139, heel), low(-0.063, heel)) * smooth(0, 0.1, k) * (1 - smooth(0.9, 1, k)) >
        0.004
      );
    };
    if (sunk(calf)) {
      let most = Math.max(calf, shin) + 0.5;
      for (let n = 0; n < 9; n++) {
        const middle = (calf + most) / 2;
        if (sunk(middle)) calf = middle;
        else most = middle;
      }
      calf = most;
    }
    leg.rotation.set(thigh - pitch, 0, (i ? 0.1 : -0.1) * k);
    leg.knee.rotation.x = calf - thigh;
    leg.ankle.rotation.set(foot - calf, 0, 0);
  }
}
/** Somebody who sits on the ground with their legs out: how high the hips are, how thighs, shins and
 * feet lie, and where the feet are while they get down. */
const SITS = { hip: 0.152, thigh: -1.819, shin: -1.283, foot: -0.823, feet: 0.34 };
/** From both feet (0) down to sitting on the ground (1): a step ahead with each foot, back down between
 * the hands, and the legs out. The feet start at `from`. Returns where the body is, and how it leans. */
export function settle(legs: Leg[], down: number, floor: Floor, from: number[], high: number) {
  const half = strideLength / 2,
    ease = (a: number, b: number) => smooth(a, b, down),
    lean = 0.66 * ease(0.02, 0.45) * (1 - ease(0.5, 0.97)),
    z = 0.17 * ease(0, 0.36) * (1 - ease(0.36, 0.8)),
    ground = Math.max(...[-0.12, 0.12].flatMap((x) => [-0.1, 0.06].map((d) => floor(x, d)))),
    // Where the heel is that lies on the ground, and by how much it sticks out behind the ankle.
    far = -half * (sin(SITS.thigh) + sin(SITS.shin)),
    rest = SITS.hip - half * (cos(SITS.thigh) + cos(SITS.shin)),
    back = (rest - heel * cos(SITS.foot)) / -sin(SITS.foot);
  const feet = legs.map((leg, i) => {
    const x = leg.position.x,
      near = i ? ease(0, 0.28) : ease(0.18, 0.46),
      out = i ? ease(0.66, 0.92) : ease(0.74, 1),
      ahead = mix(mix(from[i], SITS.feet, near), far, out),
      { up, along, across } = tread(floor, x, ahead),
      slope = Math.atan(along),
      foot = mix(-slope, SITS.foot, out),
      under = Math.max(...[-0.05, 0.05].flatMap((d) => [-0.12, -0.04].map((b) => floor(x + d, ahead + b)))),
      lift = 0.28 * near * (1 - near) + 0.16 * out * (1 - out);
    const flat = up + heel * Math.hypot(1, across, along),
      tipped = under + heel * cos(foot) - back * sin(foot);
    return {
      ahead,
      foot,
      out,
      y: mix(flat, tipped, smooth(0, 0.4, out)) + lift,
      tilt: across * cos(slope) * (1 - out),
    };
  });
  // Neither leg can be longer than it is.
  const y = Math.min(
    mix(high, ground + SITS.hip, ease(0.06, 0.8)),
    ...feet.map((f) => f.y + Math.sqrt(Math.max(0, strideLength ** 2 - (f.ahead - z) ** 2)))
  );
  for (const [i, leg] of legs.entries()) {
    const f = feet[i],
      length = Math.hypot(y - f.y, z - f.ahead),
      swing = Math.atan2(z - f.ahead, y - f.y),
      bend = Math.acos(Math.min(1, length / strideLength));
    links(leg, Math.max(strideLength, length));
    leg.rotation.set(swing - bend - lean, 0, (i ? 0.119 : -0.119) * f.out, 'ZXY');
    leg.knee.rotation.x = 2 * bend;
    leg.ankle.rotation.set(f.foot - swing - bend, 0, Math.atan(f.tilt));
  }
  return { y: y - hip * cos(lean), z: z - hip * sin(lean), lean };
}
export function seated(legs: Leg[], seat: boolean) {
  for (const [i, leg] of legs.entries()) {
    links(leg, strideLength);
    leg.rotation.set(seat ? -1.331 : -1.819, 0, i ? 0.119 : -0.119);
    leg.knee.rotation.x = seat ? 1.215 : 0.536;
    leg.ankle.rotation.set(seat ? 0.116 : 0.46, 0, 0);
  }
}
