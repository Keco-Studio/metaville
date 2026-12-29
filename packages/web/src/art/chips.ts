import { hash } from './pixels';

/** How long each of the four pictures of a stroke is shown. The blade comes down with the third. */
export const STROKE = 210;
const DOWN = 2, FLIGHT = STROKE * 2 - 30;
/** Where the chips are that a stroke has knocked off, from where it struck, in dots. None while the blade is raised. */
export function chipsAt(ms: number): { x: number; y: number }[] {
  const stroke = Math.floor(ms / (STROKE * 4)), t = ms - stroke * STROKE * 4 - DOWN * STROKE; if (t < 0 || t >= FLIGHT) return [];
  const s = t / 1000;
  return [0, 1, 2, 3, 4].map(i => ({ x: (i % 2 ? -1 : 1) * (30 + 50 * hash(stroke, i, 11)) * s, y: -(80 + 50 * hash(stroke, i, 12)) * s + 420 * s * s }));
}
