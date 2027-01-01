import { clamp } from './space';

/** Ratio of visible world spans. Pixel deltas accumulate continuously,
 * including very small trackpad scrolls and the browser's pinch gesture. */
export function wheelSpan(e: WheelEvent) {
  const units = e.deltaMode === 1 ? 26 : e.deltaMode === 2 ? innerHeight : 1;
  const amount = e.deltaY * units * (e.ctrlKey ? 0.008 : 0.00162);
  return Math.exp(clamp(amount, -0.416, 0.416));
}
