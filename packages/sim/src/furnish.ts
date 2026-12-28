import { own, type Building, type Character, type WorldState } from '@metaville/shared';

/** Planks for each piece, and the pieces in the order they come into a home. */
export const FURNISH_PLANKS = 8;
export const PIECES = ['a chair', 'a chest of drawers', 'a shelf of books', 'a painting', 'a tall clock', 'a tree in a pot'] as const;
/** So many are for anybody, and do them good. The finer ones after those are for looking at, and only where people began with nothing. */
export const USEFUL_PIECES = 3;
/** Coins from which people want finer things. */
const FINE = 200, /** A plank they have for it already counts for as much. */ A_PLANK = 10;
/** So many days one piece lasts, as a rule. */
export const LASTS = 10;
/** Coins from which a nicer home is worth thinking about. */
export const PLENTY = 150;

/** How much of the usual sleep is needed, and how much of the usual risk of a cold is left, in a home with so many pieces. */
export const sleepShare = (comfort = 0): number => 1 - Math.min(USEFUL_PIECES, comfort) * 0.1;
export const homeCold = (comfort = 0): number => 0.25 * (1 - Math.min(USEFUL_PIECES, comfort) * 0.2);

/** The home someone could still add a piece to. */
export function plainHome(s: WorldState, ch: Character): Building | undefined {
  const b = own(s.buildings, ch.homeId);
  return b && b.kind === 'house' && b.ownerId === ch.id && (b.comfort ?? 0) < (own(s.rules.buildings, 'hut') ? PIECES.length : USEFUL_PIECES) ? b : undefined;
}
/** The same, if they feel the want of it. */
export function wantsPiece(s: WorldState, ch: Character): Building | undefined {
  const b = plainHome(s, ch), planks = ch.items.reduce((n, k) => n + (k.item === 'plank' ? k.qty : 0), 0);
  return b && ((b.comfort ?? 0) < USEFUL_PIECES || ch.coins + Math.min(planks, FURNISH_PLANKS) * A_PLANK >= FINE) ? b : undefined;
}
