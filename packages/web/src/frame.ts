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
