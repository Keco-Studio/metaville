/** Zoom stops from the full town view to a close-up. */
export const zoomLevels = (least: number, most = 4): number[] => [least, ...[0.5, 1, 2, 3, 4, ...(most > 4 ? [most] : [])].filter(z => z > least * 1.15)];
/** The next size up or down from here. */
export function nextZoom(now: number, up: boolean, least: number, /** The size it opens with, where that is more. */ most = 4): number {
  const all = zoomLevels(least, most), more = all.filter(z => z > now * 1.02), less = all.filter(z => z < now * 0.98); return up ? more[0] ?? Math.max(now, all.at(-1)!) : less.at(-1) ?? Math.min(now, least);
}

/** How far a finger on a pad goes for one step, how soon after one step the next may come, and how long a wheel rests between two notches. */
const STEP = 60, PACE = 140, REST = 60;
/** Turns the moves of a wheel, or of two fingers on a pad, into steps. Up is nearer, and above 0. The first move counts, however small: some mice tell of a notch as 40, others as 4.
 * After that every notch of a wheel is a step, however fast they come, and a browser may tell of several in one go. A pad tells of many moves of any length close together: those add up, and what is left over counts for the next step. */
export class Wheel {
  /** How far the first move of this turn went. */ private notch = 0; private sum = 0; private way = 0; private last = -Infinity; private stepped = -Infinity; /** What the second move told of the rest: notches with a rest between them, or fingers that slide. It holds until they stop. */ private kind: 'wheel' | 'pad' | null = null;
  turn(e: { deltaY: number; deltaMode: number; ctrlKey: boolean }, ms: number): number {
    const way = Math.sign(e.deltaY); if (!way) return 0;
    const by = Math.abs(e.deltaY), gap = ms - this.last, fresh = way !== this.way || gap > 200, far = by * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1) * (e.ctrlKey ? 6 : 1);
    this.way = way; this.last = ms;
    // Whole notches: lines, or as many dots as a browser makes of a notch. Two fingers on a pad hardly ever hit that.
    const whole = e.deltaMode ? Math.max(1, Math.round(by / (e.deltaMode === 1 ? 3 : 1))) : by % 120 === 0 ? by / 120 : by % 100 === 0 ? by / 100 : by === 40 ? 1 : 0;
    // Small moves with a rest between them are those of a wheel too. Fingers that pinch slowly rest as well.
    if (fresh) { this.kind = null; this.notch = by; } else this.kind ??= gap >= REST && by >= 4 && !e.ctrlKey ? 'wheel' : 'pad';
    const n = whole || (fresh || (/* What trails after a notch is no other one. */ this.kind === 'wheel' && by * 2 >= this.notch && !e.ctrlKey) ? 1 : 0);
    if (n) { this.sum = 0; this.stepped = ms; return -way * Math.min(4, n); }
    // A swipe goes on by itself for a while: it is not to run through all sizes at once.
    this.sum = Math.min(this.sum + far, 2 * STEP);
    if (this.sum < STEP || ms - this.stepped < PACE) return 0;
    this.sum -= STEP; this.stepped = ms; return -way;
  }
}
