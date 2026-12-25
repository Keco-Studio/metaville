import { own, type Action, type ActionError, type ActionName, type Character, type WorldState } from '@metaville/shared';
import { num, type RuleContext } from './expr';
import type { Holder } from './inventory';
import { footprint, tile, type Rect } from './path';

type Of<T extends ActionName> = Extract<Action, { type: T }>;
export type Reach = { rect: Rect; range: number };

/** How one kind of action works. actions.ts runs them; the rules decide who may and at what price. */
export type ActionKind<T extends ActionName = ActionName> = {
  /** Where the character has to stand. Omitted when anywhere will do. */
  reach?(s: WorldState, ch: Character, a: Of<T>): Reach | null;
  /** The built-in reasons it cannot be done. */
  check(s: WorldState, ch: Character, a: Of<T>): ActionError | null;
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
export const personReach = (s: WorldState, id: string, range: number): Reach | null => {
  const t = own(s.characters, id);
  return t ? { rect: tile(t.pos), range } : null;
};
export const usable = (s: WorldState, b: { condition: number }): boolean =>
  b.condition > 0 && b.condition >= num(s.rules, 'property.min_condition');
