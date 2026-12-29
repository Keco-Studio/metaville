import { hourOf, type Action, type ActionError, type Character, type Pos, type WorldState } from '@metaville/shared';
import { relate } from './effects';
import { countItem, destroyItem } from './inventory';
import { avoidKey, holderOf } from './kinds';
import { distance, inField, isWalkable, tile } from './path';
import { isWet } from './shelter';

/** How many games a set is good for, and how long a game is, or the carving of a set. */
export const SET = 10, GAME = 900;
/** How far off they see it, how near they stand to play along, and how many do. */
const SEEN = 14, CLOSE = 3, PLAYERS = 3;
/** The pins stand at the end of this many tiles, to the right of whose set it is. */
export const LANE = 3;
/** How well people come to like each other by playing together, and no better. */
const PLAYMATES = 12;
type Game = Extract<Action, { type: 'wait' }> & { skittles: true };
/** Behind whoever bowls, and never on the lane. */
const PLACES = [[-2, 0], [-2, 1], [-1, -1], [1, -1], [-1, 1], [-2, -1]] as const;
export const isGame = (a: Action | undefined): a is Game => a?.type === 'wait' && a.skittles === true;

/** Whether they are where the ball rolls. */
const inTheWay = (at: Pos, c: Character): boolean => c.pos.y === at.y && c.pos.x > at.x && c.pos.x <= at.x + LANE;
const open = (s: WorldState, at: Pos): boolean => {
  const taken = new Set(Object.values(s.nodes).map(n => n.pos.y * s.width + n.pos.x));
  for (let i = 0; i <= LANE; i++) { const p = { x: at.x + i, y: at.y }, k = p.y * s.width + p.x; if (!isWalkable(s, p) || !['grass', 'tall_grass'].includes(s.terrain[k]!) || inField(s, p) || taken.has(k)) return false; }
  return !Object.values(s.characters).some(c => c.status === 'awake' && c.current?.phase !== 'walking' && inTheWay(at, c));
};
/** Room to be seen in as well: nothing built or growing right behind it, nor for two tiles in front. */
const roomy = (s: WorldState, at: Pos): boolean => {
  if (!open(s, at)) return false; const over = (p: Pos): boolean => p.x >= at.x - 1 && p.x <= at.x + LANE + 1 && p.y >= at.y - 1 && p.y <= at.y + 2;
  for (const id in s.nodes) if (over(s.nodes[id]!.pos)) return false;
  for (let y = at.y - 1; y <= at.y + 2; y++) for (let x = at.x - 1; x <= at.x + LANE + 1; x++) if (!isWalkable(s, { x, y })) return false;
  return true;
};
export function skittlesRefusal(s: WorldState, ch: Character): ActionError | null {
  return !s.games ? 'invalid' : !ch.skittles ? (countItem(s, holderOf(ch), 'wood') === 0 ? 'no_item' : null) : open(s, ch.pos) ? null : 'bad_target';
}
/** Whoever is bowling within that many steps, the nearest first. */
export function bowling(s: WorldState, at: Pos, within: number, but?: Character): Character | undefined {
  let best: Character | undefined, off = within + 1;
  for (const id in s.characters) { const c = s.characters[id]!; if (c === but || !c.skittles || c.status !== 'awake' || c.current?.phase !== 'doing' || !isGame(c.current.action)) continue; const d = distance(at, tile(c.pos)); if (d < off) { best = c; off = d; } }
  return best;
}
/** Those who play along: about them, and at rest. */
export const mates = (s: WorldState, by: Character): Character[] => Object.values(s.characters).filter(c => c !== by && c.status === 'awake' && !c.lodged && c.current?.phase === 'doing' && c.current.action.type === 'wait' && !c.current.action.shopId && !c.current.action.flute && !isGame(c.current.action) && !inTheWay(by.pos, c) && distance(c.pos, tile(by.pos)) <= CLOSE)
  .sort((a, b) => distance(a.pos, tile(by.pos)) - distance(b.pos, tile(by.pos)));
/** Carves a set, or ends a game with the one they have. */
export function finishGame(s: WorldState, ch: Character): 'carved' | 'played' | 'split' {
  if (!ch.skittles) { destroyItem(s, holderOf(ch), 'wood', 1); ch.skittles = SET; return 'carved'; }
  for (const o of mates(s, ch)) for (const [a, b] of [[ch, o], [o, ch]] as const) if ((a.relationships[b.id] ?? 0) < PLAYMATES) relate(a.relationships, b.id, 1);
  if (--ch.skittles > 0) return 'played';
  delete ch.skittles; return 'split';
}
/** One in four is keen on it: others than those with an ear for music. */
const keen = (ch: Character): boolean => (Number(ch.id.slice(1)) >> 2) % 4 === 2;
const free = (s: WorldState, ch: Character): boolean => { const h = hourOf(s.tick); return !!s.games && h >= 8 && h < 17 && !isWet(s) && (ch.illUntil ?? ch.hurtUntil) === undefined; };

/** Habit: with somebody about who has nothing to do either, over to open grass for a game. A set is carved for it first. */
export function bowl(s: WorldState, ch: Character, spare: (item: string) => number): Action[] | null {
  if (!free(s, ch) || !keen(ch) || (!ch.skittles && spare('wood') < 1) || bowling(s, ch.pos, SEEN, ch)) return null;
  const a: Action = { type: 'wait', ticks: GAME, skittles: true }; if ((ch.avoid[avoidKey(a)] ?? 0) > s.tick) return null;
  if (!Object.values(s.characters).some(c => c !== ch && c.idle && c.status === 'awake' && !c.lodged && distance(ch.pos, tile(c.pos)) <= SEEN)) return null;
  if (!ch.skittles || roomy(s, ch.pos)) return [a];
  for (let r = 1; r <= 8; r++) for (let dy = -r; dy <= r; dy++) for (const dx of [Math.abs(dy) - r, r - Math.abs(dy)]) { const to = { x: ch.pos.x + dx, y: ch.pos.y + dy }; if (to.x >= 0 && to.y >= 0 && roomy(s, to)) return [{ type: 'move', to }, a]; }
  return null;
}
/** Habit: over to whoever bowls, to play along until the game is over. */
export function playAlong(s: WorldState, ch: Character): Action[] | null {
  if (!free(s, ch)) return null;
  const who = bowling(s, ch.pos, SEEN, ch), left = who?.current?.ticksLeft ?? 0; if (!who || left < 60) return null;
  const people = Object.values(s.characters), { x, y } = who.pos, near = distance(ch.pos, tile(who.pos)) <= CLOSE, off = !inTheWay(who.pos, ch) && !people.some(c => c !== ch && c.status === 'awake' && c.pos.x === ch.pos.x && c.pos.y === ch.pos.y);
  if (near && off) return [{ type: 'wait', ticks: Math.min(300, left) }];
  const bound = (c: Character, p: Pos): boolean => (c.pos.x === p.x && c.pos.y === p.y) || [c.current?.action, ...c.plan].some(a => a?.type === 'move' && a.to.x === p.x && a.to.y === p.y), all = PLACES.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
  if (all.filter(p => people.some(c => c !== ch && bound(c, p))).length >= PLAYERS) return null;
  const to = all.filter(p => isWalkable(s, p) && !inField(s, p) && !people.some(c => c !== ch && bound(c, p))).sort((p, q) => distance(ch.pos, tile(p)) - distance(ch.pos, tile(q)))[0];
  return to ? [{ type: 'move', to }, { type: 'wait', ticks: 120 }] : null;
}
