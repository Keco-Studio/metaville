import { bindings, watercolour, sampler, geranium } from './keepsakes';
import { anvil, hearthStone, pot } from './hearth';
import { lantern } from './exterior';
import { interior, wallpaper } from './interior';
import { brickOven, millstone, hopper } from './stations';
import { bedstead, quilt, cushion, spindle } from './bedding';
import { dye, inlaidRail, rug } from './textiles';
import { cabinet, dining, tools, longcase } from './furnishings';
import * as T from 'three';
import { Art, contact, dark, glow, gold, group, mat, pi, release, seeded, split, timber, tint, wood } from './art';
import { barrel } from './props';
import { fill, good, type Rack, type Stock } from './goods';
import { SLAB, TRIVET, UP, STEP_COUNT, type Plan, type Piece, type Stop } from './plan';
import { stroke } from './sculpt';
import { Hearth, type Stage } from './stage';

function oven(g: T.Group) {
  brickOven(g);
  return new Hearth(g, 0, 1.043, 0.39, 'oven', 0.662);
}
function stove(g: T.Group, forge: boolean) {
  const a = new Art();
  hearthStone(a, forge);
  a.mesh(g);
  return new Hearth(g, 0, 0.881, 0.466, 'oven', 0.817);
}

export function inProgress(a: Art, item: string, part: number, x: number, y: number, z: number) {
  if (item === 'bread' || item === 'pie') {
    if (part === 2) good(a, item, x, y, z, 1.07);
    else {
      a.lump('#ffebb8', x, y + 0.085, z, 0.678, 0.193, 0.448, 0.116, 2);
      for (let j = 0; j < 10; j++)
        a.lump(
          '#fff6d7',
          x + Math.sin(j * 2) * 0.42,
          y + 0.014,
          z + Math.cos(j * 2) * 0.226,
          0.056,
          0.029,
          0.063,
          0,
          0
        );
    }
  } else if (item === 'tool') {
    a.box(part === 2 ? '#838998' : '#fe7a26', x, y + 0.057, z, 0.435, 0.109, 0.162);
    if (part === 2) a.plank(wood, x + 0.141, y + 0.113, z - 0.188, 0.064, 0.065, 0.628, 0.217);
  } else if (item === 'plank') {
    if (part < 2) {
      // Raw stock spans the two trestles. Keep the middle of the log
      // intact under the saw until the stacking phase.
      a.cyl('#935332', x, y + 0.165, z, 0.165, 0.157, 1.674, 9, [0, 0, pi / 2]);
      for (const side of [-1, 1]) {
        const dx = x + 0.84 * side;
        a.cyl(split, dx, y + 0.165, z, 0.136, 0.136, 0.02, 9, [0, 0, pi / 2]);
        a.cyl('#ac642d', dx + 0.015 * side, y + 0.165, z, 0.081, 0.081, 0.016, 9, [0, 0, pi / 2]);
        a.cyl('#edac5d', dx + 0.027 * side, y + 0.165, z, 0.057, 0.057, 0.012, 9, [0, 0, pi / 2]);
        a.box('#ba733d', x, y + 0.231, z + side * 0.143, 1.63, 0.041, 0.042);
      }
      if (part) a.plank(dark, x, y + 0.318, z, 0.046, 0.029, 0.161);
    } else for (let i = 0; i < 3; i++) a.box('#d88f4b', x, y + 0.035 + i * 0.075, z, 1.489, 0.071, 0.268, i * 0.045);
  } else if (item === 'meal' || item === 'stew' || item === 'medicine') {
    pot(a, x, y, z);
    a.ring(item === 'medicine' ? '#78a748' : '#d28828', x, y + 0.395, z, 0.326, 0.048, 10);
    for (let j = 0; j < 5; j++)
      a.lump(
        j % 2 ? '#9ab141' : '#ffe192',
        x + Math.sin(j * 2) * 0.227,
        y + 0.399,
        z + Math.cos(j * 2) * 0.193,
        0.081,
        0.086,
        0.102,
        j,
        0
      );
  } else good(a, item, x, y, z);
}
function floor(a: Art, p: Plan, r: () => number) {
  a.box('#86634e', 0, -0.127, 0, p.w + 0.213, 0.132, p.d + 0.239);
  const n = Math.ceil(p.d / 0.324),
    d = p.d / n;
  for (let k = 0; k < n; k++) {
    const z = p.back + d * (k + 0.5);
    let x = p.left;
    while (x < p.right - 0.01) {
      const w = Math.min(p.right - x, 2.696 + r() * 2.098);
      a.plank(
        tint(p.hut ? '#bf884d' : '#d29554', 0.86 + r() * 0.25),
        x + w / 2,
        -0.034,
        z,
        Math.max(0.006, w - 0.012),
        0.069,
        d - 0.008
      );
      x += w;
    }
  }
  a.box('#bca388', 0, -0.078, p.front + 0.281, 1.612, 0.128, 0.652);
  if (p.home || p.kind === 'healer') rug(a, 0, 0.059, 2.35, 1.69, dye(p));
  else {
    rug(a, 0, p.front - 0.629, 1.639, 0.865, dye(p));
    if (p.kind === 'inn') rug(a, p.left + 1.671, p.front - 1.447, 2.796, 2.247, '#a04232');
  }
}
function walls(g: T.Group, p: Plan, gears: T.Group[]) {
  const sides: T.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const yaw = (i * pi) / 2,
      w = i % 2 ? p.d : p.w,
      d = i % 2 ? p.w : p.d;
    const edge = group(g, (Math.sin(yaw) * d) / 2, 0, (Math.cos(yaw) * d) / 2, yaw);
    const base = new Art(),
      wall = new Art(),
      h = p.two ? 4.59 : 2.284;
    for (const s of [-1, 1]) {
      const l = w * 0.5 - (i === 0 ? 0.702 : 0);
      base.box('#8c5231', s * (w - l) * 0.5, 0.107, 0, l, 0.21, 0.187);
      base.box('#eaae61', s * (w - l) * 0.5, 0.219, 0, l, 0.064, 0.226);
      if (!i) base.plank(wood, s * 0.736, 0.318, 0, 0.148, 0.68, 0.204);
    }
    base.mesh(edge);
    const high = group(edge);
    sides.push(high);
    const door = i === 0;
    const spans = door ? 2 : 1;
    for (let k = 0; k < spans; k++) {
      const l = door ? w / 2 - 0.696 : w,
        x = door ? (k ? 1 : -1) * (w - l) * 0.5 : 0;
      wall.box(p.hut ? '#c9894d' : '#ffe4b6', x, h / 2, 0, l, h, 0.124);
      if (!p.hut) wallpaper(wall, x, 0, l, h, dye(p), p.seed);
      wall.plank(timber, x, h, 0, l + 0.11, 0.124, 0.198);
      const n = Math.max(1, Math.round(l / 2));
      for (let j = 0; j <= n; j++) wall.plank(wood, x + (j / n - 0.5) * l, h / 2, 0, 0.115, h, 0.19);
      for (let j = 0; j < n; j++)
        wall.beam(
          '#b57543',
          [x + (j / n - 0.5) * l, h - 0.564, 0],
          [x + (j / n - 0.5) * l + 0.397, h, 0],
          0.127,
          0.16
        );
    }
    if (p.two) {
      wall.box('#9a5a34', 0, UP - 0.06, 0, w, 0.124, 0.165);
    }
    interior(high, wall, p, i, w, gears);
    wall.mesh(high, mat, false);
  }
  return sides;
}

