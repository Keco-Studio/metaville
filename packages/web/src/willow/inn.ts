import { reach, take } from '../three/grip';
import { Sculpt } from '../three/sculpt';
import { hip, lips, eyeLine } from '../three/anatomy';
import { step, seated } from '../three/limbs';
import { blink } from '../three/visage';
import * as T from 'three';
import { Art, contact, gold, group, linen, mat, pi, split, timber, wood, type Vec } from '../three/art';
import { bedstead, innQuilt, cushion, spindle } from '../three/bedding';
import { rug } from '../three/textiles';
import { flames } from '../three/embers';
import { casement, hooks, wallpaper } from '../three/interior';
import { hearthStone } from '../three/hearth';
import { mug, plate } from '../three/furnishings';
import { posy } from '../three/keepsakes';
import { sites, smooth } from '../../../shared/src/willow/landmarks';
import { cast, type Resident } from '../../../shared/src/willow/village';
import type { VillageSet } from './set';
import type { Actors } from './people';

const width = 6.08,
  depth = 4.34,
  up = 2.686;
const stairsX = 2.396,
  foot = -1.269,
  landing = 1.026;
const roomFloor = 0.103,
  tuck = 4.587;
const handhold = new T.Vector3(),
  openPalm = new T.Vector3();
const bedX = (i: number) => -2.496 + i * 0.949;
const beds = ['#535e4b', '#3e4c57', '#8d4531', '#564241', '#91683d'];
const resting = (i: number): Vec =>
  i < 3 ? [-1.545, -0.24 + i * 0.934, -pi / 2] : [-0.745 + (i - 3) * 1.048, -1.604, 0];

function boards(a: Art, y: number, left: number, right: number, back: number, front: number) {
  const n = Math.ceil((front - back) / 0.34);
  for (let j = 0; j < n; j++) {
    const z = back + ((front - back) * (j + 0.5)) / n;
    a.plank(
      ['#895c40', '#a07452', '#956441', '#a4734c'][j % 4],
      (left + right) * 0.5,
      y - 0.046,
      z,
      right - left,
      0.088,
      (front - back) / n - 0.007
    );
  }
}

