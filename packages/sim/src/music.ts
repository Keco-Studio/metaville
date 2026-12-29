import { hourOf, type Action, type ActionError, type Character, type Pos, type WorldState } from '@metaville/shared';
import { countItem, destroyItem } from './inventory';
import { avoidKey, holderOf } from './kinds';
import { isPlanted } from './garden';
import { distance, isWalkable, tile } from './path';
import { isWet } from './shelter';

/** How many evenings a flute lasts before it splits, and how long a tune is, or the carving of one. */
export const FLUTE = 12, TUNE = 900;
/** How far off they hear it, and how near they stand to listen. */
const HEARD = 20, CLOSE = 3;
type Tune = Extract<Action, { type: 'wait' }> & { flute: true };
/** To either side, so that nobody hides whoever plays. */
const SEATS = [[-2, 0], [2, 0], [-2, 1], [2, 1], [-3, 0], [3, 0]] as const, /** And a little behind. */ MORE = [[-1, -1], [1, -1], [-2, -1], [2, -1]] as const;
/** Whether somebody else stands on the very same spot. */
export const crowded = (s: WorldState, ch: Character): boolean => Object.values(s.characters).some(c => c !== ch && c.status === 'awake' && c.pos.x === ch.pos.x && c.pos.y === ch.pos.y && c.current?.phase !== 'walking');
export const isTune = (a: Action | undefined): a is Tune => a?.type === 'wait' && a.flute === true;

export const fluteRefusal = (s: WorldState, ch: Character): ActionError | null => (!s.music ? 'invalid' : !ch.flute && countItem(s, holderOf(ch), 'wood') === 0 ? 'no_item' : null);
/** Carves one, or plays the one they have. Says which, and whether that was its last tune. */
export function finishTune(s: WorldState, ch: Character): 'carved' | 'played' | 'split' {
  if (!ch.flute) { destroyItem(s, holderOf(ch), 'wood', 1); ch.flute = FLUTE; return 'carved'; }
  if (--ch.flute > 0) return 'played';
  delete ch.flute; return 'split';
}
/** Whoever is playing within earshot, the nearest first. */
export function playing(s: WorldState, at: Pos, within = HEARD, but?: Character): Character | undefined {
  let best: Character | undefined, off = within + 1;
  for (const id in s.characters) { const c = s.characters[id]!, cur = c.current; if (c === but || !c.flute || c.status !== 'awake' || cur?.phase !== 'doing' || !isTune(cur.action)) continue; const d = distance(at, tile(c.pos)); if (d < off) { best = c; off = d; } }
  return best;
}
/** One in four has an ear for it. The first people have every fourth number. */
const musical = (ch: Character): boolean => (Number(ch.id.slice(1)) >> 2) % 4 === 0;
const free = (s: WorldState, ch: Character): boolean => { const h = hourOf(s.tick); return !!s.music && h >= 17 && h < 21 && !isWet(s) && (ch.illUntil ?? ch.hurtUntil) === undefined; };

/** Habit: of a dry evening the musical ones play, or carve a flute if they have none and can spare the wood. */
export function tune(s: WorldState, ch: Character, spare: (item: string) => number): Action[] | null {
  if (!free(s, ch) || !musical(ch) || (!ch.flute && spare('wood') < 1) || isPlanted(s, ch.pos) || playing(s, ch.pos, HEARD, ch)) return null;
  const a: Action = { type: 'wait', ticks: TUNE, flute: true }; return (ch.avoid[avoidKey(a)] ?? 0) <= s.tick && fluteRefusal(s, ch) === null ? [a] : null;
}
/** Habit: over to whoever plays, to listen until the tune is over. */
export function listen(s: WorldState, ch: Character): Action[] | null {
  if (!free(s, ch)) return null;
  const who = playing(s, ch.pos, HEARD, ch), left = who?.current?.ticksLeft ?? 0; if (!who || left < 60) return null;
  const { x, y } = who.pos, badly = s.lingers && ((ch.pos.x === x && ch.pos.y > y) || crowded(s, ch));
  if (distance(ch.pos, tile(who.pos)) <= CLOSE && !badly) return [{ type: 'wait', ticks: Math.min(300, left) }];
  const people = Object.values(s.characters);
  const spots = [...SEATS, ...(s.lingers ? MORE : [])].map(([dx, dy]) => ({ x: x + dx, y: y + dy })).filter(p => isWalkable(s, p) && !isPlanted(s, p) && !people.some(c => c !== ch && ((c.pos.x === p.x && c.pos.y === p.y) || [c.current?.action, ...c.plan].some(a => a?.type === 'move' && a.to.x === p.x && a.to.y === p.y))));
  const to = spots.sort((p, q) => distance(ch.pos, tile(p)) - distance(ch.pos, tile(q)))[0];
  return to ? [{ type: 'move', to }, { type: 'wait', ticks: 120 }] : null;
}
