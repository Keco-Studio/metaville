type Box = { x: number; y: number; w: number; h: number };
/** Fractions that keep the pixels even. */
const STEPS = [1, 1 / 2, 1 / 3];
/** Any smaller and people are specks. */
const LEAST = 1 / 4;
/** Room for the roofs, which rise above the ground a building stands on, and for a little land around. */
const ABOVE = 150, AROUND = 40;

/** Where to look, and from how far, to have every building in view, and below them as much of the fields as there is room for. `covers` lies on top of the picture, in its dots; no house should be under it. Null when the view is too small for that. */
export function fitTown(buildings: Box[], width: number, height: number, fields: Box[] = [], fine = false, covers: Box[] = []): { x: number; y: number; zoom: number } | null {
  if (buildings.length === 0) return null;
  const left = Math.min(...buildings.map(b => b.x)) - AROUND, right = Math.max(...buildings.map(b => b.x + b.w)) + AROUND, top = Math.min(...buildings.map(b => b.y)) - ABOVE, end = Math.max(...buildings.map(b => b.y + b.h)) + AROUND;
  const most = Math.min(width / (right - left), height / (end - top));
  // Dots too fine to see need not be even.
  if (most < LEAST) return null;
  // Even pixels if they can be had. A town a little too tall for that is still better seen whole.
  const zoom = fine ? Math.min(1 / 2, most) : STEPS.find(z => z <= most) ?? most;
  const low = Math.max(end, ...fields.map(f => f.y + f.h + AROUND)), room = height / zoom;
  const x = (left + right) / 2, y = low - top <= room ? (top + low) / 2 : top + room / 2;
  // How far down the picture has to go for that, but never so far that the lowest house leaves it.
  const hidden = buildings.flatMap(b => { const l = (b.x - x) * zoom + width / 2, t = (b.y - ABOVE - y) * zoom + height / 2, e = (b.y + b.h - y) * zoom + height / 2; return covers.filter(c => l < c.x + c.w && l + b.w * zoom > c.x && t < c.y + c.h && e > c.y).map(c => c.y + c.h - t); });
  return { x, y: y - Math.max(0, Math.min(Math.max(0, ...hidden), height / 2 - (end - y) * zoom)) / zoom, zoom };
}

/** How many dots to paint for each point of the page. A phone has room for the whole town only if every dot of its screen counts. */
export const densityFor = (buildings: Box[], width: number, height: number, dots: number): number =>
  (dots <= 1 || (fitTown(buildings, width, height)?.zoom ?? 0) >= STEPS.at(-1)! || !fitTown(buildings, width * dots, height * dots, [], true) ? 1 : dots);

/** How large the picture may be, from `least`, at which the whole town fits, up. Whole numbers and a half keep the pixels even. */
export const zoomLevels = (least: number, most = 4): number[] => [least, ...[0.5, 1, 2, 3, 4, ...(most > 4 ? [most] : [])].filter(z => z > least * 1.15)];
/** The next size up or down from here. */
export function nextZoom(now: number, up: boolean, least: number, /** The size it opens with, where that is more. */ most = 4): number {
  const all = zoomLevels(least, most), more = all.filter(z => z > now * 1.02), less = all.filter(z => z < now * 0.98); return up ? more[0] ?? Math.max(now, all.at(-1)!) : less.at(-1) ?? Math.min(now, least);
}
/** Where to look so that what is under this point stays there. `off` is how far the point is from the middle of the picture. */
export const keepUnder = (eye: { x: number; y: number }, off: { x: number; y: number }, was: number, is: number): { x: number; y: number } => ({ x: eye.x + off.x / was - off.x / is, y: eye.y + off.y / was - off.y / is });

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