function taproom(a: Art) {
  a.surface('stone', '#b29668', 0, -0.036, 2.374, 1.82, 0.084, 0.449);
  rug(a, 0.027, 0.294, 1.861, 2.628, '#b74228');
  // A long counter on the left. Leave the whole passage beside the stairs free.
  a.plank('#225964', -2.52, 0.444, 0.743, 0.697, 0.919, 2.465);
  a.plank(split, -2.521, 0.918, 0.743, 0.844, 0.117, 2.508);
  a.surface('canvas', '#337575', -2.52, 0.982, 0.743, 0.448, 0.015, 2.504);
  for (const s of [-1, 1]) a.box(linen, -2.519 + 0.162 * s, 0.998, 0.745, 0.027, 0.017, 2.504);
  for (const s of [-1, 1]) {
    const z = 0.743 + s * 1.224;
    a.plank(timber, -2.52, 0.437, z, 0.673, 0.751, 0.05);
    a.plank('#1a484b', -2.52, 0.446, z + 0.038 * s, 0.553, 0.63, 0.047);
    a.plank('#287170', -2.52, 0.452, z + 0.064 * s, 0.469, 0.536, 0.035);
    a.box(gold, -2.52, 0.454, z + 0.088 * s, 0.187, 0.187, 0.013, [0, 0, pi / 4]);
    for (const v of [-1, 1]) a.orb(gold, -2.52, 0.454 + v * 0.185, z + 0.088 * s, 0.046, 0.042, 0.023);
  }
  for (let j = 0; j < 4; j++) {
    const z = -0.388 + j * 0.766;
    a.plank(timber, -2.167, 0.43, z, 0.071, 0.852, 0.082);
    a.orb(gold, -2.131, 0.73, z, 0.054);
  }
  a.plank(timber, -2.174, 0.142, 0.743, 0.084, 0.141, 2.456);
  for (let j = 0; j < 5; j++) {
    const [x, z] = resting(j);
    for (const u of [-1, 1]) for (const v of [-1, 1]) spindle(a, x + 0.163 * u, 0, 0.432, z + 0.163 * v, 0.056, wood);
    a.plank(timber, x, 0.442, z, 0.549, 0.106, 0.49);
    cushion(a, x, 0.51, z, 0.514, 0.112, 0.474, j % 2 ? '#306662' : '#b74329', '#e7b46a');
    if (j < 3) {
      plate(a, -2.338, 0.986, z, 0.893);
    }
  }
  for (const k of [-1, 1]) posy(a, -2.688, 0.992, 0.744 + k * 1.121, 0.915, '#b65432', k > 0 ? '#ffbd41' : '#ed4754');
  // The stack bends into the rear wall behind the first two headboards.
  const fire = new Art();
  hearthStone(fire, false);
  fire.surface('stone', '#8d5037', 0, 2.371, -0.458, 0.616, 0.37, 0.563);
  fire.surface('stone', '#b26544', 0, 2.584, -0.593, 0.663, 0.201, 0.264);
  return fire;
}
function stair(a: Art) {
  const n = 12,
    step = (landing - foot) / n;
  for (let i = 0; i < n; i++) {
    const y = ((i + 1) * up) / n,
      z = foot + step * (i + 0.5);
    a.plank('#603e2a', stairsX, y - 0.137, z, 1.06, 0.208, step + 0.007);
    a.plank('#936641', stairsX, y - 0.039, z, 1.089, 0.078, step + 0.021);
    if (!(i % 2)) for (const s of [-1, 1]) spindle(a, stairsX + 0.493 * s, y - 0.031, y + 0.654, z, 0.051, timber);
  }
  for (const s of [-1, 1]) {
    const x = stairsX + 0.493 * s;
    a.beam(timber, [x, 0.052, foot], [x, up - 0.057, landing], 0.133);
    a.beam(wood, [x, 0.788, foot], [x, up + 0.62, landing], 0.103);
    for (const [h, z] of [
      [0.824, foot],
      [up + 0.676, landing],
    ]) {
      a.plank(wood, x, h - 0.393, z, 0.114, 0.815, 0.136);
      a.ring('#966136', x, h + 0.023, z, 0.082, 0.031, 16);
      a.cyl(gold, x, h + 0.071, z, 0.042, 0.093, 0.084, 4, pi * 0.25);
    }
  }
  for (const x of [1.884, 2.958]) {
    a.plank(timber, x, up / 2, 1.994, 0.144, up, 0.141);
    a.beam(wood, [x, up - 0.651, 1.985], [x, up - 0.159, 1.398], 0.109);
    a.plank(split, x, 0.249, 1.99, 0.189, 0.498, 0.181);
  }
  boards(a, up, 1.789, width / 2, landing, depth / 2);
  a.plank(timber, stairsX, up - 0.121, depth / 2, 1.229, 0.237, 0.133);
}

function guestroom(g: T.Group) {
  const deck = group(g, 0, up),
    a = new Art();
  boards(a, 0, -width / 2, 1.789, -depth / 2, depth / 2);
  a.plank(timber, -0.627, -0.119, depth / 2, 4.848, 0.237, 0.119);
  rug(a, -0.653, 1.32, 4.101, 0.643, '#4b544a');
  for (let i = 0; i < 7; i++) spindle(a, 1.77, 0, 0.625, foot + i * 0.337, 0.046, wood);
  a.plank(timber, 1.77, 0.624, -0.274, 0.081, 0.102, 2.201);
  a.mesh(deck);
  const covers = cast.map((_, i) => {
    const bed = group(deck, bedX(i), 0, -0.744);
    bed.scale.set(0.8, 0.909, 1.047);
    bedstead(a, 2.219);
    a.mesh(bed);
    contact(bed, 0, 0.019, 0, 1.473, 2.954, 0.431);
    return innQuilt(bed, beds[i]);
  });
  return { deck, covers };
}

