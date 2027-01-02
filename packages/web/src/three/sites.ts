import { stroke, type Knot } from './sculpt';
import { tile } from './roofing';
import { stone } from './riverbank';
import { stockTag, canopy, counterTrim } from './canopy';
import * as T from 'three';
import type { Place } from '@metaville/shared';
import { Art, contact, dark, gold, group, linen, pi, seeded, split, tau, timber, tint, wood } from './art';
import { Plan } from './plan';
import { Hearth } from './stage';
import { lantern, type Outside } from './exterior';
import { good, type Stock } from './goods';
import { crate, keystone } from './props';
import type { Gap } from './shopfront';
import type { Lot } from './space';

/** The measures and colours of a stall, the same while it is built, in use and broken. */
function parts(p: Plan) {
  const c = p.counter!,
    // Without room for posts behind the keeper, the awning rests on the counter.
    slim = p.small,
    front = c.z - 1.444,
    back = Math.max(p.back + 0.16, front - 2.41);
  const w = Math.min(c.w + 0.66, p.w + 0.2);
  return {
    c,
    slim,
    front,
    back,
    w,
    posts: slim ? c.w / 2 + 0.02 : c.w / 2 - 0.106,
    /** In the middle of a small counter they are in nobody's way, neither on this side nor on the other. */
    rows: slim ? [c.z + 0.02] : [c.z - 0.26, back],
    mid: slim ? c.z - 0.68 : (front + back) / 2,
    run: slim ? 0.5 : (front - back) * 0.5 + 0.32,
    cloth: p.look?.colour ?? '#843c2b',
    light: p.look?.accent ?? '#c5b296',
    stripes: 2 * Math.ceil(w / 1.04) + 1,
  };
}
type Parts = ReturnType<typeof parts>;
/** The posts, and what carries the canvas. */
function frame(a: Art, { c, slim, posts, rows, back, mid, run }: Parts) {
  for (const sign of [-1, 1]) {
    const x = posts * sign;
    if (slim) {
      // Two posts at the ends of the counter, and arms that carry the canvas back over the keeper.
      const post = rows[0];
      a.plank(wood, x, 1.25, post, 0.119, 2.5, 0.14);
      a.plank(wood, x, 2.49, (c.z + 0.33 + mid - run) / 2, 0.117, 0.113, 1.51);
      a.beam(timber, [x, 1.98, post - 0.04], [x, 2.47, post - 0.66], 0.083);
      a.plank(wood, x, 2.86, mid, 0.118, 0.68, 0.12);
      a.box(gold, x, 2.49, c.z + 0.345, 0.131, 0.127, 0.03);
      continue;
    }
    for (const dz of rows) {
      a.plank(wood, x, 1.37, dz, 0.169, 2.803, 0.17);
      a.plank(dark, x, 0.196, dz, 0.221, 0.462, 0.203);
      a.box(gold, x, 2.741, dz, 0.216, 0.085, 0.206);
      a.beam(timber, [x, 2.17, dz], [x, 2.648, dz + (dz === back ? 0.49 : -0.49)], 0.108);
    }
    a.plank(wood, sign * posts, 2.68, (c.z - 0.26 + back) * 0.5, 0.141, 0.153, c.z - back + 0.041);
    a.plank(wood, sign * posts, 2.982, mid, 0.14, 0.71, 0.142);
    a.box(gold, sign * posts, 3.215, mid, 0.169, 0.058, 0.167);
  }
}
function bench(a: Art, c: Lot, r: () => number) {
  a.plank(wood, 0, 0.476, c.z, c.w, 0.909, 0.811);
  const boards = Math.round(c.w / 0.223);
  for (let i = 0; i < boards; i++)
    a.plank(
      tint('#9d5d31', 0.9 + r() * 0.35),
      ((i + 0.5) / boards - 0.5) * c.w,
      0.484,
      c.z + 0.418,
      c.w / boards - 0.009,
      0.759,
      0.08
    );
  a.plank(dark, 0, 0.135, c.z, c.w + 0.072, 0.149, 0.995);
  a.plank(split, 0, 0.954, c.z, c.w + 0.197, 0.137, 1.033);
}
export function stall(g: T.Group, p: Plan): Outside {
  const a = new Art(),
    s = parts(p),
    { c, slim, front, w, posts, mid, run } = s;
  const r = seeded(p.seed);
  contact(g, 0, 0.06, c.z - 0.28, w * 1.61, slim ? 2.3 : 3.87, 0.76);
  frame(a, s);
  canopy(a, w, mid, mid + run, mid - run, s.cloth, s.light, s.stripes);
  counterTrim(a, c.w, c.z + 0.458);
  if (!slim) a.plank(timber, 0, 2.49, front - 0.043, posts * 2 + 0.27, 0.129, 0.166);
  bench(a, c, r);
  const lights = [-1, 1].map((i) => {
    if (slim) {
      a.ring(gold, i * posts, 2.4, c.z + 0.27, 0.033, 0.171, 6);
      return lantern(g, a, i * posts, 2.06, c.z + 0.27, 0.818);
    }
    const x = i * (posts + 0.316),
      z = c.z - 0.261;
    a.plank(timber, x - 0.168 * i, 2.696, z, 0.417, 0.085, 0.099);
    a.beam(wood, [i * posts, 2.44, z], [x - 0.052 * i, 2.691, z], 0.061);
    a.ring(gold, x, 2.642, z, 0.033, 0.171, 6);
    return lantern(g, a, x, 2.301, z, 0.818);
  });
  a.mesh(g);
  return { lights, window: [] };
}
/** What has been brought for a new stall lies behind its counter, lower than that. */
export function supplies(p: Plan, has: Record<string, number>) {
  const c = p.counter!,
    names = Object.keys(has).filter((name) => has[name] > 0),
    each = Math.min(0.95, c.w / Math.max(1, names.length)),
    size = Math.min(0.78, each * 1.5),
    z = c.z - 0.87;
  const across = each > 0.9 ? 2 : 1;
  return {
    size,
    lot: names.length ? { x: 0, z, w: each * names.length, d: 0.44 } : undefined,
    goods: names.flatMap((name, n) =>
      Array.from({ length: Math.min(5, has[name]) }, (_, i) => ({
        name,
        x: (n - (names.length - 1) / 2) * each + (across > 1 ? ((i % 2) - 0.5) * 0.46 : 0),
        y: 0.03 + Math.floor(i / across) * size * 0.222,
        z,
      }))
    ),
  };
}
/** A stall goes up piece by piece: pegs and string, a base, the frame, the counter and the canvas.
 * The ironwork, the lanterns and the goods come last. */
