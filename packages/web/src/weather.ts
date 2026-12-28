import { sizeOf, type Building, type Disaster, type ResourceNode, type Season, type Terrain, type Weather } from '@metaville/shared';
import { P, Sprite, at, cl, fl, hash, noise, rgb } from './art/pixels';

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
export const FALL = 256;
/** A square of rain or snow that repeats without a seam. */
export function fallSheet(f: Fall): Uint8ClampedArray {
  const out = new Uint8ClampedArray(FALL * FALL * 4), put = (x: number, y: number, a: number, c = [226, 238, 255]): void => { const k = ((fl(y) & 255) * FALL + (fl(x) & 255)) * 4; if (out[k + 3]! < a) out.set([...c, a], k); };
  for (let i = 0; i < f.n; i++) {
    const x = hash(i, 1, 91) * FALL, y = hash(i, 2, 91) * FALL, near = hash(i, 3, 91);
    if (f.snow) { const r = near > 0.7 ? 2 : near > 0.3 ? 1 : 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.abs(a) + Math.abs(b) <= r) put(x + a, y + b, 235, [255, 255, 255]); }
    else { const long = 9 + near * 11; for (let j = 0; j < long; j++) put(x + (j * f.aside) / f.down, y + j, 70 + near * 110); }
  }
  return out;
}
/** A drop landing. */
export function splash(): Sprite { const s = new Sprite(9, 5); for (const [x, y] of [[2, 3], [3, 4], [4, 4], [5, 4], [6, 3], [1, 1], [7, 1], [4, 1]] as const) s.px(x, y, P.water[5]!); return s; }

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
/** One trace: a puddle, a crack, burnt ground or withered stalks. */
export function paintMark(kind: Disaster['kind'], v: number): Sprite {
  if (kind === 'blight') {
    const s = new Sprite(48, 38), dry = [rgb('#4a3440'), rgb('#6f5a58'), rgb('#978470'), rgb('#bdac8c')]; for (let i = 0; i < 12; i++) { const x = 5 + i * 3.4, tall = 14 + hash(i, v, 131) * 17, lean = (hash(i, v, 132) - 0.5) * 16; for (let j = 0; j < tall; j++) { const X = x + lean * (j / tall) ** 2; s.px(X, 36 - j, at(dry, cl(0.3 + j / tall * 0.7))); s.px(X + 1, 36 - j, dry[0]!); } }
    return s.outline();
  }
  if (kind === 'quake') {
    const s = new Sprite(64, 34); let y = 10 + hash(v, 1, 133) * 12;
    for (let x = 3; x < 61; x++) { y = cl(y + (hash(fl(x / 3), v, 134) - 0.5) * 3.4, 4, 28); const thick = 1 + 3 * Math.sin((x / 64) * Math.PI) * hash(fl(x / 5), v, 135); for (let j = 0; j <= thick; j++) s.px(x, y + j, P.soil[0]!); s.px(x, y + thick + 1, P.dirt[1]!); if (x % 13 === 6 + v) for (let j = 1; j < 9; j++) { s.px(x + j / 2, y - j, P.soil[0]!); s.px(x + j / 2 + 1, y - j, P.soil[1]!); } }
    return s;
  }
  const s = new Sprite(66, 36), wet = kind === 'flood';
  for (let y = 0; y < 36; y++) for (let x = 0; x < 66; x++) {
    const far = Math.hypot((x - 33) / 32, (y - 18) / 17) + (noise(x / 9, y / 6, 140 + v) - 0.5) * 0.7;
    if (far > 0.9) continue;
    if (wet) s.px(x, y, far > 0.82 ? P.water[2]! : at(P.water, cl(0.55 + (noise(x / 12, y / 3, 150 + v) - 0.5) * 0.7)));
    else if (far < 0.62 || hash(x, y, v) < (0.9 - far) * 3) s.px(x, y, hash(x, y, 160 + v) > 0.985 ? P.red[3]! : at([rgb('#241a2c'), rgb('#33262f'), rgb('#4a3a3e'), rgb('#6d5c5a')], cl(noise(x / 5, y / 4, 141 + v) * 0.9)));
  }
  return s;
}