/** Entering the inn is still a single simulation order. The two floors,
 * guest routes and beds are a view of that order and never touch a save. */
export class WillowInn {
  readonly root: T.Group;
  private shell: T.Group;
  private trees: T.Mesh[];
  private sides: T.Group[] = [];
  private upper: T.Group[] = [];
  private tea: T.Group[];
  private guest: ReturnType<typeof guestroom>;

  floor: boolean | null = null;
  motion = new Map<Resident, string>();
  private arrivals: { path: Vec[]; len: number }[] = [];
  private seats: Vec[][] = [];
  upstairs = false;
  get open() {
    return this.root.visible;
  }
  constructor(
    set: VillageSet,
    private actors: Actors
  ) {
    this.trees = set.byInn;
    this.tea = actors.actors.map(({ body }, j) => {
      const drink = group(body),
        clay = new Sculpt();
      mug(clay, 0, -0.091, 0, beds[j]);
      clay.mesh(drink);
      drink.scale.setScalar(0.769);
      drink.visible = false;
      return drink;
    });
    const shell = (this.shell = set.spots.get('inn')!);
    const g = (this.root = group(
      set.root,
      shell.position.x,
      shell.position.y + roomFloor,
      shell.position.z,
      shell.rotation.y
    ));
    g.userData.place = 'inn';
    const base = new Art();
    base.surface('stone', '#996c49', 0, -0.128, 0, width + 0.075, 0.165, depth + 0.06);
    boards(base, 0, -width * 0.5, width * 0.5, -depth * 0.5, depth * 0.5);
    base.mesh(g);
    const lounge = group(g);
    const fire = taproom(base);
    base.mesh(lounge);
    const hearth = group(lounge, -2.093, 0, -1.413);
    fire.mesh(hearth);
    const burn = flames(group(hearth, 0, 0.81, 0.446), 7, 0.721, 0.093);
    stair(base);
    base.mesh(g);
    this.guest = guestroom(g);
    const lamps: { tap: T.Group[]; bed: T.Group[] } = { tap: [], bed: [] };
    for (let i = 0; i < 4; i++) {
      const turn = (i * pi) / 2,
        w = i % 2 ? depth : width;
      const point = group(
        g,
        (Math.sin(turn) * (i % 2 ? width : depth)) / 2,
        0,
        (Math.cos(turn) * (i % 2 ? width : depth)) / 2,
        turn
      );
      const side = group(point),
        high = group(side, 0, up);
      this.sides.push(side);
      this.upper.push(high);
      for (const j of [-1, 1]) {
        const span = w * 0.5 - (!i ? 0.698 : 0),
          x = j * (w - span) * 0.5;
        base.plank(timber, x, 0.106, 0, span, 0.231, 0.167);
        base.plank(split, x, 0.204, 0, span, 0.051, 0.203);
      }
      base.mesh(point);
      for (const [panel, h] of [
        [side, up],
        [high, 2.106],
      ] as const) {
        base.box('#ffdea6', 0, h * 0.5, 0, w, h, 0.119);
        wallpaper(base, 0, 0, w, h, panel === high ? '#505744' : '#916b45', panel === high ? 0 : 1);
        base.plank(split, 0, 0.354, -0.087, w, 0.056, 0.064);
        base.plank(timber, 0, h, 0, w + 0.111, 0.126, 0.189);
        base.plank(wood, 0, 0.166, 0, w, 0.266, 0.189);
        for (const k of [-1, 0, 1]) base.plank(wood, k * w * 0.5, h / 2, 0, 0.136, h, 0.151);
        if (i === 2 || i === 0) {
          for (const j of [-1, 1]) {
            if (i === 2 && j === 1) {
              if (panel === high) {
                // The north face is reversed, so positive X is the hearth side.
                base.box('#895539', 2.09, h / 2, -0.099, 0.757, h, 0.114);
                for (let row = 0; row < 10; row++) {
                  const y = (h * (row + 0.5)) / 10;
                  for (const s of [-1, 1])
                    base.surface(
                      'stone',
                      (row + (s + 1) / 2) % 3 ? '#bc754f' : '#a85b3d',
                      2.09 + s * 0.182,
                      y,
                      -0.157,
                      0.353,
                      h / 10 - 0.018,
                      0.037
                    );
                }
              }
            } else casement(base, w * 0.33 * j, panel === high ? 0.994 : 1.524, '#337275');
          }
          if (i === 2 && panel === side) hooks(base, 'inn', 0, 1.815);
          if (i === 2) {
            base.plank(timber, 0, h - 0.428, -0.173, 0.064, 0.079, 0.306);
            (panel === high ? lamps.bed : lamps.tap).push(group(panel, 0, h - 0.646, -0.276));
            set.lamp(panel, base, 0, h - 0.646, -0.276, 0.754);
          }
          if (i === 0 && panel === high) {
            // Double doors onto the balcony match the blue-green exterior.
            base.plank(timber, 0, 1.018, -0.079, 1.307, 2.051, 0.069);
            for (const j of [-1, 1]) {
              base.plank('#2b6968', j * 0.291, 1.013, -0.126, 0.564, 2.005, 0.074);
              base.plank('#205551', j * 0.296, 0.441, -0.175, 0.416, 0.54, 0.062);
              for (let k = 0; k < 3; k++)
                base.surface(
                  'glass',
                  k ? '#82b9c1' : '#4c8694',
                  j * 0.294,
                  0.993 + k * 0.359,
                  -0.184,
                  0.395,
                  0.299,
                  0.037
                );
              base.orb(gold, j * 0.073, 0.936, -0.216, 0.078);
            }
          } else if (i === 0) {
            base.plank('#853a25', 0, 1.018, -0.117, 1.273, 2.075, 0.086);
            for (const j of [-1, 1]) {
              base.plank(timber, 0.641 * j, 1.061, -0.136, 0.101, 2.192, 0.18);
              for (const k of [-1, 1]) {
                base.plank('#703220', 0.261 * j, 1.05 + 0.484 * k, -0.176, 0.462, 0.851, 0.027);
                base.plank('#92452a', 0.261 * j, 1.051 + 0.484 * k, -0.193, 0.373, 0.759, 0.023);
              }
            }
            base.plank(timber, 0, 2.169, -0.138, 1.506, 0.128, 0.215);
            base.box('#503126', -0.456, 0.928, -0.201, 0.092, 0.24, 0.056);
            base.orb(gold, -0.453, 0.976, -0.266, 0.108);
            base.orb('#331f17', -0.454, 0.889, -0.227, 0.041);
          }
        } else {
          if (panel === high) casement(base, 0, 0.994, '#38697b');
          else for (const j of [-1, 1]) casement(base, j * w * 0.217, 1.548, '#38697b');
          if (i === 3) {
            const hook = panel === high ? 1.14 : 0;
            base.plank(timber, hook, h - 0.433, -0.176, 0.071, 0.078, 0.318);
            (panel === high ? lamps.bed : lamps.tap).push(group(panel, hook, h - 0.659, -0.278));
            set.lamp(panel, base, hook, h - 0.659, -0.278, 0.72);
          }
        }
        base.mesh(panel, mat, false);
      }
    }
    const fittings = set.porch.map((light, i) => ({
      light,
      street: light.position.clone(),
      lower: lamps.tap[i],
      upper: lamps.bed[i],
    }));
    set.animate.push((t, night) => {
      for (const { light, street, lower, upper } of fittings) {
        if (!this.open) light.position.copy(street);
        else {
          const fitting = this.upstairs ? upper : lower;
          fitting.getWorldPosition(light.position);
          // The room still receives light from a cut-away wall. Don't
          // leave a free-floating haze at a hidden bracket.
          light.userData.concealed = false;
          fitting.traverseAncestors((o) => {
            if (!o.visible) light.userData.concealed = true;
          });
          light.intensity = (this.upstairs ? 2.189 : 3.154) * night + 0.418;
        }
      }
      if (this.root.visible) burn(t, 0.423);
    });
    this.root.visible = false;
    // Guests come in from the very spot on the doorstep where they stood outside.
    g.updateWorldMatrix(true, false);
    const { goal } = sites.inn,
      sill = g.worldToLocal(new T.Vector3(goal.x, 0, goal.z)),
      doorstep: Vec = [sill.x, 0, sill.z];
    for (let i = 0; i < 5; i++) {
      const path: Vec[] = [
        doorstep,
        [0.149, 0, 2.897],
        [0.149, 0, 0.991],
        [1.227, 0, 0.677],
        [1.227, 0, -1.748],
        [stairsX, 0, -1.748],
        [stairsX, 0, foot],
        [stairsX, up, landing],
        [stairsX, up, 1.542],
        [bedX(i), up, 1.542],
        [bedX(i), up, 0.776],
      ];
      this.arrivals.push({ path, len: pathLength(path) });
      // Approach both wall seats from the rug rather than crossing
      // another guest's stool on the way to the one by the fire.
      const [x, z] = resting(i);
      const approach: Vec[] =
        i < 3
          ? [[0.149, 0, z]]
          : [
              [0.149, 0, -0.293],
              [x, 0, -0.653],
            ];
      this.seats.push([doorstep, [0.149, 0, 2.897], ...approach, [x, 0, z]]);
    }
  }
  // Kept separate so the camera can follow a guest while the rest
  // of the village still sees a complete, roofed inn.
  update(yaw: number, focus: Resident | null, inspect: boolean, still: boolean) {
    const actor = focus && this.actors.actors[focus.id];
    const open = inspect || !!actor?.inside;
    this.motion.clear();
    // The cutaway includes foreground trees. Keep the far bank full,
    // lowering only crowns that would hide the room as the view turns.
    if (open || this.open) {
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw);
      for (const tree of this.trees) {
        const x = tree.position.x - this.root.position.x,
          z = tree.position.z - this.root.position.z;
        const front = smooth(0.42, 2.29, x * sin + z * cos);
        const across = smooth(6.2, 2.76, Math.abs(x * cos - z * sin));
        tree.scale.setScalar(open ? 1 - 0.78 * front * across : 1);
      }
    }
    for (const drink of this.tea) drink.visible = false;
    this.root.visible = open;
    this.shell.visible = !open;
    if (!open) {
      this.upstairs = false;
      return;
    }
    const visitors = this.actors.guests;
    const upstairs = (c: Resident) => this.actors.actors[c.id].overnight;
    const elapsed = (c: Resident) =>
      still ? Infinity : Math.max(0, this.actors.now - this.actors.actors[c.id].arrival) * 4.7;
    // Line up with the staggered wake-up of the five villagers. With a
    // time skip the shortened exit starts at the remaining distance.
    const leaving = (c: Resident) =>
      still
        ? Infinity
        : 4.7 *
          (c.asleep ? this.actors.untilDawn + 0.23 + 0.632 * c.id : c.order?.site === 'sleep' ? Infinity : c.rest);
    const onDeck = (c: Resident) => upstairs(c) && Math.min(elapsed(c), leaving(c)) > 9.05;
    const following = actor?.inside ? focus : null;
    this.upstairs = following ? onDeck(following) : (this.floor ?? visitors.some(onDeck));

