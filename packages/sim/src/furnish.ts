import { own, piecesOf, type Action, type Building, type Character, type WorldState } from '@metaville/shared';

/** Planks for each plain piece, and the pieces in the order they come into a home. */
export const FURNISH_PLANKS = 8;
export const PIECES = ['a chair', 'a chest of drawers', 'a shelf of books', 'a painting', 'a tall clock', 'a tree in a pot'] as const;
/** What the finer ones are made of: colours from berries, works of ore, a pot of stone for a young tree. */
const MADE_OF: Record<number, [item: string, n: number][]> = { 3: [['plank', 2], ['berries', 4]], 4: [['plank', 4], ['ore', 3]], 5: [['stone', 4], ['wood', 1]] };
export const materials = (piece: number): [item: string, n: number][] => MADE_OF[piece] ?? [['plank', FURNISH_PLANKS]];
/** So many are for anybody, and do them good. The finer ones after those are for looking at, and only where people began with nothing. */
export const USEFUL_PIECES = 3;
/** Coins from which people want finer things. */
const FINE = 200, /** What they have for it already counts for as much apiece. What can be eaten does not: they carry that anyway. */ A_PART = 10;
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
/** What the next piece takes, in words. */
export const madeOf = (b: Building): string => materials(nextPiece(b)).map(([item, n]) => `${n} ${item}${n > 1 && (item === 'plank' || item === 'stone') ? 's' : ''}`).join(' and ');
/** What they still lack for the next piece. `holds` is how much they have of something and can use. */
export const lacking = (b: Building, holds: (item: string) => number): [item: string, n: number][] => materials(nextPiece(b)).map(([item, n]): [string, number] => [item, n - holds(item)]).filter(([, n]) => n > 0);
/** Names the piece that somebody who sets out to furnish now has in mind, if they did not say. */
export function forPiece(s: WorldState, a: Action): Action {
  const b = a.type === 'build' && 'furnishId' in a && a.piece === undefined ? own(s.buildings, a.furnishId) : undefined; return b ? { ...a, piece: nextPiece(b) } as Action : a;
}
/** The same for work under way in a town saved before pieces were named. */
export function namePieces(s: WorldState): void { for (const c of Object.values(s.characters)) if (c.current) c.current.action = forPiece(s, c.current.action); }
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
  const b = plainHome(s, ch); if (!b || nextPiece(b) < USEFUL_PIECES) return b;
  const has = (item: string): number => ch.items.reduce((n, k) => n + (k.item === item ? k.qty : 0), 0);
  // With all of it in hand it only has to be put up.
  if (ch.coins >= PLENTY - 50 && lacking(b, has).length === 0) return b;
  return ch.coins + materials(nextPiece(b)).reduce((sum, [item, n]) => sum + (own(s.rules.items, item)?.feeds ? 0 : Math.min(n, has(item)) * A_PART), 0) >= FINE ? b : undefined;
}
