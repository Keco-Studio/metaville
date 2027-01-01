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
