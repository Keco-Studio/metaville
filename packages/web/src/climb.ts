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
