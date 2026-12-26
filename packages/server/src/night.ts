import { hourOf, isNight, type WorldState } from '@metaville/shared';

/** How many times faster than usual time runs, in a town that runs at `base`. A night in which hardly anyone is up is over in minutes, unless a player is awake in it. */
export function speedOf(s: WorldState, base = 1): number {
  if (!isNight(s.tick)) return base;
  const people = Object.values(s.characters).filter(c => !c.lodged), up = people.filter(c => c.status === 'awake');
  if (people.length === 0 || up.some(c => c.driver === 'human') || up.length > people.length / 4) return base;
  // The diaries are written before midnight, and need a little time.
  return Math.max(base, hourOf(s.tick) >= 21 ? 10 : 20);
}
