export const hash = (x: number, y: number, s = 0): number => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** A steady number for a name or id. */
export const seedOf = (text: string): number => {
  let h = 7;
  for (const c of text) h = (Math.imul(h, 31) + c.codePointAt(0)!) | 0;
  return h >>> 0;
};
export const fl = Math.floor;
export const cl = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Smooth noise from 0 to 1. With a period it repeats after that many cells. */
export function noise(x: number, y: number, s = 0, period = 0): number {
  const i = fl(x),
    j = fl(y),
    w = (n: number): number => (period ? ((n % period) + period) % period : n);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(
    mix(hash(w(i), w(j), s), hash(w(i + 1), w(j), s), u),
    mix(hash(w(i), w(j + 1), s), hash(w(i + 1), w(j + 1), s), u),
    v
  );
}