function stallSite(g: T.Group, p: Plan, { step, has }: NonNullable<Place['site']>) {
  const a = new Art(),
    s = parts(p),
    { c, rows, posts } = s;
  const from = Math.min(c.z - 0.5, ...rows),
    to = c.z + 0.5,
    x = Math.max(posts, c.w / 2);
  if (step === 0) {
    a.box('#a36737', 0, 0.022, (from + to) / 2, x * 2, 0.04, to - from);
    for (const u of [-1, 1]) {
      for (const z of [from, to]) {
        a.plank(timber, u * x, 0.386, z, 0.12, 0.772, 0.12);
        a.box('#d13418', u * x, 0.761, z, 0.126, 0.151, 0.126);
      }
      a.box(linen, u * x, 0.618, (from + to) / 2, 0.03, 0.032, to - from);
    }
    for (const z of [from, to]) a.box(linen, 0, 0.617, z, x * 2, 0.032, 0.03);
  } else {
    for (const u of [-1, 1]) for (const z of rows) a.box('#827062', u * posts, 0.055, z, 0.3, 0.11, 0.32);
    a.plank(dark, 0, 0.135, c.z, c.w + 0.072, 0.149, 0.995);
    if (step >= 2) frame(a, s);
    if (step === 2)
      for (const z of [c.z - 0.36, c.z + 0.36]) {
        const n = Math.max(1, Math.round(c.w / 1.5));
        for (let i = 0; i <= n; i++) a.plank(wood, (i / n - 0.5) * (c.w - 0.26), 0.52, z, 0.09, 0.66, 0.09);
        a.plank(wood, 0, 0.87, z, c.w - 0.17, 0.09, 0.09);
      }
    if (step >= 3) bench(a, c, seeded(p.seed));
    if (step >= 4) canopy(a, s.w, s.mid, s.mid + s.run, s.mid - s.run, s.cloth, s.light, s.stripes);
  }
  const { goods, size } = supplies(p, has);
  for (const o of goods) good(a, o.name, o.x, o.y, o.z, size);
  a.mesh(g);
}
/** The counter has given way in the middle, and the canvas lies over it. */
function stallRuin(g: T.Group, p: Plan) {
  const a = new Art(),
    { c, rows, posts, cloth, light } = parts(p),
    r = seeded(p.seed * 7985);
  const half = c.w / 2;
  a.plank(dark, 0, 0.1, c.z, c.w + 0.04, 0.13, 0.94);
  for (const u of [-1, 1]) {
    for (const [i, z] of rows.entries()) {
      const high = 0.55 + r() * 0.75 + (i ? 0 : 0.35);
      a.plank(wood, u * posts, high / 2, z, 0.13, high, 0.14, [0, 0, -u * 0.05]);
      a.plank(dark, u * posts, 0.16, z, 0.17, 0.32, 0.17);
    }
    a.plank(wood, u * half * 0.68, 0.37, c.z - 0.04, half * 0.6, 0.5, 0.72, [0, 0, u * 0.07]);
    // Each half of the top slopes down to the break.
    a.plank(split, u * half * 0.5, 0.55, c.z, half * 1.02, 0.1, 0.9, [0, u * 0.03, u * Math.min(0.33, 0.24 / half)]);
  }
  for (let i = 0; i < Math.round(c.w * 2.4); i++)
    a.plank(
      tint('#9d5d31', 0.75 + r() * 0.35),
      (r() - 0.5) * (c.w - 0.6),
      0.2 + r() * 0.34,
      c.z + 0.16 + r() * 0.2,
      0.11,
      0.05,
      0.58,
      [0.5 + r() * 0.4, (r() - 0.5) * 0.9, 0]
    );
  const n = Math.max(3, Math.round(c.w / 0.46)),
    wide = (c.w * 0.8) / n;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * wide + half * 0.1,
      sag = 0.63 + Math.abs(x / half) * 0.13 + (i % 2) * 0.012,
      co = tint(i % 2 ? light : cloth, 0.72 + r() * 0.1);
    a.box(co, x, sag, c.z - 0.1, wide + 0.01, 0.022, 0.5, [0.05, 0, 0]);
    const drop = 0.2 + r() * 0.24;
    a.box(co, x, sag - 0.04 - drop / 2, c.z + 0.3, wide + 0.01, drop + 0.1, 0.022, [-0.62, 0, 0]);
  }
  a.mesh(g);
}
/** How far the crates come forward from the middle of a counter: not beyond its
 * edge, or those who walk along it would brush them with their arms. */