function gallery(a: Art, p: Plan) {
  const { x, top, bottom, edge } = p.stairs!;
  const { right: r, back: b, loftLeft: l } = p;
  const step = (bottom - top) / STEP_COUNT;
  for (let k = 0; k < STEP_COUNT; k++) {
    const z = bottom - (k + 0.5) * step,
      h = ((k + 1) * UP) / STEP_COUNT;
    a.box('#85462b', x, h - 0.154, z, 1.046, 0.224, step + 0.005);
    a.plank('#df9b54', x, h - 0.037, z + 0.018, 1.114, 0.079, step + 0.047);
    a.plank('#b16533', x, h - 0.102, z + 0.5 * step, 0.927, 0.043, 0.03);
    for (const j of [-1, 1]) a.ring('#854624', x + j * 0.341, h + 0.002, z + 0.04, 0.019, 0.011, 6);
    if (k % 2 === 0 || k === STEP_COUNT - 1) a.plank(timber, x + 0.484, h + 0.327, z, 0.083, 0.748, 0.091);
  }
  for (const u of [-1, 1]) {
    a.beam(wood, [x + 0.431 * u, 0, bottom], [x + 0.431 * u, UP - 0.19, top], 0.168, 0.162);
    a.beam(wood, [x + 0.503 * u, 0.917, bottom], [x + 0.503 * u, UP + 0.699, top], 0.089, 0.098);
  }
  for (let i = 0; i <= STEP_COUNT; i += 2) {
    const y = ((i + 0.5) * UP) / STEP_COUNT;
    spindle(a, x - 0.503, y - 0.027, y + 0.841, bottom - (i + 0.5) * step, 0.049, wood);
  }
  const boundary = x - 0.562;
  for (const [left, right, front] of [
    [l, boundary, edge],
    [boundary, r, top],
  ]) {
    const n = Math.ceil((front - b) / 0.32);
    for (let j = 0; j < n; j++) {
      a.plank(
        j % 2 ? '#c7864b' : '#d49c5b',
        (left + right) / 2,
        UP - 0.062,
        b + ((front - b) * (j + 0.5)) / n,
        right - left,
        0.126,
        (front - b) / n - 0.014
      );
    }
    a.box('#804d2e', (left + right) / 2, UP - 0.129, front, right - left + 0.079, 0.221, 0.127);
  }
  const n = Math.round((boundary - l) / 0.302);
  for (let i = 0; i <= n; i++) {
    const x0 = l + ((boundary - l) * i) / n;
    a.plank(wood, x0, UP + 0.327, edge, 0.069, 0.697, 0.078);
  }
  inlaidRail(a, (l + boundary) * 0.5, UP - 0.144, edge + 0.079, boundary - l, n);
  for (const cx of [l, boundary]) {
    a.plank(timber, cx, UP + 0.298, edge, 0.133, 0.849, 0.157);
    a.lump(gold, cx, UP + 0.813, edge, 0.117, 0.148, 0.121, 0, 1);
  }
  // Brackets at ceiling height, leaving clear headroom over the dining table.
  a.beam(timber, [l, UP - 0.177, b], [l, UP - 0.177, edge], 0.146, 0.138);
  a.beam(wood, [l, UP - 0.71, b], [l, UP - 0.198, b + 0.795], 0.131, 0.131);
  a.plank(split, (l + boundary) / 2, UP + 0.697, edge, boundary - l + 0.141, 0.102, 0.129);
  a.plank(wood, l, UP + 0.62, (b + edge) / 2, 0.079, 0.096, edge - b);
  for (let j = 0; j <= 6; j++) a.plank(timber, l, UP + 0.278, b + ((edge - b) * j) / 6, 0.08, 0.629, 0.079);
}

