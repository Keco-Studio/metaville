type Pet = { at: { x: number; y: number }; to: { x: number; y: number }; home: { x: number; y: number }; wait: number };
const LIT = 0.65, SIDE_BY_SIDE = 0.6;

/** By lamplight a chicken goes to its own place by the house. True once it sits there asleep. */
export function roost(p: Pet, lamps: number, place: number): boolean {
  if (lamps <= LIT) return false;
  p.to = { x: p.home.x + place * SIDE_BY_SIDE, y: p.home.y };
  return Math.hypot(p.to.x - p.at.x, p.to.y - p.at.y) <= 0.06;
}