const FLUSH = 0.47;
/** Keep the stock in front of the canvas. Unlike a flat stack of shelves,
 * a stepped display lets you see the lower row from above. The inspector
 * shows exact counts. Each model represents a real unit in that offer. */
export function counterLayout(w: number, stock: Stock, gaps: Gap[] = [], small = false, front = FLUSH) {
  const stacks = stock.filter((o) => o.qty > 0);
  // The stretches of the counter beside and between the keepers.
  const spans: (Gap & { cells: number })[] = [];
  let left = -w / 2;
  for (const gap of [...gaps].sort((a, b) => a.x - b.x).concat({ x: w / 2, w: 0 })) {
    const right = gap.x - gap.w / 2;
    if (right - left > 0.2) spans.push({ x: (left + right) / 2, w: right - left, cells: 0 });
    left = gap.x + gap.w / 2;
  }
  if (!spans.length) spans.push({ x: 0, w, cells: 0 });
  const room = spans.reduce((sum, s) => sum + s.w, 0);
  // The last row of a small display ends with the counter, behind which the keeper stands.
  const deep = front + (small ? 0.443 : 0.533);
  let rows = Math.max(1, Math.ceil(stacks.length / Math.max(6, Math.floor(room / 0.674)))),
    cols = Math.max(4, Math.ceil(stacks.length / rows));
  // Share the crates out so that they are all about as wide. Returns how wide the narrowest is.
  const share = (cols: number) => {
    for (const s of spans) s.cells = 0;
    for (let i = 0; i < cols; i++) spans.reduce((a, b) => (b.w / (b.cells + 1) > a.w / (a.cells + 1) ? b : a)).cells++;
    return Math.min(...spans.map((s) => (s.cells ? s.w / s.cells : Infinity)));
  };
  const sizeOf = (n: number, across: number) => Math.min(share(across) / 0.675, Math.min(0.781, deep / n) / 0.493);
  if (small) {
    // On a short counter the goods climb up as many steps as let them be largest.
    const fit = (n: number) => {
      const across = Math.max(spans.length, 2, Math.ceil(stacks.length / n));
      return { n, across, size: sizeOf(n, across) };
    };
    const best = [1, 2, 3, 4].map(fit).reduce((a, b) => (b.size > a.size + 0.01 ? b : a));
    rows = best.n;
    cols = best.across;
  }
  if (!small && gaps.length > 1) {
    // Rather another step up than goods too small to see between several keepers.
    let most = sizeOf(rows, cols);
    if (most < 0.7)
      for (const n of [1, 2, 3, 4]) {
        const across = Math.max(spans.length, Math.ceil(stacks.length / n)),
          now = sizeOf(n, across);
        if (now > most * 1.1) [most, rows, cols] = [now, n, across];
      }
  }
  share(cols);
  const depth = Math.min(0.781, deep / rows),
    // Steeper from the third row on, or the goods in front would hide the labels of those behind.
    steep = rows > 2 && front === FLUSH,
    rise = steep ? Math.min(0.28, 1.12 / rows) : Math.min(0.192, 0.92 / rows);
  const cells = spans.flatMap(({ x, w, cells }) =>
    Array.from({ length: cells }, (_, i) => ({ x: x + ((i + 0.5) / cells - 0.5) * w, w: w / cells }))
  );
  const size = Math.min(1.228, Math.min(...cells.map((c) => c.w)) / 0.675, depth / 0.493);
  return { cols, rows, depth, rise, size, stacks, spans, cells };
}
const heights = new Map<string, number>();
/** How high this stands at its full size. */
function heightOf(item: string) {
  let h = heights.get(item);
  if (h === undefined) {
    const a = new Art();
    good(a, item, 0, 0, 0, 1);
    const { geometry } = a.mesh(new T.Group());
    geometry.computeBoundingBox();
    heights.set(item, (h = geometry.boundingBox!.max.y));
    geometry.dispose();
  }
  return h;
}
/** In the gap before a keeper the goods lie on a cloth, and coins go into a box beside them. */
export const tray = (gap: Gap) => ({ goods: gap.x - gap.w * 0.16, coin: gap.x + gap.w * 0.24 });
export function display(g: T.Group, c: Lot, items: Stock, gaps: Gap[] = [], small = false, front = FLUSH) {
  const a = new Art(),
    w = c.w - 0.413;
  const { cols, rows, depth, rise, size, stacks, spans, cells } = counterLayout(w, items, gaps, small, front);
  // A strip of cloth where things change hands, no longer than the crates come forward.
  const long = Math.min(1.045, front * 2);
  for (const gap of gaps) {
    const cloth = gap.w * 0.72;
    a.surface('canvas', '#337575', gap.x, 1.029, c.z, cloth, 0.014, long);
    for (const s of [-1, 1]) a.box(linen, gap.x + s * cloth * 0.41, 1.033, c.z, 0.022, 0.014, long + 0.001);
    const { coin } = tray(gap),
      wide = gap.w * 0.25;
    a.plank(dark, coin, 1.046, c.z, wide, 0.02, wide * 1.3);
    for (const s of [-1, 1]) {
      a.plank(wood, coin + s * wide * 0.5, 1.075, c.z, 0.018, 0.075, wide * 1.3);
      a.plank(wood, coin, 1.075, c.z + s * wide * 0.65, wide, 0.075, 0.018);
    }
  }
  for (let row = 0; row < rows; row++) {
    const z = c.z + front - depth * (row + 0.5),
      y = 1.021 + rise * row;
    for (const { x, w } of row ? spans : []) {
      a.plank(wood, x, y - 0.057, z, w + 0.041, 0.114, depth + 0.032);
      a.plank(timber, x, 1.022 + (rise * row) / 2, z - depth * 0.41, w, rise * row, 0.065);
      for (const side of [-1, 1])
        a.plank(timber, x + side * (w * 0.5 - 0.077), 1.022 + (rise * row) / 2, z, 0.105, rise * row, depth);
    }
    for (let j = 0; j < cols; j++) {
      const stack = stacks[row * cols + j];
      const { x, w: width } = cells[j];
      crate(a, x, y, z, width - 0.021, Math.max(0.15, depth - 0.024), Math.min(0.147, size * 0.165));
      if (!stack) continue;
      const many = stack.qty > 1 && width > 1.012,
        middle = row > 0 && row < rows - 1,
        lift = front === FLUSH && middle ? 0.06 : 0; // Clear of what stands before it.
      // What stands before another label stays low enough to be looked over.
      const over = rise + 0.015 + depth * 0.436,
        s = front === FLUSH && row < rows - 2 ? Math.min(size, over / heightOf(stack.item)) : size;
      if (many) {
        for (const k of [-1, 1]) good(a, stack.item, x + k * width * 0.222, y + 0.101, z, s * 0.723);
      } else good(a, stack.item, x, y + 0.098, z, s);
      if (row === rows - 1 && row > 0) {
        // Lift the rear labels above the produce in front of them.
        const high = Math.min(0.831, 0.17 + size * 0.57),
          back = z - depth * 0.47;
        a.plank(timber, x, y + high * 0.5, back, 0.047 * size, high, 0.046 * size);
        stockTag(a, x, y + high, back + 0.024, stack.qty, width, depth);
      } else stockTag(a, x, y + 0.063 + lift, z + depth * 0.5 + 0.006, stack.qty, width, depth);
    }
  }
  a.mesh(g);
}

