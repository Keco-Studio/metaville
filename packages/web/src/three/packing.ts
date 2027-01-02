import * as T from 'three';
import { Art } from './art';
import { good } from './goods';
import { at, dist, type Point } from './space';

/** The things in a crate lie on straw, which comes up to here. */
export const STRAW = 0.236;
/** From the outside of a crate to what lies in it, and between two things. */
const SIDE = 0.05,
  GAP = 0.02;
/** How large they are at most, and at least if more is put in later. */
const WHOLE = 0.82,
  SMALL = 0.34;

/** One of the things in a crate: where it lies from its middle, how much room it takes up, and up to where. */
export type Thing = Point & { key: string; item: string; w: number; d: number; low: number; top: number } & {
  size: number;
  turned: boolean;
  /** From its middle to what a hand meets in front, to the right, behind and to the left. */
  face: readonly number[];
  /** And how high that is over the straw. */
  tall: readonly number[];
};
type Line = { item: string; bornDay?: number };
type Box = { x: number; z: number; w: number; d: number; low: number; high: number } & Pick<Thing, 'face' | 'tall'>;
/** Between which heights over the straw hands take hold, and how wide they are. */
const HANDS = [0.02, 0.17],
  PALMS = 0.05;

const known = new Map<string, Box>();
/** How far it reaches to each side where hands would take hold of it, and how high it is there. Many things are wider
 * further up. */
function faces(g: T.BufferGeometry, x: number, low: number, z: number): Pick<Thing, 'face' | 'tall'> {
  const p = g.attributes.position.array,
    index = g.index!.array,
    hits: [number, number][][] = [[], [], [], []];
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3;
    if (Math.min(p[a + 1], p[b + 1], p[c + 1]) - low > HANDS[1]) continue;
    for (const [j, k, l] of SPOTS) {
      const u = p[a] * j + p[b] * k + p[c] * l - x,
        y = p[a + 1] * j + p[b + 1] * k + p[c + 1] * l - low,
        v = p[a + 2] * j + p[b + 2] * k + p[c + 2] * l - z;
      if (y < HANDS[0] || y > HANDS[1]) continue;
      if (Math.abs(u) < PALMS) hits[v > 0 ? 0 : 2].push([Math.abs(v), y]);
      if (Math.abs(v) < PALMS) hits[u > 0 ? 1 : 3].push([Math.abs(u), y]);
    }
  }
  const face = hits.map((all) => all.reduce((m, [far]) => Math.max(m, far), 0));
  return {
    face,
    tall: hits.map((all, i) => all.reduce((m, [far, y]) => (far > face[i] - 0.07 ? Math.max(m, y) : m), 0)),
  };
}
/** Points all over a triangle, its corners among them. */
const SPOTS = [0, 1, 2, 3, 4].flatMap((i) =>
  Array.from({ length: 5 - i }, (_, j) => [i / 4, j / 4, (4 - i - j) / 4] as const)
);
/** How large something is, and how far off the point where it is put down. */
function measure(item: string, size = 1): Box {
  const key = item + '/' + size;
  let b = known.get(key);
  if (!b) {
    const a = new Art();
    good(a, item, 0, 0, 0, size);
    const { geometry } = a.mesh(new T.Group());
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const x = (min.x + max.x) / 2,
      z = (min.z + max.z) / 2;
    const sides = faces(geometry, x, min.y, z);
    geometry.dispose();
    known.set(
      key,
      (b = {
        x,
        z,
        ...sides,
        w: max.x - min.x,
        d: max.z - min.z,
        low: min.y,
        high: max.y,
      })
    );
  }
  return b;
}
/** As large as there is room for, and turned if it is larger then. */
function fit(line: Line, key: string, p: Point, w: number, d: number): Thing {
  const b = measure(line.item),
    plain = Math.min(WHOLE, w / b.w, d / b.d),
    across = Math.min(WHOLE, w / b.d, d / b.w),
    turned = across > plain * 1.15,
    size = Math.floor((turned ? across : plain) * 100) / 100;
  return {
    ...at(p.x, p.z),
    key,
    item: line.item,
    w: (turned ? b.d : b.w) * size,
    d: (turned ? b.w : b.d) * size,
    low: STRAW,
    top: STRAW + (b.high - b.low) * size,
    size,
    turned,
    face: [],
    tall: [],
  };
}
/** Measured as it is drawn: some things do not grow evenly. Only for what has found its place. */
function exact(t: Thing): Thing {
  const b = measure(t.item, t.size),
    round = (all: readonly number[]) => (t.turned ? [3, 0, 1, 2].map((k) => all[k]) : all);
  return {
    ...t,
    w: t.turned ? b.d : b.w,
    d: t.turned ? b.w : b.d,
    top: t.low + b.high - b.low,
    face: round(b.face),
    tall: round(b.tall),
  };
}
/** The places in so many rows of a crate. */
const grid = (w: number, d: number, across: number, deep: number) =>
  Array.from({ length: across * deep }, (_, i) =>
    at((((i % across) + 0.5) / across - 0.5) * w, ((Math.floor(i / across) + 0.5) / deep - 0.5) * d)
  );

