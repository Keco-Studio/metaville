export type Point = readonly [number, number];
/** Where somebody is who goes from point to point at an even pace, `t` running from 0 to 1, and whether they are on their way to the left. */
export function onTheWay(points: readonly Point[], t: number): { x: number; y: number; left: boolean } {
  const parts = points.slice(1).map((b, i) => ({ a: points[i]!, b, long: Math.hypot(b[0] - points[i]![0], b[1] - points[i]![1]) })), whole = parts.reduce((n, p) => n + p.long, 0);
  let far = Math.max(0, Math.min(1, t)) * whole;
  for (const [i, { a, b, long }] of parts.entries()) {
    if (far <= long || i === parts.length - 1) { const k = long ? Math.min(1, far / long) : 1; return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, left: b[0] < a[0] }; }
    far -= long;
  }
  const [x, y] = points[0] ?? [0, 0]; return { x, y, left: false };
}
export const lengthOf = (points: readonly Point[]): number => points.slice(1).reduce((n, b, i) => n + Math.hypot(b[0] - points[i]![0], b[1] - points[i]![1]), 0);

/** The way round what is in the way, from one place on the ground to another, over a net of squares; or null if there is none close by. */
export function roundAbout(from: Point, to: Point, open: (x: number, y: number) => boolean, net = 12, wide = 20): [number, number][] | null {
  const seen = (a: Point, b: Point): boolean => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4); for (let i = 1; i < n; i++) if (!open(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false; return true; };
  if (seen(from, to)) return [[to[0], to[1]]];
  // Counted from where they begin, so that they begin on the net.
  const goal: [number, number] = [Math.round((to[0] - from[0]) / net), Math.round((to[1] - from[1]) / net)], left = Math.min(0, goal[0]) - wide, top = Math.min(0, goal[1]) - wide, cols = Math.max(0, goal[0]) + wide - left + 1, rows = Math.max(0, goal[1]) + wide - top + 1;
  if (cols * rows > 20_000) return null; const at = (k: number): [number, number] => [from[0] + ((k % cols) + left) * net, from[1] + (Math.floor(k / cols) + top) * net], first = -top * cols - left, came = new Int32Array(cols * rows).fill(-1), next = [first]; came[first] = first; let end = -1;
  for (let h = 0; h < next.length && end < 0; h++) {
    const c = next[h]!, p = at(c); if (Math.hypot(p[0] - to[0], p[1] - to[1]) <= net && seen(p, to)) { end = c; break; }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const x = (c % cols) + a, y = Math.floor(c / cols) + b, n = y * cols + x; if (x < 0 || y < 0 || x >= cols || y >= rows || came[n]! >= 0) continue; if (!open(...at(n))) continue; came[n] = c; next.push(n); }
  }
  if (end < 0) return null;
  const all: Point[] = [to]; for (let k = end; k !== first; k = came[k]!) all.push(at(k)); all.push(from); all.reverse();
  const kept: [number, number][] = []; for (let i = 0; i < all.length - 1;) { let k = all.length - 1; while (k > i + 1 && !seen(all[i]!, all[k]!)) k--; kept.push([all[k]![0], all[k]![1]]); i = k; } return kept;
}
