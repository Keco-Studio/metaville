type Pet = { at: { x: number; y: number }; to: { x: number; y: number }; home: { x: number; y: number }; wait: number };
const LIT = 0.65, SIDE_BY_SIDE = 0.6;

/** By lamplight and in the wet a chicken goes to its own place by the house. True once it sits there. */
export function roost(p: Pet, lamps: number, place: number, wet = false): boolean {
  if (lamps <= LIT && !wet) return false;
  p.to = { x: p.home.x + place * SIDE_BY_SIDE, y: p.home.y };
  return Math.hypot(p.to.x - p.at.x, p.to.y - p.at.y) <= 0.06;
}

export const LEAP_MS = 1100;
/** A beast striking, `ms` after it began: how much of the way it has leapt, how far the other is knocked aside, and whether they are red with the blow. Null when it is over. */
export function leap(ms: number, still = false): { toward: number; flinch: number; red: boolean } | null {
  if (ms < 0 || ms >= LEAP_MS) return null;
  const t = ms / LEAP_MS, red = t > 0.3 && t < 0.75;
  if (still) return { toward: 0, flinch: 0, red };
  // Quick in, slower back.
  const toward = t < 0.35 ? (t / 0.35) ** 2 * 0.75 : 0.75 * (1 - (t - 0.35) / 0.65);
  return { toward, flinch: t > 0.3 ? 9 * Math.sin(Math.min(1, (t - 0.3) / 0.5) * Math.PI) : 0, red };
}