function table(a: Art, w: number, d: number, h = 0.91) {
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) spindle(a, side * (w / 2 - 0.119), 0, h * 0.892, end * (d / 2 - 0.114), 0.083, wood);
    a.plank(timber, 0, h - 0.192, side * (d / 2 - 0.114), w - 0.116, 0.171, 0.071);
  }
  const boards = Math.max(2, Math.round(d / 0.256));
  for (let j = 0; j < boards; j++)
    a.plank(j % 2 ? split : '#ca8446', 0, h - 0.068, ((j + 0.5) / boards - 0.5) * d, w, 0.135, d / boards - 0.005);
}
function bedColor(p: Plan, x: number) {
  return p.kind === 'healer' ? '#6cbbaf' : p.kind === 'inn' && x < 0 ? '#b34638' : dye(p);
}

/** The bed of coals under the pot, around the point the pot stands on. It
 * reaches out in front, where the camera sees past the belly of the pot.
 * Live coals are a little larger and cover the cold ones. */
const COALS = { w: 0.6, d: 0.53, z: 0.03 };
function coals(a: Art, y: number, z: number, live: boolean) {
  const { w, d } = COALS,
    r = seeded(4127);
  a.box(live ? '#a8320f' : '#37302d', 0, y + (live ? 0.006 : 0), z + COALS.z, w, 0.016, d);
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 6; j++) {
      const s = (0.066 + r() * 0.026) * (live ? 1.12 : 1);
      const x = ((i + 0.5 + (r() - 0.5) * 0.5) / 7 - 0.5) * (w - 0.05),
        v = ((j + 0.5 + (r() - 0.5) * 0.5) / 6 - 0.5) * (d - 0.05);
      const tone = live ? ['#f4691c', '#c93d0d', '#ffa03a', '#932a0c'][(i * 3 + j) % 4] : j % 2 ? '#4b4441' : '#2b2624';
      a.lump(tone, x, y + 0.014, z + COALS.z + v, s, s * 0.62, s, i * 2 + j, 0);
    }
}
/** A stone fire pan let into the inn's desk, with an iron stand for the pot.
 * The cloth ends at the stone. */
