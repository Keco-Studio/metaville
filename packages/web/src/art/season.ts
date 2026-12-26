import type { Season } from '@metaville/shared';
import { P, blend, hash, ramp, rgb, type RGB, type Ramp, type Sprite } from './pixels';

/** The greens of the town, tone for tone, as each season wears them. Summer is the art as it was painted. */
type Greens = { grass: Ramp; leaf: Ramp; leaf2: Ramp; olive: Ramp };
export const SNOW = rgb('#f2f6fb');
export const GREENS: Record<Season, Greens> = {
  spring: {
    grass: ramp('#3b8650', '#57a848', '#7cc84c', '#a4da58', '#caec72', '#eef8a0'), leaf: ramp('#235c4c', '#36804c', '#5cae4c', '#92d352', '#c2ea6c', '#eefaa0'),
    leaf2: ramp('#6b3a6b', '#a0548a', '#d67aa4', '#f0a0b8', '#fbc8d4', '#fff0ee'), olive: ramp('#3a5138', '#5a7a3a', '#80a040', '#acc650', '#d4e06a', '#f4f2a0'),
  },
  summer: { grass: P.grass!, leaf: P.leaf!, leaf2: P.leaf2!, olive: P.olive! },
  autumn: {
    grass: ramp('#5a5a34', '#7d7436', '#a3923c', '#c4ad4a', '#dcc766', '#f2e394'), leaf: ramp('#4a2036', '#7a3030', '#b04a2c', '#d9742c', '#f0a03a', '#fcd468'),
    leaf2: ramp('#4a1f3c', '#7c2a3c', '#ae3a3a', '#d05a40', '#ea8650', '#f8b878'), olive: ramp('#4a3a30', '#6e5430', '#94762e', '#b89838', '#d8b84c', '#f0dc84'),
  },
  winter: {
    grass: ramp('#b4c6e0', '#cad8ea', '#dfe8f3', '#eef3f9', '#f8fbfd', '#ffffff'), leaf: ramp('#3a4a6a', '#5a6f90', '#8499b4', '#b4c5d6', '#dfe8ef', '#ffffff'),
    leaf2: ramp('#3f456c', '#626c94', '#8c98ba', '#bac6da', '#e2e8f0', '#ffffff'), olive: ramp('#93a6c0', '#afc0d4', '#c9d6e4', '#dfe7ef', '#f0f4f7', '#ffffff'),
  },
};
const code = (c: RGB): number => (c[0]! << 16) | (c[1]! << 8) | c[2]!;
const swaps = new Map<Season, Map<number, RGB>>();
function swapOf(season: Season): Map<number, RGB> {
  let m = swaps.get(season);
  if (!m) { m = new Map(); for (const k of ['grass', 'leaf2', 'olive', 'leaf'] as const) P[k]!.forEach((c, i) => m!.set(code(c), GREENS[season][k][i]!)); swaps.set(season, m); }
  return m;
}

/** Turns the greens of a finished picture to the season. With `cap`, snow lies that deep on whatever faces the sky. Its outline stays. */
export function seasoned(s: Sprite, season: Season, seed: number, cap = 0): Sprite {
  if (season === 'summer') return s;
  const swap = swapOf(season), d = s.d;
  for (let k = 0; k < d.length; k += 4) { const c = d[k + 3] ? swap.get((d[k]! << 16) | (d[k + 1]! << 8) | d[k + 2]!) : undefined; if (c) { d[k] = c[0]!; d[k + 1] = c[1]!; d[k + 2] = c[2]!; } }
  if (season !== 'winter' || cap === 0) return s;
  for (let x = 0; x < s.w; x++) for (let y = 0, deep = 0; y < s.h; y++) {
    if (!s.on(x, y)) { deep = cap + Math.round(hash(x >> 1, y >> 3, seed)); continue; }
    if (deep > 0) { s.px(x, y, SNOW, deep-- > 1 ? 0.9 : 0.5); }
  }
  return s;
}
/** Roof tiles with snow on them: a little of their own color shows through. */
export const snowed = (r: Ramp): Ramp => r.map((c, i) => blend(c, blend(rgb('#c2d0e6'), rgb('#ffffff'), Math.min(1, (i / (r.length - 1)) * 1.25)), 0.9));
