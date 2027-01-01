import { sunAt, type Sun } from './sun';
import { TICKS_PER_HOUR } from '@metaville/shared';

export const hoursOf = (tick: number): number => (tick / TICKS_PER_HOUR) % 24;
const ease = (h: number, from: number, to: number): number => Math.min(1, Math.max(0, (h - from) / (to - from)));

/** The brightness of lamps follows dusk and cloud cover. */
export function lightAt(hour: number, cloud = { lamps: 0 }): { lamps: number; sun: Sun } {
  const dark = Math.max(1 - ease(hour, 5, 7), ease(hour, 17.3, 19.5));
  return { lamps: Math.max(dark, cloud.lamps), sun: sunAt(hour) };
}

/** From when to when nobody leaves a light on in a building they are not in. */
const LATE = 22, EARLY = 5;
/** The buildings whose windows are dark: where people sleep and, late at night, wherever nobody is up. */
export function unlit(hour: number, buildings: readonly string[], people: readonly { indoors?: string; status: string }[]): Set<string> {
  const inside = (up: boolean): Set<string> => new Set(people.flatMap(p => (p.indoors && (p.status === 'awake') === up ? [p.indoors] : []))), up = inside(true);
  return hour >= LATE || hour < EARLY ? new Set(buildings.filter(b => !up.has(b))) : inside(false);
}
