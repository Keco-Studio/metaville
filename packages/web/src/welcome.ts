import type { Building, CharacterView, Id } from '@metaville/shared';
import { inFront } from './art/angle';

const COMPANY = 5;
/** How far up the map a roof hides people, measured from the middle of its building, in tiles. */
const ROOF = 5;

/** Who to open on: someone awake and in plain view, in company if possible, and close to the market. */
export function welcome(people: CharacterView[], buildings: Building[], sizes: Record<string, { w: number; h: number }>): Id | null {
  const market = buildings.find(b => b.kind === 'market')?.pos;
  const hidden = ({ pos: { x, y } }: CharacterView): boolean => buildings.some(b => {
    const { w, h } = sizes[b.kind] ?? { w: 1, h: 1 };
    return !inFront({ ...b.pos, w, h }, x + 0.5, y + 0.5) && Math.abs(x + 0.5 - b.pos.x - w / 2) < w / 2 + 1 && b.pos.y + h / 2 - y < ROOF;
  });
  const score = (p: CharacterView): number => {
    const far = (q: { x: number; y: number }): number => Math.hypot(q.x - p.pos.x, q.y - p.pos.y);
    return (p.status === 'awake' ? 100 : 0) - (hidden(p) ? 50 : 0) + people.filter(o => o !== p && o.status === 'awake' && far(o.pos) <= COMPANY).length * 2 + (market ? 3 * Math.max(0, 1 - far(market) / 40) : 0);
  };
  let best: CharacterView | undefined;
  for (const p of people) if (!best || score(p) > score(best)) best = p;
  return best?.id ?? null;
}
