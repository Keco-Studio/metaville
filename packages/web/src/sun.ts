/** Where the shade of a point falls that is one unit up, how dark shade is, and whether the moon makes it. */
export type Sun = { x: number; y: number; strength: number; moon: boolean };
const RISE = 5.3,
  SET = 20.2;
const ease = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** The sun goes from the right in the morning over to the left in the evening, and after it the moon does the same. */
export function sunAt(hour: number): Sun {
  const h = ((hour % 24) + 24) % 24,
    moon = h < RISE || h >= SET,
    t = moon ? ((h - SET + 24) % 24) / (24 - SET + RISE) : (h - RISE) / (SET - RISE);
  const high = Math.sin(Math.PI * t),
    long = Math.min(moon ? 1.1 : 1.9, 0.5 / (0.12 + high));
  return {
    x: -Math.cos(Math.PI * t) * long,
    y: 0.26 + 0.14 * high,
    strength: (moon ? 0.5 : 0.36 + 0.1 * high) * ease(Math.min(t, 1 - t) * (moon ? 9 : 16)),
    moon,
  };
}
