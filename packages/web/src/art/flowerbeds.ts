/** How much of the front is left free on either side of the door, in tiles. */
const DOORWAY = 0.6;
/** Where along a front of this width the clumps stand, those that were planted first by the door. */
export function clumpsAt(w: number, door: number, n: number): number[] {
  const left = Math.max(0.3, door - DOORWAY), right = Math.min(w - 0.3, door + DOORWAY), many = left > w - right ? [3, 2] : [2, 3];
  const row = (from: number, to: number, k: number): number[] => Array.from({ length: k }, (_, i) => from + ((to - from) * i) / Math.max(1, k - 1));
  const a = row(left, 0.15, many[0]!), b = row(right, w - 0.15, many[1]!), out: number[] = [];
  for (let i = 0; i < 3; i++) for (const side of [a, b]) if (side[i] !== undefined) out.push(side[i]!);
  return out.slice(0, n);
}
/** Which wild flowers a clump is, the same whenever it is looked at. */
export const posyOf = (id: string, i: number): number => ([...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) + i * 5) % 6;
/** One of the drops that fall from the hand of whoever waters them, in dots from there. */
export function dropAt(ms: number, i: number): { x: number; y: number; alpha: number } { const t = ((ms + i * 190) % 760) / 760; return { x: 4 + i * 3 + 7 * t, y: 20 * t * t, alpha: 1 - 0.6 * t }; }
