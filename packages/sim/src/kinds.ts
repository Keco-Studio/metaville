import { own, type Action, type ActionError, type ActionName, type Character, type WorldState } from '@metaville/shared';
import { num, type RuleContext } from './expr';
import type { Holder } from './inventory';
import { footprint, isWalkable, tile, type Rect } from './path';

type Of<T extends ActionName> = Extract<Action, { type: T }>;
export type Reach = { rect: Rect; range: number; /** What they look at, if not that. */ face?: Rect };

/** How one kind of action works. actions.ts runs them; the rules decide who may and at what price. */
export type ActionKind<T extends ActionName = ActionName> = {
  /** Where the character has to stand. Omitted when anywhere will do. */
  reach?(s: WorldState, ch: Character, a: Of<T>): Reach | null;
  /** The built-in reasons it cannot be done. */
  /** `later`: whoever stands in the way now will have moved on by then. */
  check(s: WorldState, ch: Character, a: Of<T>, later?: boolean): ActionError | null;
  /** Coins it will hand over, which must be there on top of any fee. */
  coins?(s: WorldState, ch: Character, a: Of<T>): number;
  /** The time it takes, for rules that leave it to the node, recipe or building. */
  baseTicks?(s: WorldState, ch: Character, a: Of<T>): number;
  /** Says 'reported' if it has announced itself and the usual event should be left out. */
  finish(c: RuleContext, ch: Character, a: Of<T>): void | 'reported';
};

export const holderOf = (ch: Character): Holder & { kind: 'character' } => ({ kind: 'character', id: ch.id });
export const isWhole = (n: number, min = 1): boolean => Number.isSafeInteger(n) && n >= min;

export const buildingReach = (s: WorldState, id: string | null): Reach | null => {
  const b = own(s.buildings, id);
  return b ? { rect: footprint(s.rules, b), range: 1 } : null;
};
/** The row before the door, or any side of it if that row is taken up. */
export function inFront(s: WorldState, r: Rect): Reach {
  const row = { x: r.x, y: r.y + r.h, w: r.w, h: 1 };
  return Array.from({ length: r.w }, (_, i) => ({ x: r.x + i, y: row.y })).some(p => isWalkable(s, p)) ? { rect: row, range: 0, face: r } : { rect: r, range: 1 };
}
/** For work on the outside of a building: before it, where it can be seen, and not behind the roof. */
export const frontReach = (s: WorldState, id: string | null): Reach | null => { const b = own(s.buildings, id); return b ? inFront(s, footprint(s.rules, b)) : null; };
export const personReach = (s: WorldState, id: string, range: number): Reach | null => {
  const t = own(s.characters, id);
  return t ? { rect: tile(t.pos), range } : null;
};
export const usable = (s: WorldState, b: { condition: number; site?: unknown }): boolean =>
  !b.site && b.condition > 0 && b.condition >= num(s.rules, 'property.min_condition');

/** Five minutes before habit tries the same thing again. */
export const AVOID_TICKS = 1500;
/** What to stay away from after this action fails: its target, or the whole kind if it has none. */
export function avoidKey(a: Action): string {
  if ('targetId' in a && a.targetId) return `${a.type} ${a.targetId}`;
  if (a.type === 'take_offer') return `${a.type} ${a.offerId}`;
  if (a.type === 'work_for' && a.employerId !== 'treasury') return `${a.type} ${a.employerId}`;
  if ('buildingId' in a) return `${a.type} ${a.buildingId}`;
  if (a.type === 'wait' && a.shopId) return `wait ${a.shopId}`;
  if (a.type === 'wait' && a.flute) return 'wait flute';
  if (a.type === 'wait' && a.skittles) return 'wait skittles';
  if (a.type === 'move') return `${a.type} ${a.to.x},${a.to.y}`;
  return a.type === 'eat' ? `${a.type} ${a.item}` : a.type;
}
/** Saves of one build knew music but no lingering. That build had no flags of its own for coming in from the rain and for beds on roads: there both simply held. */
const ofMusicBuild = (s: WorldState): boolean => s.music === true && !s.lingers;
export const dryHomes = (s: WorldState): boolean => s.dryHomes === true || ofMusicBuild(s);
export const bedsClear = (s: WorldState): boolean => s.bedsClear === true || ofMusicBuild(s);
