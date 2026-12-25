/** Mulberry32. The whole generator state is `rng.s`, so it saves and replays with the world. */
export function next(rng: { s: number }): number {
  rng.s = (rng.s + 0x6d2b79f5) | 0;
  let t = Math.imul(rng.s ^ (rng.s >>> 15), 1 | rng.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A whole number from min to max, both included. */
export const int = (rng: { s: number }, min: number, max: number): number =>
  min + Math.floor(next(rng) * (max - min + 1));

export const pick = <T>(rng: { s: number }, xs: T[]): T => xs[int(rng, 0, xs.length - 1)]!;
