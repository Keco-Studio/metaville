/** How often somebody's breath is seen in the cold, and how long it hangs in the air. */
export const BREATH = 3000;
const HANGS = 1500;
/** The two puffs of a breath, in dots from the mouth, for somebody who looks to the right. They grow as they thin. None between two breaths. */
export function breathAt(ms: number): { x: number; y: number; alpha: number; size: number }[] {
  const t = (ms % BREATH) / HANGS; if (t >= 1) return [];
  return [0, 1].map(i => ({ x: 4 + i * 5 + (9 + i * 6) * t, y: -i * 2 - (8 + i * 5) * t, alpha: 0.85 * (1 - t), size: 0.35 + i * 0.1 + 0.45 * t }));
}
