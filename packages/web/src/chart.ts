export type Point = { x: number; y: number | null };
type Options = { w: number; h: number; label: string; unit: string };
type Spot = [x: number, y: number];
const EDGE = 4, LEFT = 30;
const plain = (n: number): string => String(Math.round(n * 100) / 100);

/** Where everything goes, and the same in words. */
export function shapeOf(points: Point[], { w, h, label, unit }: Options): { lines: Spot[][]; dots: Spot[]; low: number; high: number; text: string } {
  const ys = points.flatMap(p => (p.y === null ? [] : [p.y])), low = Math.min(...ys), high = Math.max(...ys);
  if (ys.length === 0) return { lines: [], dots: [], low: 0, high: 0, text: `${label}: nothing yet` };
  const x0 = points[0]!.x, wide = points.at(-1)!.x - x0 || 1, tall = high - low;
  const runs: Spot[][] = [[]];
  for (const p of points) if (p.y === null) runs.push([]); else runs.at(-1)!.push([LEFT + (p.x - x0) / wide * (w - LEFT - EDGE), tall === 0 ? h / 2 : h - EDGE - (p.y - low) / tall * (h - 2 * EDGE)]);
  const last = ys.at(-1)!;
  return { lines: runs.filter(r => r.length > 1), dots: runs.filter(r => r.length === 1).map(r => r[0]!), low, high, text: ys.length === 1 || tall === 0 ? `${label}: ${plain(last)} ${unit}` : `${label}: ${plain(last)} ${unit} now, between ${plain(low)} and ${plain(high)}` };
}

const svg = (tag: string, at: Record<string, string | number>, text = ''): SVGElement => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v));
  if (text) e.textContent = text;
  return e;
};
/** A small line chart. Gaps stay gaps. */
export function line(points: Point[], o: Options): SVGElement {
  const s = shapeOf(points, o), root = svg('svg', { viewBox: `0 0 ${o.w} ${o.h}`, role: 'img', 'aria-label': s.text, class: 'chart' });
  for (const y of [EDGE, o.h - EDGE]) root.append(svg('line', { x1: 0, x2: o.w, y1: y, y2: y, class: 'grid' }));
  for (const l of s.lines) root.append(svg('polyline', { points: l.map(p => p.map(n => n.toFixed(1)).join()).join(' ') }));
  for (const [cx, cy] of s.dots) root.append(svg('circle', { cx, cy, r: 2.5 }));
  if (s.lines.length + s.dots.length > 0) { root.append(svg('text', { x: 2, y: EDGE + 9 }, plain(s.high))); if (s.high !== s.low) root.append(svg('text', { x: 2, y: o.h - EDGE - 3 }, plain(s.low))); }
  return root;
}