/** The table beside the door of a shop, in metres, with its front towards
 * the street. Returns where the goods go: a counter like that of a stall, only smaller. */
export function shopTable(g: T.Group, w: number, d: number, cloth: string) {
  const a = new Art(),
    high = 0.79;
  contact(g, 0, 0.02, 0.05, w * 1.15, d * 1.7, 0.5);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) a.plank(timber, x * (w / 2 - 0.06), high / 2, z * (d / 2 - 0.06), 0.075, high, 0.075);
    a.plank(wood, x * (w / 2 - 0.06), 0.2, 0, 0.05, 0.06, d - 0.15);
  }
  a.plank(wood, 0, 0.2, 0, w - 0.12, 0.05, 0.07);
  a.plank(split, 0, high, 0, w, 0.055, d);
  const folds = Math.max(3, Math.round(w / 0.24));
  for (let i = 0; i < folds; i++)
    a.box(
      i % 2 ? linen : cloth,
      ((i + 0.5) / folds - 0.5) * (w - 0.03),
      high - 0.13 - (i % 2) * 0.012,
      d / 2 + 0.006,
      (w - 0.03) / folds,
      0.25,
      0.016
    );
  a.mesh(g);
  const s = d / 0.926,
    goods = group(g, 0, high + 0.028 - 0.97 * s, 0);
  goods.scale.setScalar(s);
  return { goods, counter: { x: 0, z: 0, w: w / s + 0.3, d: 0.926 } };
}