function firePan(a: Art, w: number, d: number) {
  const z = 0.295 - d / 2,
    mid = z + COALS.z,
    rim = 0.055;
  const x = (COALS.w + rim) / 2,
    v = (COALS.d + rim) / 2;
  coals(a, 0.914, z, false);
  for (const s of [-1, 1]) {
    a.surface('stone', s < 0 ? '#9a8a78' : '#a59480', s * x, 0.931, mid, rim, 0.062, COALS.d + 2 * rim);
    for (const u of [-1, 1])
      a.surface(
        'stone',
        u * s < 0 ? '#a08f7c' : '#94836f',
        u * COALS.w * 0.25,
        0.931,
        mid + s * v,
        COALS.w / 2 - 0.004,
        0.062,
        rim
      );
  }
  const iron = '#35373b',
    ring = 0.205,
    top = TRIVET - 0.013;
  stroke(
    a,
    iron,
    Array.from({ length: 17 }, (_, i) => [
      ring * Math.sin((i * pi) / 8),
      top,
      z + ring * Math.cos((i * pi) / 8),
      0.012,
    ]),
    7,
    1,
    [0, 1, 0]
  );
  for (let i = 0; i < 4; i++) {
    const s = Math.sin(pi / 4 + (i * pi) / 2),
      c = Math.cos(pi / 4 + (i * pi) / 2);
    a.beam(iron, [s * ring, top, z + c * ring], [s * 0.235, 0.918, z + c * 0.235], 0.022, 0.022);
    if (i < 2) a.beam(iron, [s * ring, top, z + c * ring], [-s * ring, top, z - c * ring], 0.018, 0.018);
  }
  const cloth = '#f2e2bb',
    edge = COALS.w / 2 + rim,
    side = w * 0.3285 - edge,
    front = mid + COALS.d / 2 + rim,
    end = d / 2 + 0.006;
  for (const s of [-1, 1]) a.box(cloth, s * (edge + side / 2), 0.93, 0, side, 0.036, 2 * end);
  a.box(cloth, 0, 0.93, (front + end) / 2, 2 * edge, 0.036, end - front);
}

function furniture(g: T.Group, p: Plan, f: Piece, r: () => number, racks: Rack[], covers: Map<string, T.Object3D>) {
  const a = new Art(),
    { kind: k, w, d } = f;
  switch (k) {
    case 'stairs':
    case 'plant':
      return;
    case 'bench':
    case 'desk':
    case 'table':
      table(a, w, d);
      if (k === 'table') {
        dining(a, p, w, d, r);
      } else if (k === 'bench') {
        for (const s of [-1, 1]) {
          a.box('#5d5f5e', w * 0.411 * s, 0.848, d * 0.516, 0.153, 0.28, 0.134);
          a.orb('#c68b4b', w * 0.411 * s, 0.731, d * 0.61, 0.117);
        }
      } else {
        if (p.kind === 'inn') firePan(a, w, d);
        else a.box(p.kind === 'healer' ? '#6c9691' : '#f2e2bb', 0, 0.93, 0, w * 0.657, 0.036, d + 0.012);
        tools(a, p.kind, w, d);
      }
      break;
    case 'chair': {
      for (const s of [-1, 1]) for (const u of [-1, 1]) spindle(a, u * 0.177, 0, 0.424, s * 0.177, 0.052, wood);
      const nice = p.pieces.includes(0) || p.kind === 'inn';
      a.plank(wood, 0, 0.421, 0, 0.54, 0.112, 0.527);
      if (nice) {
        cushion(a, 0, 0.491, 0, 0.467, 0.071, 0.459, dye(p), '#e9b26c');
        for (const side of [-1, 1]) a.plank(timber, side * 0.212, 0.77, -0.224, 0.089, 0.707, 0.082);
        a.plank(wood, 0, 1.042, -0.221, 0.573, 0.123, 0.074);
        for (const j of [-1, 1]) {
          a.beam(split, [j * 0.181, 0.556, -0.218], [-j * 0.181, 0.999, -0.218], 0.043, 0.03);
          a.box(gold, j * 0.207, 1.047, -0.172, 0.042, 0.043, 0.028);
        }
      }
      break;
    }
    case 'cot':
    case 'couch': {
      const long = k === 'couch' ? 2.61 : 2.219;
      bedstead(a, long);
      // The flat cover is its own mesh so a sleeper's draped quilt can replace it.
      const cover = new Art();
      quilt(cover, bedColor(p, f.x), long, k === 'couch');
      covers.set(`${f.x}/${f.z}`, cover.mesh(g));
      break;
    }
    case 'drawers':
    case 'chest':
      a.plank(wood, 0, 0.454, 0, w, 0.876, d);
      a.plank(split, 0, 0.923, 0, w + 0.08, 0.095, d + 0.078);
      for (let j = 0; j < 3; j++) {
        a.box('#ac6330', 0, 0.218 + j * 0.25, d / 2, w - 0.123, 0.219, 0.081);
        for (const s of [-1, 1]) a.orb(gold, 0.24 * w * s, 0.219 + j * 0.251, d / 2 + 0.069, 0.073);
      }
      break;
    case 'shelf':
    case 'books':
      if (k === 'shelf') cabinet(a, p, w, d);
      else for (const u of [-1, 1]) a.plank(timber, u * w * 0.481, 0.931, 0, 0.118, 1.91, d);
      for (let j = 0; j < 3; j++) {
        const h = 0.333 + j * 0.688;
        if (k === 'books') {
          bindings(a, 0, h, 0, w - 0.166);
          continue;
        }
        a.plank(split, 0, h, 0, w, 0.089, d);
        const places = Math.max(1, Math.floor((w - 0.168) / 0.556));
        racks.push({ x: f.x, y: h + 0.044, z: f.z, spacing: (w - 0.21) / places, places, scale: 0.863 });
      }
      break;
    case 'barrel':
      barrel(a, 0, 0, 0, 1.185);
      break;
    default:
      return;
  }
  a.mesh(g);
  contact(
    g,
    0,
    0.029,
    0,
    1.523 * (Math.abs(f.rotation) > 1 ? d : w),
    1.557 * (Math.abs(f.rotation) > 1 ? w : d),
    0.382
  );
}

