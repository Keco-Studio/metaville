/** A picture where it stands on the ground: its left top corner, its size, and where there is anything to see in it. */
export type Pane = { x: number; y: number; w: number; h: number; solid(x: number, y: number): boolean };
/** How far apart the places are that are looked at, and how many of them have to be covered before it counts. */
const STEP = 12, ENOUGH = 4;

/** Whether what stands in front hides part of what is behind it. */
export function covers(front: Pane, behind: Pane): boolean {
  const x0 = Math.max(front.x, behind.x), y0 = Math.max(front.y, behind.y), x1 = Math.min(front.x + front.w, behind.x + behind.w), y1 = Math.min(front.y + front.h, behind.y + behind.h); let n = 0;
  for (let y = y0 + STEP / 2; y < y1; y += STEP) for (let x = x0 + STEP / 2; x < x1; x += STEP) if (front.solid(x - front.x, y - front.y) && behind.solid(x - behind.x, y - behind.y) && ++n >= ENOUGH) return true;
  return false;
}

/** Which of the things in front of somebody turn see-through, given the places on them that each one hides, a bit for each. What they hide together counts. */
export function veils<T>(hidden: ReadonlyMap<T, number>): Set<T> {
  let all = 0, n = 0; for (const bits of hidden.values()) all |= bits;
  for (let rest = all; rest; rest &= rest - 1) n++;
  return new Set(n < 2 ? [] : [...hidden].flatMap(([thing, bits]) => (bits ? [thing] : [])));
}
