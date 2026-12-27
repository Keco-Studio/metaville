type Box = { x: number; y: number; w: number; h: number };
/** Fractions that keep the pixels even. Any smaller and people are specks. */
const STEPS = [1, 1 / 2, 1 / 3];
/** Room for the roofs, which rise above the ground a building stands on, and for a little land around. */
const ABOVE = 150, AROUND = 40;

/** Where to look, and from how far, to have every building in view. Null when the view is too small for that. */
export function fitTown(buildings: Box[], width: number, height: number): { x: number; y: number; zoom: number } | null {
  if (buildings.length === 0) return null;
  const left = Math.min(...buildings.map(b => b.x)) - AROUND, right = Math.max(...buildings.map(b => b.x + b.w)) + AROUND, top = Math.min(...buildings.map(b => b.y)) - ABOVE, end = Math.max(...buildings.map(b => b.y + b.h)) + AROUND;
  const zoom = STEPS.find(z => (right - left) * z <= width && (end - top) * z <= height);
  return zoom === undefined ? null : { x: (left + right) / 2, y: (top + end) / 2, zoom };
}