    this.guest.deck.visible = this.upstairs;
    for (let i = 0; i < 4; i++) {
      const dot = Math.cos((i * pi) / 2 + this.root.rotation.y - yaw);
      this.sides[i].visible = dot < -0.092;
      this.upper[i].visible = this.upstairs;
    }
    for (const cover of this.guest.covers) cover(0);
    for (const c of visitors) {
      const { g, body, sh, face, tunic, hat, arms, legs, cargo } = this.actors.actors[c.id];
      g.visible = true;
      sh.visible = false;
      for (const held of cargo.values()) held.visible = false;
      const place = (x: number, y: number, z: number, angle: number) => {
        this.root.localToWorld(g.position.set(x, y, z));
        g.rotation.y = this.root.rotation.y + angle;
      };
      const time = elapsed(c),
        climb = upstairs(c);
      const walk = (points: Vec[], d: number, out = false) => {
        const { x, y, z, yaw } = along(points, d),
          from = g.rotation.y;
        place(x, y, z, yaw + (out ? pi : 0));
        // Turn in from the trail over the first step, rather than at once.
        if (!out && d < 0.9) {
          const turn = g.rotation.y - from;
          g.rotation.y = from + Math.atan2(Math.sin(turn), Math.cos(turn)) * smooth(0, 0.9, d);
        }
        const phase = d * 5.08 * (out ? -1 : 1);
        body.position.y = -0.046 * Math.sin(phase) ** 2;
        step(legs, phase, body, 6.51);
        for (const [i, arm] of arms.entries()) arm.rotation.x = (i ? 1 : -1) * Math.sin(phase) * 0.348;
        // People are a little smaller under a roof. Change size over the first step.
        g.scale.setScalar(1 - 0.076 * smooth(0, 0.9, d));
      };
      if (climb) {
        const { path, len } = this.arrivals[c.id];
        const out = leaving(c),
          d = Math.min(time, out);
        if (d < len + tuck) this.motion.set(c, out < time ? 'Heading downstairs' : 'Going to bed');
        if (d < len) {
          walk(path, d, out < time);
          // When looking at the ground floor, guests disappear through
          // the opening instead of walking in mid-air above the tables.
          if (!this.upstairs && d > 10.779) g.visible = false;
        } else if (this.upstairs) {
          const cover = this.guest.covers[c.id];
          const phase = (d - len) / tuck;
          const settle = smooth(0, 0.734, phase);
          const turn = smooth(0.169, 0.406, settle);
          const tilt = smooth(0.336, 0.948, settle);
          const breath = still ? 0 : Math.sin(this.actors.now * 1.645 + c.id * 1.51);
          const drawn = smooth(0.654, 1, phase);
          cover(smooth(0.056, 0.207, phase), drawn, breath);
          place(bedX(c.id), up + 0.433 * turn, 0.776 - 1.52 * settle, pi * smooth(0.27, 0.148, settle));
          g.scale.setScalar(0.924 - 0.065 * settle);
          hat.visible = settle < 0.169;
          // Fold at the hip and then recline around that pivot. Keep the
          // pelvis on the mattress while boots come up under the sheet.
          const reachForEdge = smooth(0, 0.087, phase) * (1 - smooth(0.178, 0.251, phase));
          const angle = pi * 0.5 * tilt - 1.077 * reachForEdge;
          body.rotation.set(-angle, 0, 0);
          body.position.set(
            0,
            (1 - turn) * hip * (1 - Math.cos(angle)) +
              turn * (0.129 + 0.152 * tilt - hip * Math.cos(angle)) +
              0.008 * breath * tilt,
            hip * Math.sin(angle) + (eyeLine - hip - 0.778) * tilt
          );
          for (const [j, leg] of legs.entries()) {
            const bend = Math.sin(tilt * pi);
            leg.rotation.x = -1.261 * turn * (1 - tilt) - 0.518 * bend - 1.077 * reachForEdge;
            leg.rotation.z = (j ? 1 : -1) * turn * 0.095;
            leg.knee.rotation.x = 1.126 * turn * (1 - tilt) + 0.838 * bend;
            leg.ankle.rotation.x = 0.117 * turn + 0.358 * tilt;
            leg.visible = drawn < 0.917;
          }
          tunic.visible = true;
          tunic.scale.z = 1 - 0.223 * tilt;
          for (const [j, arm] of arms.entries()) {
            arm.rotation.x = -0.57 * turn * (1 - tilt) + 0.106 * tilt;
            arm.rotation.z = (j ? 1 : -1) * 0.106 * (1 - tilt);
            arm.visible = true;
          }
          // The right hand moves the lower corner out of the way. As
          // the shoulders reach the pillow the other hand draws the
          // top hem across. Let the wrists return to rest on release.
          const pull = smooth(0.529, 0.674, phase) * (1 - smooth(0.854, 0.972, phase));
          const grip = Math.max(pull, smooth(0.038, 0.089, phase) * (1 - smooth(0.153, 0.201, phase)));
          if (grip > 0) {
            const arm = arms[pull ? 0 : 1];
            body.worldToLocal(cover.seam(!!pull, handhold));
            body.worldToLocal(arm.palm.getWorldPosition(openPalm));
            handhold.z += 0.024;
            openPalm.lerp(handhold, grip);
            reach(arm, openPalm.x, openPalm.y, openPalm.z);
          }
          face.model.rotation.set(
            0.064 + 0.216 * turn * (1 - tilt),
            (0.109 + 0.115 * Math.sin(c.id * 3.72)) * (c.id % 2 ? -1 : 1),
            0.039 * tilt
          );
          face.model.rest(tilt);
          blink(face.eyes, 1 - 0.921 * smooth(0.677, 0.942, tilt));
        } else g.visible = false;
      } else {
        const [x, z, angle] = resting(c.id);
        const path = this.seats[c.id];
        const left = c.order?.site === 'inn' ? c.left : 0;
        const exit = still ? Infinity : left * 4.7;
        const distance = Math.min(time, exit);
        if (distance < pathLength(path)) {
          this.motion.set(c, exit < time ? 'Leaving the inn' : 'Finding a seat');
          walk(path, distance, exit < time);
        } else {
          place(x, 0.055, z, angle);
          g.scale.setScalar(0.898);
          body.position.y = 0.661 - hip;
          hat.visible = false;
          seated(legs, true);
          const t = this.actors.now + c.id * 2.447;
          const sip = still ? 0 : smooth(0.03, 0.967, Math.sin(t * 1.944));
          const mug = this.tea[c.id];
          mug.visible = true;
          mug.position.set(0.008, 1.18 + (lips - 1.227) * sip, 0.384 - 0.171 * sip);
          mug.rotation.x = -0.419 * sip;
          take(arms[1], mug, 0.144, 0.011, 0, 'y');
          reach(arms[0], -0.083, mug.position.y - 0.025, mug.position.z - 0.012);
          blink(face.eyes, sip > 0.916 || (!still && t % 4.31 < 0.164) ? 0.08 : 1);
          face.model.rotation.set(
            0.084 - 0.051 * sip,
            (still ? 0 : 0.218 * Math.cos(t * 1.231)) * (1 - sip),
            0.061 * Math.sin(c.id * 4.7)
          );
        }
      }
    }
  }
}

function pathLength(path: Vec[]) {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    const [x, y, z] = path[i],
      p = path[i - 1];
    len += Math.hypot(x - p[0], y - p[1], z - p[2]);
  }
  return len;
}

function along(path: Vec[], distance: number) {
  for (let i = 1; i < path.length; i++) {
    const [x, y, z] = path[i - 1],
      next = path[i];
    const dx = next[0] - x,
      dy = next[1] - y,
      dz = next[2] - z;
    const len = Math.hypot(dx, dy, dz);
    if (distance <= len) {
      const f = len ? distance / len : 0;
      return { x: x + f * dx, y: y + f * dy, z: z + f * dz, yaw: Math.atan2(dx, dz) };
    }
    distance -= len;
  }
  const [x, y, z] = path.at(-1)!;
  return { x, y, z, yaw: 0 };
}
