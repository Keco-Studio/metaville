import { own, piecesOf, type Building, type Character, type WorldState } from '@metaville/shared';

/** Planks for each piece, and the pieces in the order they come into a home. */
export const FURNISH_PLANKS = 8;
export const PIECES = ['a chair', 'a chest of drawers', 'a shelf of books', 'a painting', 'a tall clock', 'a tree in a pot'] as const;
/** So many are for anybody, and do them good. The finer ones after those are for looking at, and only where people began with nothing. */
export const USEFUL_PIECES = 3;
/** Coins from which people want finer things. */
const FINE = 200, /** A plank they have for it already counts for as much. */ A_PLANK = 10;
/** For so many days a new piece holds, and after that one in so many breaks each day: they last about ten days. */
export const HOLDS = 3, ONE_IN = 7;
/** Coins from which a nicer home is worth thinking about. */
export const PLENTY = 150;

/** How much of the usual sleep is needed, and how much of the usual risk of a cold is left, in a home with so many useful pieces. */
export const sleepShare = (comfort = 0): number => 1 - Math.min(USEFUL_PIECES, comfort) * 0.1;
export const homeCold = (comfort = 0): number => 0.25 * (1 - Math.min(USEFUL_PIECES, comfort) * 0.2);

/** How many of the pieces that do them good stand there. */
export const usefulIn = (b: Building | undefined): number => (b ? piecesOf(b).filter(i => i < USEFUL_PIECES).length : 0);
/** The first one that is missing. */
export const nextPiece = (b: Building): number => { const there = piecesOf(b); let i = 0; while (there.includes(i)) i++; return i; };
/** Gives a date to those that have none, and changes one. */
export function setPiece(b: Building, i: number, tick: number | null): void {
  b.pieces ??= Object.fromEntries(piecesOf(b).map(k => [k, -1]));
  if (tick === null) delete b.pieces[i]; else b.pieces[i] = tick;
  b.comfort = Object.keys(b.pieces).length;
}

/** The home someone could still add a piece to. */
export function plainHome(s: WorldState, ch: Character): Building | undefined {
  const b = own(s.buildings, ch.homeId);
  return b && b.kind === 'house' && b.ownerId === ch.id && nextPiece(b) < (own(s.rules.buildings, 'hut') ? PIECES.length : USEFUL_PIECES) ? b : undefined;
}
/** The same, if they feel the want of it. */
export function wantsPiece(s: WorldState, ch: Character): Building | undefined {
  const b = plainHome(s, ch), planks = ch.items.reduce((n, k) => n + (k.item === 'plank' ? k.qty : 0), 0);
  return b && (nextPiece(b) < USEFUL_PIECES || ch.coins + Math.min(planks, FURNISH_PLANKS) * A_PLANK >= FINE) ? b : undefined;
}
