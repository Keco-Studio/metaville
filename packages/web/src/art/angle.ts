/**
 * The ground is seen straight on from above, so roads run straight across and straight up and down, squeezed to two thirds
 * of their depth. Houses stand turned on it: the long front wall faces down and a little to the right, and one end wall to the left.
 */
export const TW = 48;
export const TH = 32;
/** Where a place on the map lies in the picture. */
export const spot = (x: number, y: number): [number, number] => [x * TW, y * TH];

/** How fast the foot of the front wall climbs to the right, and how fast the foot of the end wall falls to the right. */
export const RISE = 0.37;
export const FALL = 0.65;
const COS = 0.8, SIN = 0.6;
/** How much of its ground a building fills, so that it still fits once turned. */
const FRONT = 0.82, SIDE = 0.95;

/** How wide the two visible walls of a building are in the picture. */
export const plan = (w: number, h: number): { front: number; side: number; rise: number; fall: number } =>
  ({ front: Math.round(w * FRONT * TW * COS), side: Math.round(h * SIDE * TW * SIN), rise: RISE, fall: FALL });

/** Whether someone at x, y is nearer the viewer than a turned building, and so is drawn over it. */
export function inFront(b: { x: number; y: number; w: number; h: number }, x: number, y: number): boolean {
  const { front, side } = plan(b.w, b.h), dx = (x - b.x - b.w / 2) * TW, dy = (y - b.y - b.h / 2) * TH;
  // How far that is forward from the middle of the building, and how far along its front.
  const out = (dy + dx * RISE) / (RISE + FALL), along = dx - out;
  if (out > side / 2 || along < -front / 2) return true;
  // The corners stick out a little past the building's own ground.
  return out > -side / 2 && along < front / 2 && dy > 0;
}
/** Whether that place on the ground, in dots of the picture, is under a turned building, or as close to one as `gap`. */
export function under(b: { x: number; y: number; w: number; h: number; /** A hut fills only this much of its front. */ hut?: boolean }, x: number, y: number, gap = 0): boolean {
  const full = plan(b.w, b.h), front = full.front * (b.hut ? 0.78 : 1), side = full.side * (b.hut ? 0.8 : 1), dx = x - (b.x + b.w / 2) * TW, dy = y - (b.y + b.h / 2) * TH, out = (dy + dx * RISE) / (RISE + FALL);
  return Math.abs(out) < side / 2 + gap && Math.abs(dx - out) < front / 2 + gap;
}
