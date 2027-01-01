import { sizeOf, type Building, type Disaster, type ResourceNode, type Season, type Terrain, type Weather } from '@metaville/shared';
import { fl, hash } from './noise';

type Kind = Weather['kind'];
const NAMES: Record<Kind, string> = { clear: 'clear', rain: 'rain', storm: 'storm', drought: 'drought', snow: 'snow' };
const HAZE: Record<Kind, number> = { clear: 0xffffff, rain: 0xb9c6e2, storm: 0x8d9ac4, drought: 0xffe0a4, snow: 0xeaf0fb };
const AIR: Record<Season, number> = { spring: 0xffffff, summer: 0xffffff, autumn: 0xfff0dc, winter: 0xf4f8ff };

export const multiply = (a: number, b: number): number => [16, 8, 0].reduce((sum, n) => sum | (Math.round((((a >> n) & 255) * ((b >> n) & 255)) / 255) << n), 0);
/** What the weather and the season do to the light. */
export const hazeOf = (w: Kind, s: Season): number => multiply(HAZE[w], AIR[s]);
/** How dim shadows get under cloud, and how far lamps are turned up by day. */
export const cloudOf = (w: Kind): { shadows: number; lamps: number } => (w === 'storm' ? { shadows: 0.3, lamps: 0.6 } : w === 'rain' ? { shadows: 0.45, lamps: 0.25 } : w === 'snow' ? { shadows: 0.6, lamps: 0.15 } : { shadows: 1, lamps: 0 });
export const climateText = (w: Kind, s: Season): string => `${s[0]!.toUpperCase()}${s.slice(1)}, ${NAMES[w]}`;

/** Drops in each square of falling weather, and how fast it goes, in pixels a second. */
export type Fall = { n: number; snow: boolean; down: number; aside: number };
export function fallOf(w: Kind, still: boolean): Fall {
  const n = still ? 0 : w === 'storm' ? 190 : w === 'rain' ? 95 : w === 'snow' ? 80 : 0;
  return { n, snow: w === 'snow', down: w === 'snow' ? 46 : w === 'storm' ? 760 : 560, aside: w === 'storm' ? -300 : w === 'rain' ? -110 : 12 };
}

const BURNS = 1500;
/** Whether trees are still on fire so many ticks after a wildfire struck. */
export const burning = (age: number, weather: Weather['kind']): boolean => age < BURNS && !['rain', 'storm', 'snow'].includes(weather);

export type Mark = { x: number; y: number; v: number };
type Place = { width: number; height: number; terrain: Terrain[]; buildings: Building[]; nodes: ResourceNode[]; sizes: Record<string, { w: number; h: number }> };
const MOST = 70;
/** Where a disaster left its traces, in tiles. Always the same for the same town. */
export function marksOf(kind: Disaster['kind'], w: Place): Mark[] {
  const out: Mark[] = [], ground = (x: number, y: number): Terrain | undefined => (x < 0 || y < 0 || x >= w.width || y >= w.height ? undefined : w.terrain[y * w.width + x]);
  const put = (x: number, y: number): void => { const t = ground(fl(x), fl(y)); if (t && t !== 'water' && t !== 'wall') out.push({ x, y, v: fl(hash(fl(x), fl(y), 122) * 6) }); };
  const loose = (x: number, y: number, chance: number): void => { if (hash(x, y, 121) < chance) put(x + 0.3 + hash(x, y, 123) * 0.4, y + 0.3 + hash(x, y, 124) * 0.4); };
  if (kind === 'blight') for (const n of w.nodes) { if (n.kind === 'field') for (let i = -2; i < 3; i++) put(n.pos.x + i + 0.5, n.pos.y + (i & 1) + 0.95); }
  if (kind === 'wildfire') for (const n of w.nodes) if (n.kind === 'tree' && n.amount <= 0) put(n.pos.x + 0.5, n.pos.y + 0.6);
  if (kind === 'quake') for (const b of w.buildings) { const d = sizeOf(w.sizes, b); for (let y = b.pos.y; y <= b.pos.y + d.h + 1; y++) for (let x = b.pos.x - 2; x <= b.pos.x + d.w + 1; x++) if (x < b.pos.x || x >= b.pos.x + d.w || y >= b.pos.y + d.h) loose(x, y, 0.3); }
  if (kind === 'flood') for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) if (ground(x, y) !== 'water' && [-3, -2, -1, 1, 2, 3].some(n => ground(x + n, y) === 'water' || ground(x, y + n) === 'water')) loose(x, y, 0.3);
  // When there are too many, a fair share from all over town rather than only its top.
  return out.length <= MOST ? out : out.sort((a, b) => hash(fl(a.x), fl(a.y), 125) - hash(fl(b.x), fl(b.y), 125)).slice(0, MOST);
}