export function well(g: T.Group) {
  const a = new Art(),
    r = seeded(62171);
  const iron = '#3f4641',
    cord = '#d69b52',
    wet = '#23504a';
  // Three offset courses, a broad coping stone, and deep water below the lip.
  a.ring('#61513e', 0, 0.329, 0, 0.779, 0.701, 24);
  a.ring('#243f3d', 0, 0.567, 0, 0.643, 0.12, 24);
  a.ring('#325f59', 0, 0.691, 0, 0.606, 0.014, 24);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 3; j++) {
      const t = ((i + (j % 2) * 0.5) * tau) / 12;
      const colour = tint(j === 2 ? '#b6a489' : j ? '#9c907c' : '#857963', 0.78 + r() * 0.29);
      keystone(a, colour, 0, 0.251 + j * 0.249, 0, 0.722, j === 2 ? 0.329 : 0.259, 0.244, t, 0.505, 0.026);
    }
  for (let i = 0; i < 12; i++) {
    const t = r() * tau,
      radius = 0.214 + r() * 0.247;
    a.box(i % 2 ? '#79a59a' : wet, Math.sin(t) * radius, 0.704, Math.cos(t) * radius, 0.138, 0.007, 0.019, t);
  }
  for (const s of [-1, 1]) {
    a.plank(timber, s * 0.728, 1.332, 0, 0.15, 1.507, 0.168);
    a.beam(wood, [0, 2.222, 0], [s * 0.952, 1.863, 0], 0.136);
    a.beam(split, [s * 0.714, 1.633, 0], [s * 0.357, 2.093, 0], 0.103);
    for (const y of [0.843, 1.328, 1.791]) {
      a.box(iron, s * 0.728, y, 0, 0.172, 0.111, 0.193);
      a.orb(gold, s * 0.729, y, 0.097, 0.046);
    }
    a.plank(dark, s * 0.811, 1.886, 0, 0.138, 0.141, 1.443);
    for (const end of [-1, 1]) {
      a.beam('#513425', [0, 2.361, 0.618 * end], [s * 0.959, 1.927, 0.618 * end], 0.112);
      a.cyl('#98784f', s * 0.791, 1.976, 0.68 * end, 0.037, 0.037, 0.035, 6, [pi / 2, 0, 0]);
    }
    a.plank(timber, s * 0.559, 2.136, 0, 1.204, 0.082, 1.517, [0, 0, -s * 0.426]);
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 6; k++) {
        const color = tint(k % 2 ? '#535855' : '#606568', 0.93 + r() * 0.196);
        tile(
          a,
          color,
          0.11 + 0.262 * row,
          2.349 - 0.119 * row,
          (k - 2.5) * 0.266,
          s,
          0.463,
          0.267,
          0.368,
          r(),
          k === 0 || k === 5
        );
      }
  }
  for (let j = -2; j <= 2; j++) a.cyl('#5e6059', 0, 2.431, j * 0.308, 0.104, 0.124, 0.324, 10, [pi / 2, 0, 0]);
  for (const s of [-1, 1]) a.cyl('#584933', 0, 2.434, 0.777 * s, 0.129, 0.124, 0.024, 14, [pi / 2, 0, 0]);
  // The winch axle passes through the two iron plates. Wind the rope
  // around the drum and connect its end to both sides of the bail.
  a.beam(wood, [-0.869, 1.329, 0], [0.908, 1.329, 0], 0.074, 0.074, 14);
  for (const x of [-0.841, 0.841, -0.227, 0.227]) a.cyl(iron, x, 1.329, 0, 0.132, 0.132, 0.061, 10, [0, 0, pi / 2]);
  const rope: Knot[] = [];
  for (let j = 0; j <= 150; j++) {
    const t = tau * (1 - j / 15);
    rope.push([-0.175 + (0.351 * j) / 150, 1.329 + 0.095 * Math.sin(t), 0.096 * Math.cos(t), 0.019]);
  }
  rope.push([0.166, 1.246, 0.115, 0.018], [0.106, 1.137, 0.118, 0.017], [0.1, 1.082, 0.11, 0.018]);
  stroke(a, cord, rope, 6, 1, [1, 0, 0]);
  a.beam(iron, [0.864, 1.329, 0], [0.864, 1.069, 0.148], 0.073, 0.061);
  a.beam(wood, [0.864, 1.069, 0.148], [1.027, 1.069, 0.148], 0.061, 0.081, 8);
  a.orb(gold, 0.893, 1.329, 0, 0.071);
  const bail: Knot[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = (pi * i) / 10;
    bail.push([0.1 + 0.17 * Math.cos(t), 0.931 + 0.153 * Math.sin(t), 0.11, 0.012]);
  }
  stroke(a, iron, bail, 7, 1);
  a.orb(gold, 0.101, 1.08, 0.11, 0.048);
  a.cyl('#bf6d33', 0.1, 0.818, 0.11, 0.173, 0.142, 0.241, 10);
  for (let j = 0; j < 12; j++) {
    const t = (tau * j) / 12;
    a.plank(
      j % 3 ? '#ba7436' : '#d59149',
      0.1 + 0.158 * Math.sin(t),
      0.826,
      0.11 + 0.158 * Math.cos(t),
      0.076,
      0.237,
      0.021,
      [0.114, t, 0]
    );
  }
  a.cyl('#562c20', 0.1, 0.937, 0.11, 0.143, 0.141, 0.019, 14);
  a.cyl(wet, 0.1, 0.951, 0.11, 0.134, 0.131, 0.016, 10);
  for (const y of [0.771, 0.923]) a.ring(iron, 0.1, y, 0.11, y < 0.8 ? 0.165 : 0.181, 0.035, 10);
  a.box('#aaf8e6', 0.089, 0.962, 0.189, 0.081, 0.007, 0.027, -0.3);
  a.mesh(g);
  contact(g, 0, 0.047, 0, 2.871, 2.636);
}