/** Where everything in a crate of this size lies. What was there before stays where it is, whatever is put in or taken
 * out. All of it lies on the straw, side by side, or on top of something if there is no more room. */
export function lay(items: readonly Line[], w: number, d: number, before: readonly Thing[] = []): Thing[] {
  const seen = new Map<string, number>();
  const lines = items.slice(0, 6).map((line) => {
    const kind = line.item + '/' + (line.bornDay ?? ''),
      n = seen.get(kind) ?? 0;
    seen.set(kind, n + 1);
    return { line, key: kind + '/' + n };
  });
  const iw = w - 2 * SIDE,
    id = d - 2 * SIDE;
  const out = before.filter((t) => lines.some((l) => l.key === t.key)),
    more = lines.filter((l) => !out.some((t) => t.key === l.key));
  if (!out.length) {
    // All at once: in the rows in which the smallest of them is the largest.
    const n = more.length;
    let best: Thing[] = [],
      most = 0;
    for (let across = 1; across <= n; across++) {
      const deep = Math.ceil(n / across),
        cells = grid(iw, id, across, deep);
      const all = more.map(({ line, key }, i) => fit(line, key, cells[i], iw / across - GAP, id / deep - GAP));
      const least = Math.min(...all.map((t) => t.size));
      if (least > most + 0.001) [best, most] = [all, least];
    }
    return best.map(exact);
  }
  // Something else was lying on what has been taken out.
  const held: Thing[] = [];
  for (const t of out) held.push(drop(t, held));
  for (const { line, key } of more) held.push(add(line, key, iw, id, held));
  return held;
}
const over = (a: Thing, b: Thing) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2;
/** Down to the straw, or to what lies under it. */
function drop(t: Thing, others: readonly Thing[]): Thing {
  const low = Math.max(STRAW, ...others.filter((o) => over(t, o)).map((o) => o.top));
  return { ...t, low, top: low + t.top - t.low };
}
function add(line: Line, key: string, w: number, d: number, held: readonly Thing[]): Thing {
  const b = measure(line.item);
  for (const size of [WHOLE, 0.66, 0.5, SMALL])
    for (const [x, z] of [
      [b.w, b.d],
      [b.d, b.w],
    ]) {
      const room = at(w - x * size, d - z * size);
      if (room.x < 0 || room.z < 0) continue;
      const free = grid(room.x * 1.25, room.z * 1.25, 5, 5)
        .map((p) => fit(line, key, p, x * size + 0.002, z * size + 0.002))
        .filter((t) => !held.some((o) => over(t, { ...o, w: o.w + GAP, d: o.d + GAP })))
        .sort((p, q) => dist(p, at(0, 0)) - dist(q, at(0, 0)))[0];
      if (free) return exact(free);
    }
  // On what is the lowest, and no larger than that.
  const under = [...held].sort((p, q) => p.top - q.top)[0];
  return drop(exact(fit(line, key, under, Math.max(under.w, 0.16), Math.max(under.d, 0.16))), held);
}
/** Draws it in the middle of a crate. What is turned needs a mesh of its own. */
export function put(a: Art, root: T.Group, t: Thing) {
  const b = measure(t.item, t.size),
    // It sinks a little into the straw or what lies under it.
    y = t.low - b.low - 0.01;
  if (!t.turned) return good(a, t.item, t.x - b.x, y, t.z - b.z, t.size);
  const own = new Art(),
    g = new T.Group();
  good(own, t.item, -b.x, y, -b.z, t.size);
  own.mesh(g);
  g.position.set(t.x, 0, t.z);
  g.rotation.y = Math.PI / 2;
  root.add(g);
}
/** A bed of straw over the boards at the bottom. */
export function bedding(a: Art, w: number, d: number) {
  const iw = w - 0.085,
    id = d - 0.085;
  a.box('#c39a4b', 0, STRAW - 0.071, 0, iw, 0.13, id);
  const n = Math.round(26 * iw * id) + 5;
  for (let i = 0; i < n; i++) {
    // Spread out evenly, each in another direction.
    const x = (((i * 0.618) % 1) - 0.5) * (iw - 0.1),
      z = ((((i * 0.382 + 0.13) * 1.7) % 1) - 0.5) * (id - 0.1),
      turn = i * 2.4,
      far = Math.min(0.09, (iw / 2 - Math.abs(x)) * 0.9, (id / 2 - Math.abs(z)) * 0.9),
      u = Math.sin(turn) * far,
      v = Math.cos(turn) * far;
    a.beam(['#e3c06e', '#d2aa57', '#b58a3f'][i % 3], [x - u, STRAW - 0.004, z - v], [x + u, STRAW, z + v], 0.011);
  }
}
