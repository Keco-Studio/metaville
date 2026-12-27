import { own, type Building, type Character, type WorldState } from '@metaville/shared';
import { usable } from './kinds';
import { distance, footprint } from './path';

// The healing house has one bed for whoever is ill or wounded. It costs nothing but time: medicine
// cures at once, the bed only makes a wound or a cold pass faster while they lie in it.

/** How much faster it passes there. */
export const MENDS = 3;
export const poorly = (c: Character): boolean => (c.illUntil ?? c.hurtUntil) !== undefined;
const beside = (s: WorldState, c: Character, b: Building | undefined): boolean => !!b && distance(c.pos, footprint(s.rules, b)) <= 1;
export const sickbed = (s: WorldState): Building | undefined => Object.values(s.buildings).find(b => b.kind === 'healer' && usable(s, b));
/** Whether they are asleep in it. */
export const inSickbed = (s: WorldState, c: Character): boolean => c.status === 'asleep' && !c.lodged && !beside(s, c, own(s.buildings, c.homeId)) && beside(s, c, sickbed(s));
/** The bed, if they need it and nobody else is in it. */
export function sickbedFor(s: WorldState, c: Character): Building | undefined {
  return poorly(c) && !Object.values(s.characters).some(o => o !== c && inSickbed(s, o)) ? sickbed(s) : undefined;
}
/** Called every `ticks` ticks: brings the end of a wound or a cold nearer. */
export function mend(s: WorldState, c: Character, ticks: number): void {
  if (!poorly(c) || !inSickbed(s, c)) return;
  if (c.illUntil !== undefined) c.illUntil -= ticks * (MENDS - 1);
  if (c.hurtUntil !== undefined) c.hurtUntil -= ticks * (MENDS - 1);
}
