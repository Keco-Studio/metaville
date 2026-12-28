import { own, type Building, type Character, type Pos, type WorldState } from '@metaville/shared';
import { clampNeed } from './effects';
import { distance, inField, isWalkable, tile } from './path';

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

const round = (n: number): number => Math.round(n * 10) / 10;
/** Whoever knows the trade is quicker at it by hand too, and this much of the time is left. */
const BY_HAND: Record<string, string> = { bread_by_hand: 'baking', plank_by_hand: 'carpentry', tool_by_hand: 'carpentry' }, KNACK = 0.6;
const knows = (ch: Character, skill: string): boolean => own(TRADES, ch.job) === skill || (own(ch.skills, skill) ?? 0) >= PRACTISED;
export const knack = (ch: Character, recipe: string): number => { const skill = own(BY_HAND, recipe); return skill && knows(ch, skill) ? KNACK : 1; };

// A trade can be learned by watching: one piece of work seen done well teaches as much as five done alone, and ten are enough.
const SEEN = 0.5, NEAR = 2, WATCHERS = 2;
/** The craft somebody is at this moment, done as it should be, that this one could still learn. Only in towns that began with nothing. */
function lesson(s: WorldState, ch: Character, master: Character): string | null {
  const a = master.current?.phase === 'doing' && master.status === 'awake' ? master.current.action : undefined, r = a?.type === 'craft' ? own(s.rules.recipes, a.recipe) : undefined;
  return r && r.building !== null && master !== ch && own(s.rules.buildings, 'hut') && Object.values(TRADES).includes(r.skill) && knows(master, r.skill) && !knows(ch, r.skill) ? r.skill : null;
}
const idle = (c: Character): boolean => c.status === 'awake' && !c.lodged && c.current?.phase === 'doing' && c.current.action.type === 'wait';
/** Whom they are watching, if anybody. */
export const watched = (s: WorldState, ch: Character): Character | undefined => (idle(ch) ? Object.values(s.characters).find(m => lesson(s, ch, m) !== null && distance(ch.pos, tile(m.pos)) <= NEAR) : undefined);
/** One piece of work is done: whoever stood by and watched has learned from it. Says who knows the trade now. Asked before the work is put away. */
export function teach(s: WorldState, master: Character): { id: string; skill: string }[] {
  const out: { id: string; skill: string }[] = [];
  for (const id in s.characters) {
    const c = s.characters[id]!, skill = idle(c) && distance(c.pos, tile(master.pos)) <= NEAR ? lesson(s, c, master) : null; if (!skill) continue;
    c.skills[skill] = clampNeed(round((own(c.skills, skill) ?? 0) + SEEN)); if (knows(c, skill)) out.push({ id, skill });
  }
  return out;
}
/** Somebody at work close by whom they could learn from, and a place to stand. Those who have a craft of their own keep to it. */
export function toWatch(s: WorldState, ch: Character, within: number): { master: Character; at: Pos } | null {
  const crafts = [...new Set(Object.values(TRADES))], had = (k: string): number => own(ch.skills, k) ?? 0; if (own(TRADES, ch.job) || crafts.some(k => knows(ch, k))) return null;
  // They stay with the one they have come furthest in.
  const begun = crafts.filter(k => had(k) > 0).sort((a, b) => had(b) - had(a))[0], all = Object.values(s.characters), far = (m: Character): number => distance(ch.pos, tile(m.pos));
  const master = all.filter(m => { const k = lesson(s, ch, m); return k !== null && (!begun || k === begun); }).filter(m => far(m) <= within && all.filter(c => c !== ch && c !== m && idle(c) && distance(c.pos, tile(m.pos)) <= NEAR).length < WATCHERS).sort((a, b) => far(a) - far(b))[0];
  if (!master) return null;
  const free: Pos[] = []; for (let y = -NEAR; y <= NEAR; y++) for (let x = -NEAR; x <= NEAR; x++) { const p = { x: master.pos.x + x, y: master.pos.y + y }; if (Math.abs(x) + Math.abs(y) <= NEAR && isWalkable(s, p) && !inField(s, p) && !all.some(c => c !== ch && c.pos.x === p.x && c.pos.y === p.y)) free.push(p); }
  const at = free.sort((a, b) => distance(ch.pos, tile(a)) - distance(ch.pos, tile(b)))[0]; return at ? { master, at } : null;
}
