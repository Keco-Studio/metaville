import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, type Action, type Character, type WorldState } from '@metaville/shared';
import { int, pick } from './rng';

// Twenty-five people with a sentence each about who they are, and every one of them rose, worked and went home alike.
// What the sentence says is what they do. It is the only place where that is written down: nothing more has to be kept.

export type Ways = {
  /** When they are ready to begin, and until when they stay up. */ rises: number; upUntil: number;
  /** One time in so many they sit down for a while before the next piece of work. 0: they never do. */ sits: number;
  /** One time in so many that they have nothing to do, they go over to somebody; to the water; to have a look at something. 0: only as often as anybody. */ company: number; shore: number; roams: number;
  /** How many days they give a trade before they would like another. */ stays: number;
  /** Whether they would go after beasts. */ bold: boolean;
};
const said = new Map<string, Ways>(), once = new Map<string, Ways>();
/** `s` tells by which reading: once "impatient" was taken for "patient" too, and what happened then has to stay as it was. */
export function waysOf(ch: Pick<Character, 'personality'>, s: { sharper?: true } = { sharper: true }): Ways {
  // Each reading has a memory of its own: whatever somebody writes about themselves, it never finds what the other made of it.
  const known = s.sharper ? said : once, patient = s.sharper ? /\bpatient\b/i : /patient/i, old = known.get(ch.personality); if (old) return old;
  const is = (words: RegExp): boolean => words.test(ch.personality), early = is(/hard-working|prepared|impatient|ambitious|thrifty|tired|years ahead/i), late = is(/\blazy|dreamy|playful|secretive|allergic to rules|grand\b/i);
  const w: Ways = {
    rises: late ? 8 : early ? 5 : 6, upUntil: is(/gossip|loud|playful|funny|reckless|secretive|smooth/i) ? 23.5 : early ? 21 : 22,
    sits: is(/\blazy\b/i) ? 2 : is(/dreamy|tired|vain/i) ? 3 : is(/playful|gentle|cheerful|calm|funny/i) || is(patient) ? 5 : is(/hard-working|ambitious|perfectionist|impatient|restless/i) ? 0 : 9,
    company: is(/gossip|loud|warm|cheerful|motherly|boastful|funny|smooth|generous/i) ? 3 : 0, shore: is(/quiet|shy|dislikes crowds|dreamy|suspicious|grim/i) ? 4 : 0, roams: is(/restless|curious|the wild|fearless|quick/i) ? 3 : 0,
    stays: is(/restless|curious|bored by routine|reckless|allergic to rules/i) ? 5 : is(/stubborn|perfectionist|years ahead|loyal/i) || is(patient) ? 14 : 9, bold: is(/fearless|brave|reckless|strong|quick to anger/i),
  };
  // Those who send somebody in write what they like, and there is no end to that.
  if (known.size > 500) known.clear(); known.set(ch.personality, w); return w;
}

/** The trades that take neither a building nor years of learning. */
export const OUTDOORS = ['fisher', 'forager', 'woodcutter', 'miner', 'hunter'] as const;
/** A number that belongs to somebody and to this, always the same one. */
export function lot(ch: Pick<Character, 'id'>, what: string | number): number { let h = 2166136261; for (const x of `${ch.id} ${what}`) h = Math.imul(h ^ x.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ (h >>> 13)) >>> 0; }
/** How much somebody would like to live by that, from 0 to 99. It changes with the weeks: what drew them once they have done by then. */
export const drawnTo = (s: WorldState, ch: Character, job: string): number => (job === 'hunter' && !waysOf(ch, s).bold ? 0 : lot(ch, `${job} ${Math.floor(s.tick / (14 * TICKS_PER_DAY))}`) % 100);
/** Once in some days they leave their trade for a morning, for something else out of doors. */
export function dayOut(s: WorldState, ch: Character): (typeof OUTDOORS)[number] | null {
  const h = hourOf(s.tick), day = Math.floor(s.tick / TICKS_PER_DAY); if (h >= 12 || h < 5 || lot(ch, `out ${day}`) % (waysOf(ch, s).roams ? 3 : 5) !== 0) return null;
  const all = OUTDOORS.filter(j => j !== ch.job && j !== 'hunter' && j !== 'miner'); return all[lot(ch, `where ${day}`) % all.length]!;
}

const well = (ch: Character): boolean => ch.needs.fed >= 50 && (ch.illUntil ?? ch.hurtUntil) === undefined;
const sit = (s: WorldState, least: number, most: number): Action[] => [{ type: 'wait', ticks: int(s.rng, least, most) }];
/** Whether they are still in bed of a morning because they like it there. Hunger gets anybody up, and so does an empty purse. */
export const liesIn = (s: WorldState, ch: Character): boolean => !!s.sharper && !!s.selves && ch.driver === 'routine' && ch.coins >= 20 && well(ch) && hourOf(s.tick) >= 5 && hourOf(s.tick) < waysOf(ch, s).rises;
/** Those who like the evening stay up, and those who like their bed are slow in the morning. */
export function ownHours(s: WorldState, ch: Character): Action[] | null {
  if (!s.selves || !well(ch)) return null;
  const h = (s.tick % TICKS_PER_DAY) / TICKS_PER_HOUR, w = waysOf(ch, s);
  // Not everybody who goes to bed at ten goes at ten sharp. And whoever can hardly stand goes at once.
  return (!s.sharper && h >= 5 && h < w.rises) || (h >= 21 && h < w.upUntil + (lot(ch, 'bed') % 30) / 60 && ch.needs.energy >= 25) ? sit(s, 200, 500) : null;
}
/** Some sit down between one piece of work and the next, and some never do. */
export function breather(s: WorldState, ch: Character): Action[] | null {
  const { sits } = waysOf(ch, s); return s.selves && sits > 0 && well(ch) && !ch.idle && int(s.rng, 1, sits) === 1 ? sit(s, 250, 700) : null;
}
/** What they turn to first when there is nothing to do. */
export function likesTo(s: WorldState, ch: Character): 'company' | 'shore' | 'roams' | null {
  if (!s.selves) return null; const w = waysOf(ch, s), all = (['company', 'shore', 'roams'] as const).filter(k => w[k] > 0); if (all.length === 0) return null; const k = pick(s.rng, all); return int(s.rng, 1, w[k]) === 1 ? k : null;
}