export class Room {
  root: T.Group;
  private sides: T.Group[];
  private gears: T.Group[] = [];
  private lamp: Hearth;
  private sconce: Hearth;
  private flue?: Hearth;
  quern?: ReturnType<typeof millstone>;
  private feed?: ReturnType<typeof hopper>;
  private clock?: ReturnType<typeof longcase>;
  private racks: Rack[] = [];
  private goods?: T.Group;
  private jobs = new Map<string, { root: T.Group; key: string; heat?: T.Object3D }>();
  private blankets = new Map<string, { g: T.Group; cover?: T.Object3D }>();
  // Flat covers built into each cot and couch, keyed by the bed's x/z.
  private covers = new Map<string, T.Object3D>();
  private stockKey = '';
  shown = '';
  constructor(
    parent: T.Group,
    readonly p: Plan
  ) {
    const g = (this.root = group(parent, 0, SLAB)),
      a = new Art(),
      r = seeded(38167 + p.seed * 5781);
    this.sides = walls(g, p, this.gears);
    // A broad, dim ceiling bounce, plus a visible lamp carried by the
    // wall (or the loft rail). No additive halo over the cook's head.
    this.lamp = new Hearth(g, 0.041, p.two ? 3.57 : 3.146, p.two ? 1.476 : 0.329, 'room', p.scale);
    const rack = p.fittings.find((f) => f.kind === 'shelf');
    const support = p.two ? this.sides[2] : rack ? g : this.sides[2];
    const framed = p.home && p.pieces.includes(3);
    const x = p.two ? (framed ? -0.777 : 0) : rack ? rack.x + rack.w / 2 - 0.065 : -1.043;
    const z = p.two ? -0.289 : rack ? rack.z + 0.514 : -0.259;
    const h = p.two ? UP + 1.476 : rack ? 1.627 : 1.61;
    const mount = new Art();
    mount.plank(
      timber,
      x,
      h + 0.247,
      z + (support === g ? -0.192 : 0.123),
      0.082,
      0.082,
      support === g ? 0.474 : 0.368
    );
    this.sconce = lantern(support, mount, x, h, z, 0.664);
    mount.mesh(support, mat, false);
    floor(a, p, r);
    if (p.stairs) gallery(a, p);
    for (const f of p.fittings) {
      const piece = group(g, f.x, f.y, f.z, f.rotation);
      if (f.kind === 'grindstone') {
        piece.scale.setScalar(1.178);
        this.quern = millstone(piece, [pi + 0.191, pi - 0.513]);
        this.feed = hopper(piece);
      } else if (f.kind === 'clock') this.clock = longcase(piece, f.w, f.d);
      else if (f.kind === 'oven') this.flue = oven(piece);
      else if (f.kind === 'stove' || f.kind === 'kiln') this.flue = stove(piece, f.kind === 'kiln');
      else furniture(piece, p, f, r, this.racks, this.covers);
    }
    if (p.home) {
      const panel = new Art();
      // The reader's shelf and wall hanging leave with the north wall.
      // Their anchors remain above the pillow, clear of a sleeping head.
      if (p.pieces.includes(2)) bindings(panel, p.right - 1.119, 1.419, 0.242, 1.537);
      else if (!p.hut) sampler(panel, p.right - 1.18, 1.545, p.trade ?? '', dye(p));
      if (p.pieces.includes(3)) watercolour(panel, p.two ? 3.548 : 1.372);
      if (!p.hut || p.pieces.includes(2) || p.pieces.includes(3)) {
        panel.mesh(group(this.sides[2], 0, 0, 0, pi), mat, false);
      }
      if (p.pieces.includes(5)) geranium(a, p.left + 0.493, p.front - 0.474);
    }
    a.mesh(g);
    this.root.visible = false;
  }
  stock(stock: Stock) {
    const key = JSON.stringify(stock);
    if (key === this.stockKey) return;
    this.stockKey = key;
    if (this.goods) release(this.goods);
    this.goods = group(this.root);
    const held = fill(this.goods, this.racks, stock);
    this.shown = held.map((h) => h.item).join(',');
  }
  lay(id: string, target: Stop, roll: boolean) {
    // Drop whatever this guest held before, such as a stale bed or bedroll.
    this.clear(id);
    const g = group(this.root, target.x, target.y, target.z, target.face);
    const a = new Art();
    if (roll) {
      a.box('#d9ad6e', 0, -0.073, 0, 1.066, 0.165, 2.074);
      cushion(a, 0, 0.068, -0.703, 0.851, 0.164, 0.435, '#fff2d8', '#efce8f');
    }
    const fabric = roll ? '#51888e' : bedColor(this.p, target.x);
    const medical = !roll && this.p.kind === 'healer';
    quilt(a, fabric, medical ? 2.61 : 2.219, medical, 1.086, roll ? 0.006 : 0.029, 0, 0, 1);
    a.mesh(g);
    // Hide the flat quilt while this guest is in bed.
    const cover = roll ? undefined : this.covers.get(`${target.x}/${target.z}`);
    if (cover) cover.visible = false;
    this.blankets.set(id, { g, cover });
  }
  clear(id: string) {
    const blanket = this.blankets.get(id);
    if (blanket) {
      release(blanket.g);
      this.blankets.delete(id);
      const { cover } = blanket;
      if (cover && ![...this.blankets.values()].some((b) => b.cover === cover)) cover.visible = true;
    }
    const craft = this.jobs.get(id);
    if (craft) {
      release(craft.root);
      this.jobs.delete(id);
    }
  }
  work(id: string, target: Stop, item: string, part: number) {
    const pt = target.aim;
    if (!pt || this.quern) return;
    const key = [item, part, pt.x, pt.z].join('/');
    if (this.jobs.get(id)?.key === key) return;
    this.clear(id);
    const g = group(this.root, pt.x, pt.y, pt.z),
      a = new Art();
    if (item === 'tool') anvil(a, 0, 0, 0);
    inProgress(a, item, part, 0, item === 'tool' ? 0.503 : 0, 0);
    a.mesh(g);
    // Only a meal has the coals lit, for as long as somebody is at it.
    let heat: T.Object3D | undefined;
    if (this.p.kind === 'inn' && target === this.p.work && (item === 'meal' || item === 'stew')) {
      coals(a, 0.914 - pt.y, 0, true);
      heat = a.mesh(g, glow, false, false);
    }
    this.jobs.set(id, { key, root: g, heat });
  }
  update(stage: Stage, light: boolean, burn: boolean, making: boolean) {
    const yaw = stage.lens.yaw;
    for (const [i, side] of this.sides.entries()) side.visible = Math.cos((i * pi) / 2 - yaw) < -0.058;
    for (const [i, gear] of this.gears.entries())
      gear.rotation.z = i ? stage.time * 0.951 + pi / 12 : -stage.time * 0.634;
    this.lamp.show(stage, light);
    this.sconce.show(stage, light);
    this.flue?.show(stage, burn);
    this.clock?.(stage.hour, stage.time);
    this.feed?.(making, stage.time);
    for (const { heat } of this.jobs.values()) if (heat) heat.visible = making;
    if (this.quern) this.quern.kernels.visible = making;
    if (this.quern && making) this.quern.stone.rotation.y = 0.197 * Math.sin(stage.time * 5.07);
  }
}
