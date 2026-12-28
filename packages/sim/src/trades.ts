import { own, type Building, type Character, type WorldState } from '@metaville/shared';
import { clampNeed } from './effects';

const TRADES: Record<string, string> = { miller: 'milling', baker: 'baking', cook: 'cooking', carpenter: 'carpentry', healer: 'healing' };
/** How much practice makes up for not having the trade: about fifty pieces of work. */
const PRACTISED = 5;
/** How much longer it takes whoever does not know how. */
export const UNTRAINED = 3;

/** A little practice, for each piece of work done. */
/** What a building can be mended with: whatever it is built of. A well of stone used to be mended with planks. */
export const mendsWith = (s: WorldState, b: Building): string[] => { const made = Object.keys(own(s.rules.buildings, b.kind)?.cost ?? {}); return made.length > 0 ? made : ['plank']; };
export const learn = (ch: Character, skill: string): void => {
  // That is learned beside a builder, step by step, and in no other way.
  if (skill === 'building') return;
  ch.skills[skill] = clampNeed(Math.round(((own(ch.skills, skill) ?? 0) + 0.1) * 10) / 10);
};

/** How strong a remedy has to be to end a cold or close a wound. Raw herbs only ease it. */
export const CURES = 20;
/** How much a remedy has to heal to be of use to them now, or null where none is. While nothing there is could cure them, a weak one still helps whoever is in danger. */
export function needsRemedy(s: WorldState, ch: Character): number | null {
  const sick = (ch.illUntil ?? ch.hurtUntil) !== undefined;
  if (sick && Object.values(s.rules.items).some(i => i.heals >= CURES)) return CURES;
  return ch.needs.health < 40 ? 1 : null;
}

/** What makes gathering faster even where it can be done by hand, and how much of the time is left. */
export const HANDY = 'tool', HANDIER = 0.6;

/** Whether they make this as fast as it can be made: by trade, by practice, or because it is nobody's trade. */
export function trained(s: WorldState, ch: Character, recipe: string): boolean {
  const skill = own(s.rules.recipes, recipe)?.skill;
  return !skill || !Object.values(TRADES).includes(skill) || own(TRADES, ch.job) === skill || (own(ch.skills, skill) ?? 0) >= PRACTISED;
}
/** Someone in town whose trade it is. */
export const makerOf = (s: WorldState, recipe: string): Character | undefined => Object.values(s.characters).find(c => !c.lodged && own(TRADES, c.job) === own(s.rules.recipes, recipe)?.skill);
