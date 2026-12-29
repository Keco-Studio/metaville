/** How often a pebble is thrown, and how far it gets, in tiles. */
export const PEBBLE = 5200, REACH = 3.6;
/** Where it touches the water, and when. */
const TOUCH = [{ far: 1.5, at: 420 }, { far: 2.7, at: 760 }, { far: REACH, at: 1040 }], /** How high the hop before each touch goes, in dots. */ HOPS = [14, 9, 5], FADES = 1500;
/** The pebble, how far out and how high, and the rings it has left on the water. */
export function pebbleAt(ms: number): { stone: { far: number; up: number } | null; rings: { far: number; size: number; alpha: number }[] } {
  const t = ms % PEBBLE, i = TOUCH.findIndex(p => t < p.at), from = TOUCH[i - 1] ?? { far: 0, at: 0 }, to = TOUCH[i], k = to ? (t - from.at) / (to.at - from.at) : 0;
  return {
    stone: to ? { far: from.far + (to.far - from.far) * k, up: 4 * HOPS[i]! * k * (1 - k) + (i === 0 ? 16 * (1 - k) : 0) } : null,
    rings: TOUCH.flatMap(p => { const age = (t - p.at) / FADES; return age >= 0 && age < 1 ? [{ far: p.far, size: 0.6 + 1.3 * age, alpha: 1 - age * age }] : []; }),
  };
}
