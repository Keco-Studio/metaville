import { sunAt, type Sun } from './sun';
import { TICKS_PER_HOUR } from '@metaville/shared';
import { blend, rgb, type RGB } from './art/pixels';
import { multiply } from './weather';

// The colour laid over the town through the day, by hour.
const SKY: [hour: number, color: RGB][] = ([
  [0, '#5a6cc0'], [4.5, '#5a6cc0'], [5.5, '#c09cc8'], [6.5, '#ffdcb0'], [8.5, '#fffaf0'], [16, '#fffaf0'], [18, '#ffcf96'], [19.2, '#f49c88'], [20.3, '#8a80c6'], [21.3, '#5a6cc0'], [24, '#5a6cc0'],
] as [number, string][]).map(([h, c]) => [h, rgb(c)]);

export const hoursOf = (tick: number): number => (tick / TICKS_PER_HOUR) % 24;
const ease = (h: number, from: number, to: number): number => Math.min(1, Math.max(0, (h - from) / (to - from)));

/** The tint of the sky, how brightly lamps burn, and how strong shadows are, the last two from 0 to 1. */
export function lightAt(hour: number, haze = 0xffffff, cloud = { shadows: 1, lamps: 0 }): { sky: number; lamps: number; shadows: number; sun: Sun } {
  const k = Math.max(1, SKY.findIndex(([h]) => h >= hour)), [a, from] = SKY[k - 1], [b, to] = SKY[k];
  const c = blend(from, to, (hour - a) / (b - a)).map(Math.round), dark = Math.max(1 - ease(hour, 5, 7), ease(hour, 17.3, 19.5)), lamps = Math.max(dark, cloud.lamps);
  return { sky: multiply((c[0]! << 16) | (c[1]! << 8) | c[2]!, haze), lamps, shadows: (1 - dark * 0.6) * cloud.shadows, sun: sunAt(hour) };
}

/** From when to when nobody leaves a light on in a building they are not in. */
const LATE = 22, EARLY = 5;
/** The buildings whose windows are dark: where people sleep and, late at night, wherever nobody is up. */
export function unlit(hour: number, buildings: readonly string[], people: readonly { indoors?: string; status: string }[]): Set<string> {
  const inside = (up: boolean): Set<string> => new Set(people.flatMap(p => (p.indoors && (p.status === 'awake') === up ? [p.indoors] : []))), up = inside(true);
  return hour >= LATE || hour < EARLY ? new Set(buildings.filter(b => !up.has(b))) : inside(false);
}