export function camp(g: T.Group, p: Plan) {
  const { x, z } = p.interior({ ...p.stoveOutside!, y: 0 }),
    a = new Art();
  for (let i = 0; i < 9; i++) {
    const t = (i * tau) / 9;
    stone(
      a,
      i % 2 ? '#87776a' : '#655954',
      x + 0.479 * Math.sin(t),
      0.102,
      z + 0.479 * Math.cos(t),
      0.34,
      0.263,
      0.318,
      t
    );
  }
  a.ring('#4c372b', x, 0.052, z, 0.49, 0.067);
  for (let i = 0; i < 3; i++) a.cyl(dark, x, 0.134 + i * 0.06, z, 0.092, 0.094, 0.784, 8, [0, i * 1.19, pi / 2]);
  a.mesh(g);
  contact(g, x, 0.027, z, 1.986, 1.837);
  return new Hearth(g, x, 0.337, z, 'fire', 0.966);
}

export function construction(g: T.Group, p: Plan, site: NonNullable<Place['site']>) {
  if (p.stall) return stallSite(g, p, site);
  const a = new Art(),
    { w, d, front: z, right: x, wall: h } = p;
  const r = seeded(3771 + p.seed),
    step = site.step;
  a.box('#a36737', 0, 0.022, 0, w, 0.08, d);
  for (const u of [-1, 1]) {
    if (step === 0) {
      for (const v of [-1, 1]) {
        a.plank(timber, u * x, 0.386, v * z, 0.16, 0.772, 0.152);
        a.box('#d13418', u * x, 0.761, v * z, 0.165, 0.151, 0.166);
      }
      a.box(linen, 0, 0.617, u * z, w, 0.046, 0.043);
      a.box(linen, u * x, 0.618, 0, 0.044, 0.046, d);
      continue;
    }
    a.box('#827062', 0, 0.19, u * z, w + 0.22, 0.419, 0.284);
    a.box('#706458', u * x, 0.19, 0, 0.283, 0.419, d);
    for (let i = 0; i < Math.ceil(w / 0.59); i++) {
      const col = w / Math.ceil(w / 0.59);
      a.box(tint('#ad9b7f', 0.86 + r() * 0.31), (i + 0.5) * col - x, 0.284, u * z, col - 0.023, 0.292, 0.321);
    }
    if (step < 2) continue;
    a.plank(wood, 0, h, u * z, w + 0.155, 0.148, 0.173);
    a.plank(wood, u * x, h, 0, 0.174, 0.17, d);
    const spans = Math.ceil(w / 1.654);
    for (let i = 0; i <= spans; i++) {
      const dx = -x + (i * w) / spans;
      if (u < 0 || Math.abs(dx) > 0.76) a.plank(timber, dx, h / 2, u * z, 0.147, h, 0.147);
      a.beam(wood, [dx, h, u * z], [dx, h + p.peak, 0], 0.142);
      if (step === 2 && i % 2 === 0 && i + 1 <= spans)
        a.beam(timber, [dx, 0.22, u * z], [dx + w / spans, h, u * z], 0.077);
    }
    if (step >= 3) {
      a.box('#efcb8e', u * x, h / 2, 0, 0.147, h, d);
      a.box('#f1d097', u * (x * 0.5 + 0.41), h * 0.5, z, x - 0.839, h, 0.115);
      a.plank(wood, u * 0.825, h * 0.5, z, 0.184, h, 0.194);
      a.plank(wood, 0, h, -z, w, 0.138, 0.158);
      if (step >= 4) {
        const len = Math.hypot(z, p.peak),
          n = Math.ceil(w / 0.39);
        for (let i = 0; i < n * 0.69; i++) {
          const dx = ((i + 0.5) * w) / n - x,
            run = len * (0.81 + r() * 0.19);
          a.box(i % 2 ? '#d1803e' : '#bd6a32', dx, h + p.peak * 0.5, u * z * 0.51, w / n - 0.013, 0.104, run, [
            u * Math.atan(p.peak / z),
            0,
            0,
          ]);
        }
      }
    }
  }
  if (step >= 2) a.plank(timber, 0, h + p.peak, 0, w, 0.148, 0.169);
  if (step >= 3) {
    a.box('#e1c692', 0, h / 2, -z, w, h, 0.117);
    ladder(a, -x + 0.85, z + 0.724, h + 0.282, 0.606);
  }
  let offered = 0;
  for (const [name, count] of Object.entries(site.has)) {
    const baseX = x - 0.541 - offered * 0.747;
    for (let i = 0; i < Math.min(5, count); i++) good(a, name, baseX, 0.081 + i * 0.24, z - 0.493, 1.084);
    if (count > 0) offered++;
  }
  a.mesh(g);
}
function ladder(a: Art, x: number, z: number, height: number, lean: number) {
  for (const u of [-1, 1]) a.beam(wood, [x + u * 0.277, 0, z], [x + u * 0.277, height, z - lean], 0.084);
  for (let y = 0.315; y < height; y += 0.341) a.plank(split, x, y, z - (lean * y) / height, 0.612, 0.081, 0.109);
}
export function scaffold(g: T.Group, p: Plan, step: number) {
  const { w, front: z, right: x } = p,
    a = new Art();
  const height = p.wall + Math.min(1.43, step * 0.404),
    where = z + 0.74;
  const bays = Math.max(2, Math.floor(w / 2));
  for (let j = 0; j <= bays; j++) {
    const dx = (j * w) / bays - x;
    if (Math.abs(dx) < 0.831) continue;
    a.plank(timber, dx, height * 0.5, where, 0.136, height, 0.144);
    a.plank(split, dx, height - 0.445, where - 0.22, 0.138, 0.136, 1.014);
    a.box(linen, dx, height - 0.365, where, 0.156, 0.069, 0.164);
  }
  for (const h of [height - 0.336, height - 0.155]) a.plank(wood, 0, h, where, w + 0.294, 0.1, 0.184);
  for (let i = 0; i < 3; i++) a.box('#be814f', 0, height - 0.361, where - 0.521 + i * 0.276, w + 0.167, 0.128, 0.26);
  ladder(a, x - 0.619, where + 0.574, height, 0.54);
  a.mesh(g);
}
export function ruin(g: T.Group, p: Plan) {
  if (p.stall) return stallRuin(g, p);
  const a = new Art(),
    r = seeded(p.seed * 7985);
  a.box('#89725a', 0, 0.032, 0, p.w, 0.12, p.d);
  for (let i = 0; i < Math.min(101, p.w * p.d * 3); i++) {
    const x = (r() - 0.5) * p.w,
      z = (r() - 0.5) * p.d,
      s = 0.35 + r() * 0.8;
    if (i % 3) a.lump(i % 2 ? '#886852' : '#a08778', x, s * 0.19, z, s, 0.88 * s, 0.93 * s, r() * pi, 1);
    else a.plank(timber, x, 0.347, z, 1.118, 0.23, 0.124, [0.08, r() * pi, r() * 0.59]);
  }
  for (const i of [-1, 1]) a.plank(dark, p.right * i, 0.67, p.back, 0.21, 1.42, 0.217, [0.02, 0, i * 0.169]);
  a.mesh(g);
}
