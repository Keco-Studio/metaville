type Box = { x: number; y: number; w: number; h: number };
/** Fractions that keep the pixels even. Any smaller and people are specks. */
const STEPS = [1, 1 / 2, 1 / 3];
/** Room for the roofs, which rise above the ground a building stands on, and for a little land around. */
const ABOVE = 150, AROUND = 40;

/** Where to look, and from how far, to have every building in view, and below them as much of the fields as there is room for. Null when the view is too small for that. */
export function fitTown(buildings: Box[], width: number, height: number, fields: Box[] = [], fine = false): { x: number; y: number; zoom: number } | null {
  if (buildings.length === 0) return null;
  const left = Math.min(...buildings.map(b => b.x)) - AROUND, right = Math.max(...buildings.map(b => b.x + b.w)) + AROUND, top = Math.min(...buildings.map(b => b.y)) - ABOVE, end = Math.max(...buildings.map(b => b.y + b.h)) + AROUND;
  const most = Math.min(width / (right - left), height / (end - top));
  // Dots too fine to see need not be even.
  const zoom = fine ? (most < 1 / 4 ? undefined : Math.min(1 / 2, most)) : STEPS.find(z => z <= most);
  if (zoom === undefined) return null;
  const low = Math.max(end, ...fields.map(f => f.y + f.h + AROUND)), room = height / zoom;
  return { x: (left + right) / 2, y: low - top <= room ? (top + low) / 2 : top + room / 2, zoom };
}

/** How many dots to paint for each point of the page. A phone has room for the whole town only if every dot of its screen counts. */
export const densityFor = (buildings: Box[], width: number, height: number, dots: number): number =>
  (dots <= 1 || fitTown(buildings, width, height) || !fitTown(buildings, width * dots, height * dots, [], true) ? 1 : dots);
